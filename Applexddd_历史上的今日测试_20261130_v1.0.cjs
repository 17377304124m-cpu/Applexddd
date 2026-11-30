const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { resolve } = require('node:path');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const scope = { window: {} };
const source = resolve(__dirname, 'Applexddd_历史上的今日_20261130_v1.0.js');
runInNewContext(readFileSync(source, 'utf8'), scope);
const records = scope.window.CalendarAnniversaries;

test('历史卡覆盖闰年全年且保留每条记录的显示字段', () => {
  assert.equal(Object.keys(records).length, 366);
  for (let offset = 0; offset < 366; offset++) {
    const day = new Date(Date.UTC(2024, 0, 1 + offset)).toISOString().slice(5, 10);
    const record = records[day];
    assert.ok(Array.isArray(record) && [3, 4].includes(record.length), day);
    assert.ok(record.every(value => typeof value === 'string' && value.length > 0), day);
    if (record[3]) assert.equal(new URL(record[3]).protocol, 'https:', day);
  }
});

test('中国和国际重要纪念日有明确的事件标题与原始出处', () => {
  assert.match(records['05-04'][1], /五四运动/);
  assert.match(records['10-01'][1], /中华人民共和国成立/);
  assert.match(records['11-30'][1], /巴黎气候大会/);
  assert.match(records['11-30'][3], /unfccc\.int/);
  assert.match(records['12-01'][1], /罗莎·帕克斯/);
  assert.match(records['12-01'][3], /archives\.gov/);
  assert.ok(Object.values(records).filter(record => record.length === 4).length >= 80);
});
