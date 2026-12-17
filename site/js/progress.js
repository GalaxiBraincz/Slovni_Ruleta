// XP / levels, achievements and daily quests
import { state, save, dayKey } from './store.js';
import { ACHIEVEMENTS, QUESTS, ABILITIES, xpForLevel, rankFor, seeded } from './data.js';
import { toast } from './ui.js';
import { sfx } from './audio.js';

let onChange = () => {};
export function onProgressChange(fn) { onChange = fn; }

// ── XP ───────────────────────────────────────────────────────────────────
// Returns the levels gained, e.g. [5, 6]
export function addXp(amount) {
  const gained = [];
  state.xp += Math.round(amount);
  while (state.xp >= xpForLevel(state.level)) {
    state.xp -= xpForLevel(state.level);
    state.level += 1;
    const reward = 30 + 10 * state.level;
    state.coins += reward;
    gained.push({ level: state.level, reward });
  }
  save();
  return gained;
}

export const levelProgress = () => state.xp / xpForLevel(state.level);
export const rank = () => rankFor(state.level);

// ── achievements ─────────────────────────────────────────────────────────
// g = round summary (optional). Shows toasts unless quiet; returns unlocked list
export function checkAchievements(g = null, { quiet = false } = {}) {
  const fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (state.achievements[a.id]) continue;
    let ok = false;
    try { ok = a.test(g, state); } catch { ok = false; }
    if (!ok) continue;
    state.achievements[a.id] = Date.now();
    state.coins += a.reward;
    fresh.push(a);
  }
  if (fresh.length) {
    save();
    if (!quiet) {
      fresh.forEach((a, i) => setTimeout(() => {
        toast({ title: `Úspěch: ${a.name}`, text: `${a.desc} · +${a.reward} mincí`, ico: a.icon, kind: 'gold' });
        sfx.achievement();
      }, i * 700));
    }
    onChange();
  }
  return fresh;
}

export const achievementCount = () => Object.keys(state.achievements).filter((id) => ACHIEVEMENTS.some((a) => a.id === id)).length;

// ── daily quests ─────────────────────────────────────────────────────────
export function ensureQuests() {
  const today = dayKey();
  if (state.quests.day === today && state.quests.list.length) return state.quests;
  const rnd = seeded(`quests-${today}`);
  const pool = [...QUESTS];
  const picked = [];
  while (picked.length < 3 && pool.length) {
    const q = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
    // never two quests on the same event (e.g. words25 + words60)
    if (picked.some((p) => p.ev === q.ev)) continue;
    picked.push(q);
  }
  state.quests = { day: today, list: picked.map((q) => ({ id: q.id, progress: 0, claimed: false })), bonusClaimed: false };
  save();
  return state.quests;
}

export const questDef = (id) => QUESTS.find((q) => q.id === id);

// Feed an event into today's quests (value = amount for sum, value for max)
export function questEvent(ev, value = 1) {
  ensureQuests();
  let changed = false;
  for (const q of state.quests.list) {
    const d = questDef(q.id);
    if (!d || d.ev !== ev || q.progress >= d.target) continue;
    const before = q.progress;
    q.progress = d.agg === 'max' ? Math.max(q.progress, value) : q.progress + value;
    q.progress = Math.min(d.target, q.progress);
    if (q.progress !== before) changed = true;
    if (before < d.target && q.progress >= d.target) {
      toast({ title: 'Úkol splněn!', text: `${d.text} · vyzvedni +${d.reward}`, ico: 'check', kind: 'ok' });
      sfx.achievement();
    }
  }
  if (changed) { save(); onChange(); }
}

export function claimQuest(id) {
  const q = state.quests.list.find((x) => x.id === id);
  const d = questDef(id);
  if (!q || !d || q.claimed || q.progress < d.target) return 0;
  q.claimed = true;
  state.coins += d.reward;
  addXp(25);
  save();
  onChange();
  return d.reward;
}

export const questsReady = () => ensureQuests().list.filter((q) => !q.claimed && q.progress >= questDef(q.id).target).length;
export const questsDone = () => ensureQuests().list.filter((q) => q.claimed).length;

// Bonus chest after all three quests are claimed: coins + a random ability
export function claimChest() {
  const qs = ensureQuests();
  if (qs.bonusClaimed || qs.list.some((q) => !q.claimed)) return null;
  qs.bonusClaimed = true;
  const ab = ABILITIES[Math.floor(Math.random() * ABILITIES.length)];
  state.abilities[ab.id] = (state.abilities[ab.id] || 0) + 1;
  state.coins += 100;
  state.stats.questDays += 1;
  save();
  checkAchievements();
  onChange();
  return { coins: 100, ability: ab };
}
