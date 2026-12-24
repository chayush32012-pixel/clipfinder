import { useSyncExternalStore } from 'react';

/** Small synthesised sound effects, so there are no audio files to download. */
let ctx = null;
let muted = false;
const listeners = new Set();
try {
  muted = localStorage.getItem('pin-india-muted') === '1';
} catch { /* storage blocked */ }

// Browsers only allow audio after the first tap or key press.
for (const type of ['pointerdown', 'keydown']) {
  window.addEventListener(type, () => {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    ctx ??= new Audio();
    if (ctx.state === 'suspended') ctx.resume();
  });
}

function tone(freq, { at = 0, length = 0.12, type = 'sine', volume = 0.2, slideTo } = {}) {
  if (!ctx || muted) return;
  const start = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + length);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + length);
}

const melody = (notes, step, options) =>
  notes.forEach((f, i) => tone(f, { at: i * step, ...options }));

export const sound = {
  drop: () => tone(700, { slideTo: 160, length: 0.22, type: 'triangle', volume: 0.3 }),
  lock: () => melody([392, 587], 0.08, { type: 'square', volume: 0.08 }),
  tick: () => tone(1050, { length: 0.06, type: 'square', volume: 0.09 }),
  round: () => melody([523, 784], 0.1, { type: 'triangle', length: 0.18 }),
  good: () => melody([523, 659, 784, 1047], 0.09, { type: 'triangle', length: 0.25 }),
  meh: () => melody([392, 330], 0.14, { type: 'triangle', length: 0.25 }),
  win: () => melody([523, 659, 784, 1047, 784, 1047, 1319], 0.13, { type: 'triangle', length: 0.35 }),
};

export function toggleMuted() {
  muted = !muted;
  try {
    localStorage.setItem('pin-india-muted', muted ? '1' : '0');
  } catch { /* storage blocked */ }
  listeners.forEach((l) => l());
}
export const useMuted = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => muted,
  );
