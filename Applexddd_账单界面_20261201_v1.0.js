(function () {
  'use strict';

  const root = document.getElementById('ledger-tool');
  const Ledger = window.Ledger;
  if (!root || !Ledger) return;

  const TYPE = { expense: '支出', income: '收入', transfer: '转账', refund: '退款' };
  const FREQUENCY = { daily: '每日', weekly: '每周', monthly: '每月', yearly: '每年' };
  const TABS = { entries: '账单', calendar: '日历', reports: '统计', settings: '设置' };
  const WEEK = '一二三四五六日';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const option = (value, label, selected) => `<option value="${escape(value)}"${value === selected ? ' selected' : ''}>${escape(label)}</option>`;
  const button = (action, label, value = '', classes = '') =>
    `<button type="button" class="btn ${classes}" data-ledger-action="${action}" data-value="${escape(value)}">${label}</button>`;
  const input = (label, name, value = '', attrs = '') =>
    `<label>${label}<input name="${name}" value="${escape(value)}" ${attrs}></label>`;
  const select = (label, name, options) => `<label>${label}<select name="${name}">${options}</select></label>`;
  const blank = () => '<p class="ledger-empty">暂无记录</p>';
  const byId = (list, id) => list.find(item => item.id === id);
  const newFilters = () => ({ query: '', type: '', account: '', category: '', tag: '', from: '', to: '' });
  const visible = { tab: 'entries', month: '', calendarMonth: '', day: Ledger.today(), report: 'month', reportDay: Ledger.today(), limit: 60, filters: newFilters() };
  let state;
  let unlockedHash = '';
  let lastPinHash = '';
  let lastLocked = false;
  let updating = false;
  let receiptController;
  let ruleCheckDay = '';
  let dismissedReminder = '';

  root.innerHTML = '<div class="ledger-view"></div><p class="ledger-status" role="status" hidden></p><dialog class="ledger-dialog" aria-labelledby="ledger-dialog-title"></dialog>';
  const view = root.querySelector('.ledger-view');
  const status = root.querySelector('.ledger-status');
  const dialog = root.querySelector('dialog');
  const reminder = document.createElement('aside');
  reminder.className = 'ledger-reminder';
  reminder.hidden = true;
  reminder.innerHTML = '<p role="status">到每天的记账时间了。</p><button type="button" class="btn">知道了</button>';
  document.body.append(reminder);
  reminder.querySelector('button').addEventListener('click', () => {
    dismissedReminder = reminder.dataset.stamp;
    try { localStorage.setItem('ledgerReminderDismissed', dismissedReminder); } catch {}
    reminder.hidden = true;
  });
  try { dismissedReminder = localStorage.getItem('ledgerReminderDismissed') || ''; } catch {}

  function activeBook() {
    return byId(state.books, state.settings.activeBookId) || state.books[0];
  }

  function bookItems(collection) {
    return state[collection].filter(item => item.bookId === activeBook().id);
  }

  function decimal(cents, grouping = false) {
    const digits = (cents < 0 ? -cents : cents).toString().padStart(3, '0');
    const whole = digits.slice(0, -2);
    return (cents < 0 ? '-' : '') + (grouping ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : whole) + '.' + digits.slice(-2);
  }

  function formatAmount(cents, sign = '') {
    if (state.settings.hideAmounts) return '••••';
    return `${sign}${cents < 0 ? '−' : ''}¥${decimal(cents < 0 ? -cents : cents, true)}`;
  }

  function moveDate(date, days) {
    const value = new Date(date + 'T12:00:00');
    value.setDate(value.getDate() + days);
    return Ledger.today(value);
  }

  function moveMonth(month, months) {
    const value = new Date(month + '-01T12:00:00');
    value.setMonth(value.getMonth() + months);
    return Ledger.today(value).slice(0, 7);
  }

  function currentMonth(book, date = Ledger.today()) {
    const month = date.slice(0, 7);
    return Number(date.slice(8)) < book.startDay ? moveMonth(month, -1) : month;
  }

  function rangeEntries(range, items = bookItems('entries')) {
    return items.filter(entry => entry.date >= range.from && entry.date <= range.to);
  }

  function isLocked(settings) {
    try {
      const pinHash = (settings || Ledger.read().settings).pinHash;
      return Boolean(pinHash && pinHash !== unlockedHash);
    } catch {
      return true;
    }
  }

  function announce(message, error = false) {
    status.textContent = message;
    status.classList.toggle('ledger-error', error);
    status.hidden = !message;
  }

  function refresh() {
    const previousBook = state?.settings.activeBookId;
    const previousStartDay = state && activeBook().startDay;
    try {
      state = Ledger.read();
      if (previousBook !== state.settings.activeBookId || previousStartDay !== activeBook().startDay) {
        visible.month = currentMonth(activeBook());
        visible.filters = newFilters();
        visible.limit = 60;
      }
      if (isLocked(state.settings) && dialog.open) dialog.close();
      render();
    } catch (error) {
      if (dialog.open) dialog.close();
      view.innerHTML = '';
      announce(error.message || '无法读取账单。', true);
      state = null;
    }
    const pinHash = state?.settings.pinHash || '';
    const locked = state ? isLocked(state.settings) : true;
    if (pinHash !== lastPinHash || locked !== lastLocked) {
      lastPinHash = pinHash;
      lastLocked = locked;
      document.dispatchEvent(new Event('ledger:lock'));
    }
  }

  function render() {
    if (isLocked(state.settings)) {
      view.innerHTML = `<div class="ledger-card ledger-lock"><h2>账单已锁定</h2><form data-ledger-form="unlock" class="ledger-form">
        ${input('账单 PIN', 'pin', '', 'type="password" inputmode="numeric" autocomplete="off" pattern="[0-9]{4,8}" required')}
        <button class="btn primary" type="submit">解锁</button><p role="alert" class="ledger-form-error ledger-error"></p>
      </form></div>`;
      return;
    }
    const book = activeBook();
    const jump = Object.entries(TABS).map(([id, label]) =>
      `<button type="button" class="ledger-tab" data-ledger-action="tab" data-value="${id}" aria-pressed="${visible.tab === id}">${label}</button>`).join('');
    const screens = { entries: entriesView, calendar: calendarView, reports: reportsView, settings: settingsView };
    view.innerHTML = `<div class="ledger-toolbar">
      <label class="ledger-book-picker"><span>账本</span><select name="activeBook" aria-label="切换账本">
        ${state.books.map(item => option(item.id, item.name, book.id)).join('')}
      </select></label>
      ${button('toggle-amounts', state.settings.hideAmounts ? '显示金额' : '隐藏金额')}
      ${button('entry', '记一笔', '', 'primary')}
    </div><nav class="ledger-tabs" aria-label="账单功能">${jump}</nav>
    ${screens[visible.tab]()}`;
  }

  function monthPicker(action, month, label) {
    return `<div class="ledger-period">
      <button type="button" class="btn ledger-arrow" data-ledger-action="${action}" data-value="-1" aria-label="上一${label}">‹</button>
      <label><span class="ledger-visually-hidden">${label}份</span><input type="month" name="${action}" value="${month}" min="0001-02" max="9999-11" placeholder="YYYY-MM"></label>
      <button type="button" class="btn ledger-arrow" data-ledger-action="${action}" data-value="1" aria-label="下一${label}">›</button>
    </div>`;
  }

  function overview(summary, range) {
    return `<div class="ledger-card ledger-overview">
      <div class="ledger-overview-head"><h2>账期概览</h2><span>${range.from} 至 ${range.to}</span></div>
      ${totals(summary)}
    </div>`;
  }

  function totals(summary) {
    return `<dl class="ledger-totals">
      <div><dt>收入</dt><dd>${formatAmount(summary.incomeCents)}</dd></div>
      <div><dt>支出</dt><dd>${formatAmount(summary.expenseCents)}</dd></div>
      <div><dt>结余</dt><dd>${formatAmount(summary.balanceCents)}</dd></div>
    </dl>`;
  }

  function accountOptions(items, selected) {
    return items.map(item => option(item.id, item.name + (item.archived ? '（已归档）' : ''), selected)).join('');
  }

  function categoryOptions(items, selected, placeholder = '未分类') {
    return option('', placeholder, selected) + items.map(item => option(item.id, item.name, selected)).join('');
  }

  function entriesView() {
    const range = Ledger.periodRange(visible.month, activeBook().startDay);
    const all = bookItems('entries');
    const tags = [...new Set(all.flatMap(entry => entry.tags))].sort();
    const filter = visible.filters;
    const filterRange = filter.from || filter.to ? { from: filter.from || '0001-01-01', to: filter.to || '9999-12-31' } : range;
    const shown = rangeEntries(filterRange, all).filter(entry => {
      const category = byId(state.categories, entry.categoryId)?.name || '';
      const account = byId(state.accounts, entry.accountId)?.name || '';
      const destination = byId(state.accounts, entry.toAccountId)?.name || '';
      const haystack = [entry.note, category, account, destination, TYPE[entry.type], ...entry.tags].join(' ').toLocaleLowerCase();
      return (!filter.query || haystack.includes(filter.query.toLocaleLowerCase())) &&
        (!filter.type || entry.type === filter.type) && (!filter.category || entry.categoryId === filter.category) &&
        (!filter.account || entry.accountId === filter.account || entry.toAccountId === filter.account) &&
        (!filter.tag || entry.tags.includes(filter.tag));
    });
    return `${monthPicker('month', visible.month, '月')}
      ${overview(Ledger.summary(rangeEntries(range, all)), range)}
      <div class="ledger-card">
        <div class="ledger-heading"><h2>账单明细</h2>${window.ImageTextRecognizer ? button('receipt', '识别小票') : ''}</div>
        <form class="ledger-form ledger-filters" data-ledger-form="filter" role="search" aria-label="筛选账单">
          ${input('搜索账单', 'query', filter.query, 'type="search" placeholder="备注、分类、标签、账户"')}
          <details${Object.entries(filter).some(([key, value]) => key !== 'query' && value) ? ' open' : ''}>
            <summary>更多筛选</summary>
            <div class="ledger-fields">
              ${input('起始日期', 'from', filter.from, 'type="date"')}
              ${input('结束日期', 'to', filter.to, 'type="date"')}
              ${select('类型', 'type', option('', '全部类型', filter.type) + Object.entries(TYPE).map(([id, name]) => option(id, name, filter.type)).join(''))}
              ${select('账户', 'account', option('', '全部账户', filter.account) + accountOptions(bookItems('accounts'), filter.account))}
              ${select('分类', 'category', categoryOptions(state.categories, filter.category, '全部分类'))}
              ${select('标签', 'tag', option('', '全部标签', filter.tag) + tags.map(tag => option(tag, tag, filter.tag)).join(''))}
            </div>
          </details>
          <div class="ledger-actions"><button class="btn" type="submit">筛选</button>${button('clear-filter', '清除')}</div>
          <p role="alert" class="ledger-form-error ledger-error"></p>
        </form>
        <p class="ledger-detail">共 ${shown.length} 笔</p>
        ${entryList(shown, visible.limit, true)}
        ${shown.length > visible.limit ? button('more', '显示更多') : ''}
      </div>`;
  }

  function entryList(entries, limit = entries.length, grouped = false) {
    if (!entries.length) return blank();
    let lastDate = '';
    return `<div class="ledger-list">${entries.slice().reverse().sort((left, right) => right.date.localeCompare(left.date)).slice(0, limit).map(entry => {
      const category = byId(state.categories, entry.categoryId)?.name;
      const account = byId(state.accounts, entry.accountId)?.name || '';
      const target = byId(state.accounts, entry.toAccountId)?.name;
      const label = entry.note || category || TYPE[entry.type];
      const description = [TYPE[entry.type], category && category !== label && category, target ? account + ' → ' + target : account].filter(Boolean).join(' · ');
      const tags = entry.tags.map(tag => `<span class="ledger-tag">${escape(tag)}</span>`).join('');
      const header = grouped && lastDate !== entry.date ? `<h3 class="ledger-day-label"><time datetime="${entry.date}">${entry.date}</time></h3>` : '';
      lastDate = entry.date;
      const sign = entry.type === 'expense' ? '−' : entry.type === 'transfer' ? '' : '+';
      return `${header}<button type="button" class="ledger-row ledger-entry-row" data-ledger-action="entry" data-value="${escape(entry.id)}">
        <span class="ledger-row-main"><strong>${escape(label)}</strong><small>${escape(description)}</small>${tags ? `<span class="ledger-tags">${tags}</span>` : ''}</span>
        <strong class="ledger-money" data-type="${entry.type}">${formatAmount(entry.amountCents, sign)}</strong>
      </button>`;
    }).join('')}</div>`;
  }

  function calendarView() {
    const month = visible.calendarMonth || Ledger.today().slice(0, 7);
    const date = new Date(month + '-01T12:00:00');
    const weekday = (date.getDay() + 6) % 7;
    const entriesByDate = new Map();
    for (const entry of bookItems('entries')) {
      if (!entry.date.startsWith(month)) continue;
      if (!entriesByDate.has(entry.date)) entriesByDate.set(entry.date, []);
      entriesByDate.get(entry.date).push(entry);
    }
    const cells = [];
    const last = Number(Ledger.periodRange(month, 1).to.slice(8));
    for (let index = 0; index < weekday; index++) cells.push('<span aria-hidden="true"></span>');
    for (let day = 1; day <= last; day++) {
      const dateKey = month + '-' + String(day).padStart(2, '0');
      const items = entriesByDate.get(dateKey) || [];
      cells.push(`<button type="button" data-ledger-action="calendar-day" data-value="${dateKey}" aria-pressed="${visible.day === dateKey}"
        aria-label="${dateKey}${items.length ? '，' + items.length + ' 笔' : ''}"${dateKey === Ledger.today() ? ' aria-current="date"' : ''}>
        <span>${day}</span>${items.length ? `<small>${items.length}</small>` : ''}
      </button>`);
    }
    const selected = entriesByDate.get(visible.day) || [];
    return `${monthPicker('calendar-month', month, '月')}
      <div class="ledger-card ledger-calendar">
        <div class="ledger-week">${[...WEEK].map(day => '<span>' + day + '</span>').join('')}</div>
        <div class="ledger-days">${cells.join('')}</div>
      </div>
      <div class="ledger-card">
        <div class="ledger-heading"><h2>${visible.day} 明细</h2>${button('entry-day', '记这一天', visible.day)}</div>
        ${totals(Ledger.summary(selected))}${entryList(selected)}
      </div>`;
  }

  function reportRanges(mode) {
    const month = visible.month;
    const startDay = activeBook().startDay;
    if (mode === 'week') {
      const date = visible.reportDay;
      const from = moveDate(date, -((new Date(date + 'T12:00:00').getDay() + 6) % 7));
      return [{ from, to: moveDate(from, 6) }, { from: moveDate(from, -7), to: moveDate(from, -1) }];
    }
    if (mode === 'year') {
      const year = month.slice(0, 4);
      const previous = String(Number(year) - 1).padStart(4, '0');
      return [{ from: year + '-01-01', to: year + '-12-31' }, { from: previous + '-01-01', to: previous + '-12-31' }];
    }
    return [Ledger.periodRange(month, startDay), Ledger.periodRange(moveMonth(month, -1), startDay)];
  }

  function reportPicker(mode) {
    if (mode === 'month') return monthPicker('month', visible.month, '月');
    const week = mode === 'week';
    const label = week ? '周' : '年';
    const value = week ? visible.reportDay : visible.month.slice(0, 4);
    const attrs = week ? 'type="date" min="0001-01-15" max="9999-12-24"' : 'type="number" min="1" max="9999"';
    return `<div class="ledger-period">
      <button type="button" data-ledger-action="report-period" data-value="-1" class="btn ledger-arrow" aria-label="上一${label}">‹</button>
      ${input(week ? '选择日期' : '选择年份', 'report-period', value, attrs)}
      <button type="button" data-ledger-action="report-period" data-value="1" class="btn ledger-arrow" aria-label="下一${label}">›</button>
    </div>`;
  }

  function reportBuckets(range, mode, items) {
    if (mode === 'year') {
      return Array.from({ length: 12 }, (_, index) => {
        const month = moveMonth(range.from.slice(0, 7), index);
        return { label: String(index + 1) + '月', ...Ledger.summary(rangeEntries(Ledger.periodRange(month, 1), items)) };
      });
    }
    const width = mode === 'week' ? 1 : 7;
    const buckets = [];
    for (let date = range.from; date <= range.to; date = moveDate(date, width)) {
      const next = moveDate(date, width - 1);
      const to = next < range.to ? next : range.to;
      buckets.push({ label: date.slice(5), ...Ledger.summary(rangeEntries({ from: date, to }, items)) });
    }
    return buckets;
  }

  function reportsView() {
    const mode = visible.report;
    const [current, previous] = reportRanges(mode);
    const list = bookItems('entries');
    const items = rangeEntries(current, list);
    const currentTotal = Ledger.summary(items);
    const previousTotal = Ledger.summary(rangeEntries(previous, list));
    const buckets = reportBuckets(current, mode, items);
    const max = Math.max(1, ...buckets.flatMap(bucket => [bucket.incomeCents, Math.abs(bucket.expenseCents)]));
    const hidden = state.settings.hideAmounts;
    return `${reportPicker(mode)}
      <div class="ledger-segments" aria-label="统计周期">${Object.entries({ week: '周', month: '月', year: '年' }).map(([id, label]) =>
        `<button type="button" class="btn" aria-pressed="${mode === id}" data-ledger-action="report" data-value="${id}">${label}</button>`).join('')}</div>
      ${overview(currentTotal, current)}
      <div class="ledger-card">
        <div class="ledger-heading"><h2>收支趋势</h2>${hidden ? '' : `<span class="ledger-detail">实色为收入，条纹为净支出${buckets.some(bucket => bucket.expenseCents < 0) ? '，绿色为净退款' : ''}</span>`}</div>
        ${hidden ? '<p class="ledger-empty">金额已隐藏</p>' : `<div class="ledger-chart" style="--ledger-columns:${buckets.length}" aria-label="收支柱状图">${buckets.map(bucket => {
          const label = `${bucket.label} 收入 ${formatAmount(bucket.incomeCents)}，净支出 ${formatAmount(bucket.expenseCents)}`;
          return `<div class="ledger-column" title="${escape(label)}" role="img" aria-label="${escape(label)}">
            <div class="ledger-bars" aria-hidden="true"><i style="--ledger-size:${bucket.incomeCents * 100 / max}%"></i><i class="ledger-expense-bar${bucket.expenseCents < 0 ? ' ledger-negative' : ''}" style="--ledger-size:${Math.abs(bucket.expenseCents) * 100 / max}%"></i></div>
            <span aria-hidden="true">${bucket.label}</span>
          </div>`;
        }).join('')}</div>`}
      </div>
      <div class="ledger-columns">
        <div class="ledger-card"><h2>支出分类</h2>${categoryReport(items, 'expense')}</div>
        <div class="ledger-card"><h2>收入分类</h2>${categoryReport(items, 'income')}</div>
      </div>
      <div class="ledger-card">
        <div class="ledger-heading"><h2>上期对比</h2><span class="ledger-detail">${previous.from} 至 ${previous.to}</span></div>
        <table class="ledger-compare"><thead><tr><th scope="col">项目</th><th scope="col">本期</th><th scope="col">上期</th></tr></thead><tbody>
          ${Object.entries({ expenseCents: '支出', incomeCents: '收入', balanceCents: '结余' }).map(([key, label]) =>
            `<tr><th scope="row">${label}</th><td>${formatAmount(currentTotal[key])}</td><td>${formatAmount(previousTotal[key])}</td></tr>`).join('')}
        </tbody></table>
      </div>
      ${mode === 'month' ? budgetCard() : ''}
    `;
  }

  function categoryReport(items, type) {
    if (state.settings.hideAmounts) return '<p class="ledger-empty">金额已隐藏</p>';
    const categories = new Map();
    for (const item of items) {
      if (item.type !== type && !(type === 'expense' && item.type === 'refund')) continue;
      const categoryId = item.categoryId || '';
      categories.set(categoryId, (categories.get(categoryId) || 0) + item.amountCents * (item.type === 'refund' ? -1 : 1));
    }
    const ordered = [...categories].sort((left, right) => Math.abs(right[1]) - Math.abs(left[1]));
    if (!ordered.length) return blank();
    const max = ordered.reduce((sum, item) => sum + Math.abs(item[1]), 0) || 1;
    return `<ul class="ledger-distribution">${ordered.map(([id, cents]) =>
      `<li><div><span>${escape(byId(state.categories, id)?.name || '未分类')}</span><strong>${formatAmount(cents)} <small>${(Math.abs(cents) * 100 / max).toFixed(1)}%</small></strong></div>
        <progress aria-hidden="true" value="${Math.abs(cents)}" max="${max}"></progress></li>`).join('')}</ul>`;
  }

  function budgetCard() {
    const budgets = bookItems('budgets').filter(item => item.period === visible.month);
    const entries = rangeEntries(Ledger.periodRange(visible.month, activeBook().startDay));
    return `<div class="ledger-card">
      <div class="ledger-heading"><h2>月度预算</h2>${button('budget', '设置预算')}</div>
      ${budgets.length ? `<div class="ledger-list">${budgets.map(budget => {
        const category = byId(state.categories, budget.categoryId);
        const spent = Ledger.summary(category ? entries.filter(entry => entry.categoryId === budget.categoryId) : entries).expenseCents;
        const exceeded = spent > budget.amountCents;
        return `<button type="button" class="ledger-row ledger-budget" data-ledger-action="budget" data-value="${escape(budget.id)}">
          <span class="ledger-row-main"><strong>${escape(category?.name || '总预算')}</strong>
            <small>${state.settings.hideAmounts ? '金额已隐藏' : `已用 ${formatAmount(spent)} / ${formatAmount(budget.amountCents)}`}</small></span>
          ${state.settings.hideAmounts ? '' : `<span class="${exceeded ? 'ledger-error' : ''}">${exceeded ? '已超支' : '剩余 ' + formatAmount(BigInt(budget.amountCents) - BigInt(spent))}</span>
            <progress aria-hidden="true" max="${budget.amountCents}" value="${Math.max(0, Math.min(spent, budget.amountCents))}"></progress>`}
        </button>`;
      }).join('')}</div>` : '<p class="ledger-empty">可设置本账期总预算或分类预算。</p>'}
    </div>`;
  }

  function managementRow(action, item, label, detail, amount = '') {
    return `<button type="button" class="ledger-row" data-ledger-action="${action}" data-value="${escape(item.id)}">
      <span class="ledger-row-main"><strong>${escape(label)}</strong>${detail ? `<small>${escape(detail)}</small>` : ''}</span>
      ${amount ? `<strong class="ledger-money">${amount}</strong>` : '<span aria-hidden="true">›</span>'}
    </button>`;
  }

  function settingsView() {
    const books = state.books.map(item => managementRow('book', item, item.name,
      '每月 ' + item.startDay + ' 日起' + (item.id === activeBook().id ? ' · 当前账本' : '')));
    const accounts = bookItems('accounts').map(item => managementRow('account', item, item.name, item.archived ? '已归档' : '当前余额',
      formatAmount(Ledger.accountBalance(state, item.id))));
    const categories = state.categories.map(item => managementRow('category', item, item.name, TYPE[item.type]));
    const rules = bookItems('rules').map(item => managementRow('rule', item, item.note || TYPE[item.type],
      [FREQUENCY[item.frequency], TYPE[item.type], item.enabled === false ? '已暂停' : '已启用'].join(' · '), formatAmount(item.amountCents)));
    const card = (title, action, label, rows) => `<div class="ledger-card"><div class="ledger-heading"><h2>${title}</h2>${button(action, label)}</div>
      ${rows.length ? `<div class="ledger-list">${rows.join('')}</div>` : blank()}</div>`;
    return `<div class="ledger-columns">
      ${card('账本', 'book', '添加账本', books)}
      ${card('账户与余额', 'account', '添加账户', accounts)}
      ${card('周期记账', 'rule', '添加规则', rules)}
      <div class="ledger-card">
        <h2>记账偏好</h2>
        <div class="ledger-list">
          ${managementRow('reminder', {}, '每日提醒', state.settings.reminderTime || '未设置')}
          ${managementRow('pin', {}, '账单 PIN', state.settings.pinHash ? '已设置' : '未设置')}
        </div>
        <div class="ledger-actions">${state.settings.pinHash ? button('lock', '立即锁定') : ''}</div>
      </div>
      <div class="ledger-card">
        <h2>账单文件</h2><div class="ledger-actions">
          <button type="button" class="btn" data-ledger-file="import">导入账单</button>
          <button type="button" class="btn" data-ledger-file="export">导出账单</button>
        </div>
      </div>
      ${card('自定义分类', 'category', '添加分类', categories)}
    </div>`;
  }

  function openDialog(title, name, body, actions) {
    dialog.innerHTML = `<form data-ledger-form="${name}" class="ledger-form ledger-dialog-form">
      <div class="ledger-dialog-head"><h2 id="ledger-dialog-title">${title}</h2>${button('close', '关闭', '', 'ledger-close')}</div>
      ${body}<p class="ledger-form-error ledger-error" role="alert"></p><div class="ledger-actions">${actions}</div>
    </form>`;
    if (!dialog.open) dialog.showModal();
    (dialog.querySelector('[autofocus]') || dialog.querySelector('form input, form select, form button')).focus();
  }

  function saveActions(collection, id) {
    return `<button class="btn primary" type="submit">保存</button>${id ? button('confirm-delete', '删除', collection, 'ledger-error') : ''}`;
  }

  function editEntry(id, rule = false, draft = {}) {
    const collection = rule ? 'rules' : 'entries';
    const item = byId(bookItems(collection), id);
    if (id && !item) return refresh();
    const accountItems = bookItems('accounts').filter(account => !account.archived ||
      account.id === item?.accountId || account.id === item?.toAccountId);
    if (!accountItems.length) {
      openDialog('需要一个账户', 'none', '<p>先为当前账本添加账户，再记录收支。</p>', button('account', '添加账户', '', 'primary'));
      return;
    }
    const shown = item || draft;
    const type = shown.type || 'expense';
    const notes = [...new Set(bookItems('entries').slice().reverse().map(entry => entry.note).filter(Boolean))].slice(0, 12);
    const hiddenId = `<input type="hidden" name="id" value="${escape(item?.id)}"><input type="hidden" name="bookId" value="${escape(activeBook().id)}">
      <input type="hidden" name="source" value="${escape(shown.source || 'manual')}">`;
    openDialog(rule ? (item ? '编辑周期规则' : '添加周期规则') : (item ? '编辑账单' : '记一笔'), collection, `
      ${hiddenId}${draft.message ? `<p class="ledger-positive" role="status">${escape(draft.message)}</p>` : ''}
      <div class="ledger-fields">
        ${select('类型', 'type', Object.entries(TYPE).map(([code, name]) => option(code, name, type)).join(''))}
        ${input('金额', 'amount', shown.amountCents ? decimal(shown.amountCents) : '', 'inputmode="decimal" placeholder="0.00" maxlength="32" required autofocus')}
        ${input(rule ? '开始日期' : '日期', 'date', shown.date || Ledger.today(), 'type="date" min="0001-01-01" max="9999-12-31" required')}
        ${select('账户', 'accountId', accountOptions(accountItems, shown.accountId))}
        <div data-ledger-entry-category>${select('分类', 'categoryId', '')}</div>
        <div data-ledger-entry-target>${select('转入账户', 'toAccountId', '')}</div>
        ${rule ? select('频率', 'frequency', Object.entries(FREQUENCY).map(([code, name]) => option(code, name, shown.frequency || 'monthly')).join('')) +
          input('结束日期', 'endDate', shown.endDate || '', 'type="date" min="0001-01-01" max="9999-12-31"') : ''}
      </div>
      ${input('备注', 'note', shown.note, 'maxlength="300" list="ledger-note-history"')}
      <datalist id="ledger-note-history">${notes.map(note => option(note, '', '')).join('')}</datalist>
      ${input('标签', 'tags', (shown.tags || []).join('，'), 'maxlength="640" placeholder="用逗号分隔"')}
      ${rule ? `<label class="ledger-check"><input name="enabled" type="checkbox"${shown.enabled === false ? '' : ' checked'}>启用这个规则</label>
        <p class="ledger-detail">打开应用时补记已到期的账单。恢复后从当天继续。</p>` : ''}
    `, saveActions(collection, item?.id));
    syncEntryFields(dialog.querySelector('form'), shown.categoryId, shown.toAccountId);
  }

  function syncEntryFields(form, categoryId = form.elements.categoryId.value, toAccountId = form.elements.toAccountId.value) {
    const type = form.elements.type.value;
    const transfer = type === 'transfer';
    const category = form.elements.categoryId;
    const target = form.elements.toAccountId;
    const account = form.elements.accountId.value;
    const allowedDestinations = new Set([...form.elements.accountId.options].map(item => item.value));
    category.closest('[data-ledger-entry-category]').hidden = transfer;
    category.disabled = transfer;
    category.innerHTML = categoryOptions(state.categories.filter(item => item.type === (type === 'income' ? type : 'expense')), categoryId);
    target.closest('[data-ledger-entry-target]').hidden = !transfer;
    target.disabled = !transfer;
    target.required = transfer;
    target.innerHTML = option('', '请选择转入账户', toAccountId) +
      accountOptions(state.accounts.filter(item => item.id !== account && allowedDestinations.has(item.id)), toAccountId);
  }

  function editItem(collection, id) {
    const item = byId(state[collection], id) || {};
    const titles = { books: '账本', accounts: '账户', categories: '分类', budgets: '预算' };
    let body = `<input type="hidden" name="id" value="${escape(item.id)}"><input type="hidden" name="bookId" value="${escape(activeBook().id)}">`;
    if (collection !== 'budgets') body += input('名称', 'name', item.name, 'maxlength="80" required autofocus');
    if (collection === 'books') {
      body += input('每月起始日', 'startDay', item.startDay || 1, 'type="number" min="1" max="28" required') +
        '<p class="ledger-detail">支持每月 1 至 28 日。每月从这一天开始新账期。</p>';
    }
    if (collection === 'accounts') {
      body += input('期初余额', 'opening', decimal(item.openingCents || 0), 'inputmode="decimal" maxlength="32" required') +
        `<label class="ledger-check"><input type="checkbox" name="archived"${item.archived ? ' checked' : ''}>归档账户</label>`;
    }
    if (collection === 'categories') {
      body += select('类型', 'type', option('expense', '支出', item.type || 'expense') + option('income', '收入', item.type));
    }
    if (collection === 'budgets') {
      body += input('账期', 'period', item.period || visible.month, 'type="month" min="0001-02" max="9999-11" placeholder="YYYY-MM" required') +
        select('分类', 'categoryId', categoryOptions(state.categories.filter(item => item.type === 'expense'), item.categoryId, '总预算')) +
        input('预算金额', 'amount', item.amountCents ? decimal(item.amountCents) : '', 'inputmode="decimal" maxlength="32" required autofocus');
    }
    openDialog((item.id ? '编辑' : '添加') + titles[collection], collection, body, saveActions(collection, item.id));
  }

  function confirmDelete(collection) {
    const id = dialog.querySelector('input[name="id"]').value;
    const consequence = collection === 'rules' ? '已生成的账单会保留。' : '';
    openDialog('确认删除', 'delete', `<input type="hidden" name="collection" value="${collection}">
      <input type="hidden" name="id" value="${escape(id)}"><p>确定删除这条记录？${consequence}</p>`,
    '<button class="btn ledger-error" type="submit">确认删除</button>' + button('close', '取消'));
  }

  function reminderDialog() {
    openDialog('每日记账提醒', 'reminder', input('每日时间', 'time', state.settings.reminderTime, 'type="time"') +
      '<p class="ledger-detail">应用打开时按本地时间提醒。留空可停用。</p>',
    '<button class="btn primary" type="submit">保存</button>');
  }

  function pinDialog() {
    const hasPin = Boolean(state.settings.pinHash);
    openDialog('账单 PIN', 'pin', input(hasPin ? '新 PIN' : '设置 PIN', 'pin', '', 'type="password" inputmode="numeric" autocomplete="new-password" pattern="[0-9]{4,8}" required') +
      input('确认 PIN', 'confirmation', '', 'type="password" inputmode="numeric" autocomplete="new-password" pattern="[0-9]{4,8}" required') +
      '<p class="ledger-detail">使用 4 至 8 位数字。PIN 保护此页面的访问，账单仍保存在本地浏览器中。</p>',
    '<button class="btn primary" type="submit">保存</button>' + (hasPin ? button('remove-pin', '取消 PIN') : ''));
  }

  async function pinDigest(pin) {
    if (!window.crypto?.subtle) throw new Error('请在 HTTPS 或本机地址打开应用后设置 PIN。');
    const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode('applexddd-ledger:' + pin));
    return [...new Uint8Array(digest)].map(number => number.toString(16).padStart(2, '0')).join('');
  }

  function receiptDialog() {
    openDialog('识别小票', 'receipt', `
      <label>小票图片<input type="file" name="receipt" accept="image/png,image/jpeg,image/webp" required></label>
      <p class="ledger-detail">识别后核对金额、日期和备注，再保存账单。识别组件首次加载需要网络。</p>
      <p class="ledger-ocr-status" role="status"></p>`, '<button class="btn primary" type="submit">识别图片</button>');
  }

  function receiptDraft(text) {
    const cleaned = text.normalize('NFKC').replace(/\r/g, '').replace(/(\p{Script=Han})[^\S\n]+(?=\p{Script=Han})/gu, '$1');
    const amountPattern = /(?:实付(?:金额)?|实收(?:金额)?|应付(?:金额)?|应收(?:金额)?|支付金额|订单金额|消费金额|合计|总计|金额合计)\s*[:：]?\s*(?:[¥￥]\s*)?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/g;
    const candidates = [...cleaned.matchAll(amountPattern)].sort((left, right) =>
      Number(/实付|实收|支付金额/.test(right[0])) - Number(/实付|实收|支付金额/.test(left[0])));
    const amount = candidates.length ? candidates[0][1] : cleaned.match(/[¥￥]\s*([0-9][0-9,]*\.[0-9]{2})/)?.[1];
    const dateMatch = cleaned.match(/\b(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?/);
    const maybeDate = dateMatch ? [dateMatch[1], dateMatch[2].padStart(2, '0'), dateMatch[3].padStart(2, '0')].join('-') : '';
    const date = maybeDate && Ledger.today(new Date(maybeDate + 'T12:00:00')) === maybeDate ? maybeDate : Ledger.today();
    const note = cleaned.split('\n').map(line => line.trim()).find(line => line.length >= 2 && line.length <= 60 &&
      /[\p{L}]/u.test(line) && !/^(小票|收据|订单|电子|发票|实付|实收|应付|应收|支付金额|合计|总计|交易|日期|时间|消费金额)/.test(line)) || '';
    return { source: 'receipt', amountCents: Ledger.parseAmount(amount || ''), date, note,
      message: amount ? '已生成小票草稿，请核对识别结果。' : '请核对小票并补填金额。' };
  }

  function commit(mutator) {
    updating = true;
    try {
      Ledger.update(mutator);
    } finally {
      updating = false;
    }
  }

  function update(mutator, message) {
    commit(mutator);
    if (dialog.open) dialog.close();
    refresh();
    announce(message);
  }

  function amountValue(value, positive = true) {
    const cents = Ledger.parseAmount(value);
    if (cents === null || (positive && cents <= 0)) throw new Error(positive ? '请输入大于 0 的金额，最多两位小数。' : '请输入有效余额，最多两位小数。');
    return cents;
  }

  function saveItem(collection, fields, form) {
    const bookId = fields.bookId;
    update(latest => {
      const old = byId(latest[collection], fields.id);
      if (fields.id && !old) throw new Error('此记录已更新，请关闭后重新打开。');
      const item = { ...old };
      if (collection === 'entries' || collection === 'rules') {
        Object.assign(item, {
          bookId,
          type: fields.type,
          date: fields.date,
          amountCents: amountValue(fields.amount),
          accountId: fields.accountId,
          toAccountId: fields.toAccountId || '',
          categoryId: fields.categoryId || '',
          note: fields.note,
          tags: fields.tags.split(/[,，、\n]/).map(tag => tag.trim()).filter(Boolean)
        });
        if (collection === 'rules') {
          Object.assign(item, { frequency: fields.frequency, endDate: fields.endDate, enabled: form.elements.enabled.checked });
        } else {
          item.source = old?.source || fields.source;
        }
      }
      if (collection === 'books') Object.assign(item, { name: fields.name, startDay: Number(fields.startDay) });
      if (collection === 'accounts') Object.assign(item, { name: fields.name, bookId, openingCents: amountValue(fields.opening, false), archived: form.elements.archived.checked });
      if (collection === 'categories') Object.assign(item, { name: fields.name, type: fields.type });
      if (collection === 'budgets') {
        Object.assign(item, { bookId, period: fields.period, categoryId: fields.categoryId, amountCents: amountValue(fields.amount) });
        if (!old) item.id = latest.budgets.find(budget => budget.bookId === bookId && budget.period === item.period &&
          (budget.categoryId || '') === item.categoryId)?.id;
      }
      const saved = Ledger.put(latest, collection, item);
      if (collection === 'books' && !old) {
        Ledger.put(latest, 'accounts', { bookId: saved.id, name: '现金', openingCents: 0 });
        latest.settings.activeBookId = saved.id;
      }
      if (collection === 'rules') {
        const today = Ledger.today();
        if (old?.enabled === false && saved.enabled) {
          const yesterday = moveDate(today, -1);
          if (!saved.processedThrough || saved.processedThrough < yesterday) saved.processedThrough = yesterday;
        }
        Ledger.runDue(latest, today);
      }
    }, '已保存。');
  }

  function setMonth(name, month) {
    if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month) || month < '0001-02' || month > '9999-11') return;
    if (name === 'calendar-month') {
      visible.calendarMonth = month;
      const today = Ledger.today();
      visible.day = today.startsWith(month) ? today : month + '-01';
    } else {
      visible.month = month;
      visible.filters = { ...visible.filters, from: '', to: '' };
      visible.limit = 60;
    }
    render();
  }

  function setReportPeriod(value) {
    if (visible.report === 'week') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001-01-15' || value > '9999-12-24') return;
      visible.reportDay = value;
    } else {
      const year = Number(value);
      if (!Number.isInteger(year) || year < 1 || year > 9999) return;
      visible.month = String(year).padStart(4, '0') + visible.month.slice(4);
    }
    render();
  }

  const itemActions = { book: 'books', account: 'accounts', category: 'categories', budget: 'budgets' };
  root.addEventListener('click', event => {
    const target = event.target.closest('[data-ledger-action]');
    if (!target) return;
    const action = target.dataset.ledgerAction;
    const value = target.dataset.value;
    const actions = {
      tab: () => {
        visible.tab = value;
        announce('');
        render();
        view.querySelector('[data-ledger-action="tab"][aria-pressed="true"]')?.focus();
      },
      entry: () => editEntry(value),
      'entry-day': () => editEntry('', false, { date: value }),
      rule: () => editEntry(value, true),
      month: () => setMonth(action, moveMonth(visible.month, Number(value))),
      'calendar-month': () => setMonth(action, moveMonth(visible.calendarMonth || Ledger.today().slice(0, 7), Number(value))),
      'calendar-day': () => {
        visible.day = value;
        render();
        view.querySelector('.ledger-days [aria-pressed="true"]')?.focus();
      },
      'clear-filter': () => {
        visible.filters = newFilters();
        visible.limit = 60;
        render();
      },
      more: () => {
        visible.limit += 60;
        render();
      },
      report: () => {
        visible.report = value;
        render();
        view.querySelector('.ledger-segments [aria-pressed="true"]')?.focus();
      },
      'report-period': () => setReportPeriod(visible.report === 'week' ?
        moveDate(visible.reportDay, Number(value) * 7) : String(Number(visible.month.slice(0, 4)) + Number(value))),
      'toggle-amounts': () => update(latest => { latest.settings.hideAmounts = !latest.settings.hideAmounts; }),
      'confirm-delete': () => confirmDelete(value),
      receipt: receiptDialog,
      reminder: reminderDialog,
      pin: pinDialog,
      'remove-pin': () => {
        update(latest => { delete latest.settings.pinHash; }, '已取消 PIN。');
        unlockedHash = '';
      },
      lock: () => {
        unlockedHash = '';
        refresh();
        announce('');
        view.querySelector('input[name="pin"]')?.focus();
      },
      close: () => dialog.close()
    };
    try {
      if (isLocked() && action !== 'close') return refresh();
      if (itemActions[action]) return editItem(itemActions[action], value);
      actions[action]?.();
    } catch (error) {
      const errorField = dialog.open && dialog.querySelector('.ledger-form-error');
      if (errorField) errorField.textContent = error.message;
      else announce(error.message, true);
    }
  });

  root.addEventListener('change', event => {
    const node = event.target;
    try {
      if (node.name === 'activeBook') {
        update(latest => { latest.settings.activeBookId = node.value; });
      }
      if (['month', 'calendar-month'].includes(node.name)) setMonth(node.name, node.value);
      if (node.name === 'report-period' && node.validity.valid) setReportPeriod(node.value);
      if (node.closest('.ledger-dialog') && ['type', 'accountId'].includes(node.name) &&
        ['entries', 'rules'].includes(node.form.dataset.ledgerForm)) syncEntryFields(node.form);
    } catch (error) {
      announce(error.message, true);
    }
  });

  root.addEventListener('submit', async event => {
    const form = event.target;
    const action = form.dataset.ledgerForm;
    if (!action) return;
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    const active = form.querySelector('button[type="submit"]');
    const errorArea = form.querySelector('.ledger-form-error');
    if (errorArea) errorArea.textContent = '';
    if (active) active.disabled = true;
    try {
      if (action !== 'unlock' && isLocked()) return refresh();
      if (action === 'unlock') {
        const digest = await pinDigest(fields.pin);
        if (digest !== Ledger.read().settings.pinHash) throw new Error('PIN 不正确。');
        unlockedHash = digest;
        refresh();
        announce('已解锁。');
        return;
      }
      if (action === 'filter') {
        if (fields.from && fields.to && fields.from > fields.to) throw new Error('请让结束日期晚于或等于起始日期。');
        visible.filters = { ...fields, query: fields.query.trim() };
        visible.limit = 60;
        render();
        return;
      }
      if (action === 'delete') return update(latest => {
        Ledger.remove(latest, fields.collection, fields.id);
      }, '已删除。');
      if (action === 'reminder') {
        update(latest => { latest.settings.reminderTime = fields.time; }, fields.time ? '已设置提醒。' : '已停用提醒。');
        tick();
        return;
      }
      if (action === 'pin') {
        if (fields.pin !== fields.confirmation) throw new Error('两次 PIN 输入不同。');
        const digest = await pinDigest(fields.pin);
        if (!form.isConnected || !dialog.open || isLocked()) return;
        commit(latest => { latest.settings.pinHash = digest; });
        unlockedHash = digest;
        dialog.close();
        refresh();
        announce('已设置 PIN。');
        return;
      }
      if (action === 'receipt') {
        const controller = new AbortController();
        receiptController = controller;
        const progress = form.querySelector('.ledger-ocr-status');
        const data = await window.ImageTextRecognizer.recognize(fields.receipt, {
          signal: controller.signal,
          onProgress(message) {
            progress.textContent = message.phase === 'recognizing' ? '识别中 ' + Math.round(message.progress * 100) + '%' : '正在加载识别组件…';
          }
        });
        if (!controller.signal.aborted && dialog.open && form.isConnected && !isLocked()) editEntry('', false, receiptDraft(data.text || ''));
        return;
      }
      if (['entries', 'rules', 'books', 'accounts', 'categories', 'budgets'].includes(action)) saveItem(action, fields, form);
    } catch (error) {
      if (error.name !== 'AbortError' && errorArea) errorArea.textContent = error.message || '保存失败，请重试。';
    } finally {
      if (active) active.disabled = false;
      if (action === 'receipt') receiptController = null;
    }
  });

  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    receiptController?.abort();
    dialog.textContent = '';
  });

  function tick() {
    if (!state) return;
    const now = new Date();
    const today = Ledger.today(now);
    try {
      if (ruleCheckDay !== today && state.rules.some(rule => rule.enabled !== false && rule.date <= today &&
        (!rule.processedThrough || rule.processedThrough < today) &&
        (!rule.endDate || !rule.processedThrough || rule.processedThrough < rule.endDate))) {
        let count = 0;
        commit(latest => { count = Ledger.runDue(latest, today); });
        state = Ledger.read();
        if (count && !dialog.open && !isLocked(state.settings)) render();
      }
      ruleCheckDay = today;
    } catch (error) {
      if (!isLocked(state.settings)) announce(error.message, true);
    }
    const time = state.settings.reminderTime;
    const local = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    reminder.dataset.stamp = today + 'T' + time;
    reminder.hidden = !time || local < time || dismissedReminder === reminder.dataset.stamp;
  }

  window.LedgerUI = { isLocked };
  document.addEventListener('ledger:change', () => {
    if (updating) return;
    ruleCheckDay = '';
    refresh();
    tick();
  });
  window.addEventListener('storage', event => {
    if (event.key === Ledger.storageKey || event.key === null) {
      ruleCheckDay = '';
      refresh();
    }
    if (event.key === 'ledgerReminderDismissed' || event.key === null) dismissedReminder = event.newValue || '';
    tick();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) tick();
  });
  refresh();
  tick();
  window.setInterval(tick, 30000);
})();
