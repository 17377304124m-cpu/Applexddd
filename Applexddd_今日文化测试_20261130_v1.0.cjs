const test = require('node:test');
const assert = require('node:assert/strict');
const { forDate } = require('./Applexddd_今日文化_20261130_v1.0.js');

test('今日文化以本地公历日选取，当日稳定，次日换条目', () => {
  const first = forDate(new Date(2026, 10, 30, 0, 1));
  assert.deepEqual(first, forDate(new Date(2026, 10, 30, 23, 59)));

  const next = forDate(new Date(2026, 11, 1));
  for (const kind of ['poem', 'place', 'song']) assert.notEqual(next[kind].title, first[kind].title);
});

test('今日文化每轮用完各自的内容池，轮次换序且交界日不重复', () => {
  for (const [kind, poolSize] of Object.entries({ poem: 13, place: 14, song: 15 })) {
    let previousTitles;
    for (let round = -3; round <= 4; round++) {
      const titles = Array.from({ length: poolSize }, (_, index) => {
        return forDate(new Date(2026, 10, 30 + round * poolSize + index, 12))[kind].title;
      });
      assert.equal(new Set(titles).size, poolSize);
      if (previousTitles) {
        assert.notDeepEqual(titles, previousTitles);
        assert.notEqual(titles[0], previousTitles.at(-1));
      }
      previousTitles = titles;
    }
  }
});

test('今日文化在锚点前后持续轮换，每类至少 12 条且均附出处链接', () => {
  const seen = { poem: new Set(), place: new Set(), song: new Set() };
  for (let offset = -30; offset <= 30; offset++) {
    const picks = forDate(new Date(2026, 10, 30 + offset, 12));
    for (const [kind, record] of Object.entries(picks)) {
      for (const field of ['title', 'subtitle', 'description', 'source', 'url']) assert.ok(record[field]);
      assert.equal(new URL(record.url).protocol, 'https:');
      if (kind === 'poem') assert.ok(record.excerpt);
      seen[kind].add(record.title);
    }
  }
  for (const titles of Object.values(seen)) assert.ok(titles.size >= 12);
});
