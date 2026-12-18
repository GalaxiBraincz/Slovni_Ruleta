// Persistent progress in localStorage
const KEY = 'slovni-ruleta.v1';

const DEFAULTS = {
  coins: 120,
  best: 0,
  dailyStreak: 0,
  lastPlayed: null,     // YYYY-MM-DD (local)
  winStreak: 0,
  bestWinStreak: 0,
  xp: 0,                // XP inside the current level
  level: 1,
  abilities: { freeze: 1, double: 1, hint: 1, skip: 1, shield: 1, reveal: 2 },
  themes: ['glass'],
  theme: 'glass',
  effects: ['sparks'],
  effect: 'sparks',
  mode: 'classic',
  achievements: {},     // id -> timestamp
  quests: { day: null, list: [], bonusClaimed: false },
  wheelDay: null,
  dailyDone: null,      // day the daily challenge reward was paid
  dailyBest: { day: null, score: 0 },
  partyNames: ['Hráč 1', 'Hráč 2', 'Hráč 3', 'Hráč 4'],
  partyCount: 2,
  muted: false,
  savedAt: 0,           // last local change, used to pick the newer copy when syncing
  grantsDone: [],       // ids of admin coin grants already added
  settings: {
    roundSec: 60,
    minLen: 2,
    lenient: false,
    letters: 'all',     // all | easy | hard
    countdown: true,
    sfxVol: 0.8,
    music: true,
    musicVol: 0.45,
    haptics: true,
    motion: 'full',     // full | calm
    refract: true,
    name: '',
  },
  stats: {
    games: 0, words: 0, attempts: 0, valid: 0, scoreSum: 0,
    longest: '', abilities: 0, rare: 0, spins: 0, jackpots: 0, questDays: 0,
    modes: {},          // id -> games
    modeBest: {},       // id -> best score
    letters: {},        // letter -> best score
    history: [],        // last 30 rounds {t, mode, score, words, letter}
    ranked: {},         // id -> best score in leaderboard conditions (fixed round length)
  },
};

function load() {
  const base = structuredClone(DEFAULTS);
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    // v1 kept these at the top level
    const legacy = {};
    if ('lenient' in raw) legacy.lenient = raw.lenient;
    if ('minLen' in raw) legacy.minLen = raw.minLen;
    const out = {
      ...base, ...raw,
      abilities: { ...base.abilities, ...(raw.abilities || {}) },
      settings: { ...base.settings, ...legacy, ...(raw.settings || {}) },
      stats: { ...base.stats, ...(raw.stats || {}) },
      quests: { ...base.quests, ...(raw.quests || {}) },
    };
    if (!raw.stats?.ranked) {
      // fixed-length modes were always fair, so their old records count for the leaderboard
      for (const id of ['sprint', 'survival']) if (out.stats.modeBest?.[id]) out.stats.ranked[id] = out.stats.modeBest[id];
    }
    if (raw.gamesPlayed && !raw.stats) out.stats.games = raw.gamesPlayed;
    if (raw.totalWords && !raw.stats) out.stats.words = raw.totalWords;
    delete out.lenient; delete out.minLen; delete out.gamesPlayed; delete out.totalWords;
    return out;
  } catch {
    return base;
  }
}

export const state = load();

const saveListeners = [];
export const onSave = (fn) => saveListeners.push(fn);

export function save({ quiet = false } = {}) {
  state.savedAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full / private mode */ }
  if (!quiet) for (const fn of saveListeners) fn();
}

// Overwrite local progress with a snapshot (e.g. from the cloud); the page reloads afterwards
export function writeRaw(snapshot) {
  try { localStorage.setItem(KEY, JSON.stringify(snapshot)); } catch { /* ignore */ }
}

export function reset() {
  localStorage.removeItem(KEY);
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, structuredClone(DEFAULTS));
  save();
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
