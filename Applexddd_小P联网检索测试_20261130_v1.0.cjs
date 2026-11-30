const assert = require('node:assert/strict');
const { test } = require('node:test');
const { search } = require('./Applexddd_小P联网检索_20261130_v1.0.js');

test('联网检索只发当前问题到公开接口，按搜索索引排序并限制摘录', async () => {
  const result = await search('帮我搜索：桂林漓江', async (url, options) => {
    const endpoint = new URL(url);
    assert.equal(endpoint.origin, 'https://zh.wikipedia.org');
    assert.equal(endpoint.searchParams.get('gsrsearch'), '桂林漓江');
    assert.equal(endpoint.searchParams.get('origin'), '*');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    return { ok: true, json: async () => ({ query: { pages: [
      { pageid: 8, index: 2, title: '桂林市', extract: '桂林介绍' },
      { pageid: 7, index: 1, title: '漓江', extract: '水系资料'.repeat(160) },
      { pageid: -1, index: 3, title: '无效', extract: '不会被采用' }
    ] } }) };
  });
  assert.deepEqual(result.map(item => item.title), ['漓江', '桂林市']);
  assert.ok(result[0].excerpt.length <= 320);
  assert.equal(result[0].url, 'https://zh.wikipedia.org/?curid=7');
});

test('明确区分没有结果和服务异常', async () => {
  assert.deepEqual(await search('桂林', async () => ({ ok: true, json: async () => ({ batchcomplete: true }) })), []);
  await assert.rejects(search('桂林', async () => ({ ok: false, status: 503 })), /暂不可用/);
  await assert.rejects(search('桂林', async () => ({ ok: true, json: async () => ({ error: { code: 'failed' } }) })), /暂不可用/);
});
