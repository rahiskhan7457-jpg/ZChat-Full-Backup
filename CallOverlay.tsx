import { useEffect, useState } from 'react';
import { Mic, MicOff, Video, VideoOff, PhoneOff, Phone, Volume2, VolumeX, SwitchCamera, Eye, EyeOff } from 'lucide-react';
import Avatar from '@/components/Avatar';
import { useCall } from '@/context/CallContext';

function formatSecs(s: number): string {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export default function CallOverlay({
  localVideoRef, remoteVideoRef, remoteAudioRef,
}: {
  localVideoRef: React.RefObject<HTMLVideoElement | null>;
  remoteVideoRef: React.RefObject<HTMLVideoElement | null>;
  remoteAudioRef: React.RefObject<HTMLAudioElement | null>;
}) {
  const {
    phase, isVideo, remoteName, remoteAvatar,
    isMuted, isSpeakerOn, isCameraOn, secsElapsed,
    acceptCall, declineCall, endCall, toggleMute, toggleSpeaker, toggleCamera, switchCamera,
  } = useCall();
  const [error, setError] = useState<string | null>(null);

  const call = phase !== 'idle';

  const statusLabels: Record<string, string> = {
    dialing: isVideo ? 'Ringing — video call' : 'Ringing — voice call',
    incoming: isVideo ? 'Incoming video call' : 'Incoming voice call',
    connecting: 'Connecting…',
    connected: formatSecs(secsElapsed),
    ended: 'Call ended',
    idle: '',
  };
  const statusLabel = statusLabels[phase] ?? '';

  const handle = async (fn: () => Promise<void>) => {
    try { await fn(); } catch { setError('Something went wrong with the call.'); }
  };

  if (!call) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-gradient-to-b from-dark-950 via-dark-900 to-dark-950 flex flex-col animate-fade-in">
      {/* Hidden audio sink for voice calls */}
      <audio ref={remoteAudioRef as React.RefObject<HTMLAudioElement>} autoPlay playsInline className="hidden" />

      {/* Remote video fills the screen for video calls */}
      {isVideo && (
        <video
          ref={remoteVideoRef as React.RefObject<HTMLVideoElement>}
          autoPlay
          playsInline
          className="absolute inset-0 w-full h-full object-cover bg-black"
        />
      )}

      {/* Dimming layer over video */}
      {isVideo && <div className="absolute inset-0 bg-black/30" />}

      <div className="relative z-10 flex flex-col flex-1">
        <div className="flex flex-col items-center pt-14 px-6 text-center">
          <p className={`text-xs font-semibold uppercase tracking-wider ${phase === 'connected' ? 'text-emerald-400' : 'text-brand-300'}`}>
            {statusLabel}
          </p>
          {isVideo ? (
            <h2 className="text-2xl font-bold text-white mt-3 drop-shadow-lg">{remoteName}</h2>
          ) : (
            <>
              <div className="mt-8 animate-scale-in">
                <div className="relative">
                  <div className="absolute -inset-3 rounded-full bg-gradient-to-tr from-brand-600/40 via-accent-500/30 to-transparent blur-lg animate-glow" />
                  <div className="relative">
                    <Avatar id="call-peer" name={remoteName} src={remoteAvatar} size="2xl" />
                  </div>
                </div>
              </div>
              <h2 className="text-3xl font-bold text-white mt-6">{remoteName}</h2>
            </>
          )}
        </div>

        <div className="flex-1" />

        {/* Error line */}
        {error && <p className="text-center text-xs text-red-400 px-6 pb-2">{error}</p>}

        {/* Local PiP for video calls */}
        {isVideo && phase !== 'incoming' && (
          <div className="absolute top-14 right-4 w-24 h-36 rounded-xl overflow-hidden bg-dark-800 border border-dark-700 shadow-xl z-20">
            <video
              ref={localVideoRef as React.RefObject<HTMLVideoElement>}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${isCameraOn ? '' : 'hidden'}`}
            />
            {!isCameraOn && (
              <div className="w-full h-full flex items-center justify-center text-dark-400"><VideoOff size={18} /></div>
            )}
          </div>
        )}

        {/* Controls */}
        <div className="px-6 pb-12">
          {phase === 'incoming' ? (
            <div className="flex items-center justify-around">
              <button
                onClick={() => handle(declineCall)}
                className="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center text-white shadow-lg shadow-red-500/30 active:scale-90 transition-transform"
                title="Decline"
              >
                <PhoneOff size={24} />
              </button>
              <button
                onClick={() => handle(acceptCall)}
                className="w-16 h-16 rounded-full bg-emerald-500 flex items-center justify-center text-white shadow-lg shadow-emerald-500/30 active:scale-90 transition-transform animate-pulse-soft"
                title="Accept"
              >
                <Phone size={24} />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-4 flex-wrap">
              {phase === 'connected' && (
                <>
                  <CtrlBtn active={isMuted} onClick={toggleMute} label={isMuted ? 'Unmute' : 'Mute'}>
                    {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
                  </CtrlBtn>
                  {isVideo && (
                    <CtrlBtn active={!isCameraOn} onClick={toggleCamera} label={isCameraOn ? 'Camera off' : 'Camera on'}>
                      {isCameraOn ? <Video size={20} /> : <VideoOff size={20} />}
                    </CtrlBtn>
                  )}
                  {isVideo && (
                    <CtrlBtn onClick={() => handle(switchCamera)} label="Switch camera">
                      <SwitchCamera size={20} />
                    </CtrlBtn>
                  )}
                  <CtrlBtn active={!isSpeakerOn} onClick={toggleSpeaker} label="Speaker">
                    {isSpeakerOn ? <Volume2 size={20} /> : <VolumeX size={20} />}
                  </CtrlBtn>
                </>
              )}
              <button
                onClick={() => handle(endCall)}
                className="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center text-white shadow-lg shadow-red-500/30 active:scale-90 transition-transform"
                title="End call"
              >
                <PhoneOff size={24} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CtrlBtn({ children, onClick, active, label }: { children: React.ReactNode; onClick: () => void; active?: boolean; label: string }) {
  return (
    <button
      onClick={onClick}
      title={label}
      className={`w-14 h-14 rounded-full flex items-center justify-center transition-all active:scale-90 ${
        active ? 'bg-white text-dark-900' : 'bg-dark-800/80 text-white border border-dark-700'
      }`}
    >
      {children}
    </button>
  );
}
