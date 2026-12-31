let activeCtx: AudioContext | null = null;
let activeInterval: number | null = null;

function createContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    return new AudioCtx();
  } catch {
    return null;
  }
}

function playToneBurst(ctx: AudioContext, freqs: number[], durationMs: number, volume: number) {
  const now = ctx.currentTime;
  const end = now + durationMs / 1000;
  for (const freq of freqs) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.03);
    gain.gain.setValueAtTime(volume, Math.max(now + 0.05, end - 0.05));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(end + 0.02);
  }
}

export function startRingtone(kind: 'incoming' | 'outgoing' = 'incoming'): void {
  stopRingtone();
  const ctx = createContext();
  if (!ctx) return;
  activeCtx = ctx;

  const playCycle = () => {
    if (!activeCtx) return;
    if (activeCtx.state === 'suspended') {
      void activeCtx.resume().catch(() => {});
    }
    if (kind === 'incoming') {
      // Gentle two-note incoming ring chime
      playToneBurst(activeCtx, [523.25, 659.25], 650, 0.08);
      window.setTimeout(() => {
        if (activeCtx) playToneBurst(activeCtx, [587.33, 783.99], 650, 0.07);
      }, 720);
    } else {
      // Subtle US-style outgoing ringback tone
      playToneBurst(activeCtx, [440, 480], 1100, 0.035);
    }
  };

  playCycle();
  activeInterval = window.setInterval(playCycle, kind === 'incoming' ? 2800 : 3800);
}

export function stopRingtone(): void {
  if (activeInterval !== null) {
    window.clearInterval(activeInterval);
    activeInterval = null;
  }
  if (activeCtx) {
    const ctx = activeCtx;
    activeCtx = null;
    void ctx.close().catch(() => {});
  }
}
