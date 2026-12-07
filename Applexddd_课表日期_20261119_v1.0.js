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

  function normalizeTimeRange(value) {
    if (typeof value !== 'string') return null;
    var match = value.trim().match(/^(\d{1,2}):([0-5]\d)\s*[-–—~～至到]\s*(\d{1,2}):([0-5]\d)$/);
    if (!match || Number(match[1]) > 23 || Number(match[3]) > 23) return null;
    var start = match[1].padStart(2, '0') + ':' + match[2];
    var end = match[3].padStart(2, '0') + ':' + match[4];
    return start < end ? start + '–' + end : null;
  }

  var api = { getCurrent: getCurrent, getForCalendarDay: getForCalendarDay, periodTimes: periodTimes, normalizeTimeRange: normalizeTimeRange };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScheduleDate = api;
})(typeof window === 'object' ? window : globalThis);
