const assert = require('node:assert/strict');
const test = require('node:test');
const calendar = require('./Applexddd_日历_20261108_v1.0.js');
const {
  calculateLiuRen, getBeijingLiuRenInputs, getShichen, readHexagrams, explainLiuRen, explainHexagrams
} = require('./Applexddd_易经工具_20261130_v1.0.js');

test('小六壬按月、日、时顺数，各步都包含起点', () => {
  assert.deepEqual(calculateLiuRen(1, 1, 1), ['大安', '大安', '大安']);
  assert.deepEqual(calculateLiuRen(3, 5, 5), ['速喜', '大安', '小吉']);
  assert.deepEqual(calculateLiuRen(12, 30, 12), ['空亡', '小吉', '赤口']);
  assert.equal(calculateLiuRen(1, 0, 1), null);
});

test('23 点进入子时，当前日期以北京时间换日', () => {
  assert.deepEqual([0, 1, 21, 22, 23].map(getShichen), [1, 2, 12, 12, 1]);
  assert.deepEqual(
    getBeijingLiuRenInputs(new Date('2026-11-29T16:00:00Z'), calendar),
    { month: 10, day: 22, shichen: 1 }
  );
});

test('六爻由初爻向上排，老阴与老阳才能变爻', () => {
  const mixed = readHexagrams([0, 3, 2, 2, 2, 2]);
  assert.equal(mixed.main.name, '师');
  assert.equal(mixed.main.number, 7);
  assert.equal(mixed.changed.name, '复');
  assert.deepEqual(mixed.moving, [1, 2]);
  assert.deepEqual(mixed.main.lines, [false, true, false, false, false, false]);
  assert.deepEqual(mixed.changed.lines, [true, false, false, false, false, false]);

  const stable = readHexagrams([1, 2, 2, 2, 1, 2]);
  assert.equal(stable.main.name, '屯');
  assert.equal(stable.main.upper, '坎（水）');
  assert.equal(stable.main.lower, '震（雷）');
  assert.equal(stable.changed, null);
  assert.deepEqual(stable.moving, []);
  assert.equal(readHexagrams([1, 1, 1, 1, 1]), null);
});

test('六十四种阴阳组合对应不同卦序，乾坤互变', () => {
  const numbers = Array.from({ length: 64 }, (_, mask) => {
    const backs = Array.from({ length: 6 }, (_, index) => (mask & (1 << index)) ? 1 : 2);
    return readHexagrams(backs).main.number;
  });
  assert.deepEqual(numbers.sort((a, b) => a - b), Array.from({ length: 64 }, (_, index) => index + 1));
  assert.equal(readHexagrams(Array(6).fill(3)).main.name, '乾');
  assert.equal(readHexagrams(Array(6).fill(3)).changed.name, '坤');
  assert.equal(readHexagrams(Array(6).fill(0)).changed.name, '乾');
});

test('小六壬解析展示顺数路径，并区分小吉与空亡的民俗含义', () => {
  const favorable = explainLiuRen(3, 5, 5);
  assert.deepEqual(favorable.steps.map(({ from, position, count }) => [from, position, count]), [
    ['大安', '速喜', 3], ['速喜', '大安', 5], ['大安', '小吉', 5]
  ]);
  assert.match(favorable.reading, /和合/);
  const uncertain = explainLiuRen(6, 1, 1);
  assert.equal(uncertain.steps[2].position, '空亡');
  assert.match(uncertain.reading, /音信/);
  assert.notEqual(favorable.reading, uncertain.reading);
});

test('卦义按卦名取用，动爻用本卦爻名并说明变卦位置', () => {
  const mixed = explainHexagrams(readHexagrams([0, 3, 2, 2, 2, 2]));
  assert.match(mixed.main.summary, /纪律/);
  assert.match(mixed.changed.summary, /复归/);
  assert.equal(decodeURIComponent(mixed.main.source), 'https://zh.wikisource.org/zh-hans/周易/師');
  assert.deepEqual(mixed.moving.map(({ label, change, trigram }) => [label, change, trigram]), [
    ['初六', '老阴变阳', '下卦'], ['九二', '老阳变阴', '下卦']
  ]);
  assert.deepEqual(mixed.trigramChanges, ['下卦由坎（水）变为震（雷）']);

  const stable = explainHexagrams(readHexagrams([1, 2, 2, 2, 1, 2]));
  assert.match(stable.main.summary, /初起/);
  assert.equal(stable.changed, null);
  assert.deepEqual(stable.moving, []);
  assert.deepEqual(stable.trigramChanges, []);
});

test('六十四卦均有不同的解读及所对应的原文链接', () => {
  const summaries = new Set();
  const links = new Set();
  for (let mask = 0; mask < 64; mask++) {
    const casts = Array.from({ length: 6 }, (_, index) => (mask & (1 << index)) ? 1 : 2);
    const { main } = explainHexagrams(readHexagrams(casts));
    assert.ok(main.summary.length >= 12);
    summaries.add(main.summary);
    links.add(main.source);
  }
  assert.equal(summaries.size, 64);
  assert.equal(links.size, 64);
});
