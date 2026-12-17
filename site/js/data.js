// Static game content: modes, abilities, cosmetics, achievements, quests, wheel

export const LETTER_SETS = {
  // Czech alphabet without Q, X, W, Ď, Ť, Ň, Ó, Ú, Ů (accented vowels and Y
  // practically never start a word; CH is not drawn as a separate letter)
  all: ['A', 'B', 'C', 'Č', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'R', 'Ř', 'S', 'Š', 'T', 'U', 'V', 'Z', 'Ž'],
  easy: ['A', 'B', 'D', 'H', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'R', 'S', 'T', 'U', 'V', 'Z', 'Č'],
  hard: ['C', 'Č', 'E', 'F', 'G', 'I', 'Ř', 'Š', 'U', 'Ž', 'A', 'O'],
};

export const MODES = [
  { id: 'classic', name: 'Klasika', icon: 'timer', desc: 'Kolo na nastavený čas' },
  { id: 'sprint', name: 'Bleskovka', icon: 'zap', desc: '30 sekund, body ×1,5', time: 30, ptsMult: 1.5 },
  { id: 'survival', name: 'Přežití', icon: 'heart', desc: 'Start s 20 s, každé slovo přidá čas', time: 20 },
  { id: 'chaos', name: 'Chaos', icon: 'shuffle', desc: 'Každých 15 s nové písmeno, mince ×1,5', coinMult: 1.5 },
  { id: 'daily', name: 'Denní výzva', icon: 'calendar', desc: 'Písmeno dne, min. 3 písmena, bonus 100 mincí', time: 60 },
  { id: 'zen', name: 'Zen', icon: 'leaf', desc: 'Bez časomíry, ukonči pauzou', coinMult: 0.3 },
  { id: 'party', name: 'Párty', icon: 'users', desc: '2–4 hráči střídavě na jednom zařízení' },
];

export const ABILITIES = [
  { id: 'freeze', name: 'Zmrazení času', short: 'Zmrazení', desc: '+10 sekund navíc', icon: 'snow', price: 60 },
  { id: 'double', name: 'Dvojnásobné body', short: 'Body ×2', desc: '×2 body na 15 sekund', icon: 'zap', price: 80 },
  { id: 'hint', name: 'Nápověda', short: 'Nápověda', desc: 'Doplní 1 platné slovo', icon: 'bulb', price: 40 },
  { id: 'skip', name: 'Nové písmeno', short: 'Přelosovat', desc: 'Přelosuje bez ztráty času', icon: 'shuffle', price: 50 },
  { id: 'shield', name: 'Štít komba', short: 'Štít', desc: 'Další chyba nezruší kombo', icon: 'shield', price: 45 },
  { id: 'reveal', name: 'Lupa', short: 'Lupa', desc: 'Ukáže kostru slova k uhodnutí', icon: 'search', price: 25 },
];

export const THEMES = [
  { id: 'glass', name: 'Liquid Glass', desc: 'Tmavé sklo, neonově zelená a modrá', price: 0, sw: ['#04060c', '#3dffa8', '#3da5ff'], meta: '#04060c' },
  { id: 'aurora', name: 'Aurora', desc: 'Polární záře ve fialové a tyrkysové', price: 150, sw: ['#07051a', '#b18cff', '#2ff3e0'], meta: '#07051a' },
  { id: 'sunset', name: 'Západ slunce', desc: 'Teplé sklo, korálová a zlatá', price: 200, sw: ['#1a0710', '#ff7a59', '#ffc94d'], meta: '#1a0710' },
  { id: 'ocean', name: 'Hlubina', desc: 'Hluboké moře a bioluminiscence', price: 200, sw: ['#010c18', '#2bd9ff', '#3b7bff'], meta: '#010c18' },
  { id: 'light', name: 'Minimalist Light', desc: 'Světlé mléčné sklo, klidné barvy', price: 200, sw: ['#eef0f4', '#0b8a5a', '#2557d6'], meta: '#eef0f4' },
  { id: 'sakura', name: 'Sakura', desc: 'Jarní růžové sklo a mléčná bílá', price: 250, sw: ['#fbeef3', '#e0417a', '#8a5cf6'], meta: '#fbeef3' },
  { id: 'retro', name: 'Retro Terminal', desc: 'Fosforově zelený CRT monitor', price: 250, sw: ['#020a03', '#39ff6a', '#b6ff3a'], meta: '#020a03' },
  { id: 'cyber', name: 'Cyberpunk Neon', desc: 'Noční město, magenta a žlutá', price: 300, sw: ['#0d0221', '#ff2a8a', '#f5f02c'], meta: '#0d0221' },
  { id: 'gold', name: 'Půlnoční zlato', desc: 'Černé sklo se zlatými odlesky', price: 500, sw: ['#0a0805', '#ffd36b', '#ff9f43'], meta: '#0a0805' },
];

export const EFFECTS = [
  { id: 'sparks', name: 'Jiskry', desc: 'Klasický výbuch jisker', price: 0, icon: 'sparkles' },
  { id: 'bubbles', name: 'Bubliny', desc: 'Skleněné bubliny stoupají vzhůru', price: 120, icon: 'droplet' },
  { id: 'stars', name: 'Hvězdy', desc: 'Zlaté hvězdičky do všech stran', price: 150, icon: 'star' },
  { id: 'hearts', name: 'Srdíčka', desc: 'Každé slovo s láskou', price: 150, icon: 'heart' },
  { id: 'letters', name: 'Písmenka', desc: 'Slovo se rozletí na písmena', price: 200, icon: 'type' },
  { id: 'fire', name: 'Oheň', desc: 'Plameny stoupají ze slova', price: 250, icon: 'flame' },
];

export const BUNDLES = [
  { id: 'starter', name: 'Startovní balíček', desc: '1× od každé schopnosti', icon: 'gift', price: 230, items: { freeze: 1, double: 1, hint: 1, skip: 1, shield: 1, reveal: 1 } },
  { id: 'time', name: 'Balíček času', desc: '3× Zmrazení, 2× Štít', icon: 'snow', price: 220, items: { freeze: 3, shield: 2 } },
  { id: 'brain', name: 'Mozkový trust', desc: '4× Nápověda, 4× Lupa', icon: 'bulb', price: 210, items: { hint: 4, reveal: 4 } },
];

export const RANKS = [
  [1, 'Začátečník'], [3, 'Písmenkář'], [6, 'Slovotepec'], [10, 'Slovní kouzelník'],
  [15, 'Lexikograf'], [20, 'Mistr jazyka'], [30, 'Velmistr slov'], [40, 'Legenda'],
];
export const rankFor = (lvl) => RANKS.filter(([l]) => lvl >= l).pop()[1];

// XP needed to go from level L to L+1
export const xpForLevel = (l) => 80 + 40 * (l - 1);

// g = round summary (or null for global checks), s = persistent state
export const ACHIEVEMENTS = [
  { id: 'first', name: 'První krůček', desc: 'Odehraj první kolo', icon: 'play', reward: 20, test: (g, s) => s.stats.games >= 1 },
  { id: 'w10', name: 'Rozehřátý', desc: '10 slov v jednom kole', icon: 'flame', reward: 30, test: (g) => g?.words >= 10 },
  { id: 'w20', name: 'Slovní kanón', desc: '20 slov v jednom kole', icon: 'rocket', reward: 60, test: (g) => g?.words >= 20 },
  { id: 'w30', name: 'Slovník v hlavě', desc: '30 slov v jednom kole', icon: 'brain', reward: 120, test: (g) => g?.words >= 30 },
  { id: 's300', name: 'Tři stovky', desc: '300 bodů v jednom kole', icon: 'target', reward: 40, test: (g) => g?.score >= 300 },
  { id: 's600', name: 'Šestistovka', desc: '600 bodů v jednom kole', icon: 'target', reward: 80, test: (g) => g?.score >= 600 },
  { id: 's1000', name: 'Tisícovka', desc: '1000 bodů v jednom kole', icon: 'crown', reward: 200, test: (g) => g?.score >= 1000 },
  { id: 'long10', name: 'Dlouhán', desc: 'Slovo s 10+ písmeny', icon: 'ruler', reward: 50, test: (g) => g?.longest >= 10 },
  { id: 'long13', name: 'Nekonečné slovo', desc: 'Slovo s 13+ písmeny', icon: 'ruler', reward: 150, test: (g) => g?.longest >= 13 },
  { id: 'combo3', name: 'Kombo mistr', desc: 'Dosáhni komba ×3', icon: 'zap', reward: 40, test: (g) => g?.maxCombo >= 8 },
  { id: 'fever', name: 'Horečka', desc: '12 slov v jedné sérii', icon: 'flame', reward: 100, test: (g) => g?.maxCombo >= 12 },
  { id: 'perfect', name: 'Bez chybičky', desc: '10+ slov v kole bez jediné chyby', icon: 'check', reward: 80, test: (g) => g?.words >= 10 && g.mistakes === 0 },
  { id: 'speed', name: 'Rychlé prsty', desc: '5 slov během 8 sekund', icon: 'bolt', reward: 60, test: (g) => g?.burst },
  { id: 'rare5', name: 'Sběratel vzácností', desc: '5 vzácných slov v jednom kole', icon: 'gem', reward: 60, test: (g) => g?.rare >= 5 },
  { id: 'nohelp', name: 'Čistá hra', desc: '400+ bodů bez schopností', icon: 'award', reward: 80, test: (g) => g?.score >= 400 && g.abilities === 0 },
  { id: 'daily3', name: 'Návyk', desc: 'Denní streak 3 dny', icon: 'calendar', reward: 30, test: (g, s) => s.dailyStreak >= 3 },
  { id: 'daily7', name: 'Týden v kuse', desc: 'Denní streak 7 dní', icon: 'calendar', reward: 100, test: (g, s) => s.dailyStreak >= 7 },
  { id: 'daily30', name: 'Měsíc slov', desc: 'Denní streak 30 dní', icon: 'crown', reward: 500, test: (g, s) => s.dailyStreak >= 30 },
  { id: 'win5', name: 'Neporazitelný', desc: '5 výher v řadě', icon: 'trophy', reward: 100, test: (g, s) => s.winStreak >= 5 },
  { id: 't100', name: 'Stovka slov', desc: 'Celkem 100 slov', icon: 'book', reward: 30, test: (g, s) => s.stats.words >= 100 },
  { id: 't1000', name: 'Tisíc slov', desc: 'Celkem 1000 slov', icon: 'book', reward: 150, test: (g, s) => s.stats.words >= 1000 },
  { id: 't5000', name: 'Živý slovník', desc: 'Celkem 5000 slov', icon: 'brain', reward: 500, test: (g, s) => s.stats.words >= 5000 },
  { id: 'modes', name: 'Všestranný', desc: 'Zahraj si všechny režimy', icon: 'grid', reward: 100, test: (g, s) => MODES.every((m) => s.stats.modes[m.id]) },
  { id: 'letters', name: 'Abecedář', desc: 'Hraj na 20 různých písmen', icon: 'type', reward: 120, test: (g, s) => Object.keys(s.stats.letters).length >= 20 },
  { id: 'zen50', name: 'Zenový mistr', desc: '50 slov v jednom Zen kole', icon: 'leaf', reward: 80, test: (g) => g?.mode === 'zen' && g.words >= 50 },
  { id: 'survive90', name: 'Přeživší', desc: 'Vydrž 90 s v Přežití', icon: 'heart', reward: 100, test: (g) => g?.mode === 'survival' && g.seconds >= 90 },
  { id: 'party', name: 'Párty zvíře', desc: 'Dohraj párty se 3+ hráči', icon: 'users', reward: 50, test: (g) => g?.mode === 'party' && g.players >= 3 },
  { id: 'night', name: 'Noční sova', desc: 'Hraj mezi půlnocí a 4. hodinou', icon: 'moon', reward: 40, test: (g) => g && new Date().getHours() < 4 },
  { id: 'shopper', name: 'Módní guru', desc: 'Kup si nové téma', icon: 'palette', reward: 40, test: (g, s) => s.themes.length >= 2 },
  { id: 'collector', name: 'Sběratel', desc: 'Vlastni 5 témat', icon: 'palette', reward: 150, test: (g, s) => s.themes.length >= 5 },
  { id: 'wheel', name: 'Štěstěna', desc: 'Roztoč kolo štěstí', icon: 'wheel', reward: 20, test: (g, s) => s.stats.spins >= 1 },
  { id: 'jackpot', name: 'Jackpot!', desc: 'Vyhraj jackpot na kole štěstí', icon: 'gem', reward: 100, test: (g, s) => s.stats.jackpots >= 1 },
  { id: 'quests', name: 'Plnič úkolů', desc: 'Splň všechny 3 denní úkoly', icon: 'list', reward: 60, test: (g, s) => s.stats.questDays >= 1 },
  { id: 'level10', name: 'Desítka', desc: 'Dosáhni úrovně 10', icon: 'star', reward: 200, test: (g, s) => s.level >= 10 },
];

// agg: 'sum' adds up across the day, 'max' keeps the best single value
export const QUESTS = [
  { id: 'words25', text: 'Napiš 25 slov', ev: 'word', agg: 'sum', target: 25, reward: 40 },
  { id: 'words60', text: 'Napiš 60 slov', ev: 'word', agg: 'sum', target: 60, reward: 80 },
  { id: 'score300', text: 'Získej 300 bodů v jednom kole', ev: 'score', agg: 'max', target: 300, reward: 50 },
  { id: 'score500', text: 'Získej 500 bodů v jednom kole', ev: 'score', agg: 'max', target: 500, reward: 90 },
  { id: 'long3', text: 'Napiš 3 slova s 8+ písmeny', ev: 'long', agg: 'sum', target: 3, reward: 50 },
  { id: 'combo2', text: 'Dosáhni komba ×2', ev: 'combo', agg: 'max', target: 2, reward: 30 },
  { id: 'combo3', text: 'Dosáhni komba ×3', ev: 'combo', agg: 'max', target: 3, reward: 60 },
  { id: 'games3', text: 'Odehraj 3 kola', ev: 'game', agg: 'sum', target: 3, reward: 40 },
  { id: 'ability2', text: 'Použij 2 schopnosti', ev: 'ability', agg: 'sum', target: 2, reward: 30 },
  { id: 'sprint', text: 'Zahraj si Bleskovku', ev: 'sprint', agg: 'sum', target: 1, reward: 30 },
  { id: 'survive', text: 'Vydrž 60 s v Přežití', ev: 'survive', agg: 'max', target: 60, reward: 60 },
  { id: 'rare5', text: 'Napiš 5 vzácných slov', ev: 'rare', agg: 'sum', target: 5, reward: 50 },
  { id: 'daily', text: 'Dokonči denní výzvu', ev: 'daily', agg: 'sum', target: 1, reward: 40 },
  { id: 'win2', text: 'Vyhraj 2 kola', ev: 'win', agg: 'sum', target: 2, reward: 50 },
];

// Fortune wheel — weights must stay > 0
export const WHEEL = [
  { label: '25', kind: 'coins', value: 25, weight: 22 },
  { label: 'Schopnost', kind: 'ability', value: 1, weight: 16 },
  { label: '50', kind: 'coins', value: 50, weight: 16 },
  { label: '+100 XP', kind: 'xp', value: 100, weight: 12 },
  { label: '100', kind: 'coins', value: 100, weight: 10 },
  { label: '2× schopn.', kind: 'ability', value: 2, weight: 8 },
  { label: '15', kind: 'coins', value: 15, weight: 12 },
  { label: 'JACKPOT', kind: 'coins', value: 500, weight: 4, jackpot: true },
];
export const WHEEL_PRICE = 100;

// Deterministic PRNG for the daily letter and daily quests
export function seeded(str) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
