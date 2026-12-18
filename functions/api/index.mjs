// Accounts, cloud saves, leaderboard and admin tools for Slovní ruleta.
// Everything lives in the project's S3 bucket under private prefixes (free, no database):
//   accounts/<name>.json  — { name, display, salt, hash, created, lastSeen, fails, lockUntil, avatar,
//                             summary, banned?: { reason, t }, grants: [{ id, coins, note, t }] }
//   saves/<name>.json     — { savedAt, state }
//   lb/<board>/<display>~<score>~<avatar> — empty marker objects; one LIST call reads a whole board
//   config/secret.json    — random HMAC key for tokens (created on first use)
import {
  S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand, DeleteObjectsCommand, ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { scrypt, randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const s3 = new S3Client({});
const Bucket = process.env.STORAGE_BUCKET;
const scryptAsync = promisify(scrypt);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};
const ADMINS = new Set(['galaxibraincz']);
const TOKEN_DAYS = 180;
const MAX_SAVE = 200_000;
const NAME_RE = /^[a-z0-9_]{3,20}$/;
const BOARDS = ['classic', 'sprint', 'survival', 'chaos'];
const BOARD_RE = /^(classic|sprint|survival|chaos|daily-\d{4}-\d{2}-\d{2})$/;
const AVATARS = ['🦊', '🐼', '🐸', '🦁', '🐙', '🦄', '🐯', '🐧', '🦉', '🐢', '🐝', '🐳', '🌵', '🍀', '🔥', '⚡', '🌙', '⭐', '🎯', '🎮', '🚀', '👾', '🤖', '👑'];
const SEEN_EVERY = 5 * 60_000;

const reply = (statusCode, body) => ({ statusCode, headers: CORS, body: JSON.stringify(body) });
const fail = (statusCode, error, extra = {}) => reply(statusCode, { error, ...extra });

// ── storage helpers ─────────────────────────────────────────────────────
async function getJson(Key) {
  try {
    const r = await s3.send(new GetObjectCommand({ Bucket, Key }));
    return JSON.parse(await r.Body.transformToString());
  } catch (e) {
    if (e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404) return null;
    throw e;
  }
}
const putJson = (Key, data) => s3.send(new PutObjectCommand({
  Bucket, Key, Body: JSON.stringify(data), ContentType: 'application/json',
}));
const putEmpty = (Key) => s3.send(new PutObjectCommand({ Bucket, Key, Body: '' }));

async function listKeys(Prefix) {
  const keys = [];
  let ContinuationToken;
  do {
    const r = await s3.send(new ListObjectsV2Command({ Bucket, Prefix, ContinuationToken }));
    for (const o of r.Contents || []) keys.push(o.Key);
    ContinuationToken = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (ContinuationToken);
  return keys;
}
async function deleteKeys(keys) {
  for (let i = 0; i < keys.length; i += 1000) {
    const chunk = keys.slice(i, i + 1000);
    if (chunk.length) await s3.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: chunk.map((Key) => ({ Key })) } }));
  }
}
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

const accKey = (name) => `accounts/${name}.json`;
const saveKey = (name) => `saves/${name}.json`;

// ── tokens ──────────────────────────────────────────────────────────────
let secret;
async function getSecret() {
  if (secret) return secret;
  const cfg = await getJson('config/secret.json');
  if (cfg?.key) return (secret = cfg.key);
  const key = randomBytes(32).toString('hex');
  await putJson('config/secret.json', { key });
  return (secret = key);
}

const b64 = (s) => Buffer.from(s).toString('base64url');
async function sign(name) {
  const payload = b64(JSON.stringify({ n: name, e: Date.now() + TOKEN_DAYS * 864e5 }));
  const sig = createHmac('sha256', await getSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
async function verify(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const good = createHmac('sha256', await getSecret()).update(payload).digest();
  const given = Buffer.from(sig || '', 'base64url');
  if (given.length !== good.length || !timingSafeEqual(given, good)) return null;
  try {
    const { n, e } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return e > Date.now() && NAME_RE.test(n) ? n : null;
  } catch { return null; }
}

const hashPass = async (pass, salt) => (await scryptAsync(pass, salt, 64)).toString('hex');

function readCreds(body) {
  const display = String(body.name || '').trim();
  const name = display.toLowerCase();
  const pass = String(body.password || '');
  if (!NAME_RE.test(name)) return { error: 'Přezdívka musí mít 3–20 znaků: písmena bez diakritiky, čísla nebo _' };
  if (pass.length < 6 || pass.length > 100) return { error: 'Heslo musí mít aspoň 6 znaků' };
  return { name, display, pass };
}

// what the client needs to know about its own account
const accountInfo = (acc) => ({
  name: acc.display, avatar: acc.avatar || '', admin: ADMINS.has(acc.name), grants: acc.grants || [],
});
const banned = (acc) => fail(403, `Účet je zablokovaný${acc.banned.reason ? `: ${acc.banned.reason}` : ''}`, { banned: acc.banned });

// ── leaderboard ─────────────────────────────────────────────────────────
// one empty object per player and board; the score sits in the key so a single LIST reads the board
const lbPrefix = (board, display) => `lb/${board}/${encodeURIComponent(display)}~`;
const lbKey = (board, display, score, avatar) => `${lbPrefix(board, display)}${score}~${encodeURIComponent(avatar || '')}`;

function boardsOf(st) {
  const out = {};
  if (!st) return out;
  const ranked = st.stats?.ranked || {};
  for (const b of BOARDS) {
    const v = Math.floor(Number(ranked[b]) || 0);
    if (v > 0) out[b] = Math.min(v, 999_999);
  }
  const db = st.dailyBest;
  if (db?.day && /^\d{4}-\d{2}-\d{2}$/.test(db.day) && db.score > 0) out[`daily-${db.day}`] = Math.min(Math.floor(db.score), 999_999);
  return out;
}

async function updateBoards(acc, prevState, nextState, force = false) {
  const before = boardsOf(prevState);
  const after = boardsOf(nextState);
  await Promise.all(Object.entries(after).map(async ([board, score]) => {
    if (before[board] === score && !force) return;
    const old = await listKeys(lbPrefix(board, acc.display));
    await deleteKeys(old);
    await putEmpty(lbKey(board, acc.display, score, acc.avatar));
    boardCache.delete(board);
  }));
}

async function removeFromBoards(display) {
  const boards = [...BOARDS];
  // recent daily boards too
  for (let d = 0; d < 3; d++) boards.push(`daily-${new Date(Date.now() - d * 864e5).toISOString().slice(0, 10)}`);
  for (const b of boards) { await deleteKeys(await listKeys(lbPrefix(b, display))); boardCache.delete(b); }
}

const boardCache = new Map();
async function readBoard(board) {
  const hit = boardCache.get(board);
  if (hit && Date.now() - hit.t < 15_000) return hit.rows;
  const keys = await listKeys(`lb/${board}/`);
  const rows = keys.map((k) => {
    const [d, s, a] = k.slice(`lb/${board}/`.length).split('~');
    return { name: decodeURIComponent(d), score: Number(s) || 0, avatar: decodeURIComponent(a || '') };
  }).sort((x, y) => y.score - x.score);
  boardCache.set(board, { t: Date.now(), rows });
  return rows;
}

// ── player actions ──────────────────────────────────────────────────────
async function register(body) {
  const c = readCreds(body);
  if (c.error) return fail(400, c.error);
  if (await getJson(accKey(c.name))) return fail(409, 'Tahle přezdívka je už zabraná');
  const salt = randomBytes(16).toString('hex');
  const avatar = AVATARS.includes(body.avatar) ? body.avatar : AVATARS[Math.floor(Math.random() * AVATARS.length)];
  const acc = {
    name: c.name, display: c.display, salt, hash: await hashPass(c.pass, salt), created: Date.now(), lastSeen: Date.now(),
    fails: 0, lockUntil: 0, avatar, grants: [],
  };
  await putJson(accKey(c.name), acc);
  return reply(200, { token: await sign(c.name), ...accountInfo(acc), save: null });
}

async function login(body) {
  const c = readCreds(body);
  if (c.error) return fail(400, 'Špatná přezdívka nebo heslo');
  const acc = await getJson(accKey(c.name));
  if (!acc) return fail(401, 'Špatná přezdívka nebo heslo');
  if (acc.lockUntil > Date.now()) return fail(429, 'Moc pokusů – zkus to za pár minut');
  const hash = await hashPass(c.pass, acc.salt);
  if (!timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(acc.hash, 'hex'))) {
    acc.fails = (acc.fails || 0) + 1;
    if (acc.fails >= 8) { acc.lockUntil = Date.now() + 10 * 60_000; acc.fails = 0; }
    await putJson(accKey(c.name), acc);
    return fail(401, 'Špatná přezdívka nebo heslo');
  }
  if (acc.banned) return banned(acc);
  acc.fails = 0;
  acc.lastSeen = Date.now();
  await putJson(accKey(c.name), acc);
  return reply(200, { token: await sign(c.name), ...accountInfo(acc), save: await getJson(saveKey(c.name)) });
}

async function load(acc) {
  if (Date.now() - (acc.lastSeen || 0) > SEEN_EVERY) { acc.lastSeen = Date.now(); await putJson(accKey(acc.name), acc); }
  return reply(200, { ...accountInfo(acc), save: await getJson(saveKey(acc.name)) });
}

async function save(acc, body) {
  const savedAt = Number(body.savedAt) || Date.now();
  if (!body.state || typeof body.state !== 'object') return fail(400, 'Chybí data');
  const data = { savedAt, state: body.state };
  if (JSON.stringify(data).length > MAX_SAVE) return fail(413, 'Uložená data jsou moc velká');
  const prev = await getJson(saveKey(acc.name));
  // `base` = the cloud version this device last synced; if the cloud moved on since, another device won
  const base = Number(body.base) || 0;
  if (prev && prev.savedAt > base && !body.force) return reply(200, { ok: false, newer: prev, ...accountInfo(acc) });
  await putJson(saveKey(acc.name), data);

  // grants the client has applied can be dropped; refresh the summary the admin list shows
  const done = new Set(body.state.grantsDone || []);
  const st = body.state;
  const summary = { coins: st.coins || 0, level: st.level || 1, games: st.stats?.games || 0, best: st.best || 0, words: st.stats?.words || 0 };
  const grantsBefore = (acc.grants || []).length;
  acc.grants = (acc.grants || []).filter((g) => !done.has(g.id));
  const stale = Date.now() - (acc.lastSeen || 0) > SEEN_EVERY || acc.grants.length !== grantsBefore
    || JSON.stringify(summary) !== JSON.stringify(acc.summary);
  acc.summary = summary;
  acc.lastSeen = Date.now();
  if (stale) await putJson(accKey(acc.name), acc);

  await updateBoards(acc, prev?.state, st);
  return reply(200, { ok: true, savedAt, ...accountInfo(acc) });
}

async function setAvatar(acc, body) {
  if (!AVATARS.includes(body.avatar)) return fail(400, 'Neznámý avatar');
  acc.avatar = body.avatar;
  await putJson(accKey(acc.name), acc);
  const sv = await getJson(saveKey(acc.name));
  if (sv?.state) await updateBoards(acc, null, sv.state, true);
  return reply(200, accountInfo(acc));
}

async function leaderboard(body, me) {
  const board = String(body.board || 'classic');
  if (!BOARD_RE.test(board)) return fail(400, 'Neznámý žebříček');
  const rows = await readBoard(board);
  const top = rows.slice(0, 50).map((r, i) => ({ ...r, rank: i + 1 }));
  let mine = null;
  if (me) {
    const i = rows.findIndex((r) => r.name.toLowerCase() === me);
    if (i >= 0) mine = { ...rows[i], rank: i + 1 };
  }
  return reply(200, { board, total: rows.length, top, me: mine });
}

// ── admin ───────────────────────────────────────────────────────────────
async function allAccounts() {
  const keys = (await listKeys('accounts/')).filter((k) => k.endsWith('.json'));
  return (await mapLimit(keys, 24, getJson)).filter(Boolean);
}
const publicAcc = (a) => ({
  name: a.name, display: a.display, avatar: a.avatar || '', created: a.created, lastSeen: a.lastSeen || a.created,
  summary: a.summary || null, banned: a.banned || null, admin: ADMINS.has(a.name), pendingCoins: (a.grants || []).reduce((s, g) => s + g.coins, 0),
});

async function admin(me, body) {
  const op = body.op;
  if (op === 'list') {
    const list = (await allAccounts()).map(publicAcc).sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
    const day = Date.now() - 864e5;
    return reply(200, {
      users: list,
      stats: {
        users: list.length,
        banned: list.filter((u) => u.banned).length,
        active: list.filter((u) => u.lastSeen > day).length,
        games: list.reduce((s, u) => s + (u.summary?.games || 0), 0),
        coins: list.reduce((s, u) => s + (u.summary?.coins || 0), 0),
      },
    });
  }

  const target = String(body.user || '').toLowerCase();
  if (!NAME_RE.test(target)) return fail(400, 'Neznámý hráč');
  const acc = await getJson(accKey(target));
  if (!acc) return fail(404, 'Hráč neexistuje');

  if (op === 'get') {
    const sv = await getJson(saveKey(target));
    const st = sv?.state;
    return reply(200, {
      user: publicAcc(acc),
      save: st ? {
        savedAt: sv.savedAt, coins: st.coins, level: st.level, best: st.best, dailyStreak: st.dailyStreak,
        games: st.stats?.games || 0, words: st.stats?.words || 0, longest: st.stats?.longest || '',
        ranked: st.stats?.ranked || {}, achievements: Object.keys(st.achievements || {}).length,
        history: (st.stats?.history || []).slice(-8).reverse(),
      } : null,
    });
  }
  if (op === 'coins') {
    let delta = Math.round(Number(body.delta) || 0);
    if (body.setTo != null) {
      const sv = await getJson(saveKey(target));
      const pending = (acc.grants || []).reduce((s, g) => s + g.coins, 0);
      delta = Math.max(0, Math.round(Number(body.setTo) || 0)) - ((sv?.state?.coins || 0) + pending);
    }
    if (!delta || Math.abs(delta) > 10_000_000) return fail(400, 'Zadej nenulový počet mincí');
    acc.grants = [...(acc.grants || []), {
      id: randomBytes(6).toString('hex'), coins: delta, note: String(body.note || '').slice(0, 80), t: Date.now(), by: me,
    }].slice(-50);
    await putJson(accKey(target), acc);
    return reply(200, { ok: true, user: publicAcc(acc) });
  }
  if (op === 'ban') {
    if (ADMINS.has(target)) return fail(400, 'Admina nejde zablokovat');
    acc.banned = { reason: String(body.reason || '').trim().slice(0, 120), t: Date.now(), by: me };
    await putJson(accKey(target), acc);
    await removeFromBoards(acc.display);
    return reply(200, { ok: true, user: publicAcc(acc) });
  }
  if (op === 'unban') {
    delete acc.banned;
    await putJson(accKey(target), acc);
    const sv = await getJson(saveKey(target));
    if (sv?.state) await updateBoards(acc, null, sv.state, true);
    return reply(200, { ok: true, user: publicAcc(acc) });
  }
  if (op === 'password') {
    const pass = String(body.password || '');
    if (pass.length < 6 || pass.length > 100) return fail(400, 'Heslo musí mít aspoň 6 znaků');
    acc.salt = randomBytes(16).toString('hex');
    acc.hash = await hashPass(pass, acc.salt);
    acc.fails = 0; acc.lockUntil = 0;
    await putJson(accKey(target), acc);
    return reply(200, { ok: true });
  }
  if (op === 'unboard') {
    await removeFromBoards(acc.display);
    return reply(200, { ok: true });
  }
  if (op === 'delete') {
    if (ADMINS.has(target)) return fail(400, 'Admin účet nejde smazat');
    await removeFromBoards(acc.display);
    await s3.send(new DeleteObjectCommand({ Bucket, Key: saveKey(target) }));
    await s3.send(new DeleteObjectCommand({ Bucket, Key: accKey(target) }));
    return reply(200, { ok: true, deleted: true });
  }
  return fail(400, 'Neznámá akce');
}

// ── router ──────────────────────────────────────────────────────────────
export const handler = async (event) => {
  if (event.requestContext?.http?.method === 'OPTIONS') return reply(204, {});
  let body = {};
  try {
    body = typeof event.body === 'string'
      ? JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body || '{}')
      : event.body || {};
  } catch { return fail(400, 'Neplatný požadavek'); }

  try {
    switch (body.action) {
      case 'register': return await register(body);
      case 'login': return await login(body);
      case 'leaderboard': return await leaderboard(body, body.token ? await verify(body.token) : null);
      case 'status': return reply(200, { ok: true });
      case 'load':
      case 'save':
      case 'avatar':
      case 'admin': {
        const name = await verify(body.token);
        if (!name) return fail(401, 'Přihlášení vypršelo – přihlas se znovu');
        const acc = await getJson(accKey(name));
        if (!acc) return fail(401, 'Účet už neexistuje');
        if (acc.banned) return banned(acc);
        if (body.action === 'load') return await load(acc);
        if (body.action === 'save') return await save(acc, body);
        if (body.action === 'avatar') return await setAvatar(acc, body);
        if (!ADMINS.has(name)) return fail(403, 'Jen pro admina');
        return await admin(name, body);
      }
      default: return fail(400, 'Neznámá akce');
    }
  } catch (e) {
    console.error(e);
    return fail(500, 'Chyba serveru');
  }
};
