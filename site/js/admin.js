// Admin panel (only for admin accounts; the server checks it again on every call)
import { icon } from './icons.js';
import { $, num, plural, toast, openSheet } from './ui.js';
import { api, authToken, accountName, syncNow } from './cloud.js';
import { MODES } from './data.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
let users = [];
let stats = null;
let filter = 'all';
let query = '';
let detail = null;   // { user, save } of the opened player
let busy = false;

const call = (op, data = {}) => api('admin', { token: authToken(), op, ...data });

function ago(t) {
  if (!t) return '—';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'teď';
  if (m < 60) return `před ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `před ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'včera' : `před ${d} dny`;
}
const date = (t) => (t ? new Date(t).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' }) : '—');
const avatarOf = (u) => esc(u.avatar || u.display[0].toUpperCase());

function renderList() {
  const box = $('adminBody');
  const q = query.trim().toLowerCase();
  const shown = users.filter((u) => (filter === 'all' || (filter === 'banned' ? u.banned : u.lastSeen > Date.now() - 864e5))
    && (!q || u.name.includes(q)));
  box.innerHTML = `
    <div class="adm-stats">
      <div><b>${num(stats?.users || 0)}</b><small>hráčů</small></div>
      <div><b>${num(stats?.active || 0)}</b><small>aktivních 24 h</small></div>
      <div><b>${num(stats?.games || 0)}</b><small>odehraných kol</small></div>
      <div><b>${num(stats?.banned || 0)}</b><small>zablokováno</small></div>
    </div>
    <div class="adm-tools">
      <label class="adm-search">${icon('search')}<input id="admSearch" type="search" placeholder="Hledat hráče…" value="${esc(query)}" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
      <button class="icon-btn" data-adm="reload" aria-label="Obnovit">${icon('refresh')}</button>
    </div>
    <div class="adm-filters">
      ${[['all', 'Všichni'], ['active', 'Aktivní'], ['banned', 'Zablokovaní']].map(([id, n]) => `<button class="chip-btn ${filter === id ? 'on' : ''}" data-filter="${id}">${n}</button>`).join('')}
    </div>
    <ul class="adm-list">${shown.map((u) => `
      <li><button class="adm-user ${u.banned ? 'is-banned' : ''}" data-user="${esc(u.name)}">
        <span class="lb-av">${avatarOf(u)}</span>
        <span class="adm-u"><b>${esc(u.display)}${u.admin ? ' <i class="admin-badge">admin</i>' : ''}${u.banned ? ' <i class="ban-badge">ban</i>' : ''}</b>
          <small>${u.summary ? `úr. ${u.summary.level} · ${num(u.summary.coins)} ${icon('coin', 'tiny')} · ${num(u.summary.games)} kol` : 'zatím nehrál/a'}</small></span>
        <small class="adm-seen">${ago(u.lastSeen)}</small>
      </button></li>`).join('') || '<li class="lb-empty"><b>Nikdo neodpovídá</b></li>'}
    </ul>`;
}

function renderDetail() {
  const { user: u, save: s } = detail;
  const me = u.name === accountName().toLowerCase();
  const box = $('adminBody');
  const facts = s ? [
    ['Mince', num(s.coins || 0)], ['Úroveň', s.level || 1], ['Odehráno', `${num(s.games)} kol`], ['Rekord', num(s.best || 0)],
    ['Slov celkem', num(s.words)], ['Nejdelší', esc(s.longest || '—')], ['Úspěchy', s.achievements], ['Denní streak', s.dailyStreak || 0],
  ] : [];
  box.innerHTML = `
    <button class="adm-back" data-adm="back">${icon('send')}<span>Všichni hráči</span></button>
    <div class="adm-head">
      <span class="avatar emoji">${avatarOf(u)}</span>
      <span><b>${esc(u.display)}${u.admin ? ' <i class="admin-badge">admin</i>' : ''}${u.banned ? ' <i class="ban-badge">zablokován</i>' : ''}</b>
        <small>účet od ${date(u.created)} · naposledy ${ago(u.lastSeen)}</small></span>
    </div>
    ${u.banned ? `<p class="adm-banned">${icon('lock')} Zablokován ${date(u.banned.t)}${u.banned.reason ? ` – „${esc(u.banned.reason)}“` : ''}</p>` : ''}
    ${s ? `<div class="adm-facts">${facts.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>` : '<p class="muted">Hráč zatím nemá uložený postup.</p>'}
    ${u.pendingCoins ? `<p class="muted adm-pending">Čeká na připsání: <b>${u.pendingCoins > 0 ? '+' : ''}${num(u.pendingCoins)}</b> mincí (připíšou se, až hráč otevře hru).</p>` : ''}

    <h3 class="set-group">Mince</h3>
    <div class="adm-card">
      <div class="adm-quick">${[100, 500, 1000, 5000].map((v) => `<button class="chip-btn" data-quick="${v}">+${num(v)}</button>`).join('')}${[-100, -1000].map((v) => `<button class="chip-btn neg" data-quick="${v}">${num(v)}</button>`).join('')}</div>
      <div class="adm-row">
        <input class="text-input" id="admCoins" type="number" inputmode="numeric" min="0" placeholder="Počet mincí">
        <input class="text-input" id="admNote" maxlength="80" placeholder="Zpráva pro hráče (nepovinné)">
      </div>
      <div class="adm-row btns">
        <button class="ghost-btn" data-adm="add">${icon('coin')}<span>Přidat</span></button>
        <button class="ghost-btn" data-adm="sub"><span>Odebrat</span></button>
        <button class="ghost-btn" data-adm="set"><span>Nastavit na</span></button>
      </div>
    </div>

    <h3 class="set-group">Přístup</h3>
    <div class="adm-card">
      ${u.admin ? '<p class="muted">Admin účet nejde zablokovat ani smazat.</p>' : u.banned
        ? `<button class="ghost-btn full" data-adm="unban">${icon('check')}<span>Odblokovat</span></button>`
        : `<div class="adm-row"><input class="text-input" id="admReason" maxlength="120" placeholder="Důvod blokace (uvidí ho hráč)"></div>
           <button class="danger-btn full" data-adm="ban">${icon('lock')}<span>Zablokovat hráče</span></button>`}
      <div class="adm-row">
        <input class="text-input" id="admPass" type="text" minlength="6" maxlength="100" placeholder="Nové heslo (min. 6 znaků)" autocomplete="off">
        <button class="ghost-btn" data-adm="password">${icon('lock')}<span>Nastavit</span></button>
      </div>
      <div class="adm-row btns">
        <button class="ghost-btn" data-adm="unboard">${icon('trophy')}<span>Odebrat ze žebříčku</span></button>
        ${u.admin ? '' : `<button class="danger-btn" data-adm="delete">${icon('x')}<span>Smazat účet</span></button>`}
      </div>
    </div>

    ${s?.history?.length ? `<h3 class="set-group">Poslední kola</h3>
    <ul class="adm-history">${s.history.map((h) => `<li><span class="r-letter">${esc(h.letter)}</span><span>${esc(MODES.find((m) => m.id === h.mode)?.name || h.mode)}<small>${h.words} ${plural(h.words, 'slovo', 'slova', 'slov')} · ${ago(h.t)}</small></span><b>${num(h.score)}</b></li>`).join('')}</ul>` : ''}
    ${me ? '<p class="muted adm-self">Tohle jsi ty – změny mincí se ti připíšou hned.</p>' : ''}`;
}

async function loadList() {
  $('adminBody').innerHTML = '<div class="adm-loading"><span class="spinner"></span>Načítám hráče…</div>';
  try {
    const r = await call('list');
    users = r.users;
    stats = r.stats;
    detail = null;
    renderList();
  } catch (e) {
    $('adminBody').innerHTML = `<div class="lb-empty">${icon('x')}<b>Nepovedlo se načíst</b><small>${esc(e.message)}</small></div>`;
  }
}

async function openUser(name) {
  try {
    detail = await call('get', { user: name });
    renderDetail();
    $('adminSheet').querySelector('.sheet').scrollTop = 0;
  } catch (e) { toast({ title: 'Chyba', text: e.message, ico: 'x' }); }
}

async function act(op, data, okText) {
  if (busy) return;
  busy = true;
  try {
    const r = await call(op, { user: detail.user.name, ...data });
    toast({ title: okText, ico: 'check' });
    if (r.deleted) { await loadList(); return; }
    if (detail.user.name === accountName().toLowerCase()) syncNow();
    await openUser(detail.user.name);
    const i = users.findIndex((u) => u.name === detail.user.name);
    if (i >= 0) users[i] = detail.user;
  } catch (e) {
    toast({ title: 'Nepovedlo se', text: e.message, ico: 'x' });
  } finally { busy = false; }
}

export function openAdmin() {
  openSheet($('adminSheet'), { keep: true });
  loadList();
}

export function bindAdmin() {
  const sheet = $('adminSheet');
  sheet.addEventListener('input', (e) => {
    if (e.target.id === 'admSearch') {
      query = e.target.value;
      const pos = e.target.selectionStart;
      renderList();
      const s = $('admSearch');
      s.focus();
      s.setSelectionRange(pos, pos);
    }
  });
  sheet.addEventListener('click', (e) => {
    const f = e.target.closest('[data-filter]');
    if (f) { filter = f.dataset.filter; renderList(); return; }
    const u = e.target.closest('[data-user]');
    if (u) { openUser(u.dataset.user); return; }
    const q = e.target.closest('[data-quick]');
    if (q) {
      const v = +q.dataset.quick;
      act('coins', { delta: v, note: $('admNote')?.value || '' }, `${v > 0 ? '+' : ''}${num(v)} mincí pro ${detail.user.display}`);
      return;
    }
    const b = e.target.closest('[data-adm]');
    if (!b) return;
    const a = b.dataset.adm;
    const amount = Math.abs(Math.round(Number($('admCoins')?.value) || 0));
    const note = $('admNote')?.value || '';
    if (a === 'reload') loadList();
    if (a === 'back') { detail = null; renderList(); }
    if ((a === 'add' || a === 'sub') && !amount) { toast({ title: 'Zadej počet mincí', ico: 'coin' }); return; }
    if (a === 'add') act('coins', { delta: amount, note }, `+${num(amount)} mincí pro ${detail.user.display}`);
    if (a === 'sub') act('coins', { delta: -amount, note }, `−${num(amount)} mincí hráči ${detail.user.display}`);
    if (a === 'set') {
      const v = $('admCoins')?.value;
      if (v === '' || v == null) { toast({ title: 'Zadej počet mincí', ico: 'coin' }); return; }
      act('coins', { setTo: Math.max(0, Math.round(+v)), note }, `Mince nastaveny na ${num(+v)}`);
    }
    if (a === 'ban') act('ban', { reason: $('admReason')?.value || '' }, `${detail.user.display} zablokován/a`);
    if (a === 'unban') act('unban', {}, `${detail.user.display} odblokován/a`);
    if (a === 'password') {
      const p = $('admPass')?.value || '';
      if (p.length < 6) { toast({ title: 'Heslo musí mít aspoň 6 znaků', ico: 'lock' }); return; }
      act('password', { password: p }, 'Heslo změněno');
    }
    if (a === 'unboard' && confirm(`Odebrat ${detail.user.display} ze všech žebříčků?`)) act('unboard', {}, 'Odebráno ze žebříčku');
    if (a === 'delete' && confirm(`Opravdu smazat účet ${detail.user.display} i s postupem? Nejde to vrátit.`)) act('delete', {}, 'Účet smazán');
  });
}
