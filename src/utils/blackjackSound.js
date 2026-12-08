/*
 * Lightweight Web Audio API synthesized sound effects for Blackjack.
 * Zero external audio assets; respects mute state and browser autoplay policies.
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
  duration = 0.09,
  type = 'triangle',
  volume = 0.07,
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
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  } catch {
    // Ignore audio context errors when blocked
  }
}

export function playCardDeal(muted = false) {
  if (muted) return;
  playTone({ freq: 520, endFreq: 260, duration: 0.065, type: 'triangle', volume: 0.06 });
}

export function playCardFlip(muted = false) {
  if (muted) return;
  playTone({ freq: 380, endFreq: 660, duration: 0.075, type: 'sine', volume: 0.055 });
}

export function playTurnChime(muted = false) {
  if (muted) return;
  playTone({ freq: 587.33, duration: 0.09, type: 'sine', volume: 0.05, delay: 0 });
  playTone({ freq: 880, duration: 0.14, type: 'sine', volume: 0.055, delay: 0.08 });
}

export function playWinChord(muted = false) {
  if (muted) return;
  playTone({ freq: 523.25, duration: 0.16, type: 'triangle', volume: 0.06, delay: 0 });
  playTone({ freq: 659.25, duration: 0.18, type: 'triangle', volume: 0.06, delay: 0.08 });
  playTone({ freq: 783.99, duration: 0.22, type: 'triangle', volume: 0.065, delay: 0.16 });
  playTone({ freq: 1046.5, duration: 0.3, type: 'sine', volume: 0.055, delay: 0.24 });
}

export function playBustTone(muted = false) {
  if (muted) return;
  playTone({ freq: 240, endFreq: 130, duration: 0.22, type: 'sawtooth', volume: 0.045 });
}
