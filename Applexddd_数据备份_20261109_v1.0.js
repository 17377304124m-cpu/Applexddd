(function (root) {
  'use strict';

  var scheduleDate = typeof module === 'object' && module.exports
    ? require('./Applexddd_课表日期_20261119_v1.0.js') : root.ScheduleDate;
  var appTheme = typeof module === 'object' && module.exports
    ? require('./Applexddd_主题配色_20261207_v1.0.js') : root.AppTheme;
  var legacyKeys = ['profile', 'links', 'todos', 'scheduleWeek', 'accounts', 'birthdays', 'personalEvents', 'importedSchedule'];
  var currentKeys = legacyKeys.concat(['library', 'memory', 'chatHistory', 'theme']);
  var ledgerKeys = currentKeys.concat('ledger');

  function check(condition, label) {
    if (!condition) throw new Error(label + '格式不正确，请选择完整的生活助理备份文件。');
  }

  function object(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function text(value, required) {
    return typeof value === 'string' && (!required || value.trim().length > 0);
  }

  function integer(value, min, max) {
    return Number.isInteger(value) && value >= min && value <= max;
  }

  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    var parts = value.split('-').map(Number);
    var year = parts[0], month = parts[1], day = parts[2];
    if (!integer(year, 1, 9999) || !integer(month, 1, 12)) return false;
    var leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    var days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return integer(day, 1, days[month - 1]);
  }

  function validTimestamp(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) || !validDate(value.slice(0, 10))) return false;
    var date = new Date(value);
    return !isNaN(date.getTime()) && date.toISOString().slice(0, 19) === value.slice(0, 19);
  }

  function validUrl(value) {
    if (!text(value, true)) return false;
    try {
      var url = new URL(value);
      if (['http:', 'https:', 'ftp:'].indexOf(url.protocol) !== -1) return !!url.hostname;
      return ['mailto:', 'tel:'].indexOf(url.protocol) !== -1 && url.pathname.trim().length > 0;
    } catch (error) { return false; }
  }

  function isLibraryUrl(value) {
    return typeof value === 'string' && /^https?:\/\//i.test(value) && validUrl(value);
  }

  function items(value, label, validate) {
    check(Array.isArray(value), label);
    Array.from(value).forEach(function (item) {
      check(object(item), label);
      validate(item);
    });
  }

  function recordIds(records, label) {
    var seen = new Set();
    records.forEach(function (record) {
      check(text(record.id, true) && !seen.has(record.id), label);
      seen.add(record.id);
    });
  }

  function orderedNumbers(value, maximum) {
    return Array.isArray(value) && value.length > 0 && Array.from(value).every(function (number, index) {
      return integer(number, 1, maximum) && (!index || number > value[index - 1]);
    });
  }

  function validateLegacyData(data, keys) {
    check(object(data) && keys.every(function (key) { return Object.prototype.hasOwnProperty.call(data, key); }) &&
      Object.keys(data).every(function (key) { return keys.indexOf(key) !== -1; }), '备份数据');
    check(object(data.profile) && text(data.profile.name, true) && text(data.profile.tagline) &&
      (data.profile.bio === undefined || text(data.profile.bio)), '个人资料');
    check(data.profile.avatar === undefined || isProfileAvatar(data.profile.avatar), '个人头像');
    items(data.links, '链接', function (link) {
      check(text(link.title, true) && validUrl(link.url), '链接网址');
    });
    items(data.todos, '待办', function (todo) {
      check(text(todo.text, true) && typeof todo.done === 'boolean', '待办');
      check(todo.id === undefined || text(todo.id, true), '待办标识');
      check(todo.details === undefined || text(todo.details), '待办事项');
      if (todo.items !== undefined) items(todo.items, '待办事项', function (item) {
        check(text(item.text, true) && typeof item.done === 'boolean', '待办事项');
      });
      check(todo.completedAt === undefined || validTimestamp(todo.completedAt), '待办完成时间');
    });
    check(integer(data.scheduleWeek, 1, 60), '课表周次');
    items(data.accounts, '账号', function (account) {
      check(text(account.site, true) && text(account.user, true) && text(account.pass) && account.pass.length > 0, '账号');
      if (account.secret !== undefined) {
        check(text(account.secret), '账号密钥');
        var secret = account.secret.replace(/[\s=]+/g, '').toUpperCase();
        check(/^[A-Z2-7]+$/.test(secret) && secret.length * 5 >= 8, '账号密钥');
      }
    });
    items(data.birthdays, '好友生日', function (birthday) {
      check(text(birthday.name, true) && integer(birthday.month, 1, 12) && integer(birthday.day, 1, 30) &&
        typeof birthday.leap === 'boolean' && text(birthday.note), '好友生日');
    });
    recordIds(data.birthdays, '好友生日ID');
    items(data.personalEvents, '日历事件', function (event) {
      check(text(event.title, true) && validDate(event.date) && text(event.note), '日历事件');
    });
    recordIds(data.personalEvents, '日历事件ID');
    if (data.importedSchedule !== null) {
      var schedule = data.importedSchedule;
      check(object(schedule) && schedule.version === 1 && Array.isArray(schedule.courses) && schedule.courses.length > 0, '课表');
      if (schedule.periodTimes !== undefined) {
        check(object(schedule.periodTimes) && Object.keys(schedule.periodTimes).every(function (period) {
          return Object.prototype.hasOwnProperty.call(scheduleDate.periodTimes, period) && validScheduleTime(schedule.periodTimes[period]);
        }), '课表作息时间');
      }
      items(schedule.courses, '课表', function (course) {
        check(text(course.name, true) && text(course.teacher) && text(course.room) && integer(course.day, 1, 7) &&
          orderedNumbers(course.periods, 12) && orderedNumbers(course.weeks, 60) &&
          ['green', 'orange', 'red', 'teal'].indexOf(course.color) !== -1 &&
          (course.roomWeek10 === undefined || text(course.roomWeek10)) &&
          (course.time === undefined || validScheduleTime(course.time)), '课表');
      });
    }
  }

  function validScheduleTime(value) {
    return typeof value === 'string' && scheduleDate.normalizeTimeRange(value) === value;
  }

  function validLocalJpeg(value, maximumLength) {
    var prefix = 'data:image/jpeg;base64,';
    if (typeof value !== 'string' || value.length > maximumLength || !value.startsWith(prefix + '/9j/')) return false;
    var encoded = value.slice(prefix.length);
    return encoded.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}(?![\s\S])/.test(encoded);
  }

  function isChatThumbnail(value) { return validLocalJpeg(value, 90000); }
  function isProfileAvatar(value) { return validLocalJpeg(value, 180000); }

  function validateCurrentData(data) {
    items(data.library, '资料库', function (entry) {
      check(text(entry.title, true) && text(entry.note) && (entry.url === '' || isLibraryUrl(entry.url)), '资料库记录');
    });
    recordIds(data.library, '资料库记录ID');
    check(text(data.memory) && data.memory.length <= 20000, '记忆');
    items(data.chatHistory, '聊天记录', function (chat) {
      check(text(chat.title, true) && validTimestamp(chat.updatedAt), '聊天记录');
      items(chat.messages, '聊天消息', function (message) {
        check((message.role === 'user' || message.role === 'assistant') && text(message.content) &&
          (message.local === undefined || message.local === true) &&
          (message.ledger === undefined || (message.ledger === true && message.local === true)) &&
          (message.online === undefined || (message.online === true && message.role === 'user' && !message.local)), '聊天消息');
        if (message.attachments !== undefined) {
          check(message.role === 'user' && !message.local && !message.online && Array.isArray(message.attachments) &&
            integer(message.attachments.length, 1, 3), '聊天附件');
          items(message.attachments, '聊天附件', function (attachment) {
            check(['image', 'file'].includes(attachment.kind) && text(attachment.name, true) && attachment.name.length <= 160 &&
              !/[\u0000-\u001F\u007F]/.test(attachment.name) &&
              text(attachment.text) && attachment.text.length <= 32768 &&
              (attachment.thumbnail === undefined || (attachment.kind === 'image' && isChatThumbnail(attachment.thumbnail))), '聊天附件');
          });
        }
      });
    });
    recordIds(data.chatHistory, '聊天记录ID');
    check(appTheme.isValid(appTheme.migrate(data.theme)), '主题');
  }

  function pick(record, fields) {
    var result = {};
    fields.forEach(function (field) {
      if (Object.prototype.hasOwnProperty.call(record, field)) result[field] = record[field];
    });
    return result;
  }

  function currentSnapshot(data) {
    return {
      profile: pick(data.profile, ['name', 'tagline', 'bio', 'avatar']),
      links: data.links.map(function (entry) { return pick(entry, ['title', 'url']); }),
      todos: data.todos.map(function (entry) {
        var todo = pick(entry, ['id', 'text', 'details', 'done', 'completedAt']);
        if (entry.items) todo.items = entry.items.map(function (item) { return pick(item, ['text', 'done']); });
        return todo;
      }),
      scheduleWeek: data.scheduleWeek,
      accounts: data.accounts.map(function (entry) { return pick(entry, ['site', 'user', 'pass', 'secret']); }),
      birthdays: data.birthdays.map(function (entry) { return pick(entry, ['id', 'name', 'month', 'day', 'leap', 'note']); }),
      personalEvents: data.personalEvents.map(function (entry) { return pick(entry, ['id', 'title', 'date', 'note']); }),
      importedSchedule: data.importedSchedule && Object.assign(pick(data.importedSchedule, ['version', 'periodTimes']), {
        courses: data.importedSchedule.courses.map(function (course) {
          return pick(course, ['name', 'teacher', 'day', 'periods', 'weeks', 'room', 'color', 'roomWeek10', 'time']);
        })
      }),
      library: data.library.map(function (entry) { return pick(entry, ['id', 'title', 'note', 'url']); }),
      memory: data.memory,
      chatHistory: data.chatHistory.map(function (entry) {
        return {
          id: entry.id, title: entry.title, updatedAt: entry.updatedAt,
          messages: entry.messages.map(function (message) {
            var saved = pick(message, ['role', 'content', 'local', 'online', 'ledger']);
            if (message.attachments !== undefined) {
              saved.attachments = message.attachments.map(function (attachment) {
                return pick(attachment, ['kind', 'name', 'text', 'thumbnail']);
              });
            }
            return saved;
          })
        };
      }),
      theme: appTheme.migrate(data.theme)
    };
  }

  function validateEnvelope(backup) {
    check(object(backup) && backup.format === 'Applexddd.backup', '备份文件');
    if (![1, 2, 3].includes(backup.version)) throw new Error('不支持此备份版本，请使用兼容版本的生活助理。');
    check(validTimestamp(backup.exportedAt), '备份时间');
    var isCurrent = backup.version >= 2;
    validateLegacyData(backup.data, backup.version === 3 ? ledgerKeys : isCurrent ? currentKeys : legacyKeys);
    if (isCurrent) validateCurrentData(backup.data);
    var snapshot = isCurrent ? currentSnapshot(backup.data) : backup.data;
    if (backup.version === 3) {
      try {
        var ledger = root.Ledger || require('./Applexddd_账单数据_20261201_v1.0.js');
        snapshot.ledger = ledger.validate(backup.data.ledger);
      } catch (error) { check(false, '账单'); }
    }
    return {
      format: 'Applexddd.backup', version: backup.version, exportedAt: backup.exportedAt,
      data: JSON.parse(JSON.stringify(snapshot))
    };
  }

  function create(data, exportedAt) {
    var version = object(data) && Object.prototype.hasOwnProperty.call(data, 'ledger') ? 3 : 2;
    return validateEnvelope({ format: 'Applexddd.backup', version: version, exportedAt: exportedAt, data: data });
  }

  function parse(source) {
    var backup;
    try {
      if (typeof source !== 'string') throw new Error();
      backup = JSON.parse(source.replace(/^\uFEFF/, ''));
    } catch (error) { throw new Error('备份文件无法读取，请选择生活助理导出的 JSON 文件。'); }
    return validateEnvelope(backup);
  }

  function restore(storage, backup) {
    var validated = validateEnvelope(backup);
    var data = validated.data;
    var keys = validated.version === 3 ? ledgerKeys : validated.version === 2 ? currentKeys : legacyKeys;
    var previous = {};
    var next = {};
    try {
      keys.forEach(function (key) {
        previous[key] = storage.getItem(key);
        next[key] = JSON.stringify(data[key]);
      });
    } catch (error) { throw new Error('读取本机数据失败，未导入备份，请检查浏览器存储权限。'); }
    var changed = [];
    try {
      keys.forEach(function (key) {
        if (previous[key] === next[key]) return;
        storage.setItem(key, next[key]);
        changed.push(key);
      });
    } catch (error) {
      // 先释放本次写入，避免较大的旧值在回滚中途触及容量上限。
      changed.forEach(function (key) {
        try { storage.removeItem(key); } catch (removeError) {}
      });
      changed.forEach(function (key) {
        if (previous[key] !== null) {
          try { storage.setItem(key, previous[key]); } catch (restoreError) {}
        }
      });
      var recovered = false;
      try {
        recovered = changed.every(function (key) { return storage.getItem(key) === previous[key]; });
      } catch (readError) {}
      if (!recovered) throw new Error('导入失败，且未能完整恢复原数据。请保留备份文件，检查浏览器存储权限后重新导入。');
      throw new Error('导入保存失败，原数据已恢复。请检查浏览器存储空间和权限后重试。');
    }
  }

  var api = { create: create, parse: parse, restore: restore, isLibraryUrl: isLibraryUrl, isLinkUrl: validUrl, isChatThumbnail: isChatThumbnail, isProfileAvatar: isProfileAvatar };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DataBackup = api;
})(typeof window === 'object' ? window : globalThis);
