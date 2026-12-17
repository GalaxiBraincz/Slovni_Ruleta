// Out-of-round screens: quests, fortune wheel, profile (achievements + stats), help
import { state, save, dayKey } from './store.js';
import { ACHIEVEMENTS, ABILITIES, MODES, WHEEL, WHEEL_PRICE, LETTER_SETS, xpForLevel } from './data.js';
import { icon } from './icons.js';
import { $, num, plural, pulse, toast, palette, haptic } from './ui.js';
import { ensureQuests, questDef, claimQuest, claimChest, addXp, checkAchievements, achievementCount, levelProgress, rank } from './progress.js';
import { sfx, unlock } from './audio.js';
import { confetti, burst } from './fx.js';

let refresh = () => {};
export function setRefresh(fn) { refresh = fn; }

// ── quests ───────────────────────────────────────────────────────────────
export function renderQuests() {
  const qs = ensureQuests();
  const mid = new Date(); mid.setHours(24, 0, 0, 0);
  const h = Math.max(1, Math.round((mid - Date.now()) / 3.6e6));
  $('questsReset').textContent = `nové za ${h} h`;
  $('questList').innerHTML = qs.list.map((q, i) => {
    const d = questDef(q.id);
    const p = Math.min(1, q.progress / d.target);
    const done = q.progress >= d.target;
    const btn = q.claimed
      ? `<span class="q-done">${icon('check', 'tiny')}Hotovo</span>`
      : done
        ? `<button class="buy pulse-glow" data-claim="${q.id}">${icon('coin', 'tiny')}+${d.reward}</button>`
        : `<span class="q-reward">${icon('coin', 'tiny')}${d.reward}</span>`;
    return `<article class="quest ${q.claimed ? 'claimed' : done ? 'ready' : ''}" style="--i:${i}">
      <span class="q-num">${i + 1}</span>
      <div class="q-body"><b>${d.text}</b>
        <div class="q-bar"><i style="width:${p * 100}%"></i></div>
        <small>${num(q.progress)} / ${num(d.target)}</small>
      </div>${btn}
    </article>`;
  }).join('');
  const all = qs.list.every((q) => q.claimed);
  $('chest').innerHTML = qs.bonusClaimed
    ? `<div class="chest-box opened">${icon('gift')}<span><b>Truhla otevřena</b><small>Zítra čekají nové úkoly.</small></span></div>`
    : `<button class="chest-box ${all ? 'ready' : ''}" id="chestBtn" ${all ? '' : 'disabled'}>${icon('gift')}<span><b>Bonusová truhla</b><small>${all ? 'Otevři! 100 mincí + náhodná schopnost' : 'Splň všechny 3 úkoly'}</small></span></button>`;
}

export function bindQuests() {
  $('questsSheet').addEventListener('click', (e) => {
    const c = e.target.closest('[data-claim]');
    if (c) {
      const r = claimQuest(c.dataset.claim);
      if (r) {
        sfx.coin(); sfx.buy();
        const b = c.getBoundingClientRect();
        burst(b.left + b.width / 2, b.top + b.height / 2, 'stars', { colors: palette() });
        haptic(20);
        renderQuests();
        refresh();
      }
    }
    if (e.target.closest('#chestBtn')) {
      const r = claimChest();
      if (r) {
        sfx.levelUp();
        confetti(palette());
        toast({ title: 'Truhla otevřena!', text: `+${r.coins} mincí a ${r.ability.name}`, ico: 'gift', kind: 'gold' });
        renderQuests();
        refresh();
      }
    }
  });
}

// ── fortune wheel ────────────────────────────────────────────────────────
let wheelRot = 0;
let spinning = false;
const SLICE = 360 / WHEEL.length;

function polar(r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [r * Math.cos(a), r * Math.sin(a)];
}

export function buildWheel() {
  const svg = $('wheel');
  svg.innerHTML = WHEEL.map((s, i) => {
    const [x1, y1] = polar(100, i * SLICE);
    const [x2, y2] = polar(100, (i + 1) * SLICE);
    const mid = i * SLICE + SLICE / 2;
    const [tx, ty] = polar(60, mid);
    const label = s.kind === 'coins' && !s.jackpot ? `${s.label}` : s.label;
    return `<g class="slice s${i % 3} ${s.jackpot ? 'jackpot' : ''}">
      <path d="M0 0 L${x1.toFixed(2)} ${y1.toFixed(2)} A100 100 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z"/>
      <text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" transform="rotate(${mid} ${tx.toFixed(2)} ${ty.toFixed(2)})">${label}</text>
      ${s.kind === 'coins' && !s.jackpot ? `<circle class="coin-dot" cx="${polar(84, mid)[0].toFixed(2)}" cy="${polar(84, mid)[1].toFixed(2)}" r="4"/>` : ''}
    </g>`;
  }).join('') + '<circle class="wheel-rim" r="101"/>' +
    WHEEL.map((_, i) => { const [x, y] = polar(101, i * SLICE); return `<circle class="peg" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="2.6"/>`; }).join('');
}

const freeSpin = () => state.wheelDay !== dayKey();

export function renderWheel(keepResult = false) {
  const free = freeSpin();
  $('spinLabel').textContent = free ? 'Roztočit zdarma' : `Roztočit za ${WHEEL_PRICE}`;
  $('spinBtn').disabled = spinning || (!free && state.coins < WHEEL_PRICE);
  if (!spinning && !keepResult) $('wheelResult').textContent = free ? 'Jedno točení denně zdarma.' : `Další točení za ${WHEEL_PRICE} mincí, zdarma zase zítra.`;
}

function pickSlice() {
  const total = WHEEL.reduce((a, s) => a + s.weight, 0);
  let r = Math.random() * total;
  for (let i = 0; i < WHEEL.length; i++) { r -= WHEEL[i].weight; if (r < 0) return i; }
  return 0;
}

export function spinWheel() {
  if (spinning) return;
  const free = freeSpin();
  if (!free && state.coins < WHEEL_PRICE) return;
  unlock();
  if (free) state.wheelDay = dayKey(); else state.coins -= WHEEL_PRICE;
  save();
  refresh();
  spinning = true;
  renderWheel();
  const idx = pickSlice();
  const center = idx * SLICE + SLICE / 2;
  const jitter = (Math.random() - 0.5) * SLICE * 0.7;
  const cur = ((wheelRot % 360) + 360) % 360;
  const delta = (((360 - center - cur) % 360) + 360) % 360;
  wheelRot += 360 * 6 + delta + jitter;
  const wheel = $('wheel');
  wheel.style.transition = 'transform 5.2s cubic-bezier(.12,.62,.08,1)';
  wheel.style.transform = `rotate(${wheelRot}deg)`;
  $('wheelResult').textContent = 'Točí se…';

  // tick whenever a peg passes the pointer
  let last = null;
  const t0 = performance.now();
  const watch = (now) => {
    const m = getComputedStyle(wheel).transform;
    if (m && m !== 'none') {
      const [a, b] = m.slice(7, -1).split(',').map(Number);
      const deg = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
      const seg = Math.floor(deg / SLICE);
      if (last !== null && seg !== last) { sfx.wheelTick(); pulse(document.querySelector('.wheel-pointer'), 'flick'); }
      last = seg;
    }
    if (now - t0 < 5300) requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);

  setTimeout(() => {
    spinning = false;
    const s = WHEEL[idx];
    state.stats.spins += 1;
    let msg = '';
    if (s.kind === 'coins') { state.coins += s.value; msg = `${s.jackpot ? 'JACKPOT! ' : ''}+${s.value} mincí`; if (s.jackpot) state.stats.jackpots += 1; }
    else if (s.kind === 'xp') { addXp(s.value); msg = `+${s.value} XP`; }
    else {
      const got = [];
      for (let k = 0; k < s.value; k++) {
        const ab = ABILITIES[Math.floor(Math.random() * ABILITIES.length)];
        state.abilities[ab.id] = (state.abilities[ab.id] || 0) + 1;
        got.push(ab.short);
      }
      msg = `Schopnost: ${got.join(' + ')}`;
    }
    save();
    $('wheelResult').innerHTML = `<b class="win-text ${s.jackpot ? 'jackpot' : ''}">${msg}</b>`;
    const hub = document.querySelector('.wheel-hub').getBoundingClientRect();
    burst(hub.left + hub.width / 2, hub.top + hub.height / 2, s.jackpot ? 'stars' : 'sparks', { colors: palette(), power: s.jackpot ? 3 : 1.6 });
    if (s.jackpot) { confetti(palette()); sfx.record(); } else sfx.buy();
    haptic([20, 40, 20]);
    checkAchievements();
    renderWheel(true);
    refresh();
  }, 5300);
}

// ── profile ──────────────────────────────────────────────────────────────
const RING = 2 * Math.PI * 17;
export function renderLevelRing(ring) {
  ring.style.strokeDasharray = String(RING);
  ring.style.strokeDashoffset = String(RING * (1 - levelProgress()));
}

export function renderProfile() {
  const name = state.settings.name || 'Hráč';
  $('profileTitle').textContent = name;
  $('lvlNumBig').textContent = state.level;
  renderLevelRing($('lvlRingBig'));
  $('profileSub').textContent = `${rank()} · úroveň ${state.level} · ${num(state.xp)} / ${num(xpForLevel(state.level))} XP`;

  // achievements
  const got = achievementCount();
  $('achPane').innerHTML = `
    <div class="ach-head"><span><b>${got}</b> / ${ACHIEVEMENTS.length} odemčeno</span><div class="q-bar"><i style="width:${(got / ACHIEVEMENTS.length) * 100}%"></i></div></div>
    <div class="ach-grid">${ACHIEVEMENTS.map((a, i) => {
      const at = state.achievements[a.id];
      return `<article class="ach ${at ? 'got' : ''}" style="--i:${i}" title="${a.desc}">
        <span class="ach-ico">${icon(at ? a.icon : 'lock')}</span>
        <b>${a.name}</b><small>${a.desc}</small>
        <span class="ach-reward">${at ? `${icon('check', 'tiny')}${new Date(at).toLocaleDateString('cs')}` : `${icon('coin', 'tiny')}${a.reward}`}</span>
      </article>`;
    }).join('')}</div>`;

  // stats
  const st = state.stats;
  const acc = st.attempts ? Math.round((st.valid / st.attempts) * 100) : 0;
  const avg = st.games ? Math.round(st.scoreSum / st.games) : 0;
  const tiles = [
    ['Odehraná kola', num(st.games), 'play'],
    ['Slov celkem', num(st.words), 'book'],
    ['Rekord', num(state.best), 'trophy'],
    ['Průměr na kolo', num(avg), 'chart'],
    ['Přesnost', `${acc} %`, 'target'],
    ['Vzácná slova', num(st.rare), 'gem'],
    ['Série výher', `${state.winStreak} / max ${state.bestWinStreak}`, 'flame'],
    ['Nejdelší slovo', st.longest || '—', 'ruler'],
  ];
  $('statsPane').innerHTML = `
    <div class="stat-tiles">${tiles.map(([k, v, ic], i) => `<div class="stile" style="--i:${i}"><span class="stile-ico">${icon(ic)}</span><small>${k}</small><b ${ic === 'ruler' ? 'class="word"' : ''}>${v}</b></div>`).join('')}</div>
    <section class="chart-card">
      <header><b>Poslední kola</b><small>skóre, nejnovější vpravo</small></header>
      ${barChart(st.history.slice(-20))}
    </section>
    <section class="chart-card">
      <header><b>Nejlepší skóre podle písmen</b><small>tmavší = vyšší skóre</small></header>
      ${letterMap()}
    </section>
    <section class="chart-card">
      <header><b>Režimy</b><small>odehraná kola a rekord</small></header>
      <div class="mode-rows">${MODES.map((m) => `<div class="mode-row">${icon(m.icon)}<span>${m.name}</span><small>${st.modes[m.id] || 0} ${plural(st.modes[m.id] || 0, 'kolo', 'kola', 'kol')}</small><b>${num(st.modeBest[m.id] || 0)}</b></div>`).join('')}</div>
    </section>`;
}

// Single-series bar chart, rounded data ends, hover tooltips via <title>-free custom tip
function barChart(rows) {
  if (!rows.length) return '<p class="chart-empty">Zatím žádná kola. Zahraj si a graf se zaplní.</p>';
  const W = 320, H = 130, padL = 30, padB = 6, padT = 8;
  const max = Math.max(50, ...rows.map((r) => r.score));
  const nice = Math.ceil(max / 100) * 100;
  const n = 20;
  const bw = (W - padL) / n;
  const y = (v) => padT + (H - padT - padB) * (1 - v / nice);
  const grid = [0, 0.5, 1].map((k) => {
    const v = Math.round(nice * k);
    return `<line class="grid" x1="${padL}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${padL - 6}" y="${y(v) + 3.5}" text-anchor="end">${v}</text>`;
  }).join('');
  const bars = rows.map((r, i) => {
    const h = Math.max(2, H - padB - y(r.score));
    const x = padL + i * bw + 1;
    const w = Math.max(2, bw - 2);
    const rr = Math.min(4, w / 2, h);
    const top = H - padB - h;
    const mode = MODES.find((m) => m.id === r.mode)?.name || '';
    const d = `M${x} ${H - padB} V${top + rr} Q${x} ${top} ${x + rr} ${top} H${x + w - rr} Q${x + w} ${top} ${x + w} ${top + rr} V${H - padB} Z`;
    return `<g class="bar-g" data-tip="${mode} · ${r.letter} · ${num(r.score)} b · ${r.words} slov"><rect class="hit" x="${padL + i * bw}" y="0" width="${bw}" height="${H}"/><path class="bar ${i === rows.length - 1 ? 'last' : ''}" d="${d}"/></g>`;
  }).join('');
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Skóre posledních kol">${grid}<line class="baseline" x1="${padL}" x2="${W}" y1="${H - padB}" y2="${H - padB}"/>${bars}</svg><div class="chart-tip" hidden></div></div>`;
}

function letterMap() {
  const best = state.stats.letters;
  const max = Math.max(1, ...Object.values(best));
  return `<div class="letter-map">${LETTER_SETS.all.map((l) => {
    const v = best[l] || 0;
    const k = v ? 0.18 + 0.82 * (v / max) : 0;
    return `<span class="lm ${v ? (k > 0.7 ? 'hi' : '') : 'none'}" style="--k:${k.toFixed(2)}" title="${l}: ${v ? `${num(v)} bodů` : 'zatím nehráno'}"><b>${l}</b><small>${v ? num(v) : '–'}</small></span>`;
  }).join('')}</div>`;
}

export function bindChartTips() {
  $('statsPane').addEventListener('pointerover', (e) => {
    const g = e.target.closest('.bar-g');
    const chart = e.target.closest('.chart');
    if (!chart) return;
    const tip = chart.querySelector('.chart-tip');
    chart.querySelectorAll('.bar-g.hover').forEach((x) => x.classList.remove('hover'));
    if (!g) { tip.hidden = true; return; }
    g.classList.add('hover');
    tip.textContent = g.dataset.tip;
    tip.hidden = false;
    const cb = chart.getBoundingClientRect();
    const bb = g.querySelector('.bar').getBoundingClientRect();
    tip.style.left = `${Math.min(cb.width - 10, Math.max(10, bb.left - cb.left + bb.width / 2))}px`;
    tip.style.top = `${bb.top - cb.top - 8}px`;
  });
  $('statsPane').addEventListener('pointerleave', () => {
    $('statsPane').querySelectorAll('.chart-tip').forEach((t) => { t.hidden = true; });
    $('statsPane').querySelectorAll('.bar-g.hover').forEach((x) => x.classList.remove('hover'));
  });
}

// ── help ─────────────────────────────────────────────────────────────────
export function renderHelp() {
  $('helpBody').innerHTML = `
    <section><h3>Základ</h3>
      <p>Ruleta vylosuje písmeno. Piš česká slova, která na něj začínají – každé jen jednou. Slova se ověřují ve slovníku se ${num(469029)} tvary (podstatná jména, slovesa i všechny tvary).</p></section>
    <section><h3>Body</h3>
      <ul class="help-list">
        <li><b>10 bodů za písmeno</b> + bonus za 6, 8 a 10+ písmen</li>
        <li><b>Kombo</b>: slova do 5 s po sobě – 3 v řadě ×1,5, 5 v řadě ×2, 8 v řadě ×3</li>
        <li><b>Vzácné slovo</b> (mimo 9 000 nejběžnějších) ×1,25</li>
        <li><b>Události</b>: zlaté písmeno ×1,5, výzvy na dlouhé slovo a rychlou sérii</li>
      </ul></section>
    <section><h3>Režimy</h3>
      <ul class="help-list">${MODES.map((m) => `<li>${icon(m.icon, 'tiny')}<b>${m.name}</b> – ${m.desc}</li>`).join('')}</ul></section>
    <section><h3>Schopnosti</h3>
      <ul class="help-list">${ABILITIES.map((a, i) => `<li>${icon(a.icon, 'tiny')}<b>${a.name}</b> – ${a.desc} <kbd>${i + 1}</kbd></li>`).join('')}</ul></section>
    <section><h3>Postup</h3>
      <p>Za kola dostáváš mince a XP. Splněný cíl kola zvyšuje sérii výher a násobí mince. Denní streak, denní úkoly, kolo štěstí a ${ACHIEVEMENTS.length} úspěchů přidávají další odměny.</p></section>`;
}

