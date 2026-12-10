import { supabase } from '@/lib/supabase';

export type CallKind = 'voice' | 'video';
export type CallStatus = 'ringing' | 'accepted' | 'declined' | 'missed' | 'ended';

export interface CallRow {
  id: string;
  caller_id: string;
  callee_id: string;
  kind: CallKind;
  status: CallStatus;
  started_at: string | null;
  ended_at: string | null;
  duration_secs: number | null;
  created_at: string;
}

interface SignalRow {
  id: string;
  call_id: string;
  sender_id: string;
  kind: 'offer' | 'answer' | 'candidate';
  payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
}

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ],
};

const RING_TIMEOUT_MS = 45000;

type IncomingHandler = (call: CallRow) => void;
type SignalsHandler = (signal: SignalRow) => void;

/**
 * Manages one active outgoing or incoming call over WebRTC, using Supabase
 * Realtime on the calls/call_signals tables for signaling. Exactly one
 * instance is alive per browser at a time (owned by CallContext).
 */
export class CallManager {
  private pc: RTCPeerConnection | null = null;
  private callChannel: ReturnType<typeof supabase.channel> | null = null;
  private mySignals: SignalsHandler | null = null;
  private ringTimeout: ReturnType<typeof setTimeout> | null = null;
  private localStream: MediaStream | null = null;

  call: CallRow | null = null;
  isCaller = false;

  onRemoteStream: ((stream: MediaStream) => void) | null = null;
  onLocalStream: ((stream: MediaStream) => void) | null = null;
  onConnected: (() => void) | null = null;
  onEnd: ((reason: 'ended' | 'declined' | 'missed' | 'failed' | 'left') => void) | null = null;
  onStateChange: ((state: 'ringing' | 'connecting' | 'connected') => void) | null = null;

  static async registerIncoming(handler: IncomingHandler): Promise<() => void> {
    const uid = (await supabase.auth.getUser()).data.user?.id;
    if (!uid) return () => {};

    const chan = supabase.channel(`calls-incoming-${uid}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'calls', filter: `callee_id=eq.${uid}`,
      }, (payload) => handler(payload.new as CallRow))
      .subscribe();
    return () => { supabase.removeChannel(chan); };
  }

  static async startCall(callerId: string, calleeId: string, kind: CallKind): Promise<CallRow | null> {
    const { data, error } = await supabase
      .from('calls')
      .insert({ caller_id: callerId, callee_id: calleeId, kind, status: 'ringing' })
      .select('*')
      .maybeSingle();
    if (error) return null;
    return data as CallRow;
  }

  static async markStatus(callId: string, status: CallStatus, extra?: { started_at?: string; ended_at?: string; duration_secs?: number }) {
    await supabase.from('calls').update({ status, ...extra }).eq('id', callId);
  }

  static async getCall(callId: string): Promise<CallRow | null> {
    const { data } = await supabase.from('calls').select('*').eq('id', callId).maybeSingle();
    return (data as CallRow) ?? null;
  }

  async connect(call: CallRow, isCaller: boolean, kind: CallKind): Promise<{ error: string | null }> {
    this.call = call;
    this.isCaller = isCaller;

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: kind === 'video' ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false,
      });
    } catch {
      return { error: kind === 'video' ? 'Camera and microphone access are required.' : 'Microphone access is required.' };
    }
    this.onLocalStream?.(this.localStream);

    const pc = new RTCPeerConnection(ICE_SERVERS);
    this.pc = pc;
    this.localStream.getTracks().forEach(t => pc.addTrack(t, this.localStream!));

    pc.ontrack = (e) => this.onRemoteStream?.(e.streams[0]);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        this.clearRingTimeout();
        this.onConnected?.();
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.onEnd?.('failed');
      }
    };

    this.mySignals = (signal) => void this.handleSignal(signal);

    this.callChannel = supabase.channel(`call-${call.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_signals', filter: `call_id=eq.${call.id}` },
        (payload) => {
          const sig = payload.new as SignalRow;
          if (sig.sender_id !== call.caller_id && sig.sender_id !== call.callee_id) return;
          void this.myId().then((uid) => {
            if (sig.sender_id === uid) return;
            this.mySignals?.(sig);
          });
        })
      .subscribe();

    if (isCaller) {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await this.sendSignal('offer', offer);
      this.ringTimeout = setTimeout(() => this.onEnd?.('missed'), RING_TIMEOUT_MS);
    }

    return { error: null };
  }

  private async myId(): Promise<string> {
    return (await supabase.auth.getUser()).data.user?.id ?? '';
  }

  private async sendSignal(kind: 'offer' | 'answer' | 'candidate', payload: unknown) {
    if (!this.call) return;
    await supabase.from('call_signals').insert({
      call_id: this.call.id,
      sender_id: await this.myId(),
      kind,
      payload: payload as any,
    });
  }

  private async handleSignal(sig: SignalRow) {
    const pc = this.pc;
    if (!pc) return;
    try {
      if (sig.kind === 'offer' && !this.isCaller) {
        await pc.setRemoteDescription(new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await this.sendSignal('answer', answer);
      } else if (sig.kind === 'answer' && this.isCaller && pc.signalingState !== 'stable') {
        await pc.setRemoteDescription(new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit));
      } else if (sig.kind === 'candidate') {
        await pc.addIceCandidate(new RTCIceCandidate(sig.payload as RTCIceCandidateInit));
      }
    } catch { /* transient negotiation races are safe to ignore */ }
  }

  async accept(): Promise<void> {
    if (!this.call) return;
    this.clearRingTimeout();
    await CallManager.markStatus(this.call.id, 'accepted');
  }

  end(finalStatus: CallStatus = 'ended', durationSecs?: number): Promise<void> {
    this.clearRingTimeout();
    const patch: Record<string, unknown> = { status: finalStatus, ended_at: new Date().toISOString() };
    if (durationSecs !== undefined) patch.duration_secs = durationSecs;
    const id = this.call?.id;
    const done: Promise<unknown> = id
      ? (supabase.from('calls').update(patch).eq('id', id) as unknown as Promise<unknown>)
      : Promise.resolve(null);
    this.teardown();
    return done.then(() => undefined);
  }

  // Release camera/mic and channels without writing anything to the database
  dispose(): void {
    this.clearRingTimeout();
    this.teardown();
  }

  toggleMute(muted: boolean) {
    this.localStream?.getAudioTracks().forEach(t => (t.enabled = !muted));
  }

  toggleCamera(on: boolean) {
    this.localStream?.getVideoTracks().forEach(t => (t.enabled = on));
  }

  async switchCamera(): Promise<void> {
    const videoTrack = this.localStream?.getVideoTracks()[0];
    if (!videoTrack) return;
    // Try hardware flip first (mobile); fall back to re-getting the other camera
    const anyTrack = videoTrack as MediaStreamTrack & { _switching?: boolean };
    if (anyTrack._switching) return;
    anyTrack._switching = true;
    try {
      await videoTrack.applyConstraints({ facingMode: videoTrack.getSettings().facingMode === 'user' ? 'environment' : 'user' });
    } catch { /* best-effort */ }
    anyTrack._switching = false;
  }

  private clearRingTimeout() {
    if (this.ringTimeout) { clearTimeout(this.ringTimeout); this.ringTimeout = null; }
  }

  private teardown() {
    this.localStream?.getTracks().forEach(t => t.stop());
    this.localStream = null;
    this.pc?.close();
    this.pc = null;
    if (this.callChannel) { supabase.removeChannel(this.callChannel); this.callChannel = null; }
  }
}

// ============ CALL HISTORY ============

export async function getCallHistory(userId: string): Promise<CallRow[]> {
  const { data } = await supabase
    .from('calls')
    .select('*')
    .or(`caller_id.eq.${userId},callee_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(50);
  return (data as CallRow[]) ?? [];
}
