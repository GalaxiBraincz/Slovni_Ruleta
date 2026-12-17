// Czech dictionary: ~470k word forms from the open-source FrequencyWords
// list (CC-BY-SA), front-coded in data/words.txt and held in a Set in memory.
// data/common.txt holds the ~9k most frequent forms (for the rare-word bonus).

export const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

const words = new Set();
const common = new Set();
let stripped = null;
let hints = {};
export const dict = { ready: false, failed: false, size: 0 };

// Each line: chr(48 + shared prefix length) + rest of the word
function decode(txt, into) {
  let prev = '';
  for (const line of txt.split('\n')) {
    if (!line) continue;
    const w = prev.slice(0, line.charCodeAt(0) - 48) + line.slice(1);
    into.add(w);
    prev = w;
  }
}

// Streams words.txt so the splash screen can show real progress
async function fetchText(url, onProgress) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.status);
  if (!r.body || !onProgress) return r.text();
  // content-length is the compressed size when gzipped, so measure against the known raw size
  const total = 1.9e6;
  const reader = r.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress(Math.min(0.98, got / total));
  }
  const buf = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.length; }
  return new TextDecoder().decode(buf);
}

export async function loadDictionary(onProgress) {
  try {
    const [txt, h, c] = await Promise.all([
      fetchText('data/words.txt', onProgress),
      fetch('data/hints.json').then((r) => r.json()).catch(() => ({})),
      fetch('data/common.txt').then((r) => (r.ok ? r.text() : '')).catch(() => ''),
    ]);
    decode(txt, words);
    decode(c, common);
    hints = h;
    dict.ready = words.size > 0;
    dict.size = words.size;
  } catch (e) {
    console.warn('Dictionary failed to load, using heuristic fallback', e);
    dict.failed = true;
  }
  onProgress?.(1);
  return dict;
}

function strippedSet() {
  if (!stripped) {
    stripped = new Set();
    for (const w of words) stripped.add(strip(w));
  }
  return stripped;
}

// Warm up the lenient index off the critical path
export function prepareLenient() {
  if (!dict.ready || stripped) return;
  (window.requestIdleCallback || setTimeout)(() => strippedSet());
}

const CZ_WORD = /^[a-záčďéěíňóřšťúůýž]+$/;
const VOWEL = /[aeiouyáéěíóúůýrl]/; // r/l can be syllabic (vlk, krk)

// Heuristic fallback if the dictionary could not be loaded
function looksCzech(w) {
  if (!CZ_WORD.test(w) || !VOWEL.test(w)) return false;
  if (/[^aeiouyáéěíóúůý]{5,}/.test(w)) return false;   // 5+ consonants in a row
  if (/(.)\1\1/.test(w)) return false;                  // aaa, kkk
  if (/[ěů]$|^ů|[^bpvmfdtnšžčřcsjzlkhgr]ě/.test(w)) return false;
  return true;
}

export function isWord(w, lenient) {
  if (!dict.ready) return looksCzech(w);
  if (words.has(w)) return true;
  return lenient && strippedSet().has(strip(w));
}

// A valid word outside the most frequent forms
export const isRare = (w) => common.size > 0 && w.length >= 4 && !common.has(w);

export function hintFor(letter, isUsed, minLen) {
  const pool = (hints[letter] || []).filter((w) => w.length >= Math.max(minLen, 4) && !isUsed(w));
  if (!pool.length) return null;
  // prefer the more common half, but stay a bit random
  const top = pool.slice(0, Math.max(8, Math.ceil(pool.length / 2)));
  return top[Math.floor(Math.random() * top.length)];
}

// "p _ _ _ _ k" — first and last letter visible (plus one middle letter for long words)
export function skeleton(w) {
  const keep = new Set([0, w.length - 1]);
  if (w.length >= 7) keep.add(Math.floor(w.length / 2));
  return [...w].map((c, i) => (keep.has(i) ? c : '_')).join(' ');
}
