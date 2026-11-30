'use strict';

const { createECDH, createHash, ECDH, randomUUID, timingSafeEqual } = require('node:crypto');
const { createServer } = require('node:http');
const { lstatSync, realpathSync } = require('node:fs');
const { basename, dirname, isAbsolute, relative, resolve, sep } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DEFAULT_ORIGIN = 'https://17377304124m-cpu.github.io';
const KEY_PATH = '/v1/reminders/key';
const DEVICE_PATH = '/v1/reminders/device';
const MAX_BODY_BYTES = 256 * 1024;
const DELIVERY_WINDOW = 10 * 60_000;
const MAX_ATTEMPTS = 4;

function hash(value) {
  return createHash('sha256').update(value).digest();
}

function canonicalKey(value, bytes) {
  if (typeof value !== 'string' || value.length !== Math.ceil(bytes * 4 / 3) ||
      !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const decoded = Buffer.from(value, 'base64url');
  return decoded.length === bytes && decoded.toString('base64url') === value ? decoded : null;
}

function validPublicKey(value) {
  const bytes = canonicalKey(value, 65);
  if (!bytes || bytes[0] !== 4) return false;
  try {
    ECDH.convertKey(bytes, 'prime256v1');
    return true;
  } catch {
    return false;
  }
}

function pushEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\/[^/?@]+(?:[/?]|$)/.test(value) ||
      /[\x00-\x20\x7f\\#]/.test(value)) return null;
  const url = URL.parse(value);
  if (!url || url.port || url.username || url.password || url.pathname === '/') return null;
  const allowed = url.hostname === 'fcm.googleapis.com' ||
    url.hostname === 'android.googleapis.com' ||
    url.hostname === 'updates.push.services.mozilla.com' ||
    url.hostname.endsWith('.push.apple.com') ||
    url.hostname.endsWith('.notify.windows.com');
  return allowed ? url.href : null;
}

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function text(value) {
  return typeof value === 'string' && value.length <= 256 && value.trim().length > 0;
}

function integer(value, minimum, maximum) {
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

function orderedNumbers(numbers, maximum) {
  return Array.isArray(numbers) && numbers.length > 0 && numbers.length <= maximum &&
    numbers.every((number, index) => integer(number, 1, maximum) && (!index || number > numbers[index - 1]));
}

function deviceData(value) {
  if (!object(value) || !object(value.subscription) || !object(value.subscription.keys) ||
      !Array.isArray(value.birthdays) || value.birthdays.length > 1000 ||
      !Array.isArray(value.courses) || value.courses.length > 1000) return null;
  const { keys, expirationTime = null } = value.subscription;
  const endpoint = pushEndpoint(value.subscription.endpoint);
  if (!endpoint || !validPublicKey(keys.p256dh) || !canonicalKey(keys.auth, 16) ||
      (expirationTime !== null && !integer(expirationTime, 0, Number.MAX_SAFE_INTEGER))) return null;

  const ids = new Set();
  const birthdays = [];
  for (const birthday of value.birthdays) {
    if (!object(birthday)) return null;
    const { id, name, month, day, leap } = birthday;
    if (!text(id) || ids.has(id) || !text(name) || !integer(month, 1, 12) ||
        !integer(day, 1, 30) || typeof leap !== 'boolean') return null;
    ids.add(id);
    birthdays.push({ id, name, month, day, leap });
  }

  const courses = [];
  for (const course of value.courses) {
    if (!object(course)) return null;
    const { name, day, periods, weeks } = course;
    if (!text(name) || !integer(day, 1, 7) ||
        !orderedNumbers(periods, 12) || !orderedNumbers(weeks, 60)) return null;
    courses.push({ name, day, periods, weeks });
  }
  return {
    subscription: { endpoint, expirationTime, keys: { p256dh: keys.p256dh, auth: keys.auth } },
    birthdays,
    courses
  };
}

class RequestError extends Error {
  constructor(status) {
    super();
    this.status = status;
  }
}

async function readJson(request) {
  if (request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415);
  }
  if (Number(request.headers['content-length']) > MAX_BODY_BYTES) throw new RequestError(413);
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new RequestError(413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size)));
  } catch {
    throw new RequestError(400);
  }
}

function retryTime(error, attempts, currentTime, expiresAt) {
  const code = error?.statusCode;
  const transient = code === undefined || code === 408 || code === 429 || (code >= 500 && code < 600);
  if (!transient || attempts >= MAX_ATTEMPTS) return null;
  const retryAfter = typeof error?.retryAfter === 'string' ? error.retryAfter.trim() : '';
  const providerTime = /^\d+$/.test(retryAfter) ? currentTime + Number(retryAfter) * 1000 : Date.parse(retryAfter);
  const retryAt = Math.max(currentTime + 30_000 * (2 ** (attempts - 1)), providerTime || 0);
  return retryAt < expiresAt ? retryAt : null;
}

function createReminderService({
  token,
  origin = DEFAULT_ORIGIN,
  publicKey,
  dbPath,
  send,
  plan = require('./Applexddd_提醒计算_20261121_v1.0.cjs').planReminders,
  now = Date.now
}) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9._~+/-]{32,256}$/.test(token)) {
    throw new Error('REMINDER_TOKEN 必须为 32 到 256 个适用于 Bearer 的字符');
  }
  const site = URL.parse(origin);
  const loopback = site && ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname);
  if (!site || site.href !== site.origin + '/' ||
      (site.protocol !== 'https:' && !(site.protocol === 'http:' && loopback))) {
    throw new Error('REMINDER_ORIGIN 必须为 HTTPS 网站来源或本机 HTTP 来源');
  }
  if (!validPublicKey(publicKey)) throw new Error('VAPID_PUBLIC_KEY 无效');
  if (!dbPath || typeof send !== 'function' || typeof plan !== 'function') throw new Error('推送服务配置不完整');
  const authDigest = hash('Bearer ' + token);

  const db = new DatabaseSync(dbPath);
  db.exec(
    'PRAGMA foreign_keys = ON;' +
    'PRAGMA busy_timeout = 5000;' +
    'CREATE TABLE IF NOT EXISTS devices (endpoint TEXT NOT NULL PRIMARY KEY, revision TEXT NOT NULL, expires_at INTEGER, data TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS dispatches (' +
      'endpoint TEXT NOT NULL REFERENCES devices(endpoint) ON DELETE CASCADE, reminder_key TEXT NOT NULL, ' +
      'due_at INTEGER NOT NULL, attempts INTEGER NOT NULL, next_attempt_at INTEGER, sent INTEGER NOT NULL, ' +
      'PRIMARY KEY(endpoint, reminder_key));'
  );
  const storeDevice = db.prepare(
    'INSERT INTO devices VALUES (?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET ' +
    'revision = excluded.revision, expires_at = excluded.expires_at, data = excluded.data'
  );
  const deleteDevice = db.prepare('DELETE FROM devices WHERE endpoint = ?');
  const deleteIfCurrent = db.prepare('DELETE FROM devices WHERE endpoint = ? AND revision = ?');
  const deleteExpired = db.prepare('DELETE FROM devices WHERE expires_at <= ?');
  const getDevices = db.prepare('SELECT endpoint, revision, data FROM devices');
  const isCurrent = db.prepare('SELECT 1 FROM devices WHERE endpoint = ? AND revision = ?');
  const getDispatch = db.prepare('SELECT attempts, next_attempt_at FROM dispatches WHERE endpoint = ? AND reminder_key = ?');
  const recordDispatch = db.prepare(
    'INSERT INTO dispatches SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM devices WHERE endpoint = ?) ' +
    'ON CONFLICT(endpoint, reminder_key) DO UPDATE SET ' +
    'attempts = excluded.attempts, next_attempt_at = excluded.next_attempt_at, sent = excluded.sent'
  );
  const pruneDispatches = db.prepare('DELETE FROM dispatches WHERE due_at < ?');

  const server = createServer({
    requestTimeout: 15_000,
    headersTimeout: 10_000,
    connectionsCheckingInterval: 1000
  }, (request, response) => {
    handle(request, response).catch((error) => {
      const status = error instanceof RequestError ? error.status : 500;
      response.writeHead(status, { Connection: 'close' }).end();
    });
  });

  async function handle(request, response) {
    response.setHeader('Vary', 'Origin');
    response.setHeader('Cache-Control', 'no-store');
    if (request.headers.origin !== site.origin) throw new RequestError(403);
    response.setHeader('Access-Control-Allow-Origin', site.origin);
    const methods = request.url === KEY_PATH ? ['GET'] : request.url === DEVICE_PATH ? ['PUT', 'DELETE'] : null;
    if (!methods) throw new RequestError(404);
    if (request.method === 'OPTIONS') {
      if (!methods.includes(request.headers['access-control-request-method'])) throw new RequestError(405);
      response.writeHead(204, {
        'Access-Control-Allow-Methods': methods.join(', '),
        'Access-Control-Allow-Headers': 'Authorization, Content-Type'
      }).end();
      return;
    }
    if (!timingSafeEqual(authDigest, hash(request.headers.authorization || ''))) throw new RequestError(401);
    if (!methods.includes(request.method)) throw new RequestError(405);
    if (request.method === 'GET') {
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ publicKey }));
      return;
    }
    const value = await readJson(request);
    if (request.method === 'PUT') {
      const device = deviceData(value);
      if (!device) throw new RequestError(400);
      const { endpoint, expirationTime } = device.subscription;
      storeDevice.run(endpoint, randomUUID(), expirationTime, JSON.stringify(device));
    } else {
      const endpoint = pushEndpoint(value?.endpoint);
      if (!endpoint) throw new RequestError(400);
      deleteDevice.run(endpoint);
    }
    response.writeHead(204).end();
  }

  let running;
  let closing;

  async function dispatchDue() {
    const tickTime = now();
    deleteExpired.run(tickTime);
    pruneDispatches.run(tickTime - 24 * 60 * 60_000);
    for (const { endpoint, revision, data } of getDevices.all()) {
      const { subscription, birthdays, courses } = JSON.parse(data);
      for (const { key, kind, title, body, dueAt } of plan({ birthdays, courses }, tickTime)) {
        if (closing) return;
        const currentTime = now();
        if (subscription.expirationTime !== null && subscription.expirationTime <= currentTime) {
          deleteIfCurrent.run(endpoint, revision);
          break;
        }
        const expiresAt = dueAt + DELIVERY_WINDOW;
        if (dueAt > currentTime || expiresAt <= currentTime) continue;
        if (!isCurrent.get(endpoint, revision)) break;
        const previous = getDispatch.get(endpoint, key);
        if (previous && (previous.next_attempt_at === null || previous.next_attempt_at > currentTime)) continue;
        const attempts = (previous?.attempts || 0) + 1;
        const tag = hash(key).toString('base64url').slice(0, 32);
        const payload = JSON.stringify({ title, body, kind, tag });
        let nextAttempt = null;
        let delivered = 0;
        try {
          await send(subscription, payload, {
            TTL: Math.floor((expiresAt - currentTime) / 1000), topic: tag, urgency: 'high'
          });
          delivered = 1;
        } catch (error) {
          if (error?.statusCode === 404 || error?.statusCode === 410) {
            deleteIfCurrent.run(endpoint, revision);
            break;
          }
          nextAttempt = retryTime(error, attempts, now(), expiresAt);
        }
        recordDispatch.run(endpoint, key, dueAt, attempts, nextAttempt, delivered, endpoint);
      }
    }
  }

  function tick() {
    if (closing) return Promise.resolve();
    if (!running) running = Promise.resolve().then(dispatchDue).finally(() => { running = null; });
    return running;
  }

  function close() {
    if (!closing) {
      closing = (async () => {
        const endHttp = new Promise((done) => server.close(done));
        await Promise.allSettled([endHttp, running]);
        db.close();
      })();
    }
    return closing;
  }

  return { server, tick, close };
}

function privateDatabasePath(value) {
  if (!value || !isAbsolute(value)) throw new Error('REMINDER_DB 必须为站点目录之外的数据库绝对路径');
  try {
    const checkout = realpathSync(__dirname);
    const candidate = resolve(realpathSync(dirname(value)), basename(value));
    const existing = lstatSync(candidate, { throwIfNoEntry: false });
    const fromCheckout = relative(checkout, candidate);
    const outside = fromCheckout === '..' || fromCheckout.startsWith('..' + sep) || isAbsolute(fromCheckout);
    if (outside && (!existing || existing.isFile())) return candidate;
  } catch {
    // 路径可能含私人目录名称，启动错误只显示配置项。
  }
  throw new Error('REMINDER_DB 必须为站点目录之外的数据库文件，且父目录须已存在');
}

function startFromEnvironment() {
  const env = process.env;
  const dbPath = privateDatabasePath(env.REMINDER_DB);
  const port = Number(env.REMINDER_PORT || 8793);
  if (!integer(port, 1, 65535)) throw new Error('REMINDER_PORT 无效');
  const host = env.REMINDER_HOST || '127.0.0.1';
  const subject = env.VAPID_SUBJECT;
  const publicKey = env.VAPID_PUBLIC_KEY;
  const privateKey = env.VAPID_PRIVATE_KEY;
  const subjectUrl = URL.parse(subject || '');
  if (!subjectUrl || !['https:', 'mailto:'].includes(subjectUrl.protocol) ||
      !validPublicKey(publicKey) || !canonicalKey(privateKey, 32)) throw new Error('VAPID 配置无效');
  const curve = createECDH('prime256v1');
  try {
    curve.setPrivateKey(Buffer.from(privateKey, 'base64url'));
    if (curve.getPublicKey().toString('base64url') !== publicKey) throw new Error();
  } catch {
    throw new Error('VAPID 公私钥不匹配或无效');
  }

  const webPush = require('web-push');
  const service = createReminderService({
    token: env.REMINDER_TOKEN,
    origin: env.REMINDER_ORIGIN || DEFAULT_ORIGIN,
    dbPath,
    publicKey,
    async send(subscription, payload, flags) {
      const { endpoint, method, headers, body } = webPush.generateRequestDetails(subscription, payload, {
        ...flags, vapidDetails: { subject, publicKey, privateKey }
      });
      const response = await fetch(endpoint, { method, headers, body, redirect: 'error', signal: AbortSignal.timeout(8000) });
      await response.body?.cancel();
      if (!response.ok) {
        throw Object.assign(new Error('推送服务商返回失败'), {
          statusCode: response.status,
          retryAfter: response.headers.get('Retry-After')
        });
      }
    }
  });
  const tick = () => service.tick().catch(() => console.error('提醒调度失败'));
  const timer = setInterval(tick, 15_000);
  service.server.once('error', () => {
    console.error('推送服务无法监听配置的地址或端口');
    process.exitCode = 1;
    clearInterval(timer);
    void service.close();
  });
  service.server.listen(port, host, () => {
    console.log('推送服务已启动');
    void tick();
  });
  function stop() {
    clearInterval(timer);
    void service.close();
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (require.main === module) {
  try {
    process.umask(0o077);
    startFromEnvironment();
  } catch {
    console.error('推送服务启动失败，请检查 REMINDER_*、VAPID_* 和 web-push 安装。');
    process.exitCode = 1;
  }
}

module.exports = { createReminderService };
