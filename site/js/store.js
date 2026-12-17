// Persistent progress in localStorage
const KEY = 'slovni-ruleta.v1';

const DEFAULTS = {
  coins: 120,
  best: 0,
  dailyStreak: 0,
  lastPlayed: null,     // YYYY-MM-DD (local)
  winStreak: 0,
  bestWinStreak: 0,
  gamesPlayed: 0,
  totalWords: 0,
  abilities: { freeze: 1, double: 1, hint: 1, skip: 1 },
  themes: ['glass'],
  theme: 'glass',
  muted: false,
  lenient: false,
  minLen: 2,
};

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...structuredClone(DEFAULTS), ...raw, abilities: { ...DEFAULTS.abilities, ...(raw.abilities || {}) } };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export const state = load();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full / private mode */ }
}

export function reset() {
  localStorage.removeItem(KEY);
  Object.assign(state, structuredClone(DEFAULTS));
}

export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function yesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return dayKey(d);
}

// Streak still "alive" if played today or yesterday
export function liveDailyStreak() {
  if (state.lastPlayed === dayKey() || state.lastPlayed === yesterdayKey()) return state.dailyStreak;
  return 0;
}
