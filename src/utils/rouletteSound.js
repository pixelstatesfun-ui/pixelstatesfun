/*
 * Lightweight Web Audio API synthesized sound effects for Roulette.
 * Chip clinks, wheel ball ticks, pocket drop, win chord, and soft loss tone.
 */

let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone({
  freq = 440,
  endFreq = null,
  duration = 0.08,
  type = 'triangle',
  volume = 0.06,
  delay = 0,
}) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  } catch {
    // Ignore blocked audio context
  }
}

export function playChipPlace(muted = false) {
  if (muted) return;
  playTone({ freq: 1180, endFreq: 760, duration: 0.045, type: 'triangle', volume: 0.055 });
  playTone({ freq: 1620, endFreq: 1320, duration: 0.035, type: 'sine', volume: 0.03, delay: 0.015 });
}

export function playWheelTick(muted = false, pitchOffset = 0) {
  if (muted) return;
  const base = Math.max(320, Math.min(1400, 740 + pitchOffset));
  playTone({ freq: base, endFreq: base * 0.65, duration: 0.028, type: 'triangle', volume: 0.035 });
}

export function playBallDrop(muted = false) {
  if (muted) return;
  playTone({ freq: 420, endFreq: 190, duration: 0.09, type: 'sine', volume: 0.065 });
  playTone({ freq: 310, endFreq: 165, duration: 0.06, type: 'triangle', volume: 0.04, delay: 0.085 });
}

export function playRouletteWin(muted = false, bigWin = false) {
  if (muted) return;
  playTone({ freq: 523.25, duration: 0.14, type: 'triangle', volume: 0.06, delay: 0 });
  playTone({ freq: 659.25, duration: 0.16, type: 'triangle', volume: 0.06, delay: 0.07 });
  playTone({ freq: 783.99, duration: 0.2, type: 'triangle', volume: 0.065, delay: 0.14 });
  if (bigWin) {
    playTone({ freq: 1046.5, duration: 0.28, type: 'sine', volume: 0.07, delay: 0.21 });
    playTone({ freq: 1318.5, duration: 0.32, type: 'sine', volume: 0.06, delay: 0.3 });
  }
}

export function playRouletteLoss(muted = false) {
  if (muted) return;
  playTone({ freq: 270, endFreq: 175, duration: 0.18, type: 'sine', volume: 0.045 });
}
