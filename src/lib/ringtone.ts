// Ring tones via the Web Audio API — no audio files to ship. Works on every
// platform including background tabs (audio continues while the page is open;
// true background ringing needs the future native wrappers).

let ctx: AudioContext | null = null;
let loopTimer: ReturnType<typeof setInterval> | null = null;

function ensureCtx(): AudioContext | null {
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, startOffset: number, dur: number, gain = 0.06) {
  const ac = ctx;
  if (!ac) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  const t0 = ac.currentTime + startOffset;
  // Soft attack/decay so beeps don't click
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.03);
  g.gain.setValueAtTime(gain, t0 + dur - 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export function stopRinging(): void {
  if (loopTimer) { clearInterval(loopTimer); loopTimer = null; }
  if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(0);
}

// Outgoing "Tu... Tu... Tu..." ringback for the caller (Indian ring cadence:
// ~1.6s tone, ~2s silence, repeated)
export function startRingback(): void {
  stopRinging();
  if (!ensureCtx()) return;
  const loop = () => tone(425, 0, 1.6, 0.05);
  loop();
  loopTimer = setInterval(loop, 3600);
}

// Incoming ringtone: classic double-beep melody plus vibration, repeated
export function startRingtone(): void {
  stopRinging();
  if (!ensureCtx()) return;
  const loop = () => {
    tone(880, 0, 0.32);
    tone(660, 0.45, 0.32);
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([280, 180, 280]);
  };
  loop();
  loopTimer = setInterval(loop, 2200);
}
