// Tiny synthesized sound effects via Web Audio API (no audio files)
let ctx = null;
let master = null;
let muted = false;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.32;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function unlock() { ac(); }
export function setMuted(v) { muted = v; }

function tone(freq, { at = 0, dur = 0.15, type = 'sine', vol = 0.6, slide = 0, attack = 0.005 } = {}) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise({ at = 0, dur = 0.05, vol = 0.2, freq = 4000 } = {}) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t = c.currentTime + at;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export const sfx = {
  correct(mult = 1) {
    const base = 660 * Math.min(1.5, 1 + (mult - 1) * 0.25);
    tone(base, { dur: 0.12, type: 'triangle', vol: 0.45 });
    tone(base * 1.5, { at: 0.07, dur: 0.18, type: 'sine', vol: 0.35 });
  },
  error() {
    tone(180, { dur: 0.16, type: 'square', vol: 0.18, slide: -60 });
    tone(140, { at: 0.08, dur: 0.18, type: 'square', vol: 0.14, slide: -40 });
  },
  tick(urgent = false) {
    tone(urgent ? 1500 : 1100, { dur: 0.04, type: 'square', vol: 0.12 });
    noise({ dur: 0.03, vol: 0.08, freq: 6000 });
  },
  spin() { tone(900 + Math.random() * 300, { dur: 0.03, type: 'triangle', vol: 0.12 }); },
  land() {
    [523, 659, 784].forEach((f, i) => tone(f, { at: i * 0.05, dur: 0.35, type: 'sine', vol: 0.3 }));
  },
  buy() {
    [988, 1319, 1760].forEach((f, i) => tone(f, { at: i * 0.07, dur: 0.18, type: 'triangle', vol: 0.32 }));
  },
  freeze() {
    for (let i = 0; i < 6; i++) tone(1800 + i * 220, { at: i * 0.035, dur: 0.25, type: 'sine', vol: 0.12 });
  },
  power() { tone(220, { dur: 0.35, type: 'sawtooth', vol: 0.15, slide: 660 }); },
  record() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, { at: i * 0.11, dur: 0.24, type: 'triangle', vol: 0.32 }));
  },
  end() {
    [784, 622, 523].forEach((f, i) => tone(f, { at: i * 0.12, dur: 0.28, type: 'sine', vol: 0.3 }));
  },
};
