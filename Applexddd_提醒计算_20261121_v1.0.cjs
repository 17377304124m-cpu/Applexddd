const LifeCalendar = require('./Applexddd_日历_20261108_v1.0.js');
const ScheduleDate = require('./Applexddd_课表日期_20261119_v1.0.js');

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const BEIJING_OFFSET_MS = 8 * HOUR_MS;

function planReminders({ birthdays, courses }, now) {
  const today = new Date(now + BEIJING_OFFSET_MS);
  today.setUTCHours(0, 0, 0, 0);
  const dayKey = today.toISOString().slice(0, 10);
  const reminders = new Map();

  if (birthdays.length) {
    const target = new Date(today.getTime() + 5 * DAY_MS);
    const { key: targetKey, lunarYear } = LifeCalendar.getDayInfo(
      target.getUTCFullYear(), target.getUTCMonth() + 1, target.getUTCDate()
    );
    const dueAt = Date.parse(`${dayKey}T09:00:00+08:00`);
    for (const birthday of birthdays) {
      if (LifeCalendar.birthdayInLunarYear(birthday, lunarYear).key !== targetKey) continue;
      const key = JSON.stringify(['birthday', birthday.id, targetKey]);
      reminders.set(key, {
        key, kind: 'birthday', dueAt,
        title: '生日提醒',
        body: `${birthday.name}的生日是 ${targetKey}，还有 5 天。`
      });
    }
  }

  const { week, day } = ScheduleDate.getForCalendarDay(
    today.getUTCFullYear(), today.getUTCMonth() + 1, today.getUTCDate()
  );
  if (week >= 1 && week <= 60) {
    for (const course of courses) {
      if (course.day !== day || !course.weeks.includes(week)) continue;
      const periods = [...new Set(course.periods)].sort((left, right) => left - right);
      for (const [index, period] of periods.entries()) {
        if (index > 0 && period === periods[index - 1] + 1) continue;
        const start = ScheduleDate.periodTimes[period].slice(0, 5);
        const dueAt = Date.parse(`${dayKey}T${start}:00+08:00`) - HOUR_MS;
        const key = JSON.stringify(['course', dayKey, course.name, period]);
        reminders.set(key, {
          key, kind: 'course', dueAt,
          title: '上课提醒',
          body: `${course.name}将于 ${start} 开始。`
        });
      }
    }
  }

  return Array.from(reminders.values()).sort((left, right) => left.dueAt - right.dueAt);
}

module.exports = { planReminders };
