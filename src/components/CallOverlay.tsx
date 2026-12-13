import { useState } from 'react';
import { Mic, MicOff, Video, VideoOff, PhoneOff, Phone, Volume2, VolumeX, SwitchCamera, Pause, Play } from 'lucide-react';
import Avatar from '@/components/Avatar';
import { useCall } from '@/context/CallContext';

function formatSecs(s: number): string {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export default function CallOverlay() {
  const {
    phase, isVideo, remoteName, remoteAvatar,
    isMuted, isSpeakerOn, isCameraOn, isOnHold, secsElapsed, localStream, remoteStream,
    acceptCall, declineCall, endCall, toggleMute, toggleSpeaker, toggleCamera, toggleHold, switchCamera,
  } = useCall();
  const [remoteVideoEl, setRemoteVideoEl] = useState<HTMLVideoElement | null>(null);
  const [remoteAudioEl, setRemoteAudioEl] = useState<HTMLAudioElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Attach the remote stream to whichever sink is mounted for this call type
  if (remoteVideoEl && remoteStream && remoteVideoEl.srcObject !== remoteStream) {
    remoteVideoEl.srcObject = remoteStream;
    remoteVideoEl.play().catch(() => {});
  }
  if (remoteAudioEl && remoteStream && remoteAudioEl.srcObject !== remoteStream) {
    remoteAudioEl.srcObject = remoteStream;
    remoteAudioEl.play().catch(() => {});
  }

  const call = phase !== 'idle';

  const statusLabels: Record<string, string> = {
    dialing: isVideo ? 'Ringing — video call' : 'Ringing — voice call',
    incoming: isVideo ? 'Incoming video call' : 'Incoming voice call',
    connecting: 'Connecting…',
    connected: isOnHold ? 'On hold' : formatSecs(secsElapsed),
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
      <audio ref={setRemoteAudioEl} autoPlay playsInline className="hidden" />

      {/* Remote video fills the screen for video calls */}
      {isVideo && (
        <video
          ref={setRemoteVideoEl}
          autoPlay
          playsInline
          className="absolute inset-0 w-full h-full object-cover bg-black"
        />
      )}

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
              {isOnHold && phase === 'connected' && (
                <p className="text-xs text-amber-300 mt-2 animate-fade-in">You placed this call on hold</p>
              )}
            </>
          )}
        </div>

        <div className="flex-1" />

        {error && <p className="text-center text-xs text-red-400 px-6 pb-2">{error}</p>}

        {/* Local self-view for video calls (always mounted once we have a stream) */}
        {isVideo && phase !== 'incoming' && (
          <LocalPiP stream={localStream} cameraOn={isCameraOn} />
        )}

        {/* Controls */}
        <div className="px-6 pb-12">
          {phase === 'incoming' ? (
            <div className="flex items-center justify-around">
              <BubbleButton onClick={() => handle(declineCall)} color="red" label="Decline">
                <PhoneOff size={24} />
              </BubbleButton>
              <BubbleButton onClick={() => handle(acceptCall)} color="emerald" label="Accept" pulse>
                <Phone size={24} />
              </BubbleButton>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-3 flex-wrap">
              {phase === 'connected' && (
                <>
                  <BubbleButton onClick={toggleMute} active={isMuted} label={isMuted ? 'Unmute' : 'Mute'} size="sm">
                    {isMuted ? <MicOff size={19} /> : <Mic size={19} />}
                  </BubbleButton>
                  {isVideo && (
                    <BubbleButton onClick={toggleCamera} active={!isCameraOn} label={isCameraOn ? 'Camera off' : 'Camera on'} size="sm">
                      {isCameraOn ? <Video size={19} /> : <VideoOff size={19} />}
                    </BubbleButton>
                  )}
                  {isVideo && (
                    <BubbleButton onClick={() => handle(switchCamera)} label="Switch camera" size="sm">
                      <SwitchCamera size={19} />
                    </BubbleButton>
                  )}
                  <BubbleButton onClick={toggleSpeaker} active={!isSpeakerOn} label="Speaker" size="sm">
                    {isSpeakerOn ? <Volume2 size={19} /> : <VolumeX size={19} />}
                  </BubbleButton>
                  <BubbleButton onClick={toggleHold} active={isOnHold} label={isOnHold ? 'Resume' : 'Hold'} size="sm">
                    {isOnHold ? <Play size={19} /> : <Pause size={19} />}
                  </BubbleButton>
                </>
              )}
              <BubbleButton onClick={() => handle(endCall)} color="red" label="End call">
                <PhoneOff size={24} />
              </BubbleButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function LocalPiP({ stream, cameraOn }: { stream: MediaStream | null; cameraOn: boolean }) {
  const [el, setEl] = useState<HTMLVideoElement | null>(null);
  if (el && stream && el.srcObject !== stream) el.srcObject = stream;
  return (
    <div className="absolute top-14 right-4 w-24 h-36 rounded-2xl overflow-hidden bg-dark-800 border border-white/15 shadow-xl z-20 water-bubble-sm">
      <video
        ref={setEl}
        autoPlay
        playsInline
        muted
        className={`w-full h-full object-cover scale-x-[-1] ${cameraOn ? '' : 'hidden'}`}
      />
      {!cameraOn && (
        <div className="w-full h-full flex items-center justify-center text-dark-400"><VideoOff size={18} /></div>
      )}
    </div>
  );
}

type BubbleColor = 'red' | 'emerald';

function BubbleButton({
  children, onClick, active, label, color, pulse, size = 'md',
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  label: string;
  color?: BubbleColor;
  pulse?: boolean;
  size?: 'sm' | 'md';
}) {
  const sizeCls = size === 'sm'
    ? 'w-14 h-14'
    : 'w-16 h-16';

  let look: string;
  if (color === 'red') {
    look = 'glossy-bubble-red text-white';
  } else if (color === 'emerald') {
    look = 'glossy-bubble-emerald text-white';
  } else if (active) {
    look = 'glossy-bubble-active text-white';
  } else {
    look = 'glossy-bubble-idle text-white';
  }

  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`${sizeCls} ${look} rounded-full flex items-center justify-center
        shadow-lg active:scale-90 transition-all duration-150
        ${pulse ? 'animate-pulse-soft' : ''}`}
    >
      {children}
    </button>
  );
}
