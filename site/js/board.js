// Online leaderboard: best scores of signed-in players per mode, plus today's daily challenge
import { state, dayKey } from './store.js';
import { icon } from './icons.js';
import { $, num, openSheet } from './ui.js';
import { api, authToken, loggedIn, accountName, openAccount } from './cloud.js';

const TABS = [
  { id: 'daily', name: 'Dnes', icon: 'calendar', note: 'Denní výzva – všichni mají stejné písmeno.' },
  { id: 'classic', name: 'Klasika', icon: 'timer', note: 'Počítají se kola s délkou 60 s.' },
  { id: 'sprint', name: 'Bleskovka', icon: 'zap', note: '30 sekund, body ×1,5.' },
  { id: 'survival', name: 'Přežití', icon: 'heart', note: 'Start s 20 s, každé slovo přidá čas.' },
  { id: 'chaos', name: 'Chaos', icon: 'shuffle', note: 'Počítají se kola s délkou 60 s.' },
];
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const boardId = (tab) => (tab === 'daily' ? `daily-${dayKey()}` : tab);

let tab = 'daily';
let seq = 0;

function row(r, me) {
  const medal = r.rank <= 3 ? ` m${r.rank}` : '';
  return `<li class="lb-row${me ? ' me' : ''}" style="--i:${Math.min(r.rank, 12)}">
    <span class="lb-rank${medal}">${r.rank}</span>
    <span class="lb-av">${esc(r.avatar || r.name[0].toUpperCase())}</span>
    <span class="lb-name">${esc(r.name)}${me ? ' <small>ty</small>' : ''}</span>
    <b class="lb-score">${num(r.score)}</b>
  </li>`;
}

async function load() {
  const my = ++seq;
  const list = $('lbList');
  const t = TABS.find((x) => x.id === tab);
  $('lbNote').textContent = t.note;
  list.innerHTML = Array.from({ length: 6 }, () => '<li class="lb-row skel"><span></span></li>').join('');
  $('lbMe').innerHTML = '';
  try {
    const r = await api('leaderboard', { board: boardId(tab), token: authToken() || undefined });
    if (my !== seq) return;
    const me = accountName().toLowerCase();
    list.innerHTML = r.top.length
      ? r.top.map((x) => row(x, x.name.toLowerCase() === me)).join('')
      : `<li class="lb-empty">${icon('trophy')}<b>Zatím tu nikdo není</b><small>Zahraj si a buď první!</small></li>`;
    const mine = state.stats.ranked?.[tab] || (tab === 'daily' && state.dailyBest.day === dayKey() ? state.dailyBest.score : 0);
    if (!loggedIn()) {
      $('lbMe').innerHTML = `<button class="lb-join" data-lb-login>${icon('cloud')}<span><b>Chceš být v žebříčku?</b><small>Přihlas se zdarma${mine ? ` – tvůj rekord ${num(mine)} se nahraje` : ''}</small></span></button>`;
    } else if (r.me && r.me.rank > 50) {
      $('lbMe').innerHTML = `<ol class="lb-list">${row(r.me, true)}</ol>`;
    } else if (!r.me) {
      $('lbMe').innerHTML = `<p class="muted lb-hint">${tab === 'daily' ? 'Dnes jsi Denní výzvu ještě nehrál/a.' : 'Zahraj si tenhle režim a objevíš se tu.'}</p>`;
    }
    $('lbCount').textContent = r.total ? `${num(r.total)} hráčů` : '';
  } catch (e) {
    if (my !== seq) return;
    list.innerHTML = `<li class="lb-empty">${icon('cloud')}<b>Žebříček se nenačetl</b><small>${esc(e.message)}</small></li>`;
  }
}

function renderTabs() {
  $('lbTabs').innerHTML = TABS.map((t) => `<button class="lb-tab ${t.id === tab ? 'active' : ''}" data-lb="${t.id}">${icon(t.icon)}<span>${t.name}</span></button>`).join('');
}

export function openBoard(start) {
  if (start) tab = TABS.some((t) => t.id === start) ? start : 'daily';
  renderTabs();
  openSheet($('boardSheet'), { keep: true });
  load();
}

export function bindBoard() {
  $('boardSheet').addEventListener('click', (e) => {
    const t = e.target.closest('[data-lb]');
    if (t && t.dataset.lb !== tab) { tab = t.dataset.lb; renderTabs(); load(); return; }
    if (e.target.closest('[data-lb-login]')) openAccount();
  });
}
