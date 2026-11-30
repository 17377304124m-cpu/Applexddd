(function (root) {
  'use strict';

  var firstMonday = Date.UTC(2026, 8, 7);
  var periodTimes = {
    1: '08:20–09:00', 2: '09:05–09:45', 3: '09:55–10:35', 4: '10:40–11:20',
    5: '11:25–12:05', 6: '14:30–15:10', 7: '15:15–15:55', 8: '16:05–16:45',
    9: '16:50–17:30', 10: '19:30–20:10', 11: '20:15–20:55', 12: '21:00–21:40'
  };

  function getForCalendarDay(year, month, day) {
    var currentDay = Date.UTC(year, month - 1, day);
    return {
      week: Math.floor((currentDay - firstMonday) / 604800000) + 1,
      day: new Date(currentDay).getUTCDay() || 7
    };
  }

  function getCurrent(date) {
    return getForCalendarDay(date.getFullYear(), date.getMonth() + 1, date.getDate());
  }

  var api = { getCurrent: getCurrent, getForCalendarDay: getForCalendarDay, periodTimes: periodTimes };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScheduleDate = api;
})(typeof window === 'object' ? window : globalThis);
