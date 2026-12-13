import { useEffect, useRef, useState, useCallback } from 'react';
import { X, Camera, AlertCircle, Loader2, Image as ImageIcon } from 'lucide-react';
import jsQR from 'jsqr';
import Avatar from '@/components/Avatar';
import { useNav } from '@/context/NavContext';
import { useAuth } from '@/context/AuthContext';
import { startDirectChat, searchUsers } from '@/lib/api';
import type { Profile } from '@/types';

interface QrScannerProps {
  onClose: () => void;
}

// jsQR expects a Uint8ClampedArray; frame data comes straight from the canvas
type QrFrameData = Parameters<typeof jsQR>[0];

/**
 * Live camera QR scanner. Scans ZChat user QR codes (payload: <origin>?add=<username>)
 * and plain usernames. On a hit, shows the real profile with a Chat button.
 */
export default function QrScanner({ onClose }: QrScannerProps) {
  const { navigate } = useNav();
  const { user } = useAuth();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const stoppedRef = useRef(false);
  const [state, setState] = useState<'starting' | 'scanning' | 'denied' | 'unsupported' | 'error'>('starting');
  const [notFound, setNotFound] = useState<string | null>(null);
  const [found, setFound] = useState<Profile | null>(null);
  const [startingChat, setStartingChat] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [decodingImage, setDecodingImage] = useState(false);

  const stopCamera = useCallback(() => {
    stoppedRef.current = true;
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
  }, []);

  const handleDecoded = useCallback(async (raw: string) => {
    if (!user) { setState('error'); return; }
    stopCamera();
    // Accept full profile links (<origin>?add=<username>) or bare usernames
    let username = raw.trim();
    try {
      if (raw.includes('add=')) {
        const url = new URL(raw, window.location.origin);
        username = url.searchParams.get('add') ?? '';
      }
    } catch { /* treat as plain username */ }
    username = username.replace(/^@/, '').trim();
    if (!username) {
      setState('error');
      return;
    }

    const results = await searchUsers(username, user.id);
    const match = results.find(r => r.username.toLowerCase() === username.toLowerCase());
    if (!match) {
      setNotFound(username);
      return;
    }
    setFound(match);
  }, [stopCamera, user]);

  // The rest of the component
  const decodeLoop = useCallback(() => {
    const tick = async () => {
      if (stoppedRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        const w = video.videoWidth, h = video.videoHeight;
        if (w && h) {
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, w, h);
            const img = ctx.getImageData(0, 0, w, h);
            const code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
            if (code?.data) {
              stoppedRef.current = true;
              await handleDecoded(code.data);
              return;
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [handleDecoded]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) { setState('unsupported'); return; }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        setState('scanning');
        stoppedRef.current = false;
        decodeLoop();
      } catch (e) {
        if ((e as DOMException)?.name === 'NotAllowedError') setState('denied');
        else if ((e as DOMException)?.name === 'NotFoundError') setState('unsupported');
        else setState('error');
      }
    })();
    return () => { cancelled = true; stopCamera(); };
  }, [decodeLoop, stopCamera]);

  const handleChat = async () => {
    if (!found) return;
    setStartingChat(true);
    setStartError(null);
    const { error } = await startDirectChat(found.id);
    setStartingChat(false);
    if (error) { setStartError(error); return; }
    onClose();
    navigate({ name: 'chat', friendId: found.id });
  };

  // Decode a QR from a gallery photo: same jsQR path as the live camera,
  // just drawing an <img> instead of a video frame
  const handleImagePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    setDecodingImage(true);
    setNotFound(null);
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('canvas');
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(data.data, data.width, data.height, { inversionAttempts: 'attemptBoth' });
      if (code?.data) {
        stopCamera();
        await handleDecoded(code.data);
      } else {
        setNotFound('QR code');
        setDecodingImage(false);
      }
    } catch {
      setNotFound('QR code');
      setDecodingImage(false);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const handleRescan = () => {
    setNotFound(null);
    setFound(null);
    setState('starting');
    // Restart camera
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' }, audio: false,
        });
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) { video.srcObject = stream; await video.play().catch(() => {}); }
        setState('scanning');
        stoppedRef.current = false;
        decodeLoop();
      } catch { setState('error'); }
    })();
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black flex flex-col">
      <canvas ref={canvasRef} className="hidden" />
      <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" />

      {/* Dark glass top bar */}
      <div className="relative z-10 flex items-center justify-between px-4 py-3 bg-black/60 backdrop-blur-xl safe-top">
        <div className="flex items-center gap-2 text-white">
          <Camera size={18} />
          <span className="text-sm font-semibold">Scan ZChat QR</span>
        </div>
        <button onClick={() => { stopCamera(); onClose(); }} className="w-9 h-9 rounded-full glass-bubble flex items-center justify-center text-white active:scale-90 transition-transform" aria-label="Close scanner">
          <X size={20} />
        </button>
      </div>

      {/* Scan frame */}
      {state === 'scanning' && !found && !notFound && (
        <div className="relative z-10 flex-1 flex items-center justify-center">
          <div className="relative w-64 h-64">
            <div className="absolute inset-0 rounded-3xl border-2 border-white/70 shadow-[0_0_40px_rgba(59,108,255,0.35)]" />
            <div className="absolute inset-x-6 top-0 h-0.5 bg-gradient-to-r from-transparent via-brand-400 to-transparent animate-scanline" />
          </div>
        </div>
      )}

      {/* Status overlays */}
      {state !== 'scanning' && !found && !notFound && (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center gap-3 px-8 text-center">
          {state === 'starting' && <Loader2 size={30} className="text-brand-400 animate-spin" />}
          {decodingImage && <Loader2 size={30} className="text-brand-400 animate-spin" />}
          {state === 'denied' && (
            <>
              <AlertCircle size={30} className="text-amber-400" />
              <p className="text-white text-sm">Camera access was blocked. Allow camera permission in your browser settings and try again.</p>
            </>
          )}
          {state === 'unsupported' && (
            <>
              <Camera size={30} className="text-dark-300" />
              <p className="text-white text-sm">This device or browser doesn't support camera scanning.</p>
            </>
          )}
          {state === 'error' && (
            <>
              <AlertCircle size={30} className="text-red-400" />
              <p className="text-white text-sm">That code wasn't a valid ZChat QR code.</p>
            </>
          )}
        </div>
      )}

      {notFound && (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center gap-3 px-8 text-center">
          <AlertCircle size={30} className="text-amber-400" />
          <p className="text-white text-sm">No ZChat user found in <span className="font-bold">{notFound}</span>.</p>
          <div className="flex items-center gap-3 mt-2">
            <button onClick={handleRescan} className="glass-bubble-emerald text-white text-sm font-semibold px-5 py-2.5 rounded-xl active:scale-95 transition-transform">Scan Again</button>
            <button onClick={() => galleryInputRef.current?.click()} className="glass-bubble text-white text-sm font-semibold px-5 py-2.5 rounded-xl active:scale-95 transition-transform flex items-center gap-2">
              <ImageIcon size={15} /> From Photos
            </button>
          </div>
        </div>
      )}

      {/* Matched profile card */}
      {found && (
        <div className="relative z-10 mt-auto mb-8 mx-4 bg-dark-900/95 backdrop-blur-xl border border-dark-700 rounded-3xl p-5 animate-slide-up">
          <div className="flex items-center gap-4">
            <Avatar id={found.id} name={found.username} src={found.avatar_url} size="lg" showStatus online={found.status === 'online'} />
            <div className="flex-1 min-w-0">
              <h3 className="font-bold text-white truncate">{found.full_name || found.username}</h3>
              <p className="text-xs text-dark-400 truncate">@{found.username}</p>
              {found.bio && <p className="text-xs text-dark-300 mt-1 line-clamp-2">{found.bio}</p>}
            </div>
          </div>
          {startError && <p className="text-xs text-red-400 mt-3">{startError}</p>}
          <div className="flex gap-2 mt-4">
            <button onClick={handleRescan} className="flex-1 bg-dark-800 border border-dark-700 text-dark-200 text-sm font-semibold py-2.5 rounded-xl active:scale-95 transition-transform">Scan Another</button>
            <button onClick={handleChat} disabled={startingChat} className="flex-1 glossy-bubble-emerald text-white text-sm font-semibold py-2.5 rounded-xl active:scale-95 transition-transform flex items-center justify-center gap-2 disabled:opacity-60">
              {startingChat ? <Loader2 size={15} className="animate-spin" /> : <MessageCircleIcon />} Chat
            </button>
          </div>
        </div>
      )}

      {state === 'scanning' && !found && (
        <>
          <p className="relative z-10 text-center text-xs text-white/70 pb-4 px-6">Point the camera at a friend's ZChat QR code</p>
          <button onClick={() => galleryInputRef.current?.click()} className="relative z-10 mb-8 mx-auto flex items-center gap-2 glass-bubble text-white text-sm font-semibold px-5 py-2.5 rounded-xl active:scale-95 transition-transform">
            <ImageIcon size={15} /> Scan from Photos
          </button>
        </>
      )}

      {/* Gallery image picker for scanning a saved QR screenshot */}
      <input ref={galleryInputRef} type="file" accept="image/*" hidden onChange={handleImagePicked} />
    </div>
  );
}

function MessageCircleIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  );
}
