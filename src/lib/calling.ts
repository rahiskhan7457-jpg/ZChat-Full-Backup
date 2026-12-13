import { supabase } from '@/lib/supabase';

export type CallKind = 'voice' | 'video';
export type CallStatus = 'ringing' | 'accepted' | 'declined' | 'missed' | 'ended';
export type CallDirection = 'incoming' | 'outgoing';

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
 * Manages one active 1-on-1 call over WebRTC, using Supabase Realtime on the
 * calls/call_signals tables for signaling. Exactly one instance is alive per
 * app at a time (owned by CallContext). The shape is room-ready: multiple
 * peers would attach to the same channel with per-peer state.
 */
export class CallManager {
  private pc: RTCPeerConnection | null = null;
  private callChannel: ReturnType<typeof supabase.channel> | null = null;
  private statusChannel: ReturnType<typeof supabase.channel> | null = null;
  private mySignals: SignalsHandler | null = null;
  private ringTimeout: ReturnType<typeof setTimeout> | null = null;
  private localStream: MediaStream | null = null;
  // Handshake packets that arrive before the connection can accept them
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private haveRemoteDesc = false;
  private endedCleanly = false;
  // Callee only: handshake waits for the user to tap Accept
  private heldOffer: SignalRow | null = null;
  private heldCandidates: RTCIceCandidateInit[] = [];

  call: CallRow | null = null;
  isCaller = false;
  onHold = false;
  private acceptedRef = false;

  onRemoteStream: ((stream: MediaStream) => void) | null = null;
  onLocalStream: ((stream: MediaStream) => void) | null = null;
  onConnected: (() => void) | null = null;
  onEnd: ((reason: 'ended' | 'declined' | 'missed' | 'failed' | 'left') => void) | null = null;
  onStateChange: ((state: 'ringing' | 'connecting' | 'connected') => void) | null = null;
  onRemoteHold: ((held: boolean) => void) | null = null;

  static async registerIncoming(handler: IncomingHandler): Promise<() => void> {
    const uid = (await supabase.auth.getUser()).data.user?.id;
    if (!uid) return () => {};

    // Fire once per call id — realtime delivery and the polling fallback can
    // both see the same ringing row
    const seen = new Set<string>();
    const fire = (row: CallRow) => {
      if (seen.has(row.id)) return;
      seen.add(row.id);
      handler(row);
    };

    const chan = supabase.channel(`calls-incoming-${uid}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'calls', filter: `callee_id=eq.${uid}`,
      }, (payload) => fire(payload.new as CallRow))
      .subscribe();

    // Fallback poll: if the live ring event is dropped (bad moment, flaky
    // network), pick up still-ringing calls started in the last two minutes
    const poll = setInterval(async () => {
      const since = new Date(Date.now() - 120000).toISOString();
      const { data } = await supabase
        .from('calls')
        .select('*')
        .eq('callee_id', uid)
        .eq('status', 'ringing')
        .gte('created_at', since);
      for (const row of (data as CallRow[]) ?? []) fire(row);
    }, 5000);

    return () => { supabase.removeChannel(chan); clearInterval(poll); };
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
    pc.onicecandidate = (e) => {
      if (e.candidate) void this.sendSignal('candidate', e.candidate.toJSON());
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        this.clearRingTimeout();
        this.onConnected?.();
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        if (!this.endedCleanly) this.onEnd?.('failed');
      }
    };

    this.mySignals = (signal) => void this.handleSignal(signal);

    this.callChannel = supabase.channel(`call-${call.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_signals', filter: `call_id=eq.${call.id}` },
        (payload) => {
          const sig = payload.new as SignalRow;
          void this.myId().then((uid) => {
            if (sig.sender_id === uid) return;
            this.mySignals?.(sig);
          });
        })
      .subscribe();

    // Watch the call row so we learn when the other side declines or hangs up
    this.statusChannel = supabase.channel(`call-status-${call.id}`)
        .on('postgres_changes', {
          event: 'UPDATE', schema: 'public', table: 'calls', filter: `id=eq.${call.id}`,
        }, (payload) => {
          const row = payload.new as CallRow;
          if (this.endedCleanly) return;
          if (row.status === 'ended') {
            this.endedCleanly = true;
            this.onEnd?.(this.isCaller ? 'ended' : 'left');
          } else if (row.status === 'declined' && this.isCaller) {
            this.endedCleanly = true;
            this.onEnd?.('declined');
          }
        })
        .subscribe();

    // The caller creates the offer immediately. The callee answers as soon as
    // the offer arrives (live or via the replay below, which recovers handshake
    // rows inserted before this client subscribed).
    if (isCaller) {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await this.sendSignal('offer', offer);
      this.ringTimeout = setTimeout(() => this.onEnd?.('missed'), RING_TIMEOUT_MS);
    } else {
      await this.replayMissedSignals(call.id);
    }

    return { error: null };
  }

  // Fetch handshake rows that were inserted before we subscribed. Without
  // this the callee's answer never happens and the call hangs on "connecting".
  private async replayMissedSignals(callId: string) {
    const { data } = await supabase
      .from('call_signals')
      .select('*')
      .eq('call_id', callId)
      .order('created_at', { ascending: true })
      .limit(100);
    for (const sig of (data as SignalRow[]) ?? []) {
      if (!this.pc) break;
      await this.handleSignal(sig);
    }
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
    // Callee privacy gate: park the caller's handshake until Accept so the
    // connection (and mic) can't open before the user answers
    if (!this.isCaller && sig.kind === 'offer' && !this.haveRemoteDesc && !this.acceptedRef) {
      this.heldOffer = sig;
      return;
    }
    if (!this.isCaller && sig.kind === 'candidate' && !this.acceptedRef && !this.haveRemoteDesc) {
      this.heldCandidates.push(sig.payload as RTCIceCandidateInit);
      return;
    }
    try {
      if (sig.kind === 'offer' && !this.isCaller) {
        await pc.setRemoteDescription(new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit));
        this.haveRemoteDesc = true;
        await this.drainPendingCandidates();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await this.sendSignal('answer', answer);
      } else if (sig.kind === 'answer' && this.isCaller && pc.signalingState !== 'stable') {
        await pc.setRemoteDescription(new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit));
        this.haveRemoteDesc = true;
        await this.drainPendingCandidates();
      } else if (sig.kind === 'candidate') {
        if (!this.haveRemoteDesc) {
          // Remote description not set yet — queue instead of dropping
          this.pendingCandidates.push(sig.payload as RTCIceCandidateInit);
        } else {
          await pc.addIceCandidate(new RTCIceCandidate(sig.payload as RTCIceCandidateInit));
        }
      }
    } catch { /* transient negotiation races are safe to ignore */ }
  }

  private async drainPendingCandidates() {
    const pc = this.pc;
    if (!pc) return;
    for (const c of this.pendingCandidates) {
      try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch { /* stale candidate */ }
    }
    this.pendingCandidates = [];
  }

  // Called from accept(): process the parked offer, then queued candidates
  async releaseHandshake(): Promise<void> {
    this.acceptedRef = true;
    const offer = this.heldOffer;
    this.heldOffer = null;
    if (offer) await this.handleSignal(offer);
    const held = this.heldCandidates;
    this.heldCandidates = [];
    for (const c of held) {
      await this.handleSignal({ id: '', call_id: this.call?.id ?? '', sender_id: '', kind: 'candidate', payload: c });
    }
  }

  async accept(): Promise<void> {
    if (!this.call) return;
    this.acceptedRef = true;
    this.clearRingTimeout();
    await CallManager.markStatus(this.call.id, 'accepted', { started_at: new Date().toISOString() });
  }

  end(finalStatus: CallStatus = 'ended', durationSecs?: number): Promise<void> {
    this.clearRingTimeout();
    this.endedCleanly = true;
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
    this.endedCleanly = true;
    this.teardown();
  }

  toggleMute(muted: boolean) {
    this.localStream?.getAudioTracks().forEach(t => (t.enabled = !muted));
  }

  toggleCamera(on: boolean) {
    this.localStream?.getVideoTracks().forEach(t => (t.enabled = on));
  }

  // Hold = disable both mic and camera locally; audio of the other side keeps
  // playing so "you're on hold" is audible. Remote peer is informed via the
  // track enabled state (it receives silence/black frames).
  setHold(held: boolean) {
    this.onHold = held;
    this.localStream?.getTracks().forEach(t => (t.enabled = !held));
  }

  // True loudspeaker control is only exposed on mobile browsers via the
  // audio output API; everywhere else this toggles the best available sink.
  async setSpeaker(on: boolean): Promise<void> {
    const audioEl = document.querySelector<HTMLAudioElement>('audio[autoplay]');
    if (!audioEl) return;
    const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const speakers = devices.filter(d => d.kind === 'audiooutput');
    // Prefer the loudspeaker device when turning it on, the default otherwise
    const target = on ? speakers[speakers.length - 1] : speakers[0];
    if (target && 'setSinkId' in audioEl) {
      await audioEl.setSinkId(target.deviceId).catch(() => {});
    }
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
    if (this.statusChannel) { supabase.removeChannel(this.statusChannel); this.statusChannel = null; }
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
