const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createECDH, randomBytes } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const test = require('node:test');

const origin = 'http://127.0.0.1:8992';
const token = randomBytes(32).toString('base64url');
const publicKey = createECDH('prime256v1').generateKeys().toString('base64url');
const dueAt = Date.parse('2026-11-21T08:00:00+08:00');
const birthday = { id: 'friend', name: '测试好友', month: 10, day: 13, leap: false };
const course = { name: '测试课程', day: 6, periods: [1, 2], weeks: [11, 12] };
const keyPath = '/v1/reminders/key';
const devicePath = '/v1/reminders/device';

function subscription(id, expirationTime = null) {
  return {
    endpoint: 'https://fcm.googleapis.com/fcm/send/test-' + id,
    expirationTime,
    keys: {
      p256dh: createECDH('prime256v1').generateKeys().toString('base64url'),
      auth: randomBytes(16).toString('base64url')
    }
  };
}

async function start(options = {}) {
  const { createReminderService } = require('./Applexddd_推送服务_20261121_v1.0.cjs');
  const sent = [];
  const service = createReminderService({
    origin,
    token,
    publicKey,
    dbPath: ':memory:',
    now: () => dueAt,
    plan: ({ birthdays }) => birthdays.map(({ id, name }) => ({
      key: 'birthday:' + id, kind: 'birthday', title: '生日提醒', body: name, dueAt
    })),
    send: async (sub, contents, flags) => {
      sent.push({ endpoint: sub.endpoint, payload: JSON.parse(contents), flags });
    },
    ...options
  });
  service.server.listen(0, '127.0.0.1');
  await once(service.server, 'listening');
  async function request(method, path, body, headers = {}) {
    return fetch('http://127.0.0.1:' + service.server.address().port + path, {
      method,
      headers: {
        Origin: origin,
        Authorization: 'Bearer ' + token,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers
      },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });
  }
  return { ...service, request, sent };
}

test('only the configured origin can preflight and protected routes require the correct bearer code', async (t) => {
  const service = await start();
  t.after(() => service.close());
  const preflight = { 'Access-Control-Request-Method': 'PUT', Authorization: '' };
  const allowed = await service.request('OPTIONS', devicePath, undefined, preflight);
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), origin);
  assert.match(allowed.headers.get('access-control-allow-headers'), /authorization/i);
  const foreign = await service.request('OPTIONS', devicePath, undefined, { ...preflight, Origin: 'https://other.example' });
  assert.equal(foreign.status, 403);
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
  assert.equal((await service.request('GET', keyPath, undefined, { Authorization: '' })).status, 401);
  assert.equal((await service.request('GET', keyPath, undefined, { Authorization: 'Bearer ' + randomBytes(32).toString('base64url') })).status, 401);
  const key = await service.request('GET', keyPath);
  assert.equal(key.status, 200);
  assert.equal(key.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await key.json(), { publicKey });
});

test('invalid endpoints, encryption keys, schedules and request bodies are rejected before replacing data', async (t) => {
  const service = await start();
  t.after(() => service.close());
  const sub = subscription('validation');
  const valid = { subscription: sub, birthdays: [birthday], courses: [course] };
  assert.equal((await service.request('PUT', devicePath, valid)).status, 204);
  for (const endpoint of [
    'http://fcm.googleapis.com/send',
    'https://127.0.0.1/send',
    'https://fcm.googleapis.com.evil.example/send',
    'https://fcm.googleapis.com@evil.example/send',
    'https://user@fcm.googleapis.com/send',
    'https://fcm.googleapis.com:444/send',
    'https://fcm.googleapis.com/send#'
  ]) {
    const payload = { ...valid, subscription: { ...sub, endpoint }, birthdays: [] };
    assert.equal((await service.request('PUT', devicePath, payload)).status, 400, endpoint);
  }
  for (const keys of [
    { ...sub.keys, auth: sub.keys.auth + '=' },
    { ...sub.keys, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64)]).toString('base64url') }
  ]) {
    assert.equal((await service.request('PUT', devicePath, { ...valid, subscription: { ...sub, keys } })).status, 400);
  }
  assert.equal((await service.request('PUT', devicePath, { ...valid, birthdays: [{ ...birthday, day: 31 }] })).status, 400);
  assert.equal((await service.request('PUT', devicePath, { ...valid, courses: [{ ...course, periods: [13] }] })).status, 400);
  assert.equal((await service.request('PUT', devicePath, '{bad JSON')).status, 400);
  assert.equal((await service.request('PUT', devicePath, '{"large":"' + 'x'.repeat(1024 * 1024) + '"}')).status, 413);
  assert.equal((await service.request('PUT', devicePath, valid, { 'Content-Type': 'text/plain' })).status, 415);
  await service.tick();
  assert.equal(service.sent.length, 1);
  assert.equal(service.sent[0].payload.body, birthday.name);
});

test('sync replaces one device schedule and successful reminders survive repeated ticks and a restart', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'applexddd-push-test-'));
  const dbPath = join(directory, 'reminders.sqlite');
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const sub = subscription('persistent');
  const changed = { ...birthday, id: 'different', name: '新的测试好友' };
  const first = await start({ dbPath });
  try {
    assert.equal((await first.request('PUT', devicePath, { subscription: sub, birthdays: [birthday], courses: [] })).status, 204);
    assert.equal((await first.request('PUT', devicePath, { subscription: sub, birthdays: [changed], courses: [] })).status, 204);
    await Promise.all([first.tick(), first.tick()]);
    assert.equal(first.sent.length, 1);
    assert.equal(first.sent[0].endpoint, sub.endpoint);
    const { payload, flags } = first.sent[0];
    assert.deepEqual(payload, { title: '生日提醒', body: changed.name, kind: 'birthday', tag: flags.topic });
    assert.match(flags.topic, /^[A-Za-z0-9_-]{1,32}$/);
    assert.ok(flags.TTL > 0 && flags.TTL <= 600);
  } finally {
    await first.close();
  }
  const second = await start({ dbPath });
  try {
    await second.tick();
    assert.deepEqual(second.sent, []);
    assert.equal((await second.request('PUT', devicePath, { subscription: sub, birthdays: [changed], courses: [] })).status, 204);
    await second.tick();
    assert.deepEqual(second.sent, []);
    const other = subscription('other-device');
    assert.equal((await second.request('PUT', devicePath, { subscription: other, birthdays: [changed], courses: [] })).status, 204);
    await second.tick();
    assert.deepEqual(second.sent.map(({ endpoint }) => endpoint), [other.endpoint]);
  } finally {
    await second.close();
  }
});

test('transient failures retry with the same coalescing topic only within the reminder window', async (t) => {
  let now = dueAt - 30_000;
  const attempts = [];
  const service = await start({
    now: () => now,
    send: async (_subscription, _data, flags) => {
      attempts.push(flags);
      throw Object.assign(new Error('synthetic rate limit'), { statusCode: 429, retryAfter: '45' });
    }
  });
  t.after(() => service.close());
  await service.request('PUT', devicePath, { subscription: subscription('retry'), birthdays: [birthday], courses: [] });
  await service.tick();
  assert.equal(attempts.length, 0);
  now = dueAt;
  await service.tick();
  now = dueAt + 30_000;
  await service.tick();
  assert.equal(attempts.length, 1);
  now = dueAt + 45_000;
  await service.tick();
  assert.equal(attempts.length, 2);
  assert.equal(attempts[1].topic, attempts[0].topic);
  assert.ok(attempts[1].TTL < attempts[0].TTL);
  now = dueAt + 90_000;
  await service.tick();
  now = dueAt + 210_000;
  await service.tick();
  now = dueAt + 420_000;
  await service.tick();
  assert.equal(attempts.length, 4);
  now = dueAt + 601_000;
  await service.tick();
  assert.equal(attempts.length, 4);
});

test('the default scheduler sends the actual course reminder only within ten minutes of its Beijing due time', async (t) => {
  const scheduledAt = Date.parse('2026-09-07T07:20:00+08:00');
  let now = scheduledAt - 1;
  const service = await start({ plan: undefined, now: () => now });
  t.after(() => service.close());
  const sub = subscription('real-planner');
  const courses = [{ name: '实验课', day: 1, periods: [1, 2], weeks: [1] }];
  assert.equal((await service.request('PUT', devicePath, { subscription: sub, birthdays: [], courses })).status, 204);
  await service.tick();
  assert.equal(service.sent.length, 0);
  now = scheduledAt;
  await service.tick();
  assert.equal(service.sent.length, 1);
  assert.equal(service.sent[0].payload.kind, 'course');
  assert.match(service.sent[0].payload.body, /实验课/);
  now = scheduledAt + 600_000;
  assert.equal((await service.request('PUT', devicePath, { subscription: subscription('late'), birthdays: [], courses })).status, 204);
  await service.tick();
  assert.equal(service.sent.length, 1);
});

test('deleting a device during an in-flight delivery prevents further sends', async (t) => {
  const sub = subscription('disable-during-send');
  const secondBirthday = { ...birthday, id: 'other', name: '另一位测试好友' };
  const requests = [];
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const service = await start({
    send: async (_sub, contents) => {
      requests.push(JSON.parse(contents).body);
      started.resolve();
      await release.promise;
    }
  });
  t.after(() => service.close());
  assert.equal((await service.request('PUT', devicePath, {
    subscription: sub, birthdays: [birthday, secondBirthday], courses: []
  })).status, 204);
  const activeTick = service.tick();
  try {
    await started.promise;
    assert.equal((await service.request('DELETE', devicePath, { endpoint: sub.endpoint })).status, 204);
  } finally {
    release.resolve();
    await activeTick;
  }
  await service.tick();
  assert.deepEqual(requests, [birthday.name]);
});

test('unsubscribed, expired and gone endpoints do not receive subsequent messages', async (t) => {
  const requests = [];
  const gone = subscription('gone');
  const stale = subscription('stale', dueAt - 1);
  const disabled = subscription('disabled');
  const secondBirthday = { ...birthday, id: 'another', name: '第二个测试好友' };
  const service = await start({
    send: async (sub) => {
      requests.push(sub.endpoint);
      throw Object.assign(new Error('synthetic gone'), { statusCode: 410 });
    }
  });
  t.after(() => service.close());
  for (const sub of [gone, stale, disabled]) {
    assert.equal((await service.request('PUT', devicePath, { subscription: sub, birthdays: [birthday, secondBirthday], courses: [] })).status, 204);
  }
  assert.equal((await service.request('DELETE', devicePath, { endpoint: disabled.endpoint })).status, 204);
  await service.tick();
  await service.tick();
  assert.deepEqual(requests, [gone.endpoint]);
});
