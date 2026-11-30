const test = require('node:test');
const assert = require('node:assert/strict');
const { planReminders } = require('./Applexddd_提醒计算_20261121_v1.0.cjs');

function plan(now, { birthdays = [], courses = [] } = {}) {
  return planReminders({ birthdays, courses }, Date.parse(now));
}

test('农历生日跨公历年提前五天，于北京时间上午九点提醒', () => {
  const birthdays = [{ id: 'a', name: '朋友甲', month: 11, day: 25, leap: false }];
  const now = '2026-12-27T16:00:00Z';
  const reminders = plan(now, { birthdays });
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].kind, 'birthday');
  assert.equal(reminders[0].dueAt, Date.parse('2026-12-28T09:00:00+08:00'));
  assert.match(reminders[0].body, /朋友甲.*2027-01-02/);
  assert.deepEqual(plan('2026-12-27T15:59:59Z', { birthdays }), []);
  assert.deepEqual(plan('2026-12-28T16:00:00Z', { birthdays }), []);
});

test('腊月期间可提前提醒下一农历年的正月生日', () => {
  const birthdays = [{ id: 'b', name: '朋友乙', month: 1, day: 1, leap: false }];
  const reminders = plan('2027-02-01T00:00:00+08:00', { birthdays });
  assert.equal(reminders.length, 1);
  assert.match(reminders[0].body, /2027-02-06/);
});

test('闰月生日优先采用对应闰月，缺失时采用普通月', () => {
  const birthdays = [{ id: 'c', name: '朋友丙', month: 6, day: 7, leap: true }];
  assert.deepEqual(plan('2025-06-26T00:00:00+08:00', { birthdays }), []);
  const leapYear = plan('2025-07-26T00:00:00+08:00', { birthdays });
  assert.equal(leapYear.length, 1);
  assert.match(leapYear[0].body, /2025-07-31/);
  const otherYear = plan('2026-07-15T00:00:00+08:00', { birthdays });
  assert.equal(otherYear.length, 1);
  assert.match(otherYear[0].body, /2026-07-20/);
});

test('小月三十生日按廿九计算提前五天', () => {
  const birthdays = [{ id: 'd', name: '朋友丁', month: 12, day: 30, leap: false }];
  const reminders = plan('2027-01-31T00:00:00+08:00', { birthdays });
  assert.equal(reminders.length, 1);
  assert.match(reminders[0].body, /2027-02-05/);
});

test('课程按北京时间的星期和教学周筛选', () => {
  const courses = [
    { name: '周一课程', day: 1, periods: [1], weeks: [1, 60] },
    { name: '周日课程', day: 7, periods: [1], weeks: [1] }
  ];
  assert.equal(plan('2026-09-06T16:00:00Z', { courses }).length, 1);
  assert.deepEqual(plan('2026-09-06T15:59:59Z', { courses }), []);
  assert.deepEqual(plan('2026-09-08T00:00:00+08:00', { courses }), []);
  assert.deepEqual(plan('2026-09-14T00:00:00+08:00', { courses }), []);
  assert.equal(plan('2027-10-25T00:00:00+08:00', { courses }).length, 1);
  assert.deepEqual(plan('2027-11-01T00:00:00+08:00', { courses }), []);
});

test('同名课的每个连续节次段在首节前六十分钟收到一次提醒', () => {
  const courses = [{ name: '实验课', day: 1, periods: [5, 1, 4, 2], weeks: [1] }];
  const reminders = plan('2026-09-07T18:00:00+08:00', { courses });
  assert.deepEqual(reminders.map(({ kind, dueAt }) => ({ kind, dueAt })), [
    { kind: 'course', dueAt: Date.parse('2026-09-07T07:20:00+08:00') },
    { kind: 'course', dueAt: Date.parse('2026-09-07T09:40:00+08:00') }
  ]);
  assert.ok(reminders.every(({ body }) => body.includes('实验课')));
  assert.notEqual(reminders[0].key, reminders[1].key);
});

test('提醒键跨同日重算保持一致，并区分不同记录和日期', () => {
  const birthday = { id: 'e', name: '同名朋友', month: 6, day: 7, leap: true };
  const birthdays = [birthday, { ...birthday }, { ...birthday, id: 'f' }];
  const birthdayReminders = plan('2026-07-15T10:00:00+08:00', { birthdays });
  assert.equal(birthdayReminders.length, 2);
  assert.notEqual(birthdayReminders[0].key, birthdayReminders[1].key);

  const course = { name: '实验课', day: 1, periods: [1, 2], weeks: [1, 2] };
  const courses = [course, { ...course }];
  const first = plan('2026-09-07T00:00:00+08:00', { courses });
  const retry = plan('2026-09-07T18:00:00+08:00', { courses });
  const nextWeek = plan('2026-09-14T00:00:00+08:00', { courses });
  assert.equal(first.length, 1);
  assert.deepEqual(first, retry);
  assert.notEqual(first[0].key, nextWeek[0].key);
});
