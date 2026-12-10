import { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode } from 'react';
import { CallManager, CallRow, CallKind, CallStatus } from '@/lib/calling';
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
  secsElapsed: number;
  startCall: (friendId: string, friendName: string, avatar: string | null, kind: CallKind) => Promise<void>;
  acceptCall: () => Promise<void>;
  declineCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  toggleSpeaker: () => void;
  toggleCamera: () => void;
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
  const [secsElapsed, setSecsElapsed] = useState(0);

  const managerRef = useRef<CallManager | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const reset = useCallback(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    managerRef.current = null;
    setPhase('idle'); setKind(null); setSecsElapsed(0);
    setIsMuted(false); setIsCameraOn(true); setIsSpeakerOn(true);
    setPeer({ id: '', name: '', avatar: null });
  }, []);

  // Attach streams to whichever elements are mounted
  const attachStreams = useCallback(() => {
    const mgr = managerRef.current;
    if (!mgr) return;
    mgr.onRemoteStream = (stream) => {
      const el = kind === 'video' ? remoteVideoRef.current : remoteAudioRef.current;
      if (el) { el.srcObject = stream; el.play().catch(() => {}); }
    };
  }, [kind]);

  // Listen for incoming calls while signed in
  useEffect(() => {
    if (!user) return;
    let dispose: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      const off = await CallManager.registerIncoming(async (call) => {
        if (managerRef.current) {
          // Busy: auto-decline
          await CallManager.markStatus(call.id, 'declined');
          return;
        }
        const { getProfile } = await import('@/lib/api');
        const p = await getProfile(call.caller_id);
        if (cancelled) return;
        setPeer({ id: call.caller_id, name: p?.full_name || p?.username || 'Unknown', avatar: p?.avatar_url ?? null });
        setKind(call.kind);
        setPhase('incoming');
      });
      if (!cancelled) dispose = off;
      else off();
    })();
    return () => { cancelled = true; dispose?.(); };
  }, [user]);

  const wireManager = useCallback((mgr: CallManager) => {
    mgr.onLocalStream = () => {};
    mgr.onRemoteStream = (stream) => {
      const video = kind === 'video' ? remoteVideoRef.current : null;
      const audio = remoteAudioRef.current;
      if (video) { video.srcObject = stream; video.play().catch(() => {}); }
      else if (audio) { audio.srcObject = stream; audio.play().catch(() => {}); }
    };
    mgr.onConnected = () => {
      setPhase('connected');
      if (!timerRef.current) {
        timerRef.current = setInterval(() => setSecsElapsed(s => s + 1), 1000);
      }
    };
    mgr.onEnd = (reason) => {
      const call = mgr.call;
      setPhase('ended');
      const duration = timerRef.current ? Math.floor((Date.now() - startedAtRef.current) / 1000) : 0;
      const finalStatus: CallStatus = reason === 'missed' ? 'missed' : reason === 'declined' ? 'declined' : 'ended';
      if (call) void CallManager.markStatus(call.id, finalStatus, duration > 0 ? { ended_at: new Date().toISOString(), duration_secs: duration } : { ended_at: new Date().toISOString() });
      setTimeout(reset, 1200);
    };
  }, [kind, reset]);

  const startedAtRef = useRef<number>(0);

  const startCall = async (friendId: string, friendName: string, avatar: string | null, callKind: CallKind) => {
    if (!user || managerRef.current) return;
    setPeer({ id: friendId, name: friendName, avatar });
    setKind(callKind);
    setPhase('dialing');

    const call = await CallManager.startCall(user.id, friendId, callKind);
    if (!call) { setPhase('ended'); setTimeout(reset, 1200); return; }

    const mgr = new CallManager();
    managerRef.current = mgr;
    wireManager(mgr);
    attachStreams();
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
    if (!mgr || !kind) return;
    setPhase('connecting');
    startedAtRef.current = Date.now();
    await mgr.accept();
    await mgr.connect(mgr.call!, false, kind);
  };

  const declineCall = async () => {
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
    const mgr = managerRef.current;
    setIsMuted(m => {
      mgr?.toggleMute(!m);
      return !m;
    });
  };

  const toggleSpeaker = () => setIsSpeakerOn(s => !s);

  const toggleCamera = () => {
    const mgr = managerRef.current;
    setIsCameraOn(c => {
      mgr?.toggleCamera(!c);
      return !c;
    });
  };

  const switchCamera = async () => { await managerRef.current?.switchCamera(); };

  return (
    <CallContext.Provider value={{
      phase, kind, remoteName: peer.name, remoteAvatar: peer.avatar,
      isVideo: kind === 'video', isMuted, isSpeakerOn, isCameraOn, secsElapsed,
      startCall, acceptCall, declineCall, endCall, toggleMute, toggleSpeaker, toggleCamera, switchCamera,
    }}>
      {children}
      {phase !== 'idle' && (
        <CallOverlay
          localVideoRef={localVideoRef}
          remoteVideoRef={remoteVideoRef}
          remoteAudioRef={remoteAudioRef}
        />
      )}
    </CallContext.Provider>
  );
}

export function useCall() {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error('useCall must be used within CallProvider');
  return ctx;
}
