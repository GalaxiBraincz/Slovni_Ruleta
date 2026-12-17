import { state, save, reset, dayKey, yesterdayKey, liveDailyStreak } from './store.js';
import { sfx, unlock, setMuted } from './audio.js';
import { loadDictionary, isWord, hintFor, prepareLenient, strip, dict } from './dict.js';
import { icon, hydrateIcons } from './icons.js';
import { confetti } from './confetti.js';

// ── config ──────────────────────────────────────────────────────────────
// Czech alphabet without Q, X, W, Ď, Ť, Ň, Ó, Ú, Ů (and without vowels with
// accents / Y, which practically never start a word)
const LETTERS = ['A', 'B', 'C', 'Č', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'R', 'Ř', 'S', 'Š', 'T', 'U', 'V', 'Z', 'Ž'];
const ROUND_MS = 60_000;
const GOAL = 150;
const COMBO_WINDOW = 5_000;
const RING_C = 2 * Math.PI * 92;

const ABILITIES = [
  { id: 'freeze', name: 'Zmrazení času', short: 'Zmrazení', desc: '+10 sekund navíc', icon: 'snow', price: 60 },
  { id: 'double', name: 'Dvojnásobné body', short: 'Body ×2', desc: '×2 body na 15 sekund', icon: 'zap', price: 80 },
  { id: 'hint', name: 'Nápověda', short: 'Nápověda', desc: 'Doplní 1 platné slovo', icon: 'bulb', price: 40 },
  { id: 'skip', name: 'Nové písmeno', short: 'Přelosovat', desc: 'Přelosuje bez ztráty času', icon: 'shuffle', price: 50 },
];

const THEMES = [
  { id: 'glass', name: 'Liquid Glass', desc: 'Tmavé sklo, neonově zelená a modrá', price: 0, sw: ['#04060c', '#3dffa8', '#3da5ff'], meta: '#04060c' },
  { id: 'cyber', name: 'Cyberpunk Neon', desc: 'Noční město, magenta a žlutá', price: 300, sw: ['#0d0221', '#ff2a8a', '#f5f02c'], meta: '#0d0221' },
  { id: 'light', name: 'Minimalist Light', desc: 'Světlé mléčné sklo, klidné barvy', price: 200, sw: ['#eef0f4', '#0b8a5a', '#2557d6'], meta: '#eef0f4' },
  { id: 'retro', name: 'Retro Terminal', desc: 'Fosforově zelený CRT monitor', price: 250, sw: ['#020a03', '#39ff6a', '#b6ff3a'], meta: '#020a03' },
];

// ── dom ─────────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const el = {
  app: $('app'), coins: $('coins'), dailyStreak: $('dailyStreak'), streakChip: $('streakChip'), coinChip: $('coinChip'),
  shopBtn: $('shopBtn'), soundBtn: $('soundBtn'), settingsBtn: $('settingsBtn'),
  score: $('score'), scoreCard: $('scoreCard'), goalBar: $('goalBar'), goalText: $('goalText'),
  time: $('time'), timeCard: $('timeCard'), ringBar: $('ringBar'), orb: $('orb'), letter: $('letter'), orbCaption: $('orbCaption'),
  floaters: $('floaters'), combo: $('combo'), comboMult: $('comboMult'), comboBar: $('comboBar'), badges: $('badges'),
  form: $('entryForm'), input: $('wordInput'), sendBtn: $('sendBtn'), feedback: $('feedback'), startBtn: $('startBtn'), startLabel: $('startLabel'),
  abilities: $('abilities'), wordList: $('wordList'), wordCount: $('wordCount'), best: $('best'), emptyState: $('emptyState'),
  shopSheet: $('shopSheet'), shopAbilities: $('shopAbilities'), shopThemes: $('shopThemes'),
  settingsSheet: $('settingsSheet'), lenientToggle: $('lenientToggle'), minLenSeg: $('minLenSeg'), dictStatus: $('dictStatus'), statsText: $('statsText'), resetBtn: $('resetBtn'),
  resultSheet: $('resultSheet'), resultKicker: $('resultKicker'), resultTitle: $('resultTitle'), resultSub: $('resultSub'), resultRows: $('resultRows'),
  resultAgain: $('resultAgain'), resultShop: $('resultShop'),
};

// ── game state ──────────────────────────────────────────────────────────
const game = {
  status: 'idle', // idle | spinning | playing | over
  letter: null,
  timeLeft: ROUND_MS,
  score: 0,
  words: [],
  used: new Set(),
  combo: 0,
  lastHitAt: 0,
  doubleLeft: 0,
  lastSecond: null,
};

const keyOf = (w) => (state.lenient ? strip(w) : w);
const lower = (s) => s.toLocaleLowerCase('cs');
const fmt = (n) => String(n).replace('.', ',');

function setStatus(s) {
  game.status = s;
  el.app.dataset.status = s;
  const busy = s === 'spinning' || s === 'playing';
  el.shopBtn.disabled = busy;
  el.settingsBtn.disabled = busy;
  renderAbilities();
}

// ── rendering ───────────────────────────────────────────────────────────
function renderTop() {
  el.coins.textContent = state.coins;
  document.querySelectorAll('.coins-mirror').forEach((n) => (n.textContent = state.coins));
  const ds = liveDailyStreak();
  el.dailyStreak.textContent = ds;
  el.streakChip.classList.toggle('lit', state.lastPlayed === dayKey());
  el.streakChip.title = state.lastPlayed === dayKey() ? `Denní streak ${ds} – dnes splněno` : `Denní streak ${ds} – zahraj si dnes a prodluž ho`;
  el.best.textContent = state.best;
  el.soundBtn.innerHTML = icon(state.muted ? 'mute' : 'volume');
  el.soundBtn.setAttribute('aria-pressed', String(!state.muted));
}

function renderScore() {
  el.score.textContent = game.score;
  const p = Math.min(1, game.score / GOAL);
  el.goalBar.style.width = `${p * 100}%`;
  el.scoreCard.classList.toggle('goal-met', game.score >= GOAL);
  el.goalText.textContent = game.score >= GOAL ? 'cíl splněn' : `cíl ${GOAL}`;
  el.wordCount.textContent = game.words.length;
}

function renderTime() {
  const s = Math.ceil(game.timeLeft / 1000);
  el.time.textContent = Math.max(0, s);
  const p = Math.max(0, Math.min(1, game.timeLeft / ROUND_MS));
  el.ringBar.style.strokeDashoffset = String(RING_C * (1 - p));
  const urgent = game.status === 'playing' && game.timeLeft <= 10_000;
  el.app.classList.toggle('urgent', urgent);
}

function comboMultiplier(c) {
  if (c >= 8) return 3;
  if (c >= 5) return 2;
  if (c >= 3) return 1.5;
  return 1;
}

function renderCombo(now = performance.now()) {
  const left = game.combo ? Math.max(0, 1 - (now - game.lastHitAt) / COMBO_WINDOW) : 0;
  if (game.combo && left === 0) game.combo = 0;
  const m = comboMultiplier(game.combo);
  el.comboMult.textContent = `×${fmt(m)}`;
  el.comboBar.style.width = `${left * 100}%`;
  el.combo.dataset.level = m >= 3 ? 3 : m >= 2 ? 2 : m > 1 ? 1 : 0;
  const badges = [];
  if (game.doubleLeft > 0) badges.push(`<span class="badge dbl">${icon('zap')}×2 ${Math.ceil(game.doubleLeft / 1000)}s</span>`);
  const html = badges.join('') || (game.combo >= 2 ? `<span class="muted">série ${game.combo}</span>` : '<span class="muted">kombo</span>');
  if (el.badges.innerHTML !== html) el.badges.innerHTML = html;
}

function renderAbilities() {
  const playing = game.status === 'playing';
  el.abilities.innerHTML = ABILITIES.map((a, i) => {
    const n = state.abilities[a.id] || 0;
    const off = !playing || n <= 0;
    return `<button class="ability glass ${n <= 0 ? 'empty' : ''}" data-ability="${a.id}" ${off ? 'aria-disabled="true"' : ''} title="${a.name} – ${a.desc} (klávesa ${i + 1})">
      <span class="ab-ico">${icon(a.icon)}</span>
      <span class="ab-name">${a.short}</span>
      <span class="ab-count">${n}</span>
      <kbd>${i + 1}</kbd>
    </button>`;
  }).join('');
}

function addWordRow(word, pts, mult, hinted) {
  const li = document.createElement('li');
  li.className = 'word-row';
  li.innerHTML = `
    <span class="w">${hinted ? icon('bulb', 'tiny') : ''}${word}</span>
    <span class="len">${word.length} p.</span>
    ${mult > 1 ? `<span class="mult">×${fmt(mult)}</span>` : '<span></span>'}
    <span class="pts">+${pts}</span>`;
  el.wordList.prepend(li);
  el.emptyState.hidden = true;
}

function floater(text, cls = '') {
  const f = document.createElement('span');
  f.className = `floater ${cls}`;
  f.textContent = text;
  f.style.setProperty('--dx', `${(Math.random() - 0.5) * 60}px`);
  el.floaters.append(f);
  f.addEventListener('animationend', () => f.remove());
}

function pulse(node, cls) {
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
}

let feedbackTimer;
function say(msg, kind = 'err') {
  el.feedback.textContent = msg;
  el.feedback.dataset.kind = kind;
  el.feedback.classList.add('show');
  clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => el.feedback.classList.remove('show'), 1800);
}

// ── round flow ──────────────────────────────────────────────────────────
function startGame() {
  unlock();
  closeSheets();
  Object.assign(game, {
    letter: null, timeLeft: ROUND_MS, score: 0, words: [], used: new Set(),
    combo: 0, lastHitAt: 0, doubleLeft: 0, lastSecond: null,
  });
  el.wordList.innerHTML = '';
  el.emptyState.hidden = false;
  el.input.value = '';
  el.input.disabled = false;
  setStatus('spinning');
  // focus inside the tap gesture so mobile keyboards open right away
  el.input.focus({ preventScroll: true });
  renderScore();
  renderTime();
  renderCombo();
  spin();
}

function spin() {
  setStatus('spinning');
  el.input.placeholder = 'Losuji písmeno…';
  el.orbCaption.textContent = 'losuji';
  el.orb.classList.add('spinning');
  const prev = game.letter;
  let target;
  do target = LETTERS[Math.floor(Math.random() * LETTERS.length)]; while (target === prev);

  let delay = 40;
  let last = prev;
  const step = () => {
    if (delay > 230) {
      showLetter(target);
      land(target);
      return;
    }
    let l;
    do l = LETTERS[Math.floor(Math.random() * LETTERS.length)]; while (l === last);
    last = l;
    showLetter(l);
    sfx.spin();
    delay *= 1.13;
    setTimeout(step, delay);
  };
  step();
}

function showLetter(l) {
  el.letter.textContent = l;
  pulse(el.letter, 'flip');
}

function land(l) {
  game.letter = l;
  el.orb.classList.remove('spinning');
  pulse(el.orb, 'landed');
  el.orbCaption.textContent = 'začni na';
  sfx.land();
  el.input.placeholder = `Slovo na „${l}“…`;
  setStatus('playing');
  if (document.activeElement !== el.input && matchMedia('(pointer: fine)').matches) el.input.focus({ preventScroll: true });
}

function submit() {
  if (game.status !== 'playing') return;
  const raw = el.input.value.trim();
  if (!raw) return;
  const w = lower(raw);
  const L = lower(game.letter);

  let err = null;
  if (!/^[a-záčďéěíňóřšťúůýž]+$/.test(w)) err = 'Jen písmena – bez mezer a číslic.';
  else if (state.lenient ? strip(w[0]) !== strip(L) : w[0] !== L) err = `Slovo musí začínat na „${game.letter}“.`;
  else if (w.length < state.minLen) err = `Aspoň ${state.minLen} písmena.`;
  else if (game.used.has(keyOf(w))) err = 'Tohle slovo už máš.';
  else if (!isWord(w, state.lenient)) err = dict.ready ? 'Tohle slovo ve slovníku není.' : 'Nevypadá jako české slovo.';

  if (err) {
    reject(err);
    return;
  }

  const now = performance.now();
  game.combo = game.combo && now - game.lastHitAt <= COMBO_WINDOW ? game.combo + 1 : 1;
  game.lastHitAt = now;
  accept(w, comboMultiplier(game.combo), false);
  el.input.value = '';
}

function basePoints(w) {
  let p = w.length * 10;
  if (w.length >= 6) p += 15;
  if (w.length >= 8) p += 30;
  if (w.length >= 10) p += 60;
  return p;
}

function accept(w, comboMult, hinted) {
  const mult = comboMult * (game.doubleLeft > 0 ? 2 : 1);
  const pts = Math.round(basePoints(w) * mult);
  game.used.add(keyOf(w));
  game.words.push({ w, pts });
  const before = game.score;
  game.score += pts;
  addWordRow(w, pts, mult, hinted);
  renderScore();
  floater(`+${pts}`, mult >= 2 ? 'hot' : '');
  pulse(el.scoreCard, 'bump');
  pulse(el.form, 'ok');
  sfx.correct(mult);
  if (before < GOAL && game.score >= GOAL) say('Cíl kola splněn! Jeď dál.', 'ok');
  else if (mult > 1 && !hinted) say(`Kombo ×${fmt(mult)}!`, 'ok');
}

function reject(msg) {
  game.combo = 0;
  pulse(el.form, 'shake');
  sfx.error();
  say(msg, 'err');
  if (navigator.vibrate) navigator.vibrate(40);
}

function endGame() {
  setStatus('over');
  game.timeLeft = 0;
  renderTime();
  el.app.classList.remove('urgent');
  el.input.disabled = true;
  el.input.blur();
  el.input.placeholder = 'Konec kola';
  el.orbCaption.textContent = 'konec';
  sfx.end();

  // rewards
  const won = game.score >= GOAL;
  state.winStreak = won ? state.winStreak + 1 : 0;
  state.bestWinStreak = Math.max(state.bestWinStreak, state.winStreak);
  const base = Math.floor(game.score / 10);
  const streakMult = won ? +(1 + 0.2 * Math.min(state.winStreak - 1, 10)).toFixed(1) : 0.5;
  const gameCoins = Math.round(base * streakMult);

  let dailyBonus = 0;
  const today = dayKey();
  if (state.lastPlayed !== today) {
    state.dailyStreak = state.lastPlayed === yesterdayKey() ? state.dailyStreak + 1 : 1;
    state.lastPlayed = today;
    dailyBonus = 20 + 10 * Math.min(state.dailyStreak - 1, 7);
  }

  const record = game.score > state.best && game.score > 0;
  if (record) state.best = game.score;
  state.coins += gameCoins + dailyBonus;
  state.gamesPlayed += 1;
  state.totalWords += game.words.length;
  save();
  renderTop();

  // result sheet
  el.resultKicker.textContent = record ? 'Nový rekord!' : won ? 'Kolo vyhráno' : 'Konec kola';
  el.resultKicker.dataset.kind = record ? 'record' : won ? 'won' : 'lost';
  el.resultTitle.textContent = game.score;
  const longest = game.words.reduce((a, b) => (b.w.length > a.length ? b.w : a), '');
  el.resultSub.textContent = `${game.words.length} ${plural(game.words.length, 'slovo', 'slova', 'slov')} na „${game.letter}“` + (longest ? ` · nejdelší „${longest}“` : '');
  const rows = [
    ['Mince za skóre', `${base}`],
    [won ? `Série výher ${state.winStreak} · ×${fmt(streakMult)}` : `Cíl ${GOAL} nesplněn · ×0,5`, `${gameCoins}`],
  ];
  if (dailyBonus) rows.push([`Denní streak ${state.dailyStreak} ${state.dailyStreak > 1 ? 'dní' : 'den'}`, `+${dailyBonus}`]);
  rows.push(['Celkem mincí', `+${gameCoins + dailyBonus}`]);
  el.resultRows.innerHTML = rows.map(([k, v], i) => `<li class="${i === rows.length - 1 ? 'total' : ''}"><span>${k}</span><b>${i ? icon('coin', 'tiny') : ''}${v}</b></li>`).join('');

  setTimeout(() => {
    openSheet(el.resultSheet);
    if (record) {
      const cs = getComputedStyle(document.documentElement);
      confetti([cs.getPropertyValue('--accent').trim(), cs.getPropertyValue('--accent2').trim(), '#ffffff', '#ffd166']);
      sfx.record();
    }
  }, 650);
  el.startLabel.textContent = 'Hrát znovu';
}

function plural(n, one, few, many) {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}

// ── abilities ───────────────────────────────────────────────────────────
function useAbility(id) {
  const a = ABILITIES.find((x) => x.id === id);
  if (!a) return;
  const btn = el.abilities.querySelector(`[data-ability="${id}"]`);
  if (game.status !== 'playing') return;
  if ((state.abilities[id] || 0) <= 0) {
    if (btn) pulse(btn, 'shake');
    sfx.error();
    say(`${a.name}: nemáš žádné – kup v obchodě.`, 'err');
    return;
  }

  if (id === 'freeze') {
    game.timeLeft += 10_000;
    floater('+10 s', 'ice');
    pulse(el.app, 'frozen');
    sfx.freeze();
    say('Čas zmrazen: +10 sekund', 'ok');
  } else if (id === 'double') {
    game.doubleLeft += 15_000;
    pulse(el.orb, 'charged');
    sfx.power();
    say('Dvojnásobné body na 15 s!', 'ok');
  } else if (id === 'hint') {
    const w = hintFor(lower(game.letter), (x) => game.used.has(keyOf(x)), state.minLen);
    if (!w) { say('Nápověda už nic nenašla.', 'err'); return; }
    accept(w, 1, true);
    say(`Nápověda: „${w}“`, 'ok');
  } else if (id === 'skip') {
    game.combo = 0;
    say('Losuji nové písmeno…', 'ok');
    spin();
  }

  state.abilities[id] -= 1;
  save();
  renderAbilities();
  if (btn) pulse(el.abilities.querySelector(`[data-ability="${id}"]`), 'used');
  el.input.focus({ preventScroll: true });
}

// ── loop ────────────────────────────────────────────────────────────────
let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(250, now - lastFrame);
  lastFrame = now;
  if (game.status === 'playing') {
    game.timeLeft -= dt;
    if (game.doubleLeft > 0) game.doubleLeft = Math.max(0, game.doubleLeft - dt);
    const s = Math.ceil(game.timeLeft / 1000);
    if (s !== game.lastSecond) {
      game.lastSecond = s;
      if (s <= 10 && s > 0) {
        sfx.tick(s <= 3);
        pulse(el.timeCard, 'tick');
      }
    }
    if (game.timeLeft <= 0) endGame();
    renderTime();
    renderCombo(now);
  }
  requestAnimationFrame(frame);
}

// ── sheets: shop / settings / results ───────────────────────────────────
function openSheet(s) {
  closeSheets();
  s.hidden = false;
  requestAnimationFrame(() => s.classList.add('open'));
}
function closeSheets() {
  document.querySelectorAll('.sheet-backdrop').forEach((s) => {
    s.classList.remove('open');
    s.hidden = true;
  });
}

function renderShop() {
  el.shopAbilities.innerHTML = ABILITIES.map((a, i) => {
    const n = state.abilities[a.id] || 0;
    const can = state.coins >= a.price;
    return `<article class="item">
      <span class="item-ico">${icon(a.icon)}</span>
      <div class="item-body"><b>${a.name}</b><small>${a.desc} · klávesa ${i + 1}</small><span class="owned">Vlastníš: ${n}</span></div>
      <button class="buy" data-buy="${a.id}" ${can ? '' : 'disabled'}>${icon('coin', 'tiny')}${a.price}</button>
    </article>`;
  }).join('');

  el.shopThemes.innerHTML = THEMES.map((t) => {
    const owned = state.themes.includes(t.id);
    const active = state.theme === t.id;
    const can = state.coins >= t.price;
    const btn = active
      ? `<button class="buy active" disabled>${icon('check', 'tiny')}Aktivní</button>`
      : owned
        ? `<button class="buy ghost" data-theme-use="${t.id}">Použít</button>`
        : `<button class="buy" data-theme-buy="${t.id}" ${can ? '' : 'disabled'}>${icon('coin', 'tiny')}${t.price}</button>`;
    return `<article class="item theme-item ${active ? 'is-active' : ''}">
      <span class="swatch" style="--s0:${t.sw[0]};--s1:${t.sw[1]};--s2:${t.sw[2]}"></span>
      <div class="item-body"><b>${t.name}</b><small>${t.desc}</small>${owned ? '' : `<span class="owned">${icon('lock', 'tiny')}Zamčeno</span>`}</div>
      ${btn}
    </article>`;
  }).join('');
  renderTop();
}

function buyAbility(id) {
  const a = ABILITIES.find((x) => x.id === id);
  if (!a || state.coins < a.price) return;
  state.coins -= a.price;
  state.abilities[id] = (state.abilities[id] || 0) + 1;
  save();
  sfx.buy();
  pulse(el.coinChip, 'bump');
  renderShop();
  renderAbilities();
}

function buyTheme(id) {
  const t = THEMES.find((x) => x.id === id);
  if (!t || state.coins < t.price || state.themes.includes(id)) return;
  state.coins -= t.price;
  state.themes.push(id);
  save();
  sfx.buy();
  applyTheme(id);
}

function applyTheme(id) {
  const t = THEMES.find((x) => x.id === id) || THEMES[0];
  state.theme = t.id;
  save();
  document.documentElement.dataset.theme = t.id;
  document.querySelector('meta[name="theme-color"]').content = t.meta;
  renderShop();
}

function renderSettings() {
  el.lenientToggle.checked = state.lenient;
  el.minLenSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('active', +b.dataset.v === state.minLen));
  el.dictStatus.textContent = dict.ready
    ? `${dict.size.toLocaleString('cs')} českých tvarů slov, offline v paměti.`
    : dict.failed ? 'Slovník se nenačetl – používám kontrolu struktury slova.' : 'Načítám…';
  el.statsText.textContent = `Her: ${state.gamesPlayed} · slov: ${state.totalWords} · rekord: ${state.best} · nejdelší série výher: ${state.bestWinStreak}`;
}

// ── viewport (mobile keyboard without page jumps) ───────────────────────
function fitViewport() {
  const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  document.documentElement.style.setProperty('--vh', `${h}px`);
  if (window.scrollY) window.scrollTo(0, 0);
}

// ── events ──────────────────────────────────────────────────────────────
function bind() {
  el.startBtn.addEventListener('click', startGame);
  el.resultAgain.addEventListener('click', startGame);
  el.resultShop.addEventListener('click', () => { renderShop(); openSheet(el.shopSheet); });

  el.form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  // keep the input focused (and the mobile keyboard open) when tapping buttons
  for (const n of [el.sendBtn, el.abilities]) n.addEventListener('pointerdown', (e) => { if (game.status !== 'idle') e.preventDefault(); });

  el.abilities.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ability]');
    if (b) useAbility(b.dataset.ability);
  });

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { closeSheets(); return; }
    if ((game.status === 'playing') && /^[1-4]$/.test(e.key)) {
      e.preventDefault();
      useAbility(ABILITIES[+e.key - 1].id);
      return;
    }
    if (e.key === 'Enter' && (game.status === 'idle' || game.status === 'over') && el.shopSheet.hidden && el.settingsSheet.hidden) {
      e.preventDefault();
      startGame();
    }
  });

  el.shopBtn.addEventListener('click', () => { unlock(); renderShop(); openSheet(el.shopSheet); });
  el.settingsBtn.addEventListener('click', () => { renderSettings(); openSheet(el.settingsSheet); });
  el.soundBtn.addEventListener('click', () => {
    state.muted = !state.muted;
    setMuted(state.muted);
    save();
    renderTop();
    if (!state.muted) { unlock(); sfx.correct(); }
    if (game.status === 'playing') el.input.focus({ preventScroll: true });
  });
  el.soundBtn.addEventListener('pointerdown', (e) => { if (game.status === 'playing') e.preventDefault(); });

  document.querySelectorAll('.sheet-backdrop').forEach((s) => {
    s.addEventListener('click', (e) => {
      if (e.target === s || e.target.closest('[data-close]')) closeSheets();
    });
  });

  document.querySelector('.tabs').addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]');
    if (!t) return;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
    el.shopAbilities.hidden = t.dataset.tab !== 'abilities';
    el.shopThemes.hidden = t.dataset.tab !== 'themes';
  });

  el.shopAbilities.addEventListener('click', (e) => {
    const b = e.target.closest('[data-buy]');
    if (b) buyAbility(b.dataset.buy);
  });
  el.shopThemes.addEventListener('click', (e) => {
    const buy = e.target.closest('[data-theme-buy]');
    const use = e.target.closest('[data-theme-use]');
    if (buy) buyTheme(buy.dataset.themeBuy);
    if (use) applyTheme(use.dataset.themeUse);
  });

  el.lenientToggle.addEventListener('change', () => {
    state.lenient = el.lenientToggle.checked;
    save();
    if (state.lenient) prepareLenient();
  });
  el.minLenSeg.addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    state.minLen = +b.dataset.v;
    save();
    renderSettings();
  });
  el.resetBtn.addEventListener('click', () => {
    if (!confirm('Opravdu smazat mince, témata, ability, rekord i streak?')) return;
    reset();
    applyTheme('glass');
    setMuted(state.muted);
    renderTop();
    renderAbilities();
    renderSettings();
  });

  if (window.visualViewport) {
    visualViewport.addEventListener('resize', fitViewport);
    visualViewport.addEventListener('scroll', fitViewport);
  }
  window.addEventListener('resize', fitViewport);
}

// ── boot ────────────────────────────────────────────────────────────────
function boot() {
  hydrateIcons();
  if (navigator.userAgentData?.brands?.some((b) => /Chromium/.test(b.brand))) {
    document.documentElement.classList.add('can-refract');
  }
  if (matchMedia('(pointer: coarse)').matches) document.documentElement.classList.add('touch');
  el.ringBar.style.strokeDasharray = String(RING_C);
  setMuted(state.muted);
  applyTheme(state.theme);
  fitViewport();
  bind();
  setStatus('idle');
  renderTop();
  renderScore();
  renderTime();
  renderCombo();
  requestAnimationFrame(frame);

  loadDictionary().then(() => {
    renderSettings();
    if (state.lenient) prepareLenient();
  });
}

boot();
