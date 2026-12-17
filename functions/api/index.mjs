// Accounts + cloud saves for Slovní ruleta.
// Everything lives in the project's S3 bucket under private prefixes (free, no database):
//   accounts/<name>.json  — { name, display, salt, hash, created, fails, lockUntil }
//   saves/<name>.json     — { savedAt, state }
//   config/secret         — random HMAC key for tokens (created on first use)
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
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
const TOKEN_DAYS = 180;
const MAX_SAVE = 200_000;
const NAME_RE = /^[a-z0-9_]{3,20}$/;

const reply = (statusCode, body) => ({ statusCode, headers: CORS, body: JSON.stringify(body) });
const fail = (statusCode, error) => reply(statusCode, { error });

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

async function register(body) {
  const c = readCreds(body);
  if (c.error) return fail(400, c.error);
  if (await getJson(`accounts/${c.name}.json`)) return fail(409, 'Tahle přezdívka je už zabraná');
  const salt = randomBytes(16).toString('hex');
  await putJson(`accounts/${c.name}.json`, {
    name: c.name, display: c.display, salt, hash: await hashPass(c.pass, salt), created: Date.now(), fails: 0, lockUntil: 0,
  });
  return reply(200, { token: await sign(c.name), name: c.display, save: null });
}

async function login(body) {
  const c = readCreds(body);
  if (c.error) return fail(400, 'Špatná přezdívka nebo heslo');
  const acc = await getJson(`accounts/${c.name}.json`);
  if (!acc) return fail(401, 'Špatná přezdívka nebo heslo');
  if (acc.lockUntil > Date.now()) return fail(429, 'Moc pokusů – zkus to za pár minut');
  const hash = await hashPass(c.pass, acc.salt);
  if (!timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(acc.hash, 'hex'))) {
    acc.fails = (acc.fails || 0) + 1;
    if (acc.fails >= 8) { acc.lockUntil = Date.now() + 10 * 60_000; acc.fails = 0; }
    await putJson(`accounts/${c.name}.json`, acc);
    return fail(401, 'Špatná přezdívka nebo heslo');
  }
  if (acc.fails) { acc.fails = 0; await putJson(`accounts/${c.name}.json`, acc); }
  return reply(200, { token: await sign(c.name), name: acc.display, save: await getJson(`saves/${c.name}.json`) });
}

async function load(name) {
  return reply(200, { save: await getJson(`saves/${name}.json`) });
}

async function save(name, body) {
  const savedAt = Number(body.savedAt) || Date.now();
  if (!body.state || typeof body.state !== 'object') return fail(400, 'Chybí data');
  const data = { savedAt, state: body.state };
  if (JSON.stringify(data).length > MAX_SAVE) return fail(413, 'Uložená data jsou moc velká');
  const prev = await getJson(`saves/${name}.json`);
  // `base` = the cloud version this device last synced; if the cloud moved on since, another device won
  const base = Number(body.base) || 0;
  if (prev && prev.savedAt > base && !body.force) return reply(200, { ok: false, newer: prev });
  await putJson(`saves/${name}.json`, data);
  return reply(200, { ok: true, savedAt });
}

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
      case 'load':
      case 'save': {
        const name = await verify(body.token);
        if (!name) return fail(401, 'Přihlášení vypršelo – přihlas se znovu');
        return body.action === 'load' ? await load(name) : await save(name, body);
      }
      case 'status': return reply(200, { ok: true });
      default: return fail(400, 'Neznámá akce');
    }
  } catch (e) {
    console.error(e);
    return fail(500, 'Chyba serveru');
  }
};
