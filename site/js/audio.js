// Synthesized sound effects and a small generative soundtrack via Web Audio (no audio files)
let ctx = null;
let sfxBus = null;
let musicBus = null;
let muted = false;
let sfxVol = 0.8;
let musicVol = 0.45;
let musicOn = true;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.connect(ctx.destination);
    sfxBus = ctx.createGain();
    musicBus = ctx.createGain();
    sfxBus.connect(comp);
    musicBus.connect(comp);
    applyVolumes();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function applyVolumes() {
  if (!ctx) return;
  const t = ctx.currentTime;
  sfxBus.gain.setTargetAtTime(muted ? 0 : 0.34 * sfxVol, t, 0.02);
  musicBus.gain.setTargetAtTime(muted || !musicOn ? 0 : 0.16 * musicVol, t, 0.15);
}

export function unlock() { ac(); }
export function setMuted(v) { muted = v; applyVolumes(); }
export function setVolumes({ sfx, music, musicEnabled }) {
  if (sfx != null) sfxVol = sfx;
  if (music != null) musicVol = music;
  if (musicEnabled != null) musicOn = musicEnabled;
  applyVolumes();
}

function tone(freq, { at = 0, dur = 0.15, type = 'sine', vol = 0.6, slide = 0, attack = 0.005, bus } = {}) {
  if (muted && !bus) return;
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
  o.connect(g).connect(bus || sfxBus);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise({ at = 0, dur = 0.05, vol = 0.2, freq = 4000, type = 'bandpass', bus } = {}) {
  if (muted && !bus) return;
  const c = ac();
  if (!c) return;
  const t = c.currentTime + at;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(bus || sfxBus);
  src.start(t);
}

const midi = (n) => 440 * 2 ** ((n - 69) / 12);

export const sfx = {
  correct(mult = 1) {
    const base = 660 * Math.min(1.6, 1 + (mult - 1) * 0.25);
    tone(base, { dur: 0.12, type: 'triangle', vol: 0.45 });
    tone(base * 1.5, { at: 0.07, dur: 0.18, type: 'sine', vol: 0.35 });
    if (mult >= 2) tone(base * 2, { at: 0.12, dur: 0.2, type: 'sine', vol: 0.2 });
  },
  rare() { [1568, 2093, 2637].forEach((f, i) => tone(f, { at: 0.1 + i * 0.05, dur: 0.22, type: 'sine', vol: 0.16 })); },
  error() {
    tone(180, { dur: 0.16, type: 'square', vol: 0.18, slide: -60 });
    tone(140, { at: 0.08, dur: 0.18, type: 'square', vol: 0.14, slide: -40 });
  },
  shieldHit() { tone(520, { dur: 0.3, type: 'triangle', vol: 0.3, slide: -200 }); noise({ dur: 0.2, vol: 0.12, freq: 2500 }); },
  tick(urgent = false) {
    tone(urgent ? 1500 : 1100, { dur: 0.04, type: 'square', vol: 0.12 });
    noise({ dur: 0.03, vol: 0.08, freq: 6000 });
  },
  spin(i = 0) { tone(800 + (i % 12) * 40 + Math.random() * 60, { dur: 0.03, type: 'triangle', vol: 0.12 }); },
  land() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, { at: i * 0.05, dur: 0.4, type: 'sine', vol: 0.28 }));
    noise({ dur: 0.4, vol: 0.06, freq: 9000, type: 'highpass' });
  },
  count(n) { tone(n ? 660 : 1320, { dur: n ? 0.14 : 0.4, type: 'triangle', vol: 0.35 }); if (!n) tone(1980, { dur: 0.4, vol: 0.18 }); },
  buy() {
    [988, 1319, 1760].forEach((f, i) => tone(f, { at: i * 0.07, dur: 0.18, type: 'triangle', vol: 0.32 }));
  },
  coin() { tone(1319, { dur: 0.07, type: 'square', vol: 0.08 }); tone(1760, { at: 0.06, dur: 0.18, type: 'square', vol: 0.08 }); },
  freeze() {
    for (let i = 0; i < 6; i++) tone(1800 + i * 220, { at: i * 0.035, dur: 0.25, type: 'sine', vol: 0.12 });
  },
  power() { tone(220, { dur: 0.35, type: 'sawtooth', vol: 0.15, slide: 660 }); },
  combo(level) {
    const notes = [[], [72, 76], [72, 76, 79], [72, 76, 79, 84]][level] || [];
    notes.forEach((n, i) => tone(midi(n), { at: i * 0.05, dur: 0.25, type: 'triangle', vol: 0.24 }));
  },
  fever() { tone(110, { dur: 0.8, type: 'sawtooth', vol: 0.14, slide: 880 }); noise({ dur: 0.7, vol: 0.12, freq: 1200, type: 'lowpass' }); },
  event() { [880, 1175, 1568].forEach((f, i) => tone(f, { at: i * 0.09, dur: 0.3, type: 'sine', vol: 0.22 })); },
  achievement() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, { at: i * 0.08, dur: 0.32, type: 'triangle', vol: 0.26 })); },
  levelUp() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, { at: i * 0.07, dur: 0.35, type: 'triangle', vol: 0.26 })); },
  star(i) { tone(988 * 1.26 ** i, { dur: 0.3, type: 'triangle', vol: 0.3 }); tone(1976 * 1.26 ** i, { at: 0.04, dur: 0.25, vol: 0.12 }); },
  whoosh() { noise({ dur: 0.25, vol: 0.12, freq: 1600 }); },
  pop() { tone(420, { dur: 0.08, type: 'sine', vol: 0.25, slide: 500 }); },
  record() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, { at: i * 0.11, dur: 0.24, type: 'triangle', vol: 0.32 }));
  },
  end() {
    [784, 622, 523].forEach((f, i) => tone(f, { at: i * 0.12, dur: 0.28, type: 'sine', vol: 0.3 }));
  },
  wheelTick() { tone(2200, { dur: 0.02, type: 'square', vol: 0.07 }); },
};

// ── generative soundtrack ────────────────────────────────────────────────
// Am – F – C – G, soft pad + plucked arpeggio + light kick, gets faster when urgent
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
const ARP = [0, 1, 2, 1, 2, 0, 2, 1];
let playing = false;
let nextAt = 0;
let step = 0;
let timer = 0;
let intensity = 0; // 0 calm, 1 urgent, 2 fever

export function setIntensity(v) { intensity = v; }

function scheduler() {
  const c = ctx;
  if (!playing || !c) return;
  const bpm = intensity === 2 ? 132 : intensity === 1 ? 140 : 108;
  const eighth = 30 / bpm;
  while (nextAt < c.currentTime + 0.2) {
    const at = nextAt - c.currentTime;
    const bar = Math.floor(step / 8) % 4;
    const chord = CHORDS[bar];
    const s = step % 8;
    if (s === 0) {
      for (const n of chord) tone(midi(n), { at, dur: eighth * 8, type: 'sine', vol: 0.18, attack: 0.25, bus: musicBus });
      tone(midi(chord[0] - 24), { at, dur: eighth * 4, type: 'triangle', vol: 0.45, attack: 0.02, bus: musicBus });
    }
    if (s === 4) tone(midi(chord[0] - 24), { at, dur: eighth * 4, type: 'triangle', vol: 0.35, attack: 0.02, bus: musicBus });
    const oct = intensity ? 24 : 12;
    tone(midi(chord[ARP[s]] + oct), { at, dur: eighth * 0.9, type: 'triangle', vol: intensity ? 0.22 : 0.16, bus: musicBus });
    if (s % 4 === 0) tone(120, { at, dur: 0.18, type: 'sine', vol: 0.5, slide: -80, bus: musicBus });
    if (intensity && s % 2 === 1) noise({ at, dur: 0.03, vol: 0.12, freq: 8000, type: 'highpass', bus: musicBus });
    nextAt += eighth;
    step++;
  }
  timer = setTimeout(scheduler, 60);
}

export function startMusic() {
  const c = ac();
  if (!c || playing) return;
  playing = true;
  step = 0;
  nextAt = c.currentTime + 0.08;
  scheduler();
}

export function stopMusic() {
  playing = false;
  clearTimeout(timer);
}
