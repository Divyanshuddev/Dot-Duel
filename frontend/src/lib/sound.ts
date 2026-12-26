let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    audioCtx = new AudioCtor();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  frequency: number,
  durationSec: number,
  type: OscillatorType = "sine",
  gainPeak = 0.08,
  delaySec = 0,
  endFrequency?: number,
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);
  if (endFrequency !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFrequency), now + durationSec);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playSoundEffect(
  kind: "line" | "capture" | "double" | "undo" | "win" | "draw" | "error" | "tick",
  enabled: boolean,
  player: 1 | 2 = 1,
): void {
  if (!enabled) return;
  try {
    switch (kind) {
      case "line":
        playTone(player === 1 ? 420 : 350, 0.075, "triangle", 0.065, 0, player === 1 ? 520 : 410);
        break;
      case "capture":
        playTone(player === 1 ? 523.25 : 493.88, 0.14, "sine", 0.09, 0);
        playTone(player === 1 ? 659.25 : 622.25, 0.18, "triangle", 0.075, 0.065);
        break;
      case "double":
        playTone(523.25, 0.14, "sine", 0.09, 0);
        playTone(659.25, 0.16, "triangle", 0.08, 0.05);
        playTone(783.99, 0.22, "sine", 0.09, 0.1);
        break;
      case "undo":
        playTone(360, 0.11, "sine", 0.05, 0, 220);
        break;
      case "win":
        playTone(523.25, 0.16, "triangle", 0.09, 0);
        playTone(659.25, 0.16, "triangle", 0.09, 0.09);
        playTone(783.99, 0.18, "triangle", 0.09, 0.18);
        playTone(1046.5, 0.36, "sine", 0.1, 0.28);
        break;
      case "draw":
        playTone(392, 0.22, "sine", 0.075, 0);
        playTone(440, 0.28, "triangle", 0.065, 0.12);
        break;
      case "error":
        playTone(165, 0.12, "sawtooth", 0.04, 0, 120);
        break;
      case "tick":
        playTone(880, 0.045, "sine", 0.035, 0);
        break;
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}

export function triggerHaptic(
  kind: "line" | "capture" | "double" | "win" | "error",
  enabled: boolean,
): void {
  if (!enabled || typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return;
  }
  try {
    switch (kind) {
      case "line":
        navigator.vibrate(10);
        break;
      case "capture":
        navigator.vibrate([18, 22, 18]);
        break;
      case "double":
        navigator.vibrate([22, 20, 28, 20, 34]);
        break;
      case "win":
        navigator.vibrate([30, 40, 30, 40, 70]);
        break;
      case "error":
        navigator.vibrate([35, 25, 35]);
        break;
    }
  } catch {
    // Ignore haptic errors
  }
}
