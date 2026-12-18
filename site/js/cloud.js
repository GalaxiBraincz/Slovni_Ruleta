// Free account + cloud save: progress follows the player between phone and computer.
// The backend (functions/api) keeps accounts and saves in private project storage.
import { state, save, onSave, writeRaw } from './store.js';
import { icon } from './icons.js';
import { $, toast, num, plural, openSheet } from './ui.js';

const ACC_KEY = 'slovni-ruleta.account';
const API = location.protocol === 'https:' ? '/api'
  : 'https://k6qofkn2ewsq4e2em5memhvp2e0kzssg.lambda-url.eu-central-1.on.aws/';
const PUSH_DELAY = 3_000;

let account = readAccount();   // { token, name, syncedAt, avatar, admin } | null
let canApply = () => true;
let onChange = () => {};
let onGrant = () => {};
let pushTimer = 0;
let pending = null;            // a newer cloud save waiting for the player to leave the round
let busy = false;
let choice = null;             // { save } when both this device and the account have progress
let mode = 'login';            // login | register
let lastError = '';
let lastName = '';
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function readAccount() {
  try { return JSON.parse(localStorage.getItem(ACC_KEY) || 'null'); } catch { return null; }
}
function writeAccount() {
  if (account) localStorage.setItem(ACC_KEY, JSON.stringify(account));
  else localStorage.removeItem(ACC_KEY);
}

export const loggedIn = () => !!account;
export const accountName = () => account?.name || '';
export const accountAvatar = () => account?.avatar || '';
export const isAdmin = () => !!account?.admin;
export const authToken = () => account?.token || '';

export const AVATARS = ['🦊', '🐼', '🐸', '🦁', '🐙', '🦄', '🐯', '🐧', '🦉', '🐢', '🐝', '🐳', '🌵', '🍀', '🔥', '⚡', '🌙', '⭐', '🎯', '🎮', '🚀', '👾', '🤖', '👑'];

export async function api(action, data = {}, opts = {}) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...data }),
    ...opts,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error || 'Server je nedostupný');
    err.status = res.status;
    err.banned = body.banned;
    throw err;
  }
  return body;
}

// ── sync ────────────────────────────────────────────────────────────────
// when both copies changed since the last sync, keep the one with more progress
const progressOf = (s) => (s?.stats?.games || 0) * 1e7 + (s?.level || 1) * 1e5 + (s?.xp || 0);
const localWins = (remote) => state.savedAt > (account.syncedAt || 0) && progressOf(state) > progressOf(remote.state);

// account details that ride along on every response: avatar, admin flag, coins sent by the admin
function absorb(info) {
  if (!account || !info) return;
  if (info.avatar !== undefined) account.avatar = info.avatar;
  if (info.admin !== undefined) account.admin = info.admin;
  writeAccount();
  const done = new Set(state.grantsDone || []);
  const fresh = (info.grants || []).filter((g) => !done.has(g.id));
  if (!fresh.length) return;
  let total = 0;
  for (const g of fresh) {
    state.coins = Math.max(0, state.coins + g.coins);
    total += g.coins;
    done.add(g.id);
  }
  state.grantsDone = [...done].slice(-60);
  save();
  const note = fresh.map((g) => g.note).filter(Boolean).join(' · ');
  toast({
    title: total >= 0 ? `+${num(total)} mincí od admina` : `${num(total)} mincí – upraveno adminem`,
    text: note, ico: 'coin', kind: total >= 0 ? 'gold' : '',
  });
  onGrant();
}

function applyRemote(remote) {
  if (!remote?.state) return;
  if (!canApply()) { pending = remote; return; }
  pending = null;
  account.syncedAt = remote.savedAt;
  writeAccount();
  writeRaw({ ...remote.state, savedAt: remote.savedAt });
  sessionStorage.setItem('sr-synced', '1');
  location.reload();
}

async function push({ force = false, keepalive = false } = {}) {
  clearTimeout(pushTimer);
  if (!account) return;
  const sentAt = state.savedAt;
  try {
    const r = await api('save', { token: account.token, savedAt: sentAt, base: account.syncedAt || 0, state, force }, { keepalive });
    if (r.ok) { account.syncedAt = sentAt; writeAccount(); absorb(r); onChange(); }
    else if (r.newer) { if (localWins(r.newer)) await push({ force: true }); else applyRemote(r.newer); }
  } catch (e) { handleError(e); }
}

async function pull() {
  if (!account || busy || choice) return;
  try {
    const r = await api('load', { token: account.token });
    const remote = r.save;
    if (!remote) { absorb(r); push({ force: true }); return; }
    if (remote.savedAt > (account.syncedAt || 0) && !localWins(remote)) { applyRemote(remote); return; }
    absorb(r);
    if (state.savedAt > (account.syncedAt || 0)) push({ force: remote.savedAt > (account.syncedAt || 0) });
    else onChange();
  } catch (e) { handleError(e); }
}

function handleError(e) {
  if (e.status === 403 && e.banned && account) {
    account = null;
    writeAccount();
    toast({ title: 'Účet zablokován', text: e.banned.reason || 'Admin zablokoval tvůj účet.', ico: 'lock', kind: 'danger' });
    onChange();
    return;
  }
  if (e.status === 401 && account) {
    account = null;
    writeAccount();
    toast({ title: 'Přihlášení vypršelo', text: 'Přihlas se znovu, ať se postup ukládá.', ico: 'cloud' });
    onChange();
  }
}

export function initCloud(opts) {
  canApply = opts.canApply;
  onChange = opts.onChange;
  onGrant = opts.onGrant || (() => {});
  onSave(() => {
    if (!account) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(push, PUSH_DELAY);
  });
  if (sessionStorage.getItem('sr-synced')) {
    sessionStorage.removeItem('sr-synced');
    setTimeout(() => toast({ title: 'Postup načten z účtu', text: account ? `Přihlášen/a jako ${account.name}` : '', ico: 'cloud' }), 1600);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (account && state.savedAt > (account.syncedAt || 0)) push({ keepalive: true }); }
    else pull();
  });
  // a cloud update that arrived mid-round is applied once the player is back in the lobby
  setInterval(() => { if (pending && canApply()) applyRemote(pending); }, 2_000);
  pull();
}

// ── account sheet ───────────────────────────────────────────────────────
const summary = (s) => `úroveň ${s?.level || 1} · ${num(s?.stats?.games || 0)} ${plural(s?.stats?.games || 0, 'kolo', 'kola', 'kol')} · ${num(s?.coins || 0)} mincí`;

function ago(t) {
  if (!t) return 'zatím ne';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'právě teď';
  if (m < 60) return `před ${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `před ${h} h` : `před ${Math.round(h / 24)} dny`;
}

export function renderAccount() {
  const box = $('accountBody');
  if (choice) {
    box.innerHTML = `
      <p class="muted sheet-lead">Postup máš na účtu i na tomhle zařízení. Který si chceš nechat? Druhý se přepíše.</p>
      <div class="acc-choice">
        <button class="acc-opt glass" data-acc="cloud">${icon('cloud')}<span><b>Z účtu ${account.name}</b><small>${summary(choice.save.state)}</small></span></button>
        <button class="acc-opt glass" data-acc="local">${icon('user')}<span><b>Z tohoto zařízení</b><small>${summary(state)}</small></span></button>
      </div>`;
    return;
  }
  if (account) {
    const synced = state.savedAt <= (account.syncedAt || 0);
    box.innerHTML = `
      <div class="acc-card">
        <span class="avatar emoji">${account.avatar || account.name[0].toUpperCase()}</span>
        <span><b>${esc(account.name)}${account.admin ? ' <i class="admin-badge">admin</i>' : ''}</b><small class="${synced ? 'ok' : ''}">${icon(synced ? 'check' : 'refresh')} ${synced ? 'Vše uloženo v cloudu' : 'Čeká na uložení'} · ${ago(account.syncedAt)}</small></span>
      </div>
      <h3 class="set-group">Avatar v žebříčku</h3>
      <div class="avatar-grid">${AVATARS.map((a) => `<button class="av ${a === account.avatar ? 'on' : ''}" data-avatar="${a}" aria-label="Avatar ${a}">${a}</button>`).join('')}</div>
      <p class="muted sheet-lead acc-help">Na mobilu nebo jiném počítači otevři stejnou stránku a přihlas se stejnou přezdívkou a heslem. Mince, úrovně, úspěchy i rekordy se synchronizují samy.</p>
      <div class="stack">
        ${account.admin ? `<button class="ghost-btn admin-link" data-acc="admin">${icon('shield')}<span>Admin panel</span></button>` : ''}
        <button class="cta small full" data-acc="sync">${icon('refresh')}<span>Synchronizovat teď</span></button>
        <button class="ghost-btn" data-acc="logout">${icon('logout')}<span>Odhlásit</span></button>
      </div>`;
    return;
  }
  const reg = mode === 'register';
  box.innerHTML = `
    <div class="tabs acc-tabs" role="tablist">
      <button class="tab ${reg ? '' : 'active'}" data-acc-mode="login" role="tab">Přihlásit</button>
      <button class="tab ${reg ? 'active' : ''}" data-acc-mode="register" role="tab">Nový účet</button>
    </div>
    <p class="muted sheet-lead">${reg ? 'Účet je zdarma. Stačí přezdívka a heslo – žádný e-mail. Tvůj současný postup se do účtu uloží.' : 'Přihlas se a hraj se stejným postupem na mobilu i na počítači.'}</p>
    <form class="acc-form" id="accForm" autocomplete="on">
      <label class="field"><span>Přezdívka</span>
        <input class="text-input" name="name" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_]{3,20}" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="např. slovnik_77" value="${esc(lastName)}"></label>
      <label class="field"><span>Heslo</span>
        <input class="text-input" name="password" type="password" required minlength="6" maxlength="100" autocomplete="${reg ? 'new-password' : 'current-password'}" placeholder="aspoň 6 znaků"></label>
      <p class="acc-error" role="alert">${lastError}</p>
      <button class="cta small full" type="submit" ${busy ? 'disabled' : ''}>${icon(reg ? 'sparkles' : 'user')}<span>${busy ? 'Moment…' : reg ? 'Vytvořit účet' : 'Přihlásit se'}</span></button>
    </form>
    <p class="muted acc-note">${reg ? 'Přezdívka: 3–20 znaků, písmena bez diakritiky, čísla nebo _.' : 'Ještě nemáš účet? Přepni na „Nový účet“.'}</p>`;
}

export function openAccount() {
  lastError = '';
  renderAccount();
  openSheet($('accountSheet'), { keep: true });
}

async function submitForm(form) {
  const name = form.name.value.trim();
  lastName = name;
  const password = form.password.value;
  busy = true; lastError = ''; renderAccount();
  try {
    const r = await api(mode === 'register' ? 'register' : 'login', { name, password });
    account = { token: r.token, name: r.name, syncedAt: 0, avatar: r.avatar, admin: r.admin };
    writeAccount();
    busy = false;
    if (mode === 'register' || !r.save) {
      await push({ force: true });
      toast({ title: `Vítej, ${r.name}!`, text: 'Postup se teď ukládá do cloudu.', ico: 'cloud' });
    } else if ((state.stats?.games || 0) > 0 && (r.save.state?.stats?.games || 0) > 0) {
      choice = { save: r.save };
    } else if ((state.stats?.games || 0) > 0 && !(r.save.state?.stats?.games)) {
      await push({ force: true });
    } else {
      applyRemote(r.save);
      return;
    }
    absorb(r);
    onChange();
    renderAccount();
  } catch (e) {
    busy = false;
    lastError = e.message;
    renderAccount();
    const f = $('accForm');
    (mode === 'register' && e.status === 409 ? f?.name : lastName ? f?.password : f?.name)?.focus();
  }
}

export function bindAccount() {
  const sheet = $('accountSheet');
  sheet.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!busy) submitForm(e.target);
  });
  sheet.addEventListener('click', async (e) => {
    const av = e.target.closest('[data-avatar]');
    if (av && account) {
      const prev = account.avatar;
      account.avatar = av.dataset.avatar;
      renderAccount();
      try { absorb(await api('avatar', { token: account.token, avatar: av.dataset.avatar })); onChange(); }
      catch (err) { account.avatar = prev; renderAccount(); toast({ title: 'Avatar se nepovedlo uložit', text: err.message, ico: 'x' }); }
      return;
    }
    const m = e.target.closest('[data-acc-mode]');
    if (m) { mode = m.dataset.accMode; lastError = ''; renderAccount(); return; }
    const b = e.target.closest('[data-acc]');
    if (!b) return;
    const a = b.dataset.acc;
    if (a === 'logout') {
      await push();
      account = null; writeAccount(); onChange(); renderAccount();
      toast({ title: 'Odhlášeno', text: 'Postup zůstává i v tomto zařízení.', ico: 'logout' });
    }
    if (a === 'sync') {
      b.disabled = true;
      if (state.savedAt > (account.syncedAt || 0)) await push(); else await pull();
      renderAccount();
    }
    if (a === 'admin') { sheet.dispatchEvent(new CustomEvent('open-admin', { bubbles: true })); return; }
    if (a === 'cloud') { const s = choice.save; choice = null; applyRemote(s); }
    if (a === 'local') {
      choice = null;
      save({ quiet: true });
      await push({ force: true });
      toast({ title: 'Uloženo do účtu', text: 'Účet teď má postup z tohoto zařízení.', ico: 'cloud' });
      renderAccount();
    }
  });
}

export const syncNow = () => pull();
