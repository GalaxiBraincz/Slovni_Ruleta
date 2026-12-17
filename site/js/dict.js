// Czech dictionary: ~470k word forms from the open-source FrequencyWords
// list (CC-BY-SA), front-coded in data/words.txt and held in a Set in memory.

export const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

const words = new Set();
let stripped = null;
let hints = {};
export const dict = { ready: false, failed: false, size: 0 };

export async function loadDictionary() {
  try {
    const [txt, h] = await Promise.all([
      fetch('data/words.txt').then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }),
      fetch('data/hints.json').then((r) => r.json()).catch(() => ({})),
    ]);
    let prev = '';
    for (const line of txt.split('\n')) {
      if (!line) continue;
      const w = prev.slice(0, line.charCodeAt(0) - 48) + line.slice(1);
      words.add(w);
      prev = w;
    }
    hints = h;
    dict.ready = words.size > 0;
    dict.size = words.size;
  } catch (e) {
    console.warn('Dictionary failed to load, using heuristic fallback', e);
    dict.failed = true;
  }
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

export function hintFor(letter, isUsed, minLen) {
  const pool = (hints[letter] || []).filter((w) => w.length >= Math.max(minLen, 4) && !isUsed(w));
  if (!pool.length) return null;
  // prefer the more common half, but stay a bit random
  const top = pool.slice(0, Math.max(8, Math.ceil(pool.length / 2)));
  return top[Math.floor(Math.random() * top.length)];
}
