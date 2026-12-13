import { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode } from 'react';
import { CallManager, CallRow, CallKind, CallStatus } from '@/lib/calling';
import { startRingback, startRingtone, stopRinging } from '@/lib/ringtone';
import { useAuth } from '@/context/AuthContext';
import CallOverlay from '@/components/CallOverlay';

export type CallPhase = 'idle' | 'dialing' | 'incoming' | 'connecting' | 'connected' | 'ended';

interface CallContextValue {
  phase: CallPhase;
  kind: CallKind | null;
  remoteName: string;
  remoteAvatar: string | null;
  isVideo: boolean;
  isMuted: boolean;
  isSpeakerOn: boolean;
  isCameraOn: boolean;
  isOnHold: boolean;
  secsElapsed: number;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  startCall: (friendId: string, friendName: string, avatar: string | null, kind: CallKind) => Promise<void>;
  acceptCall: () => Promise<void>;
  declineCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  toggleSpeaker: () => void;
  toggleCamera: () => void;
  toggleHold: () => void;
  switchCamera: () => Promise<void>;
}

const CallContext = createContext<CallContextValue | undefined>(undefined);

interface PeerInfo { id: string; name: string; avatar: string | null }

export function CallProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [kind, setKind] = useState<CallKind | null>(null);
  const [peer, setPeer] = useState<PeerInfo>({ id: '', name: '', avatar: null });
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [isOnHold, setIsOnHold] = useState(false);
  const [secsElapsed, setSecsElapsed] = useState(0);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const managerRef = useRef<CallManager | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef<number>(0);

  const reset = useCallback(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    managerRef.current = null;
    setPhase('idle'); setKind(null); setSecsElapsed(0);
    setIsMuted(false); setIsCameraOn(true); setIsSpeakerOn(true); setIsOnHold(false);
    setLocalStream(null); setRemoteStream(null);
    setPeer({ id: '', name: '', avatar: null });
  }, []);

  const wireManager = useCallback((mgr: CallManager) => {
    mgr.onLocalStream = (stream) => setLocalStream(stream);
    mgr.onRemoteStream = (stream) => setRemoteStream(stream);
    mgr.onConnected = () => {
      stopRinging();
      setPhase('connected');
      if (!timerRef.current) {
        timerRef.current = setInterval(() => setSecsElapsed(s => s + 1), 1000);
      }
    };
    mgr.onEnd = (reason) => {
      stopRinging();
      const call = mgr.call;
      setPhase('ended');
      const duration = timerRef.current ? Math.floor((Date.now() - startedAtRef.current) / 1000) : 0;
      const finalStatus: CallStatus = reason === 'missed' ? 'missed' : reason === 'declined' ? 'declined' : 'ended';
      if (call && finalStatus !== 'declined') {
        void CallManager.markStatus(call.id, finalStatus, duration > 0 ? { ended_at: new Date().toISOString(), duration_secs: duration } : { ended_at: new Date().toISOString() });
      }
      setTimeout(reset, 1200);
    };
  }, [reset]);

  // Listen for incoming calls while signed in. On a call we create the callee's
  // CallManager immediately so Accept/Decline operate on the real WebRTC session.
  useEffect(() => {
    if (!user) return;
    let dispose: (() => void) | undefined;
    let cancelled = false;

    const setupIncoming = async (call: CallRow) => {
      if (managerRef.current) {
        // Busy: decline politely
        await CallManager.markStatus(call.id, 'declined');
        return;
      }
      const { getProfile } = await import('@/lib/api');
      const p = await getProfile(call.caller_id);
      if (cancelled) return;
      setPeer({ id: call.caller_id, name: p?.full_name || p?.username || 'Unknown', avatar: p?.avatar_url ?? null });
      setKind(call.kind);
      setPhase('incoming');
      startRingtone();

      const mgr = new CallManager();
      managerRef.current = mgr;
      wireManager(mgr);
      await mgr.connect(call, false, call.kind);
    };

    (async () => {
      const off = await CallManager.registerIncoming(async (call) => { void setupIncoming(call); });
      if (!cancelled) dispose = off;
      else off();
    })();
    return () => { cancelled = true; dispose?.(); };
  }, [user, wireManager]);

  const startCall = async (friendId: string, friendName: string, avatar: string | null, callKind: CallKind) => {
    if (!user || managerRef.current) return;
    setPeer({ id: friendId, name: friendName, avatar });
    setKind(callKind);
    setPhase('dialing');
    startRingback();

    const call = await CallManager.startCall(user.id, friendId, callKind);
    if (!call) { setPhase('ended'); setTimeout(reset, 1200); return; }

    const mgr = new CallManager();
    managerRef.current = mgr;
    wireManager(mgr);
    startedAtRef.current = Date.now();
    const { error } = await mgr.connect(call, true, callKind);
    if (error) {
      await CallManager.markStatus(call.id, 'ended', { ended_at: new Date().toISOString() });
      setPhase('ended');
      setTimeout(reset, 1500);
    }
  };

  const acceptCall = async () => {
    const mgr = managerRef.current;
    if (!mgr || !mgr.call) return;
    stopRinging();
    setPhase('connecting');
    startedAtRef.current = Date.now();
    await mgr.accept();
    // connect() ran when the call arrived; the callee's WebRTC handshake was
    // gated on accept() — now the answer and queued candidates flow out.
    await mgr.releaseHandshake();
  };

  const declineCall = async () => {
    stopRinging();
    const mgr = managerRef.current;
    if (mgr?.call) {
      await CallManager.markStatus(mgr.call.id, 'declined');
      mgr.dispose();
    }
    reset();
  };

  const endCall = async () => {
    const mgr = managerRef.current;
    if (mgr) await mgr.end('ended', secsElapsed > 0 ? secsElapsed : undefined);
    reset();
  };

  const toggleMute = () => {
    if (isOnHold) return;
    const mgr = managerRef.current;
    setIsMuted(m => {
      mgr?.toggleMute(!m);
      return !m;
    });
  };

  const toggleSpeaker = () => {
    const next = !isSpeakerOn;
    setIsSpeakerOn(next);
    void managerRef.current?.setSpeaker(next);
  };

  const toggleCamera = () => {
    const mgr = managerRef.current;
    setIsCameraOn(c => {
      mgr?.toggleCamera(!c);
      return !c;
    });
  };

  const toggleHold = () => {
    const mgr = managerRef.current;
    if (!mgr) return;
    const next = !isOnHold;
    setIsOnHold(next);
    mgr.setHold(next);
    if (next) {
      mgr.toggleMute(true);
      setIsMuted(true);
      if (kind === 'video') { mgr.toggleCamera(false); setIsCameraOn(false); }
    } else {
      mgr.toggleMute(false);
      setIsMuted(false);
      if (kind === 'video') { mgr.toggleCamera(true); setIsCameraOn(true); }
    }
  };

  const switchCamera = async () => { await managerRef.current?.switchCamera(); };

  return (
    <CallContext.Provider value={{
      phase, kind, remoteName: peer.name, remoteAvatar: peer.avatar,
      isVideo: kind === 'video', isMuted, isSpeakerOn, isCameraOn, isOnHold, secsElapsed, localStream, remoteStream,
      startCall, acceptCall, declineCall, endCall, toggleMute, toggleSpeaker, toggleCamera, toggleHold, switchCamera,
    }}>
      {children}
      {phase !== 'idle' && <CallOverlay />}
    </CallContext.Provider>
  );
}

export function useCall() {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error('useCall must be used within CallProvider');
  return ctx;
}
