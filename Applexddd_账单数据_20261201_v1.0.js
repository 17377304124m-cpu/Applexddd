(function (root) {
  'use strict';

  const storageKey = 'ledger';
  const collections = ['books', 'accounts', 'categories', 'entries', 'budgets', 'rules'];
  const types = ['expense', 'income', 'transfer', 'refund'];
  const sources = ['manual', 'chat', 'receipt', 'import', 'recurring'];
  const categoryTypes = ['expense', 'income'];
  const frequencies = ['daily', 'weekly', 'monthly', 'yearly'];
  const dayMs = 86400000;
  const maxCents = BigInt(Number.MAX_SAFE_INTEGER);

  function check(condition, message) {
    if (!condition) throw new Error(message);
  }

  function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function fieldText(value, length, label, required = true) {
    check(typeof value === 'string', `${label}无效。`);
    const text = value.trim();
    check(text.length <= length && (!required || text.length > 0), `${label}无效。`);
    return text;
  }

  function defaultValue(value, fallback) {
    return value === undefined ? fallback : value;
  }

  function isDay(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
  }

  function isPeriod(value) {
    return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && !value.startsWith('0000');
  }

  function monthDay(value) {
    return Number.isInteger(value) && value >= 1 && value <= 28;
  }

  function positiveMoney(value) {
    return Number.isSafeInteger(value) && value > 0;
  }

  function dateKey(year, month, day) {
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  function today(date = new Date()) {
    return dateKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
  }

  function parseAmount(text) {
    if (typeof text !== 'string' && typeof text !== 'number') return null;
    const normalized = String(text).normalize('NFKC').trim().replace(/^(?:人民币|CNY)\s*/i, '').replace(/\s*元$/, '');
    const match = /^([+-]?)\s*(?:¥\s*([+-]?))?(?:(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?|\.(\d{1,2}))$/.exec(normalized);
    if (!match || (match[1] && match[2])) return null;
    const whole = match[3] || '0';
    const cents = Number(whole.replaceAll(',', '') + (match[4] || match[5] || '').padEnd(2, '0'));
    if (!Number.isSafeInteger(cents)) return null;
    return cents && (match[1] || match[2]) === '-' ? -cents : cents;
  }

  function periodRange(period, startDay = 1) {
    check(isPeriod(period) && monthDay(startDay), '账期无效。');
    const from = `${period}-${String(startDay).padStart(2, '0')}`;
    const end = new Date(`${from}T00:00:00Z`);
    end.setUTCMonth(end.getUTCMonth() + 1, startDay - 1);
    const to = dateKey(end.getUTCFullYear(), end.getUTCMonth() + 1, end.getUTCDate());
    check(isDay(to), '账期超出支持范围。');
    return { from, to };
  }

  function create() {
    const expense = ['餐饮', '交通', '购物', '居住', '医疗', '学习', '娱乐', '其他支出'];
    const income = ['工资', '奖金', '红包', '其他收入'];
    return {
      version: 1,
      books: [{ id: 'personal', name: '个人账本', startDay: 1 }],
      accounts: [{ id: 'cash', name: '现金', bookId: 'personal', openingCents: 0, archived: false }],
      categories: expense.map((name, index) => ({ id: `expense-${index + 1}`, name, type: 'expense' }))
        .concat(income.map((name, index) => ({ id: `income-${index + 1}`, name, type: 'income' }))),
      entries: [], budgets: [], rules: [],
      settings: { activeBookId: 'personal', hideAmounts: false, reminderTime: '' }
    };
  }

  function movement(record, id) {
    const { type, date, amountCents } = record;
    check(types.includes(type), '收支类型无效。');
    check(isDay(date), '账单日期无效。');
    check(positiveMoney(amountCents), '金额必须是有效的正数，最多保留两位小数。');
    const tags = defaultValue(record.tags, []);
    check(Array.isArray(tags) && tags.length <= 20, '标签数量无效。');
    return {
      id, bookId: fieldText(record.bookId, 128, '账本'), type, date, amountCents,
      accountId: fieldText(record.accountId, 128, '账户'),
      toAccountId: fieldText(defaultValue(record.toAccountId, ''), 128, '转入账户', false),
      categoryId: fieldText(defaultValue(record.categoryId, ''), 128, '分类', false),
      note: fieldText(defaultValue(record.note, ''), 2000, '备注', false),
      tags: [...new Set(tags.map(tag => fieldText(tag, 40, '标签', false)).filter(Boolean))]
    };
  }

  function canonicalRecord(collection, record) {
    check(isRecord(record), '账单数据条目无效。');
    const id = fieldText(record.id, 128, '记录编号');
    switch (collection) {
      case 'books': {
        const startDay = defaultValue(record.startDay, 1);
        check(monthDay(startDay), '账期起始日须为 1 至 28 日。');
        return { id, name: fieldText(record.name, 80, '账本名称'), startDay };
      }
      case 'accounts': {
        const openingCents = defaultValue(record.openingCents, 0);
        const archived = defaultValue(record.archived, false);
        check(Number.isSafeInteger(openingCents), '账户初始余额无效。');
        check(typeof archived === 'boolean', '账户归档状态无效。');
        return { id, name: fieldText(record.name, 80, '账户名称'), bookId: fieldText(record.bookId, 128, '账本'), openingCents, archived };
      }
      case 'categories': {
        check(categoryTypes.includes(record.type), '分类类型无效。');
        return { id, name: fieldText(record.name, 80, '分类名称'), type: record.type };
      }
      case 'budgets': {
        check(isPeriod(record.period), '预算账期无效。');
        check(positiveMoney(record.amountCents), '预算金额须大于零。');
        return {
          id, bookId: fieldText(record.bookId, 128, '账本'), period: record.period,
          categoryId: fieldText(defaultValue(record.categoryId, ''), 128, '预算分类', false), amountCents: record.amountCents
        };
      }
      case 'entries': {
        const result = movement(record, id);
        result.source = defaultValue(record.source, 'manual');
        check(sources.includes(result.source), '账单来源无效。');
        const sourceId = fieldText(defaultValue(record.sourceId, ''), 256, '来源编号', false);
        if (sourceId) result.sourceId = sourceId;
        return result;
      }
      case 'rules': {
        const result = movement(record, id);
        const { frequency, endDate, processedThrough } = record;
        const enabled = defaultValue(record.enabled, true);
        check(frequencies.includes(frequency), '周期频率无效。');
        check(typeof enabled === 'boolean', '周期规则状态无效。');
        result.frequency = frequency;
        if (endDate !== undefined && endDate !== '') {
          check(isDay(endDate) && endDate >= result.date, '截止日期不能早于开始日期。');
          result.endDate = endDate;
        }
        result.enabled = enabled;
        if (processedThrough !== undefined) {
          check(isDay(processedThrough), '周期入账进度无效。');
          result.processedThrough = processedThrough;
        }
        return result;
      }
      default:
        throw new Error('未知的账单数据类别。');
    }
  }

  function entityMap(items) {
    return new Map(items.map(record => [record.id, record]));
  }

  function referenceIndex(state) {
    return { books: entityMap(state.books), accounts: entityMap(state.accounts), categories: entityMap(state.categories) };
  }

  function checkReferences(collection, record, index) {
    if (record.bookId !== undefined) check(index.books.has(record.bookId), '该账本有账户、账单、预算或周期规则在使用，或账本已不存在。');
    if (collection === 'entries' || collection === 'rules') {
      check(index.accounts.get(record.accountId)?.bookId === record.bookId, '请选择当前账本内的有效账户。');
      if (record.type === 'transfer') {
        check(record.accountId !== record.toAccountId && index.accounts.get(record.toAccountId)?.bookId === record.bookId,
          '请选择当前账本内不同的转出账户和转入账户。');
        check(!record.categoryId, '转账无需选择分类。');
      } else {
        check(!record.toAccountId, '只有转账可以选择转入账户。');
      }
    }
    if (record.categoryId) {
      const categoryType = record.type === 'income' ? 'income' : 'expense';
      check(index.categories.get(record.categoryId)?.type === categoryType, '请选择有效且符合收支类型的分类。');
    }
  }

  function uniqueKey(collection, record) {
    switch (collection) {
      case 'books': return record.name;
      case 'accounts': return JSON.stringify([record.bookId, record.name]);
      case 'categories': return JSON.stringify([record.type, record.name]);
      case 'entries': return record.sourceId && JSON.stringify([record.source, record.sourceId]);
      case 'budgets': return JSON.stringify([record.bookId, record.period, record.categoryId]);
      default: return undefined;
    }
  }

  const duplicateMessages = {
    books: '已经有同名账本。', accounts: '当前账本已经有同名账户。', categories: '该收支类型已经有同名分类。',
    entries: '该来源的账单已经录入。', budgets: '该账期的这项预算已存在。'
  };

  function canonicalSettings(settings, books) {
    check(isRecord(settings) && books.has(settings.activeBookId), '请选择一个有效的当前账本。');
    check(typeof settings.hideAmounts === 'boolean', '金额隐藏设置无效。');
    check(typeof settings.reminderTime === 'string' && (!settings.reminderTime || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(settings.reminderTime)),
      '记账提醒时间无效。');
    const result = { activeBookId: settings.activeBookId, hideAmounts: settings.hideAmounts, reminderTime: settings.reminderTime };
    if (settings.pinHash !== undefined) result.pinHash = fieldText(settings.pinHash, 512, '账单锁设置', false);
    return result;
  }

  function safeMoney(value) {
    check(value >= -maxCents && value <= maxCents, '累计金额超出可精确计算的范围。');
    return Number(value);
  }

  function addFlow(flows, id, amount) {
    if (!flows.has(id)) flows.set(id, [0n, 0n]);
    const total = flows.get(id);
    const direction = amount < 0n ? 0 : 1;
    total[direction] += amount;
    safeMoney(total[direction]);
  }

  function checkTotals(state) {
    const books = new Map();
    const accounts = new Map();
    for (const account of state.accounts) addFlow(accounts, account.id, BigInt(account.openingCents));
    for (const entry of state.entries) {
      const amount = BigInt(entry.amountCents);
      const outgoing = entry.type === 'expense' || entry.type === 'transfer';
      addFlow(accounts, entry.accountId, outgoing ? -amount : amount);
      if (entry.type === 'transfer') addFlow(accounts, entry.toAccountId, amount);
      else addFlow(books, entry.bookId, outgoing ? -amount : amount);
    }
  }

  function validate(state) {
    check(isRecord(state) && state.version === 1, '不支持此账单数据版本。');
    const result = { version: state.version };
    for (const collection of collections) {
      check(Array.isArray(state[collection]), '账单数据不完整。');
      result[collection] = state[collection].map(record => canonicalRecord(collection, record));
    }
    const index = referenceIndex(result);
    result.settings = canonicalSettings(state.settings, index.books);
    for (const collection of collections) {
      const ids = new Set();
      const keys = new Set();
      for (const record of result[collection]) {
        check(!ids.has(record.id), '记录编号重复。');
        ids.add(record.id);
        const key = uniqueKey(collection, record);
        check(!key || !keys.has(key), duplicateMessages[collection]);
        if (key) keys.add(key);
        checkReferences(collection, record, index);
      }
    }
    checkTotals(result);
    return result;
  }

  function parseStored(raw) {
    if (raw === null) return create();
    let state;
    try { state = JSON.parse(raw); } catch { throw new Error('本机账单数据无法读取。'); }
    return validate(state);
  }

  function read(storage = root.localStorage) {
    return parseStored(storage.getItem(storageKey));
  }

  function update(mutator, storage = root.localStorage) {
    const raw = storage.getItem(storageKey);
    const draft = parseStored(raw);
    const previous = JSON.stringify(draft);
    const result = mutator(draft);
    check(typeof result?.then !== 'function', '账单更新需要同步完成。');
    const state = validate(draft);
    const serialized = JSON.stringify(state);
    if (serialized !== previous) {
      check(storage.getItem(storageKey) === raw, '另一处账单已更新，请重新操作。');
      storage.setItem(storageKey, serialized);
      if (root.document && root.CustomEvent) root.document.dispatchEvent(new root.CustomEvent('ledger:change', { detail: state }));
    }
    return state;
  }

  function put(state, collection, record) {
    check(collections.includes(collection) && isRecord(record), '未知的账单数据类别或条目。');
    const items = state[collection];
    const generated = record.id === undefined || record.id === '';
    const id = generated ? root.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
      : fieldText(record.id, 128, '记录编号');
    const index = items.findIndex(item => item.id === id);
    check(!generated || index === -1, '无法分配新的记录编号，请重试。');
    const next = canonicalRecord(collection, { ...record, id });
    const prior = items[index];
    if (collection === 'rules' && prior?.processedThrough) next.processedThrough = prior.processedThrough;
    checkReferences(collection, next, referenceIndex(state));
    const key = uniqueKey(collection, next);
    check(!key || !items.some(item => item.id !== next.id && uniqueKey(collection, item) === key), duplicateMessages[collection]);
    if (collection === 'accounts' && prior && prior.bookId !== next.bookId) {
      check(!state.entries.some(item => item.accountId === id || item.toAccountId === id) &&
        !state.rules.some(item => item.accountId === id || item.toAccountId === id), '已有账单或周期规则的账户无法更换账本。');
    }
    if (collection === 'categories' && prior && prior.type !== next.type) {
      check(!state.entries.some(item => item.categoryId === id) && !state.rules.some(item => item.categoryId === id) &&
        !state.budgets.some(item => item.categoryId === id), '已有账单、预算或周期规则的分类无法更换收支类型。');
    }
    if (index === -1) items.push(next);
    else items[index] = next;
    return next;
  }

  function remove(state, collection, id) {
    check(collections.includes(collection), '未知的账单数据类别。');
    const records = state[collection];
    const remaining = records.filter(item => item.id !== id);
    if (remaining.length === records.length) return false;
    let settings = state.settings;
    if (collection === 'books' && settings.activeBookId === id) {
      check(remaining.length > 0, '至少须保留一个账本。');
      settings = { ...settings, activeBookId: remaining[0].id };
    }
    validate({ ...state, [collection]: remaining, settings });
    state[collection] = remaining;
    state.settings = settings;
    return true;
  }

  function monthIndex(date) {
    return date.getUTCFullYear() * 12 + date.getUTCMonth();
  }

  function runDue(state, todayKey) {
    check(isDay(todayKey), '周期入账日期无效。');
    const existing = new Set(state.entries.filter(entry => entry.source === 'recurring').map(entry => entry.sourceId));
    const generated = [];
    let advanced = false;
    const rules = state.rules.map(rule => {
      if (!rule.enabled) return rule;
      const endKey = rule.endDate && rule.endDate < todayKey ? rule.endDate : todayKey;
      if (rule.date > endKey || rule.processedThrough >= endKey) return rule;
      const start = new Date(`${rule.date}T00:00:00Z`);
      const end = new Date(`${endKey}T00:00:00Z`);
      const processed = new Date(`${rule.processedThrough || rule.date}T00:00:00Z`);
      const monthly = rule.frequency === 'monthly' || rule.frequency === 'yearly';
      const step = rule.frequency === 'weekly' ? 7 : rule.frequency === 'yearly' ? 12 : 1;
      const elapsed = monthly ? monthIndex(processed) - monthIndex(start) : (processed - start) / dayMs;
      let processedThrough = rule.processedThrough;
      for (let index = Math.max(0, Math.floor(elapsed / step)); ; index++) {
        const due = new Date(+start);
        if (monthly) {
          due.setUTCMonth(start.getUTCMonth() + step * index, 1);
          const monthEnd = new Date(+due);
          monthEnd.setUTCMonth(due.getUTCMonth() + 1, 0);
          due.setUTCDate(Math.min(start.getUTCDate(), monthEnd.getUTCDate()));
        } else {
          due.setUTCDate(start.getUTCDate() + step * index);
        }
        if (due > end) break;
        const date = due.toISOString().slice(0, 10);
        if (processedThrough && date <= processedThrough) continue;
        processedThrough = date;
        const sourceId = `${rule.id}:${date}`;
        if (!existing.has(sourceId)) {
          const { bookId, type, amountCents, accountId, toAccountId, categoryId, note, tags } = rule;
          const id = root.crypto?.randomUUID?.() || `rule-${Math.random().toString(36).slice(2)}-${sourceId.slice(-11)}`;
          generated.push({ id, bookId, type, date, amountCents, accountId, toAccountId, categoryId, note, tags, source: 'recurring', sourceId });
        }
      }
      if (processedThrough === rule.processedThrough) return rule;
      advanced = true;
      return { ...rule, processedThrough };
    });
    if (advanced) {
      const next = validate({ ...state, entries: state.entries.concat(generated), rules });
      state.entries = next.entries;
      state.rules = next.rules;
    }
    return generated.length;
  }

  function summary(entries) {
    let income = 0n;
    let expense = 0n;
    for (const entry of entries) {
      if (entry.type === 'income') income += BigInt(entry.amountCents);
      if (entry.type === 'expense') expense += BigInt(entry.amountCents);
      if (entry.type === 'refund') expense -= BigInt(entry.amountCents);
    }
    return { incomeCents: safeMoney(income), expenseCents: safeMoney(expense), balanceCents: safeMoney(income - expense) };
  }

  function accountBalance(state, accountId) {
    const account = state.accounts.find(item => item.id === accountId);
    check(account, '账户不存在。');
    let balance = BigInt(account.openingCents);
    for (const entry of state.entries) {
      if (entry.accountId === accountId) {
        balance += BigInt(entry.amountCents) * (entry.type === 'expense' || entry.type === 'transfer' ? -1n : 1n);
      }
      if (entry.type === 'transfer' && entry.toAccountId === accountId) balance += BigInt(entry.amountCents);
    }
    return safeMoney(balance);
  }

  const api = { storageKey, create, read, validate, update, put, remove, runDue, today, parseAmount, periodRange, summary, accountBalance };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Ledger = api;
})(typeof window === 'object' ? window : globalThis);
