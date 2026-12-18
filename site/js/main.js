import { state, save, reset, dayKey, yesterdayKey, liveDailyStreak } from './store.js';
import { sfx, unlock, setMuted, setVolumes, startMusic, stopMusic, setIntensity } from './audio.js';
import { loadDictionary, isWord, isRare, hintFor, skeleton, prepareLenient, strip, dict } from './dict.js';
import { icon, hydrateIcons } from './icons.js';
import { confetti, burst, shockwave, setCalm } from './fx.js';
import { MODES, ABILITIES, THEMES, EFFECTS, BUNDLES, LETTER_SETS, ACHIEVEMENTS, seeded } from './data.js';
import {
  $, fmt, num, plural, pulse, haptic, palette, cssVar, tween, openSheet, closeSheets, closeSheet,
  anySheetOpen, topSheet, bindTabs, selectTab, toast, announce, fly,
} from './ui.js';
import {
  addXp, checkAchievements, ensureQuests, questEvent, questsReady, achievementCount,
  onProgressChange, rank, levelProgress,
} from './progress.js';
import * as meta from './meta.js';
import { initCloud, bindAccount, openAccount, renderAccount, loggedIn, accountName, isAdmin } from './cloud.js';
import { openBoard, bindBoard } from './board.js';
import { openAdmin, bindAdmin } from './admin.js';

// ── config ──────────────────────────────────────────────────────────────
const COMBO_WINDOW = 5_000;
const RING_C = 2 * Math.PI * 92;
const SURVIVAL_CAP = 45_000;
const CHAOS_EVERY = 15_000;
const GOLDEN_POOL = [...'aeioulrnstvkmp'];

const el = {
  app: $('app'), coins: $('coins'), dailyStreak: $('dailyStreak'), streakChip: $('streakChip'), coinChip: $('coinChip'),
  shopBtn: $('shopBtn'), soundBtn: $('soundBtn'), settingsBtn: $('settingsBtn'), pauseBtn: $('pauseBtn'), profileBtn: $('profileBtn'),
  lvlRing: $('lvlRing'), lvlNum: $('lvlNum'), playerName: $('playerName'), rankName: $('rankName'),
  score: $('score'), scoreCard: $('scoreCard'), scoreLabel: $('scoreLabel'), goalBar: $('goalBar'), goalText: $('goalText'),
  time: $('time'), timeLabel: $('timeLabel'), timeCard: $('timeCard'), ringBar: $('ringBar'), ringHead: $('ringHead'),
  stage: $('stage'), orb: $('orb'), orbWrap: $('orbWrap'), reel: $('reel'), letter: $('letter'), orbCaption: $('orbCaption'),
  floaters: $('floaters'), combo: $('combo'), comboMult: $('comboMult'), comboBar: $('comboBar'), badges: $('badges'),
  form: $('entryForm'), input: $('wordInput'), sendBtn: $('sendBtn'), feedback: $('feedback'), eventChip: $('eventChip'),
  lobby: $('lobby'), tabbar: $('tabbar'), tabPill: $('tabPill'), moreTab: $('moreTab'), moreSheet: $('moreSheet'), accountSheet: $('accountSheet'), modeDesc: $('modeDesc'), startBtn: $('startBtn'), startLabel: $('startLabel'),
  abilities: $('abilities'), wordList: $('wordList'), wordCount: $('wordCount'), best: $('best'), wordsTitle: $('wordsTitle'),
  countdown: $('countdown'),
  shopSheet: $('shopSheet'), settingsSheet: $('settingsSheet'), resultSheet: $('resultSheet'), profileSheet: $('profileSheet'),
  questsSheet: $('questsSheet'), wheelSheet: $('wheelSheet'), pauseSheet: $('pauseSheet'), partySheet: $('partySheet'),
  handoffSheet: $('handoffSheet'), helpSheet: $('helpSheet'), resultAgain: $('resultAgain'),
};

// ── game state ──────────────────────────────────────────────────────────
const game = {
  status: 'idle', // idle | countdown | spinning | playing | paused | over
  conf: null,
  party: null,
  letter: null,
  letters: [],
  reelPos: 0,
};

const lower = (s) => s.toLocaleLowerCase('cs');
const keyOf = (w) => (state.settings.lenient ? strip(w) : w);
const modeOf = (id) => MODES.find((m) => m.id === id) || MODES[0];

function dailyLetter() {
  const r = seeded(`daily-${dayKey()}`);
  return LETTER_SETS.easy[Math.floor(r() * LETTER_SETS.easy.length)];
}

// Everything that depends on the chosen mode + settings
function modeConf(id = state.mode) {
  const m = modeOf(id);
  const s = state.settings;
  const sec = id === 'zen' ? Infinity : (m.time ?? s.roundSec);
  const goal = id === 'zen' || id === 'party' ? 0
    : id === 'survival' ? 250
      : id === 'sprint' ? 120
        : id === 'daily' ? 150
          : Math.round((150 * sec) / 60 / 10) * 10;
  const letterSet = id === 'daily' ? 'easy' : s.letters;
  return {
    id, name: m.name, icon: m.icon, ms: sec * 1000, sec, goal,
    timed: id !== 'zen',
    ptsMult: m.ptsMult || 1,
    coinMult: (m.coinMult || 1) * (letterSet === 'hard' ? 1.5 : 1),
    minLen: id === 'daily' ? Math.max(3, s.minLen) : s.minLen,
    letters: LETTER_SETS[letterSet],
    forced: id === 'daily' ? dailyLetter() : null,
  };
}

function setStatus(s) {
  game.status = s;
  el.app.dataset.status = s;
  renderAbilities();
  if (s === 'idle' || s === 'over') requestAnimationFrame(renderTabbar);
}

// ── rendering: top bar + lobby ──────────────────────────────────────────
let shownCoins = state.coins;
function renderTop() {
  if (shownCoins !== state.coins) {
    tween(el.coins, state.coins, { from: shownCoins, dur: 600 });
    if (state.coins > shownCoins) pulse(el.coinChip, 'bump');
    shownCoins = state.coins;
  } else el.coins.textContent = num(state.coins);
  document.querySelectorAll('.coins-mirror').forEach((n) => (n.textContent = num(state.coins)));
  const ds = liveDailyStreak();
  el.dailyStreak.textContent = ds;
  el.streakChip.classList.toggle('lit', state.lastPlayed === dayKey());
  el.streakChip.title = state.lastPlayed === dayKey() ? `Denní streak ${ds} – dnes splněno` : `Denní streak ${ds} – zahraj si dnes a prodluž ho`;
  el.best.textContent = num(state.best);
  el.soundBtn.innerHTML = icon(state.muted ? 'mute' : 'volume');
  el.soundBtn.setAttribute('aria-pressed', String(!state.muted));
  el.lvlNum.textContent = state.level;
  meta.renderLevelRing(el.lvlRing);
  el.playerName.textContent = state.settings.name || 'Hráč';
  el.rankName.textContent = rank();
}

function renderLobby() {
  const today = dayKey();
  renderTabbar();
  const c = modeConf();
  const bits = [];
  if (c.id === 'daily') bits.push(`písmeno dne <b>${c.forced}</b>`, state.dailyDone === today ? 'odměna už vybrána' : '+100 mincí');
  else if (c.id === 'zen') bits.push('bez času');
  else if (c.id === 'survival') bits.push('start 20 s', '+2 s za slovo');
  else bits.push(`${c.sec} s`);
  if (c.goal) bits.push(`cíl ${c.goal}`);
  if (c.id === 'party') bits.push(`${state.partyCount} hráči`, `${c.sec} s na tah`);
  bits.push(`min. ${c.minLen} písm.`);
  el.modeDesc.innerHTML = `<span class="md-name">${modeOf(c.id).desc}</span><span class="md-bits">${bits.join(' · ')}</span>`;
  el.startLabel.textContent = game.status === 'over' ? 'Hrát znovu' : c.id === 'party' ? 'Nastavit párty' : 'Hrát';

  const qs = ensureQuests();
  const ready = questsReady();
  $('questsSub').textContent = ready ? `${ready} k vyzvednutí` : `${qs.list.filter((q) => q.claimed).length}/3 hotovo`;
  $('questsDot').hidden = !ready && !(qs.list.every((q) => q.claimed) && !qs.bonusClaimed);
  const free = state.wheelDay !== today;
  $('wheelSub').textContent = free ? 'zdarma!' : 'zítra zdarma';
  $('wheelDot').hidden = !free;
  $('achSub').textContent = `${achievementCount()}/${ACHIEVEMENTS.length}`;
  $('moreDot').hidden = $('questsDot').hidden && $('wheelDot').hidden;
  renderMore();
}

// ── bottom tab bar + "Více" sheet ──────────────────────────────────────
const TAB_MODES = ['classic', 'sprint', 'survival', 'chaos'];
const MORE_MODES = MODES.filter((m) => !TAB_MODES.includes(m.id));

function renderTabbar() {
  const inMore = !TAB_MODES.includes(state.mode);
  for (const b of el.tabbar.querySelectorAll('.tb')) {
    const on = b.dataset.mode ? b.dataset.mode === state.mode : inMore;
    b.classList.toggle('active', on);
    b.setAttribute('aria-current', on ? 'true' : 'false');
  }
  // the "Více" tab wears the chosen extra mode so the player sees what is selected
  const m = inMore ? modeOf(state.mode) : null;
  el.moreTab.querySelector('.ico').innerHTML = icon(m ? m.icon : 'more');
  el.moreTab.querySelector('.tb-l').textContent = m ? (m.id === 'daily' ? 'Denní' : m.name) : 'Více';
  movePill(el.tabbar.querySelector('.tb.active'));
}

function movePill(b) {
  if (!b) return;
  el.tabPill.style.setProperty('--x', `${b.offsetLeft}px`);
  el.tabPill.style.setProperty('--w', `${b.offsetWidth}px`);
}

function renderMore() {
  const today = dayKey();
  $('moreModes').innerHTML = MORE_MODES.map((m) => {
    const done = m.id === 'daily' && state.dailyDone === today;
    const sub = m.id === 'daily' ? (done ? 'dnes splněno ✓' : `písmeno dne ${dailyLetter()} · +100 mincí`) : m.desc;
    return `<button class="more-mode glass ${state.mode === m.id ? 'active' : ''}" data-mode="${m.id}">
      <span class="mm-ico">${icon(m.icon)}</span><span><b>${m.name}</b><small>${sub}</small></span>${state.mode === m.id ? `<i class="mm-on">${icon('check')}</i>` : ''}</button>`;
  }).join('');
  $('moreQuests').textContent = $('questsSub').textContent;
  $('moreWheel').textContent = $('wheelSub').textContent;
  $('moreAch').textContent = $('achSub').textContent;
  $('moreStats').textContent = `${state.stats.games} ${plural(state.stats.games, 'kolo', 'kola', 'kol')}`;
  renderAccountBits();
  renderRecent();
}

function renderAccountBits() {
  const on = loggedIn();
  $('moreAcc').textContent = on ? accountName() : 'přihlásit se';
  $('accStatus').textContent = on ? `Přihlášen/a jako ${accountName()} – postup se ukládá do cloudu.` : 'Nepřihlášen – postup jen v tomto zařízení.';
  $('accBanner').hidden = on;
  $('accBanner').innerHTML = `<span class="ab-cloud">${icon('cloud')}</span><span><b>Hraj na mobilu i na PC</b><small>Vytvoř si účet zdarma a postup se bude synchronizovat.</small></span><span class="ab-go">Přihlásit</span>`;
  el.profileBtn.classList.toggle('cloud-on', on);
  $('moreAdmin').hidden = !isAdmin();
  $('moreInstall').hidden = standalone();
  if (!el.accountSheet.hidden) renderAccount();
}

function selectMode(id) {
  if (game.status !== 'idle' && game.status !== 'over') return;
  if (id === state.mode) return;
  state.mode = id;
  save();
  sfx.pop();
  haptic(8);
  if (game.status === 'over') { setStatus('idle'); resetIdle(); }
  el.app.dataset.mode = id;
  renderLobby();
  renderTime();
  pulse(el.orb, 'bump');
}

function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'teď';
  if (m < 60) return `před ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `před ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'včera' : `před ${d} dny`;
}

function renderRecent() {
  const rows = state.stats.history.slice(-5).reverse();
  $('recent').innerHTML = rows.length ? `<h3>Poslední kola</h3>${rows.map((r, i) => {
    const m = modeOf(r.mode);
    return `<div class="recent-row" style="--i:${i}"><span class="r-letter">${r.letter}</span><span class="r-mode">${icon(m.icon)}${m.name}<small>${r.words} ${plural(r.words, 'slovo', 'slova', 'slov')} · ${ago(r.t)}</small></span><b>${num(r.score)}</b></div>`;
  }).join('')}` : '';
}

function refreshAll() {
  renderTop();
  renderLobby();
  renderAbilities();
}

// ── rendering: in-round ─────────────────────────────────────────────────
function renderScore(animate = true) {
  tween(el.score, game.score, animate ? { dur: 380 } : { from: game.score, dur: 1 });
  const goal = game.conf?.goal || 0;
  const p = goal ? Math.min(1, game.score / goal) : 0;
  el.goalBar.style.width = `${p * 100}%`;
  el.scoreCard.classList.toggle('goal-met', goal > 0 && game.score >= goal);
  el.scoreCard.classList.toggle('no-goal', !goal);
  el.goalText.textContent = !goal ? (game.party ? game.party.players[game.party.idx]?.name || '' : 'bez cíle') : game.score >= goal ? 'cíl splněn' : `cíl ${goal}`;
  el.wordCount.textContent = game.words?.length || 0;
}

function renderTime() {
  const c = game.conf;
  if (!c) {
    const sec = modeConf().sec;
    el.time.textContent = sec === Infinity ? '∞' : sec;
    setRing(1);
    return;
  }
  if (!c.timed) {
    el.time.textContent = '∞';
    setRing(1);
    return;
  }
  const s = Math.max(0, Math.ceil(game.timeLeft / 1000));
  if (el.time.textContent !== String(s)) el.time.textContent = s;
  const cap = c.id === 'survival' ? 30_000 : game.maxTime;
  setRing(Math.max(0, Math.min(1, game.timeLeft / cap)));
  const urgent = game.status === 'playing' && game.timeLeft <= 10_000;
  if (urgent !== el.app.classList.contains('urgent')) {
    el.app.classList.toggle('urgent', urgent);
    document.documentElement.classList.toggle('urgent', urgent);
    syncMusic();
  }
}

function setRing(p) {
  el.ringBar.style.strokeDashoffset = String(RING_C * (1 - p));
  const a = 2 * Math.PI * p;
  el.ringHead.setAttribute('cx', (100 + 92 * Math.cos(a)).toFixed(2));
  el.ringHead.setAttribute('cy', (100 + 92 * Math.sin(a)).toFixed(2));
  el.ringHead.style.opacity = p > 0.003 && p < 0.997 ? 1 : 0;
}

function comboMultiplier(c) {
  if (c >= 8) return 3;
  if (c >= 5) return 2;
  if (c >= 3) return 1.5;
  return 1;
}
const comboLevel = (m) => (m >= 3 ? 3 : m >= 2 ? 2 : m > 1 ? 1 : 0);

function renderCombo(now = performance.now()) {
  if (!game.conf) {
    el.comboMult.textContent = '×1';
    el.comboBar.style.width = '0%';
    el.combo.dataset.level = 0;
    el.badges.innerHTML = '<span class="muted">kombo</span>';
    return;
  }
  const left = game.combo ? Math.max(0, 1 - (now - game.lastHitAt) / COMBO_WINDOW) : 0;
  if (game.combo && left === 0 && game.status === 'playing') {
    game.combo = 0;
    setFever(false);
  }
  const m = comboMultiplier(game.combo);
  const txt = `×${fmt(m)}`;
  if (el.comboMult.textContent !== txt) el.comboMult.textContent = txt;
  el.comboBar.style.width = `${left * 100}%`;
  el.combo.dataset.level = comboLevel(m);
  const badges = [];
  if (game.doubleLeft > 0) badges.push(`<span class="badge dbl">${icon('zap')}×2 ${Math.ceil(game.doubleLeft / 1000)}s</span>`);
  if (game.shield) badges.push(`<span class="badge shield">${icon('shield')}štít</span>`);
  if (game.conf.id === 'chaos' && game.status === 'playing') badges.push(`<span class="badge chaos">${icon('shuffle')}${Math.ceil((CHAOS_EVERY - game.sinceLetter) / 1000)}s</span>`);
  const html = badges.join('') || (game.combo >= 2 ? `<span class="muted">série ${game.combo}</span>` : '<span class="muted">kombo</span>');
  if (el.badges.innerHTML !== html) el.badges.innerHTML = html;
}

function renderEventChip(now = performance.now()) {
  const parts = [];
  const ev = game.event;
  if (ev) {
    const left = Math.max(0, ev.until - game.elapsed);
    const p = left / ev.dur;
    let text = '';
    if (ev.type === 'golden') text = `Zlaté <b>${ev.letter.toUpperCase()}</b> · slovo s ním kdekoli ×1,5`;
    if (ev.type === 'long') text = `Výzva: slovo s <b>${ev.need}+</b> písmeny · +${ev.bonus}`;
    if (ev.type === 'speed') text = `Výzva: <b>${ev.count}/${ev.need}</b> slova rychle · +${ev.bonus}`;
    parts.push(`<span class="ev ${ev.type}" style="--p:${p.toFixed(3)}">${icon(ev.type === 'golden' ? 'star' : ev.type === 'long' ? 'ruler' : 'zap')}<span>${text}</span><i>${Math.ceil(left / 1000)}</i></span>`);
  }
  if (game.reveal && game.reveal.until > now) {
    parts.push(`<span class="ev reveal">${icon('search')}<span>Lupa: <b class="mono">${skeleton(game.reveal.w)}</b></span></span>`);
  }
  const html = parts.join('');
  if (el.eventChip.innerHTML !== html) el.eventChip.innerHTML = html;
  el.eventChip.hidden = !html;
}

function renderAbilities() {
  const playing = game.status === 'playing';
  el.abilities.innerHTML = ABILITIES.map((a, i) => {
    const n = state.abilities[a.id] || 0;
    const blocked = a.id === 'freeze' && game.conf && !game.conf.timed;
    const off = !playing || n <= 0 || blocked;
    return `<button class="ability glass ${n <= 0 ? 'empty' : ''}" data-ability="${a.id}" ${off ? 'aria-disabled="true"' : ''} title="${a.name} – ${a.desc} (klávesa ${i + 1})">
      <span class="ab-ico">${icon(a.icon)}</span>
      <span class="ab-name">${a.short}</span>
      <span class="ab-count">${n}</span>
      <kbd>${i + 1}</kbd>
    </button>`;
  }).join('');
}

function buildReel(letters) {
  const n = letters.length;
  el.reel.innerHTML = letters.map((l, i) => `<span style="--a:${(i * 360) / n}deg">${l}</span>`).join('');
}

function addWordRow(word, pts, mult, tags) {
  const li = document.createElement('li');
  li.className = `word-row ${tags.includes('rare') ? 'rare' : ''} ${tags.includes('golden') ? 'golden' : ''}`;
  const chips = [];
  if (tags.includes('hint')) chips.push(`<i class="tag hint">${icon('bulb')}</i>`);
  if (tags.includes('rare')) chips.push(`<i class="tag rare" title="Vzácné slovo ×1,25">${icon('gem')}</i>`);
  if (tags.includes('golden')) chips.push(`<i class="tag gold" title="Zlaté písmeno ×1,5">${icon('star')}</i>`);
  li.innerHTML = `
    <span class="w">${word}</span>${chips.join('')}<span class="pts">+${pts}</span>${mult > 1 ? `<span class="mult">×${fmt(+mult.toFixed(2))}</span>` : ''}`;
  li.title = `${word} · ${word.length} písmen · +${pts}`;
  el.wordList.prepend(li);
  el.wordList.scrollTo({ top: 0, behavior: 'smooth' });
}

function floater(text, cls = '') {
  const f = document.createElement('span');
  f.className = `floater ${cls}`;
  f.textContent = text;
  f.style.setProperty('--dx', `${(Math.random() - 0.5) * 70}px`);
  el.floaters.append(f);
  f.addEventListener('animationend', () => f.remove());
}

let feedbackTimer;
function say(msg, kind = 'err', ms = 1800) {
  el.feedback.textContent = msg;
  el.feedback.dataset.kind = kind;
  el.feedback.classList.add('show');
  clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => el.feedback.classList.remove('show'), ms);
}

const orbCenter = () => {
  const r = el.orb.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
};

function setFever(on) {
  if (on === el.app.classList.contains('fever')) return;
  el.app.classList.toggle('fever', on);
  document.documentElement.classList.toggle('fever', on);
  syncMusic();
}

function syncMusic() {
  setIntensity(el.app.classList.contains('fever') ? 2 : el.app.classList.contains('urgent') ? 1 : 0);
}

// ── round flow ──────────────────────────────────────────────────────────
function resetRound() {
  Object.assign(game, {
    letter: null, timeLeft: game.conf.ms, maxTime: game.conf.ms, elapsed: 0, score: 0, words: [], used: new Set(),
    combo: 0, maxCombo: 0, lastHitAt: 0, doubleLeft: 0, shield: false, lastSecond: null,
    mistakes: 0, attempts: 0, rare: 0, abilitiesUsed: 0, hits: [], burst: false, letterPts: {},
    event: null, eventQueue: planEvents(game.conf), eventsSeen: 0, reveal: null, sinceLetter: 0, spinTimer: 0,
  });
  game.letters = game.conf.letters;
  buildReel(game.letters);
  el.wordList.innerHTML = '';
  el.wordsTitle.textContent = game.party ? `Slova – ${game.party.players[game.party.idx].name}` : 'Slova v kole';
  el.input.value = '';
  el.input.disabled = false;
  el.app.classList.remove('urgent', 'fever');
  document.documentElement.classList.remove('urgent', 'fever');
  el.app.dataset.mode = game.conf.id;
  el.timeLabel.textContent = game.conf.id === 'zen' ? 'Zen' : game.conf.id === 'survival' ? 'Přežití' : 'Čas';
  el.scoreLabel.textContent = game.party ? game.party.players[game.party.idx].name : 'Skóre';
  renderScore(false);
  renderTime();
  renderCombo();
  renderEventChip();
}

function planEvents(c) {
  const q = [];
  if (c.id === 'zen') for (let t = 30_000; t < 3_600_000; t += 40_000) q.push(t);
  else if (c.id === 'survival') for (let t = 12_000; t < 600_000; t += 22_000) q.push(t);
  else {
    // first event around 8 s in, then one every ~16 s while there is time left
    for (let t = 8_000 + Math.random() * 3_000; t < c.ms - 6_000; t += 15_000 + Math.random() * 3_000) q.push(t);
  }
  return q;
}

function startGame() {
  if (game.status !== 'idle' && game.status !== 'over') return;
  unlock();
  closeSheets();
  game.conf = modeConf();
  if (game.conf.id === 'party') {
    openParty();
    return;
  }
  game.party = null;
  // focus inside the tap gesture so mobile keyboards open right away
  el.input.disabled = false;
  el.input.focus({ preventScroll: true });
  startRound();
}

function startRound() {
  resetRound();
  startMusic();
  if (state.settings.countdown) countdown(() => spin(false));
  else spin(false);
}

function countdown(done) {
  setStatus('countdown');
  el.input.placeholder = 'Připrav se…';
  el.orbCaption.textContent = 'připrav se';
  el.letter.textContent = '?';
  let n = 3;
  const tick = () => {
    if (game.status !== 'countdown') return;
    if (n === 0) {
      el.letter.classList.remove('cd-pop');
      done();
      return;
    }
    el.letter.textContent = n;
    pulse(el.letter, 'cd-pop');
    pulse(el.orbWrap.querySelector('.ring'), 'ring-pulse');
    sfx.count(n);
    haptic(15);
    n--;
    setTimeout(tick, 620);
  };
  tick();
}

function pickLetter(prev) {
  if (game.conf.forced && !prev) return game.conf.forced;
  const L = game.letters;
  let t;
  do t = L[Math.floor(Math.random() * L.length)]; while (t === prev && L.length > 1);
  return t;
}

function spin(fast) {
  setStatus('spinning');
  el.app.classList.add('reeling');
  el.input.placeholder = 'Losuji písmeno…';
  el.orbCaption.textContent = 'losuji';
  el.orb.classList.add('spinning');
  const L = game.letters;
  const n = L.length;
  const target = pickLetter(game.letter);
  let pos = game.reelPos % n;
  const offset = (((L.indexOf(target) - pos) % n) + n) % n;
  // a whole lap plus the offset always ends exactly on the target
  const total = n + offset;
  const spans = el.reel.children;
  let i = 0;
  const step = () => {
    i++;
    pos = (pos + 1) % n;
    for (const s of el.reel.querySelectorAll('.hot, .trail')) s.classList.remove('hot', 'trail');
    spans[pos]?.classList.add('hot');
    spans[(pos - 1 + n) % n]?.classList.add('trail');
    el.letter.textContent = L[pos];
    pulse(el.letter, 'flip');
    sfx.spin(i);
    if (i >= total) {
      game.reelPos = pos;
      land(target);
      return;
    }
    const k = i / total;
    game.spinTimer = setTimeout(step, (fast ? 16 : 22) + (fast ? 170 : 260) * k ** 3);
  };
  step();
}

function land(l) {
  game.letter = l;
  game.sinceLetter = 0;
  // orb and reel always show the letter the game validates against
  const idx = game.letters.indexOf(l);
  if (idx >= 0) game.reelPos = idx;
  for (const s of el.reel.querySelectorAll('.hot, .trail, .chosen')) s.classList.remove('hot', 'trail', 'chosen');
  el.reel.children[idx]?.classList.add('hot', 'chosen');
  el.letter.textContent = l;
  el.orb.classList.remove('spinning');
  pulse(el.orb, 'landed');
  setTimeout(() => el.app.classList.remove('reeling'), 520);
  el.orbCaption.textContent = 'začni na';
  sfx.land();
  haptic([10, 30, 20]);
  const [x, y] = orbCenter();
  shockwave(x, y, cssVar('--accent'), el.orb.offsetWidth * 0.9);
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
  const c = game.conf;
  game.attempts++;

  let err = null;
  if (!/^[a-záčďéěíňóřšťúůýž]+$/.test(w)) err = 'Jen písmena – bez mezer a číslic.';
  else if (state.settings.lenient ? strip(w[0]) !== strip(L) : w[0] !== L) err = `Slovo musí začínat na „${game.letter}“.`;
  else if (w.length < c.minLen) err = `Aspoň ${c.minLen} ${plural(c.minLen, 'písmeno', 'písmena', 'písmen')}.`;
  else if (game.used.has(keyOf(w))) err = 'Tohle slovo už máš.';
  else if (!isWord(w, state.settings.lenient)) err = dict.ready ? 'Tohle slovo ve slovníku není.' : 'Nevypadá jako české slovo.';

  if (err) {
    reject(err);
    return;
  }

  const now = performance.now();
  game.combo = game.combo && now - game.lastHitAt <= COMBO_WINDOW ? game.combo + 1 : 1;
  game.lastHitAt = now;
  game.maxCombo = Math.max(game.maxCombo, game.combo);
  game.hits = [...game.hits.filter((t) => now - t < 8000), now];
  if (game.hits.length >= 5) game.burst = true;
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
  const c = game.conf;
  const rare = !hinted && isRare(w);
  // diacritics count too: ř, ě, á… match the golden r, e, a
  const golden = game.event?.type === 'golden' && strip(w).includes(game.event.letter);
  const mult = comboMult * (game.doubleLeft > 0 ? 2 : 1) * c.ptsMult * (rare ? 1.25 : 1) * (golden ? 1.5 : 1);
  const pts = Math.round(basePoints(w) * mult);
  const prevLevel = comboLevel(comboMultiplier(Math.max(0, game.combo - 1)));
  game.used.add(keyOf(w));
  game.words.push({ w, pts });
  if (rare) game.rare++;
  game.letterPts[game.letter] = (game.letterPts[game.letter] || 0) + pts;
  const before = game.score;
  game.score += pts;

  const tags = [];
  if (hinted) tags.push('hint');
  if (rare) tags.push('rare');
  if (golden) tags.push('golden');
  addWordRow(w, pts, mult, tags);
  fly(w, el.input, el.wordList, rare ? 'rare' : golden ? 'gold' : '');
  renderScore();
  floater(`+${pts}`, mult >= 2 ? 'hot' : rare ? 'rare' : '');
  if (golden) {
    floater(`★ zlaté ×1,5`, 'gold');
    pulse(el.eventChip, 'bump');
    sfx.rare();
  }
  pulse(el.scoreCard, 'bump');
  pulse(el.form, 'ok');
  pulse(el.orb, 'gulp');
  sfx.correct(mult);
  if (rare) sfx.rare();
  haptic(12);

  const [x, y] = orbCenter();
  burst(x, y, state.effect, { colors: golden ? ['#ffd36b', '#fff1b8', '#ffb13d'] : palette(), word: w, power: Math.min(2.2, 0.8 + mult * 0.35) });

  // survival: every word buys time
  if (c.id === 'survival') {
    const add = 2000 + (w.length >= 7 ? 1000 : 0);
    game.timeLeft = Math.min(SURVIVAL_CAP, game.timeLeft + add);
    floater(`+${add / 1000} s`, 'ice');
  }

  // event progress
  const ev = game.event;
  if (ev && ev.type === 'long' && w.length >= ev.need) completeEvent();
  if (ev && ev.type === 'speed' && ++ev.count >= ev.need) completeEvent();
  if (game.reveal && keyOf(game.reveal.w) === keyOf(w)) game.reveal = null;

  // combo announcements
  const lvl = comboLevel(comboMultiplier(game.combo));
  if (!hinted && lvl > prevLevel) {
    if (lvl === 3) {
      announce('FEVER ×3', 'fever', 'všechno za trojnásobek!');
      sfx.fever();
      setFever(true);
      haptic([20, 30, 40]);
    } else {
      announce(`KOMBO ×${fmt(comboMultiplier(game.combo))}`, `lvl${lvl}`);
      sfx.combo(lvl);
    }
  } else if (w.length >= 10 && !hinted) {
    announce('MEGA SLOVO', 'mega', `${w.length} písmen`);
    burst(x, y, 'stars', { colors: palette(), power: 2 });
  }

  if (c.goal && before < c.goal && game.score >= c.goal) {
    announce('CÍL SPLNĚN', 'goal', 'teď sbírej hvězdy');
    sfx.achievement();
  } else if (golden) say(`Zlaté písmeno! ×1,5`, 'gold');
  else if (rare) say('Vzácné slovo! ×1,25', 'rare');

  questEvent('word');
  if (w.length >= 8) questEvent('long');
  if (rare) questEvent('rare');
  questEvent('combo', Math.floor(comboMultiplier(game.combo)));
  if (lvl < 3) setFever(false);
}

function reject(msg) {
  game.mistakes++;
  if (game.shield && game.combo > 0) {
    game.shield = false;
    sfx.shieldHit();
    say(`${msg} Štít ochránil kombo.`, 'err');
    pulse(el.form, 'shake');
    return;
  }
  game.combo = 0;
  setFever(false);
  pulse(el.form, 'shake');
  sfx.error();
  say(msg, 'err');
  haptic(40);
}

// ── events (golden letter, challenges) ──────────────────────────────────
function startEvent() {
  game.eventQueue.shift();
  // the first event of a round is always the golden letter, later ones lean golden too
  const types = ['golden', 'golden', 'long', 'speed'];
  const type = game.eventsSeen++ ? types[Math.floor(Math.random() * types.length)] : 'golden';
  const L = lower(game.letter || 'a');
  if (type === 'golden') {
    const pool = GOLDEN_POOL.filter((x) => x !== L);
    const letter = pool[Math.floor(Math.random() * pool.length)];
    game.event = { type, letter, dur: 12_000, until: game.elapsed + 12_000 };
    announce(`ZLATÉ PÍSMENO ${letter.toUpperCase()}`, 'gold', 'slova, která ho obsahují ×1,5');
  } else if (type === 'long') {
    game.event = { type, need: 7, bonus: 80, dur: 10_000, until: game.elapsed + 10_000 };
    announce('VÝZVA', 'event', 'slovo se 7+ písmeny do 10 s = +80');
  } else {
    game.event = { type, need: 3, count: 0, bonus: 60, dur: 8_000, until: game.elapsed + 8_000 };
    announce('VÝZVA', 'event', '3 slova za 8 s = +60');
  }
  sfx.event();
  haptic([10, 20, 10]);
}

function completeEvent() {
  const ev = game.event;
  game.event = null;
  game.score += ev.bonus;
  renderScore();
  floater(`+${ev.bonus}`, 'hot');
  announce('VÝZVA SPLNĚNA', 'goal', `+${ev.bonus} bodů`);
  sfx.achievement();
  if (game.conf.id === 'survival') { game.timeLeft = Math.min(SURVIVAL_CAP, game.timeLeft + 5000); floater('+5 s', 'ice'); }
  const [x, y] = orbCenter();
  burst(x, y, 'stars', { colors: palette(), power: 2 });
}

function expireEvent() {
  const ev = game.event;
  game.event = null;
  if (ev.type !== 'golden') say('Výzva nesplněna.', 'err');
}

// ── pause ───────────────────────────────────────────────────────────────
function pause() {
  if (game.status !== 'playing') return;
  setStatus('paused');
  stopMusic();
  $('pauseSub').textContent = game.conf.timed ? `Čas stojí na ${Math.ceil(game.timeLeft / 1000)} s. Písmeno ${game.letter} zůstává.` : `Zen kolo: ${game.words.length} slov, ${num(game.score)} bodů.`;
  $('quitLabel').textContent = game.conf.timed ? 'Ukončit kolo' : 'Ukončit a sečíst';
  openSheet(el.pauseSheet);
}

function resume() {
  if (game.status !== 'paused') return;
  closeSheets();
  setStatus('playing');
  game.lastHitAt = performance.now() - Math.min(COMBO_WINDOW, performance.now() - game.lastHitAt);
  startMusic();
  el.input.focus({ preventScroll: true });
}

// ── round end + rewards ─────────────────────────────────────────────────
function endRound() {
  if (game.status === 'over' || game.status === 'idle') return;
  clearTimeout(game.spinTimer);
  setStatus('over');
  stopMusic();
  setFever(false);
  el.app.classList.remove('urgent', 'reeling');
  document.documentElement.classList.remove('urgent');
  el.countdown.innerHTML = '';
  el.input.disabled = true;
  el.input.blur();
  el.input.placeholder = 'Konec kola';
  el.orbCaption.textContent = 'konec';
  game.event = null;
  game.reveal = null;
  renderEventChip();
  renderTime();
  sfx.end();

  if (game.party) {
    const p = game.party.players[game.party.idx];
    Object.assign(p, { score: game.score, words: game.words.length, letter: game.letter || '', best: longestWord() });
    recordStats();
    game.party.idx++;
    if (game.party.idx < game.party.players.length) setTimeout(showHandoff, 900);
    else setTimeout(finishParty, 900);
    return;
  }
  finishGame();
}

const longestWord = () => game.words.reduce((a, b) => (b.w.length > a.length ? b.w : a), '');

function recordStats() {
  const st = state.stats;
  const c = game.conf;
  st.games += 1;
  st.words += game.words.length;
  st.attempts += game.attempts;
  st.valid += game.words.length;
  st.scoreSum += game.score;
  st.rare += game.rare;
  st.abilities += game.abilitiesUsed;
  const lw = longestWord();
  if (lw.length > (st.longest || '').length) st.longest = lw;
  st.modes[c.id] = (st.modes[c.id] || 0) + 1;
  st.modeBest[c.id] = Math.max(st.modeBest[c.id] || 0, game.score);
  // leaderboard: only rounds everyone plays under the same conditions
  const ranked = !game.party && (c.id === 'sprint' || c.id === 'survival' || ((c.id === 'classic' || c.id === 'chaos') && c.sec === 60));
  if (ranked) st.ranked = { ...st.ranked, [c.id]: Math.max(st.ranked?.[c.id] || 0, game.score) };
  for (const [l, p] of Object.entries(game.letterPts)) st.letters[l] = Math.max(st.letters[l] || 0, p);
  if (game.letter && !game.letterPts[game.letter]) st.letters[game.letter] = st.letters[game.letter] || 0;
  st.history.push({ t: Date.now(), mode: c.id, score: game.score, words: game.words.length, letter: game.letter || '?' });
  if (st.history.length > 30) st.history.splice(0, st.history.length - 30);

  // daily streak + quests that count every round
  questEvent('game');
  questEvent('score', game.score);
  if (c.id === 'sprint') questEvent('sprint');
  if (c.id === 'survival') questEvent('survive', Math.floor(game.elapsed / 1000));
}

function dailyStreakBonus() {
  const today = dayKey();
  if (state.lastPlayed === today) return 0;
  state.dailyStreak = state.lastPlayed === yesterdayKey() ? state.dailyStreak + 1 : 1;
  state.lastPlayed = today;
  return 20 + 10 * Math.min(state.dailyStreak - 1, 7);
}

function finishGame() {
  const c = game.conf;
  const lvlBefore = { level: state.level, p: levelProgress() };
  recordStats();

  const won = c.goal > 0 && game.score >= c.goal;
  if (c.goal) {
    state.winStreak = won ? state.winStreak + 1 : 0;
    state.bestWinStreak = Math.max(state.bestWinStreak, state.winStreak);
  }
  const base = Math.floor(game.score / 10);
  const streakMult = !c.goal ? 1 : won ? +(1 + 0.2 * Math.min(state.winStreak - 1, 10)).toFixed(1) : 0.5;
  const gameCoins = Math.round(base * streakMult * c.coinMult);
  const dailyBonus = dailyStreakBonus();
  let challenge = 0;
  if (c.id === 'daily' && game.score > 0) {
    const today = dayKey();
    if (state.dailyBest.day !== today) state.dailyBest = { day: today, score: 0 };
    state.dailyBest.score = Math.max(state.dailyBest.score, game.score);
    if (state.dailyDone !== today) { state.dailyDone = today; challenge = 100; }
    questEvent('daily');
  }
  if (won) questEvent('win');

  const record = game.score > state.best && game.score > 0;
  if (record) state.best = game.score;
  state.coins += gameCoins + dailyBonus + challenge;
  const xp = Math.round(game.score / 6 + game.words.length * 2 + (won ? 40 : 0));
  const levels = addXp(xp);
  save();

  const summary = {
    mode: c.id, score: game.score, words: game.words.length, longest: longestWord().length, maxCombo: game.maxCombo,
    mistakes: game.mistakes, rare: game.rare, abilities: game.abilitiesUsed, burst: game.burst, seconds: game.elapsed / 1000,
  };
  const unlocked = checkAchievements(summary, { quiet: true });
  refreshAll();

  // ── result sheet ──
  const stars = !c.goal ? -1 : game.score >= c.goal * 3 ? 3 : game.score >= c.goal * 2 ? 2 : won ? 1 : 0;
  const kicker = $('resultKicker');
  kicker.textContent = record ? 'Nový rekord!' : won ? 'Kolo vyhráno' : c.id === 'zen' ? 'Zen kolo dokončeno' : 'Konec kola';
  kicker.dataset.kind = record ? 'record' : won ? 'won' : 'lost';
  const starsEl = $('stars');
  starsEl.hidden = stars < 0;
  starsEl.querySelectorAll('.star').forEach((s) => { s.className = 'star'; s.innerHTML = icon('star'); });
  const lw = longestWord();
  $('resultSub').textContent = `${game.words.length} ${plural(game.words.length, 'slovo', 'slova', 'slov')} na „${game.letter || '?'}“ · ${c.name}`;
  const acc = game.attempts ? Math.round((game.words.length / game.attempts) * 100) : 0;
  const hl = [];
  if (lw) hl.push(['ruler', 'Nejdelší', lw]);
  hl.push(['zap', 'Max. série', `${game.maxCombo} · ×${fmt(comboMultiplier(game.maxCombo))}`]);
  hl.push(['target', 'Přesnost', `${acc} %`]);
  if (game.rare) hl.push(['gem', 'Vzácná', game.rare]);
  $('highlights').innerHTML = hl.map(([ic, k, v], i) => `<div class="hl" style="--i:${i}">${icon(ic)}<small>${k}</small><b>${v}</b></div>`).join('');

  const rows = [['Mince za skóre', `${base}`]];
  if (c.goal && streakMult !== 1) rows.push([won ? `Série výher ${state.winStreak} · ×${fmt(streakMult)}` : `Cíl ${c.goal} nesplněn · ×0,5`, `${Math.round(base * streakMult)}`]);
  if (c.coinMult !== 1) rows.push([`Bonus režimu/písmen ×${fmt(+c.coinMult.toFixed(2))}`, `${gameCoins}`]);
  if (challenge) rows.push(['Denní výzva splněna', `+${challenge}`]);
  if (dailyBonus) rows.push([`Denní streak ${state.dailyStreak} ${plural(state.dailyStreak, 'den', 'dny', 'dní')}`, `+${dailyBonus}`]);
  for (const l of levels) rows.push([`Úroveň ${l.level}!`, `+${l.reward}`]);
  for (const a of unlocked) rows.push([`Úspěch: ${a.name}`, `+${a.reward}`]);
  const total = gameCoins + dailyBonus + challenge + levels.reduce((a, l) => a + l.reward, 0) + unlocked.reduce((a, x) => a + x.reward, 0);
  rows.push(['Celkem mincí', `+${total}`]);
  $('resultRows').innerHTML = rows.map(([k, v], i) => `<li class="${i === rows.length - 1 ? 'total' : ''}" style="--i:${i}"><span>${k}</span><b>${icon('coin', 'tiny')}${v}</b></li>`).join('');
  $('unlocks').innerHTML = '';
  $('resultShare').hidden = false;
  $('xpBox').hidden = false;
  $('resultAgain').innerHTML = `${icon('play')}Hrát znovu`;

  game.lastResult = { mode: c.name, letter: game.letter, score: game.score, words: game.words.length, stars, longest: lw, combo: comboMultiplier(game.maxCombo) };

  setTimeout(() => {
    openSheet(el.resultSheet);
    animateResult(stars, c.goal, lvlBefore, xp, levels, record);
  }, 700);
  el.startLabel.textContent = 'Hrát znovu';
}

function animateResult(stars, goal, before, xp, levels, record) {
  const title = $('resultTitle');
  const starEls = [...$('stars').querySelectorAll('.star')];
  let lit = 0;
  tween(title, game.score, {
    from: 0, dur: 1100,
    onStep: (v) => {
      while (goal && lit < stars && v >= goal * (lit + 1)) {
        starEls[lit].classList.add('on');
        sfx.star(lit);
        lit++;
      }
    },
  });
  setTimeout(() => {
    while (lit < stars) { starEls[lit].classList.add('on'); sfx.star(lit); lit++; }
  }, 1150);

  // XP bar: fill to the end of each gained level, then to the new progress
  $('xpGain').textContent = `+${xp} XP`;
  const bar = $('xpBar');
  const setLevel = (l) => { $('xpLevel').textContent = l; };
  setLevel(before.level);
  $('xpRank').textContent = rank();
  bar.style.transition = 'none';
  bar.style.width = `${before.p * 100}%`;
  void bar.offsetWidth;
  let delay = 500;
  for (const l of levels) {
    setTimeout(() => { bar.style.transition = 'width .6s cubic-bezier(.2,.8,.2,1)'; bar.style.width = '100%'; }, delay);
    setTimeout(() => {
      bar.style.transition = 'none'; bar.style.width = '0%';
      setLevel(l.level);
      pulse($('xpBox'), 'bump');
      sfx.levelUp();
      announce(`ÚROVEŇ ${l.level}`, 'level', `${rank()} · +${l.reward} mincí`);
      confetti(palette());
    }, delay + 650);
    delay += 900;
  }
  setTimeout(() => { bar.style.transition = 'width .8s cubic-bezier(.2,.8,.2,1)'; bar.style.width = `${levelProgress() * 100}%`; }, delay);

  if (record) {
    setTimeout(() => { confetti(palette()); sfx.record(); }, 300);
  }
  if ($('resultRows').textContent.includes('Úspěch:')) setTimeout(() => sfx.achievement(), 1300);
}

// ── party ───────────────────────────────────────────────────────────────
function openParty() {
  renderPartySetup();
  openSheet(el.partySheet);
}

function renderPartySetup() {
  $('partyCount').querySelectorAll('button').forEach((b) => b.classList.toggle('active', +b.dataset.v === state.partyCount));
  $('partyNames').innerHTML = Array.from({ length: state.partyCount }, (_, i) => `
    <label class="pname" style="--i:${i}"><span class="avatar sm a${i}">${(state.partyNames[i] || `Hráč ${i + 1}`)[0].toUpperCase()}</span>
    <input class="text-input" data-pi="${i}" maxlength="14" value="${(state.partyNames[i] || `Hráč ${i + 1}`).replace(/"/g, '&quot;')}" aria-label="Jméno hráče ${i + 1}"></label>`).join('');
}

function startParty() {
  const names = Array.from({ length: state.partyCount }, (_, i) => (state.partyNames[i] || '').trim() || `Hráč ${i + 1}`);
  game.party = { players: names.map((name) => ({ name, score: 0, words: 0, letter: '' })), idx: 0 };
  game.conf = modeConf('party');
  showHandoff();
}

function showHandoff() {
  const p = game.party;
  const cur = p.players[p.idx];
  setStatus('idle');
  $('handoffKicker').textContent = `Hráč ${p.idx + 1} z ${p.players.length}`;
  $('handoffAvatar').textContent = cur.name[0].toUpperCase();
  $('handoffAvatar').className = `avatar a${p.idx}`;
  $('handoffTitle').textContent = cur.name;
  $('handoffSub').textContent = p.idx ? 'Předej zařízení. Ostatní se nedívají!' : `Každý má ${game.conf.sec} sekund a vlastní písmeno.`;
  $('handoffBoard').innerHTML = p.players.slice(0, p.idx).map((x, i) => `<div class="pb-row"><span class="avatar sm a${i}">${x.name[0].toUpperCase()}</span><span>${x.name}</span><small>${x.letter} · ${x.words} slov</small><b>${num(x.score)}</b></div>`).join('');
  openSheet(el.handoffSheet);
  sfx.whoosh();
}

function finishParty() {
  const p = game.party;
  const ranked = [...p.players].map((x, i) => ({ ...x, i })).sort((a, b) => b.score - a.score);
  const total = p.players.reduce((a, x) => a + x.score, 0);
  const coins = Math.floor(total / 20);
  state.coins += coins;
  const levels = addXp(Math.round(total / 8));
  save();
  const unlocked = checkAchievements({ mode: 'party', players: p.players.length, score: 0, words: 0 }, { quiet: true });
  refreshAll();

  const kicker = $('resultKicker');
  kicker.textContent = 'Vítěz párty';
  kicker.dataset.kind = 'record';
  $('stars').hidden = true;
  $('resultTitle').textContent = ranked[0].name;
  $('resultSub').textContent = `${num(ranked[0].score)} bodů · písmeno ${ranked[0].letter || '–'}`;
  $('highlights').innerHTML = '';
  $('xpBox').hidden = true;
  $('resultRows').innerHTML = ranked.map((x, r) => `<li class="podium-row" style="--i:${r}"><span><i class="place p${r}">${r + 1}.</i><span class="avatar sm a${x.i}">${x.name[0].toUpperCase()}</span>${x.name} <small class="muted">· ${x.letter || '–'} · ${x.words} slov${x.best ? ` · „${x.best}“` : ''}</small></span><b>${num(x.score)}</b></li>`).join('')
    + `<li class="total"><span>Mince pro zařízení</span><b>${icon('coin', 'tiny')}+${coins + levels.reduce((a, l) => a + l.reward, 0) + unlocked.reduce((a, x) => a + x.reward, 0)}</b></li>`;
  $('unlocks').innerHTML = unlocked.map((a) => `<span class="unlock">${icon(a.icon)}${a.name}</span>`).join('');
  $('resultShare').hidden = false;
  $('resultAgain').innerHTML = `${icon('play')}Odveta`;
  game.lastResult = { party: ranked.map((x) => `${x.name} ${x.score}`).join(', ') };
  openSheet(el.resultSheet);
  confetti(palette());
  sfx.record();
}

// ── abilities ───────────────────────────────────────────────────────────
function useAbility(id) {
  const a = ABILITIES.find((x) => x.id === id);
  if (!a || game.status !== 'playing') return;
  const btn = el.abilities.querySelector(`[data-ability="${id}"]`);
  if ((state.abilities[id] || 0) <= 0) {
    pulse(btn, 'shake');
    sfx.error();
    say(`${a.name}: nemáš žádné – kup v obchodě.`, 'err');
    return;
  }
  const L = lower(game.letter);
  if (id === 'freeze') {
    if (!game.conf.timed) { say('V Zen režimu čas neběží.', 'err'); return; }
    game.timeLeft += 10_000;
    floater('+10 s', 'ice');
    pulse(el.app, 'frozen');
    sfx.freeze();
    say('Čas zmrazen: +10 sekund', 'ok');
  } else if (id === 'double') {
    game.doubleLeft += 15_000;
    pulse(el.orb, 'charged');
    sfx.power();
    announce('BODY ×2', 'lvl2', '15 sekund');
  } else if (id === 'hint') {
    const w = hintFor(L, (x) => game.used.has(keyOf(x)) || x.length < game.conf.minLen, game.conf.minLen);
    if (!w) { say('Nápověda už nic nenašla.', 'err'); return; }
    accept(w, 1, true);
    say(`Nápověda: „${w}“`, 'ok');
  } else if (id === 'skip') {
    game.combo = 0;
    setFever(false);
    game.event = null;
    say('Losuji nové písmeno…', 'ok');
    spin(true);
  } else if (id === 'shield') {
    if (game.shield) { say('Štít už máš aktivní.', 'err'); return; }
    game.shield = true;
    sfx.power();
    say('Štít aktivní – příští chyba kombo nezruší.', 'ok');
  } else if (id === 'reveal') {
    const w = hintFor(L, (x) => game.used.has(keyOf(x)) || x.length < Math.max(5, game.conf.minLen), 5);
    if (!w) { say('Lupa nic nenašla.', 'err'); return; }
    game.reveal = { w, until: performance.now() + 15_000 };
    sfx.event();
  }

  state.abilities[id] -= 1;
  game.abilitiesUsed++;
  save();
  questEvent('ability');
  renderAbilities();
  pulse(el.abilities.querySelector(`[data-ability="${id}"]`), 'used');
  haptic(15);
  el.input.focus({ preventScroll: true });
}

// ── loop ────────────────────────────────────────────────────────────────
let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(250, now - lastFrame);
  lastFrame = now;
  if (game.status === 'playing') {
    game.elapsed += dt;
    if (game.conf.timed) game.timeLeft -= dt;
    if (game.doubleLeft > 0) game.doubleLeft = Math.max(0, game.doubleLeft - dt);
    if (game.conf.id === 'chaos') {
      game.sinceLetter += dt;
      if (game.sinceLetter >= CHAOS_EVERY && game.timeLeft > 1500) {
        announce('CHAOS', 'event', 'nové písmeno!');
        game.combo = Math.min(game.combo, 4);
        spin(true);
      }
    }
    // safety net: the orb must always show the letter words are checked against
    if (game.letter && el.letter.textContent !== game.letter) el.letter.textContent = game.letter;
    if (game.event && game.elapsed >= game.event.until) expireEvent();
    if (!game.event && game.eventQueue.length && game.elapsed >= game.eventQueue[0]) startEvent();
    if (game.reveal && game.reveal.until < now) game.reveal = null;

    if (game.conf.timed) {
      const s = Math.ceil(game.timeLeft / 1000);
      if (s !== game.lastSecond) {
        game.lastSecond = s;
        if (s <= 10 && s > 0) {
          sfx.tick(s <= 3);
          pulse(el.timeCard, 'tick');
          if (s <= 3) { pulse(document.querySelector('.vignette'), 'beat'); haptic(10); }
        }
      }
      if (game.timeLeft <= 0) endRound();
    }
    renderTime();
    renderCombo(now);
    renderEventChip(now);
  }
  requestAnimationFrame(frame);
}

// ── shop ────────────────────────────────────────────────────────────────
function renderShop() {
  el.shopSheet.querySelector('#shopAbilities').innerHTML = ABILITIES.map((a, i) => {
    const n = state.abilities[a.id] || 0;
    return `<article class="item" style="--i:${i}">
      <span class="item-ico ab-${a.id}">${icon(a.icon)}</span>
      <div class="item-body"><b>${a.name}</b><small>${a.desc} · klávesa ${i + 1}</small><span class="owned">Vlastníš: ${n}</span></div>
      <button class="buy" data-buy="${a.id}" ${state.coins >= a.price ? '' : 'disabled'}>${icon('coin', 'tiny')}${a.price}</button>
    </article>`;
  }).join('');

  el.shopSheet.querySelector('#shopBundles').innerHTML = BUNDLES.map((b, i) => {
    const worth = Object.entries(b.items).reduce((s, [id, n]) => s + ABILITIES.find((a) => a.id === id).price * n, 0);
    return `<article class="item bundle" style="--i:${i}">
      <span class="item-ico">${icon(b.icon)}</span>
      <div class="item-body"><b>${b.name}</b><small>${b.desc}</small><span class="owned save">Ušetříš ${worth - b.price} mincí</span></div>
      <button class="buy" data-bundle="${b.id}" ${state.coins >= b.price ? '' : 'disabled'}>${icon('coin', 'tiny')}${b.price}</button>
    </article>`;
  }).join('');

  el.shopSheet.querySelector('#shopThemes').innerHTML = THEMES.map((t, i) => {
    const owned = state.themes.includes(t.id);
    const active = state.theme === t.id;
    const btn = active
      ? `<button class="buy active" disabled>${icon('check', 'tiny')}Aktivní</button>`
      : owned
        ? `<button class="buy ghost" data-theme-use="${t.id}">Použít</button>`
        : `<button class="buy" data-theme-buy="${t.id}" ${state.coins >= t.price ? '' : 'disabled'}>${icon('coin', 'tiny')}${t.price}</button>`;
    return `<article class="theme-card ${active ? 'is-active' : ''}" style="--i:${i};--s0:${t.sw[0]};--s1:${t.sw[1]};--s2:${t.sw[2]}">
      <div class="tc-preview" data-theme-try="${t.id}"><span class="tc-blob a"></span><span class="tc-blob b"></span><span class="tc-glass"><i></i><i></i></span>${owned ? '' : `<span class="tc-lock">${icon('lock')}</span>`}</div>
      <div class="tc-body"><b>${t.name}</b><small>${t.desc}</small></div>
      ${btn}
    </article>`;
  }).join('');

  el.shopSheet.querySelector('#shopEffects').innerHTML = EFFECTS.map((f, i) => {
    const owned = state.effects.includes(f.id);
    const active = state.effect === f.id;
    const btn = active
      ? `<button class="buy active" disabled>${icon('check', 'tiny')}Aktivní</button>`
      : owned
        ? `<button class="buy ghost" data-effect-use="${f.id}">Použít</button>`
        : `<button class="buy" data-effect-buy="${f.id}" ${state.coins >= f.price ? '' : 'disabled'}>${icon('coin', 'tiny')}${f.price}</button>`;
    return `<article class="item" style="--i:${i}">
      <button class="item-ico try" data-effect-try="${f.id}" aria-label="Vyzkoušet efekt ${f.name}">${icon(f.icon)}</button>
      <div class="item-body"><b>${f.name}</b><small>${f.desc}</small><span class="owned">${owned ? 'Vlastníš · klepni na ikonu pro ukázku' : 'Klepni na ikonu pro ukázku'}</span></div>
      ${btn}
    </article>`;
  }).join('');
  renderTop();
}

function spend(price) {
  if (state.coins < price) return false;
  state.coins -= price;
  save();
  sfx.buy();
  haptic(20);
  pulse(el.coinChip, 'bump');
  return true;
}

function buyAbility(id) {
  const a = ABILITIES.find((x) => x.id === id);
  if (!a || !spend(a.price)) return;
  state.abilities[id] = (state.abilities[id] || 0) + 1;
  save();
  renderShop();
  renderAbilities();
}

function buyBundle(id) {
  const b = BUNDLES.find((x) => x.id === id);
  if (!b || !spend(b.price)) return;
  for (const [k, n] of Object.entries(b.items)) state.abilities[k] = (state.abilities[k] || 0) + n;
  save();
  toast({ title: b.name, text: 'Schopnosti přidány', ico: 'gift', kind: 'ok' });
  renderShop();
  renderAbilities();
}

function buyTheme(id) {
  const t = THEMES.find((x) => x.id === id);
  if (!t || state.themes.includes(id) || !spend(t.price)) return;
  state.themes.push(id);
  save();
  applyTheme(id, true);
  checkAchievements();
}

function applyTheme(id, celebrate = false) {
  const t = THEMES.find((x) => x.id === id) || THEMES[0];
  state.theme = t.id;
  save();
  const root = document.documentElement;
  root.classList.add('theme-swap');
  root.dataset.theme = t.id;
  document.querySelector('meta[name="theme-color"]').content = t.meta;
  setTimeout(() => root.classList.remove('theme-swap'), 700);
  renderShop();
  if (celebrate) confetti([t.sw[1], t.sw[2], '#fff']);
}

function buyEffect(id) {
  const f = EFFECTS.find((x) => x.id === id);
  if (!f || state.effects.includes(id) || !spend(f.price)) return;
  state.effects.push(id);
  state.effect = id;
  save();
  renderShop();
}

// ── settings ────────────────────────────────────────────────────────────
function renderSettings() {
  const s = state.settings;
  el.settingsSheet.querySelectorAll('[data-setting]').forEach((n) => {
    const k = n.dataset.setting;
    if (n.classList.contains('seg')) n.querySelectorAll('button').forEach((b) => b.classList.toggle('active', String(s[k]) === b.dataset.v));
    else if (n.type === 'checkbox') n.checked = !!s[k];
    else if (n.type === 'range') { n.value = s[k]; n.style.setProperty('--v', s[k]); }
    else if (n.type === 'text') n.value = s[k] || '';
  });
  $('lettersHint').textContent = { easy: `${LETTER_SETS.easy.length} nejčastějších počátečních písmen.`, all: `Všech ${LETTER_SETS.all.length} písmen.`, hard: 'Méně častá písmena, mince ×1,5.' }[s.letters];
  $('dictStatus').textContent = dict.ready
    ? `${dict.size.toLocaleString('cs')} českých tvarů slov, offline v paměti. Zdroj: FrequencyWords (CC-BY-SA).`
    : dict.failed ? 'Slovník se nenačetl – používám kontrolu struktury slova.' : 'Načítám…';
}

function setSetting(k, v) {
  state.settings[k] = v;
  save();
  applySettings();
  renderSettings();
  renderLobby();
  renderTop();
}

function applySettings() {
  const s = state.settings;
  setVolumes({ sfx: s.sfxVol, music: s.musicVol, musicEnabled: s.music });
  const calm = s.motion === 'calm' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.toggle('calm', calm);
  setCalm(calm);
  const chromium = navigator.userAgentData?.brands?.some((b) => /Chromium/.test(b.brand));
  document.documentElement.classList.toggle('can-refract', !!(chromium && s.refract));
  if (s.lenient) prepareLenient();
}

// ── share ───────────────────────────────────────────────────────────────
async function share() {
  const r = game.lastResult;
  if (!r) return;
  const url = location.origin + location.pathname;
  const text = r.party
    ? `Slovní ruleta – párty 🎉\n${r.party}`
    : `Slovní ruleta 🎰 ${r.mode} · písmeno ${r.letter}\n${r.stars >= 0 ? `${'⭐'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)} ` : ''}${r.score} bodů · ${r.words} slov · kombo ×${fmt(r.combo)}${r.longest ? `\nNejdelší: „${r.longest}“` : ''}`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Slovní ruleta', text, url });
    else {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast({ title: 'Zkopírováno', text: 'Výsledek je ve schránce – vlož ho kamarádům.', ico: 'copy', kind: 'ok' });
    }
  } catch { /* share sheet dismissed */ }
}

// ── viewport (mobile keyboard without page jumps) ───────────────────────
// The app fills the dynamic viewport (100dvh, down to the very bottom edge on iPhones).
// Only while the on-screen keyboard is up do we shrink it to the visible area.
function fitViewport() {
  const vv = window.visualViewport;
  const root = document.documentElement;
  const typing = document.activeElement?.matches?.('input:not([type=checkbox]):not([type=range]), textarea');
  const kb = !!(vv && typing && vv.height < window.innerHeight - 80);
  root.classList.toggle('kb-open', kb);
  if (kb) root.style.setProperty('--vh', `${vv.height}px`);
  else root.style.removeProperty('--vh');
  if (window.scrollY) window.scrollTo(0, 0);
}

function openStats() {
  meta.renderProfile();
  selectTab(el.profileSheet.querySelector('[data-tabs]'), 'stats');
  openSheet(el.profileSheet);
}

// ── install as an app (home screen) ─────────────────────────────────────
let installPrompt = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function openInstall() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const box = $('installBody');
  if (standalone()) box.innerHTML = `<p class="inst-done">${icon('check')} Už hraješ jako aplikace.</p>`;
  else if (installPrompt) box.innerHTML = `<button class="cta small full" id="installGo">${icon('download')}<span>Nainstalovat</span></button>`;
  else if (ios) {
    box.innerHTML = `<ol class="inst-steps">
      <li><span>1</span><p>V Safari ťukni na <b>Sdílet</b> <i class="inst-ico">${icon('ios_share')}</i> (dole nebo vedle adresy).</p></li>
      <li><span>2</span><p>Sjeď dolů a vyber <b>Přidat na plochu</b> <i class="inst-ico">${icon('plus')}</i>.</p></li>
      <li><span>3</span><p>Potvrď <b>Přidat</b>. Hra se pak otevírá přes celý displej – bez lišty prohlížeče dole.</p></li>
    </ol>`;
  } else {
    box.innerHTML = `<ol class="inst-steps">
      <li><span>1</span><p>Otevři menu prohlížeče <b>⋮</b>.</p></li>
      <li><span>2</span><p>Vyber <b>Instalovat aplikaci</b> nebo <b>Přidat na plochu</b>.</p></li>
    </ol>`;
  }
  $('installGo')?.addEventListener('click', async () => {
    installPrompt.prompt();
    const r = await installPrompt.userChoice.catch(() => null);
    installPrompt = null;
    if (r?.outcome === 'accepted') closeSheets();
  });
  openSheet($('installSheet'), { keep: true });
}

// Pointer-follow light on glass + gentle 3D tilt of the orb
function bindPointerLight() {
  if (!matchMedia('(pointer: fine)').matches) return;
  let raf = 0;
  let px = 0;
  let py = 0;
  window.addEventListener('pointermove', (e) => {
    px = e.clientX; py = e.clientY;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const root = document.documentElement.style;
      root.setProperty('--mx', `${px}px`);
      root.setProperty('--my', `${py}px`);
      const r = el.orbWrap.getBoundingClientRect();
      const dx = (px - (r.left + r.width / 2)) / innerWidth;
      const dy = (py - (r.top + r.height / 2)) / innerHeight;
      el.orbWrap.style.setProperty('--ry', `${(dx * 14).toFixed(2)}deg`);
      el.orbWrap.style.setProperty('--rx', `${(-dy * 14).toFixed(2)}deg`);
    });
  }, { passive: true });
}

// Tab bar: tap, or slide a finger along the bar and let go on a mode; swipe the stage to switch too
function bindTabbar() {
  const bar = el.tabbar;
  const tabAt = (x) => [...bar.querySelectorAll('.tb')].find((b) => {
    const r = b.getBoundingClientRect();
    return x >= r.left && x <= r.right;
  });
  const pick = (b) => {
    if (!b) return;
    if (b.dataset.more !== undefined) {
      sfx.pop();
      haptic(8);
      renderMore();
      openSheet(el.moreSheet);
      renderTabbar();
    } else selectMode(b.dataset.mode);
  };
  // the pill glides under the finger while dragging and settles on the tab it is released over
  let drag = null;
  const mark = (b) => { for (const t of bar.querySelectorAll('.tb')) t.classList.toggle('under', t === b); };
  const follow = (x) => {
    const w = el.tabPill.offsetWidth || drag.over?.offsetWidth || 0;
    const left = Math.min(Math.max(x - drag.left - w / 2, 4), bar.clientWidth - 4 - w);
    el.tabPill.style.setProperty('--x', `${left}px`);
  };
  bar.addEventListener('pointerdown', (e) => {
    if (game.status !== 'idle' && game.status !== 'over') return;
    drag = { id: e.pointerId, over: tabAt(e.clientX), x0: e.clientX, moved: false, left: bar.getBoundingClientRect().left };
    try { bar.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    mark(drag.over);
  });
  bar.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.abs(e.clientX - drag.x0) < 8) return;
    if (!drag.moved) { drag.moved = true; bar.classList.add('pressing'); el.tabPill.classList.add('dragging'); }
    follow(e.clientX);
    const b = tabAt(e.clientX);
    if (b && b !== drag.over) { drag.over = b; mark(b); haptic(3); }
  });
  const end = (e, cancel) => {
    if (!drag || e.pointerId !== drag.id) return;
    const b = drag.over;
    drag = null;
    mark(null);
    bar.classList.remove('pressing');
    el.tabPill.classList.remove('dragging');
    if (!cancel) pick(b);
    renderTabbar();
  };
  bar.addEventListener('pointerup', (e) => end(e, false));
  bar.addEventListener('pointercancel', (e) => end(e, true));
  // keyboard activation (pointer taps are handled above)
  bar.addEventListener('click', (e) => { if (e.detail === 0) pick(e.target.closest('.tb')); });

  let sw = null;
  el.stage.addEventListener('pointerdown', (e) => {
    if ((game.status === 'idle' || game.status === 'over') && e.isPrimary) sw = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  el.stage.addEventListener('pointerup', (e) => {
    if (!sw) return;
    const dx = e.clientX - sw.x;
    const dy = e.clientY - sw.y;
    const fast = performance.now() - sw.t < 700;
    sw = null;
    if (!fast || Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx) * 0.7) return;
    const i = TAB_MODES.indexOf(state.mode);
    const next = i < 0 ? (dx < 0 ? 0 : TAB_MODES.length - 1) : i + (dx < 0 ? 1 : -1);
    if (next >= 0 && next < TAB_MODES.length) {
      el.stage.dataset.swipe = dx < 0 ? 'left' : 'right';
      pulse(el.stage, 'swiped');
      selectMode(TAB_MODES[next]);
    } else pulse(el.tabbar, 'shake');
  });
  el.stage.addEventListener('pointercancel', () => { sw = null; });
  window.addEventListener('resize', () => renderTabbar());
}

// ── events ──────────────────────────────────────────────────────────────
function bind() {
  el.startBtn.addEventListener('click', startGame);
  el.resultAgain.addEventListener('click', () => {
    if (game.party && game.party.idx >= game.party.players.length) { closeSheets(); unlock(); startParty(); return; }
    startGame();
  });
  el.resultSheet.querySelector('#resultShop').addEventListener('click', () => { renderShop(); openSheet(el.shopSheet); });
  $('resultShare').addEventListener('click', share);

  bindTabbar();
  $('moreModes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    selectMode(b.dataset.mode);
    closeSheet(el.moreSheet);
  });
  el.moreSheet.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (!b) return;
    closeSheet(el.moreSheet);
    const go = b.dataset.go;
    if (go === 'shop') el.shopBtn.click();
    else if (go === 'stats') openStats();
    else if (go === 'board') openBoard(TAB_MODES.includes(state.mode) ? state.mode : 'daily');
    else if (go === 'admin') openAdmin();
    else if (go === 'install') openInstall();
    else if (go === 'settings') el.settingsBtn.click();
    else if (go === 'account') openAccount();
    else $(`${go}Btn`).click();
  });
  $('accBanner').addEventListener('click', () => { closeSheet(el.moreSheet); openAccount(); });
  $('accBtn').addEventListener('click', openAccount);
  bindAccount();

  el.form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  // keep the input focused (and the mobile keyboard open) when tapping buttons
  for (const n of [el.sendBtn, el.abilities, el.pauseBtn, el.soundBtn]) {
    n.addEventListener('pointerdown', (e) => { if (game.status === 'playing' || game.status === 'spinning') e.preventDefault(); });
  }
  el.abilities.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ability]');
    if (b) useAbility(b.dataset.ability);
  });

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const typing = e.target.matches?.('input[type="text"]') && e.target !== el.input;
    if (e.key === 'Escape') {
      if (game.status === 'paused') { resume(); return; }
      if (anySheetOpen()) { if (topSheet() !== el.handoffSheet) closeSheets(); return; }
      if (game.status === 'playing') pause();
      return;
    }
    if (typing) return;
    if (game.status === 'playing' && /^[1-6]$/.test(e.key)) {
      e.preventDefault();
      useAbility(ABILITIES[+e.key - 1].id);
      return;
    }
    if ((e.key === 'p' || e.key === 'P') && e.target !== el.input) {
      if (game.status === 'playing') pause(); else if (game.status === 'paused') resume();
      return;
    }
    if (e.key === 'Enter') {
      if (topSheet() === el.handoffSheet) { e.preventDefault(); $('handoffGo').click(); return; }
      if (topSheet() === el.pauseSheet) { e.preventDefault(); resume(); return; }
      const canStart = (game.status === 'idle' || game.status === 'over') && (!anySheetOpen() || topSheet() === el.resultSheet);
      if (canStart && !e.target.closest?.('button')) { e.preventDefault(); topSheet() === el.resultSheet ? el.resultAgain.click() : startGame(); }
    }
  });

  el.pauseBtn.addEventListener('click', pause);
  $('resumeBtn').addEventListener('click', resume);
  $('quitBtn').addEventListener('click', () => { closeSheets(); setStatus('playing'); endRound(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && game.status === 'playing') pause(); });

  el.shopBtn.addEventListener('click', () => { unlock(); renderShop(); openSheet(el.shopSheet); });
  el.settingsBtn.addEventListener('click', () => { renderSettings(); openSheet(el.settingsSheet); });
  el.profileBtn.addEventListener('click', () => {
    if (game.status === 'playing') return;
    meta.renderProfile();
    selectTab(el.profileSheet.querySelector('[data-tabs]'), 'ach');
    openSheet(el.profileSheet);
  });
  $('achBtn').addEventListener('click', () => { meta.renderProfile(); selectTab(el.profileSheet.querySelector('[data-tabs]'), 'ach'); openSheet(el.profileSheet); });
  $('boardBtn').addEventListener('click', () => { unlock(); openBoard(TAB_MODES.includes(state.mode) ? state.mode : 'daily'); });
  bindBoard();
  bindAdmin();
  document.addEventListener('open-admin', openAdmin);
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
  $('questsBtn').addEventListener('click', () => { unlock(); meta.renderQuests(); openSheet(el.questsSheet); });
  $('wheelBtn').addEventListener('click', () => { unlock(); meta.renderWheel(); openSheet(el.wheelSheet); });
  $('spinBtn').addEventListener('click', meta.spinWheel);
  $('helpBtn').addEventListener('click', () => { meta.renderHelp(); openSheet(el.helpSheet); });

  el.soundBtn.addEventListener('click', () => {
    state.muted = !state.muted;
    setMuted(state.muted);
    save();
    renderTop();
    if (!state.muted) { unlock(); sfx.correct(); }
    if (game.status === 'playing') el.input.focus({ preventScroll: true });
  });

  document.querySelectorAll('.sheet-backdrop').forEach((s) => {
    s.addEventListener('click', (e) => {
      if (s === el.handoffSheet || s === el.pauseSheet) return;
      if (e.target === s || e.target.closest('[data-close]')) closeSheet(s);
    });
  });
  el.pauseSheet.addEventListener('click', (e) => { if (e.target === el.pauseSheet) resume(); });
  bindTabs(document);
  meta.bindQuests();
  meta.bindChartTips();

  // shop
  el.shopSheet.addEventListener('click', (e) => {
    const t = e.target.closest('button, [data-theme-try]');
    if (!t) return;
    const d = t.dataset;
    if (d.buy) buyAbility(d.buy);
    if (d.bundle) buyBundle(d.bundle);
    if (d.themeBuy) buyTheme(d.themeBuy);
    if (d.themeUse) applyTheme(d.themeUse);
    if (d.effectBuy) buyEffect(d.effectBuy);
    if (d.effectUse) { state.effect = d.effectUse; save(); renderShop(); }
    if (d.effectTry) {
      const r = t.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2, d.effectTry, { colors: palette(), word: 'slovo', power: 1.4 });
      sfx.correct(1.5);
    }
  });

  // settings
  el.settingsSheet.addEventListener('click', (e) => {
    const b = e.target.closest('.seg[data-setting] button');
    if (!b) return;
    const k = b.parentElement.dataset.setting;
    const v = /^\d+$/.test(b.dataset.v) ? +b.dataset.v : b.dataset.v;
    setSetting(k, v);
    sfx.pop();
  });
  el.settingsSheet.addEventListener('input', (e) => {
    const n = e.target.closest('[data-setting]');
    if (!n) return;
    const k = n.dataset.setting;
    if (n.type === 'checkbox') setSetting(k, n.checked);
    else if (n.type === 'range') { state.settings[k] = +n.value; n.style.setProperty('--v', n.value); save(); applySettings(); }
    else if (n.type === 'text') { state.settings[k] = n.value.trim().slice(0, 18); save(); renderTop(); }
  });
  el.settingsSheet.addEventListener('change', (e) => {
    if (e.target.dataset?.setting === 'sfxVol') { unlock(); sfx.correct(); }
    if (e.target.dataset?.setting === 'music' && e.target.checked) { unlock(); }
  });
  $('resetBtn').addEventListener('click', () => {
    if (!confirm('Opravdu smazat mince, úrovně, úspěchy, témata, schopnosti, rekordy i streak?')) return;
    reset();
    shownCoins = state.coins;
    applySettings();
    applyTheme(state.theme);
    setMuted(state.muted);
    refreshAll();
    renderSettings();
  });

  // party
  $('partyCount').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    state.partyCount = +b.dataset.v;
    save();
    renderPartySetup();
    renderLobby();
  });
  $('partyNames').addEventListener('input', (e) => {
    const i = e.target.dataset.pi;
    if (i == null) return;
    state.partyNames[i] = e.target.value;
    save();
    const av = e.target.previousElementSibling;
    av.textContent = (e.target.value.trim()[0] || '?').toUpperCase();
  });
  $('partyGo').addEventListener('click', () => { unlock(); closeSheets(); startParty(); });
  $('handoffGo').addEventListener('click', () => {
    closeSheets();
    el.input.disabled = false;
    el.input.focus({ preventScroll: true });
    startRound();
  });

  document.addEventListener('focusin', () => setTimeout(fitViewport, 50));
  document.addEventListener('focusout', () => setTimeout(fitViewport, 50));
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', fitViewport);
    visualViewport.addEventListener('scroll', fitViewport);
  }
  window.addEventListener('resize', fitViewport);
  bindPointerLight();
}

function resetIdle() {
  game.conf = null;
  el.letter.textContent = '?';
  el.orbCaption.textContent = 'písmeno';
  el.input.placeholder = 'Stiskni Hrát…';
  el.wordList.innerHTML = '';
  el.app.dataset.mode = state.mode;
  el.scoreLabel.textContent = 'Skóre';
  el.timeLabel.textContent = 'Čas';
  el.score.textContent = '0';
  el.goalBar.style.width = '0%';
  const c = modeConf();
  el.goalText.textContent = c.goal ? `cíl ${c.goal}` : 'bez cíle';
  el.scoreCard.classList.remove('goal-met');
  renderCombo();
}

// ── splash + boot ───────────────────────────────────────────────────────
function splash() {
  const s = $('splash');
  const title = $('splashTitle');
  title.innerHTML = [...title.textContent].map((ch, i) => `<span style="--i:${i}">${ch === ' ' ? '&nbsp;' : ch}</span>`).join('');
  const t0 = performance.now();
  let done = false;
  const hide = () => {
    if (done) return;
    done = true;
    s.classList.add('out');
    el.app.classList.add('ready');
    setTimeout(() => s.remove(), 900);
  };
  s.addEventListener('click', hide);
  return {
    progress: (p) => { $('splashBar').style.width = `${Math.round(p * 100)}%`; },
    finish: () => setTimeout(hide, Math.max(0, 1300 - (performance.now() - t0))),
    hide,
  };
}

function boot() {
  hydrateIcons();
  const sp = splash();
  setTimeout(sp.hide, 3200);
  if (matchMedia('(pointer: coarse)').matches) document.documentElement.classList.add('touch');
  el.ringBar.style.strokeDasharray = String(RING_C);
  setMuted(state.muted);
  applySettings();
  applyTheme(state.theme);
  fitViewport();
  meta.buildWheel();
  meta.setRefresh(refreshAll);
  initCloud({
    canApply: () => (game.status === 'idle' || game.status === 'over')
      && ![el.resultSheet, el.handoffSheet, el.partySheet].includes(topSheet()),
    onChange: renderAccountBits,
    onGrant: refreshAll,
  });
  onProgressChange(refreshAll);
  ensureQuests();
  bind();
  setStatus('idle');
  resetIdle();
  refreshAll();
  renderTime();
  requestAnimationFrame(frame);

  loadDictionary(sp.progress).then(() => {
    sp.finish();
    renderSettings();
    if (state.settings.lenient) prepareLenient();
  });

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

boot();
