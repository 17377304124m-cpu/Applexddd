(function () {
  'use strict';

  const key = 'countdowns';
  const byId = id => document.getElementById(id);
  const add = byId('countdown-add');
  const list = byId('countdown-list');
  const template = byId('countdown-card');
  const dialog = byId('countdown-dialog');
  const form = byId('countdown-form');
  const nameField = byId('countdown-name');
  const dateField = byId('countdown-date');
  const error = byId('countdown-error');
  const status = byId('countdown-status');
  let editingId;
  let displayedDate;
  let midnightTimer;

  function localDate(now = new Date()) {
    return [
      String(now.getFullYear()).padStart(4, '0'),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')
    ].join('-');
  }

  function readRecords() {
    try {
      const records = JSON.parse(localStorage.getItem(key));
      return Array.isArray(records) ? records : [];
    } catch {
      return [];
    }
  }

  function updateRecords(records, feedback) {
    try {
      localStorage.setItem(key, JSON.stringify(records));
    } catch {
      feedback.textContent = '保存失败，请检查浏览器存储权限。';
      return false;
    }
    render();
    return true;
  }

  function render() {
    const today = localDate();
    displayedDate = today;
    const records = readRecords().sort((a, b) => {
      const aPast = a.date < today;
      const bPast = b.date < today;
      return Number(aPast) - Number(bPast) || (aPast ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date));
    });
    const todayMillis = Date.parse(today + 'T00:00:00Z');
    byId('countdown-empty').hidden = records.length > 0;
    list.replaceChildren(...records.map(record => {
      const card = template.content.firstElementChild.cloneNode(true);
      card.dataset.countdownId = record.id;
      card.querySelector('.item-text strong').textContent = record.name;
      const date = card.querySelector('time');
      const [year, month, day] = record.date.split('-').map(Number);
      date.dateTime = record.date;
      date.textContent = year + '年' + month + '月' + day + '日';
      const days = (Date.parse(record.date + 'T00:00:00Z') - todayMillis) / 86400000;
      const amount = card.querySelector('.countdown-amount');
      const numeral = document.createElement('strong');
      if (days === 0) {
        numeral.textContent = '就是今天';
        amount.append(numeral);
      } else {
        numeral.textContent = Math.abs(days).toLocaleString('zh-CN');
        amount.append(days > 0 ? '还剩 ' : '已过 ', numeral, ' 天');
      }
      card.querySelector('[data-countdown-edit]').setAttribute('aria-label', '编辑倒计时：' + record.name);
      card.querySelector('[data-countdown-delete]').setAttribute('aria-label', '删除倒计时：' + record.name);
      return card;
    }));
  }

  function open(record) {
    if (dialog.open) return;
    editingId = record?.id;
    byId('countdown-dialog-title').textContent = record ? '编辑倒计时' : '添加倒计时';
    nameField.value = record?.name || '';
    dateField.value = record?.date || localDate();
    error.textContent = '';
    AppDialogs.openForm(dialog, !record);
  }

  add.addEventListener('click', () => open());
  byId('countdown-close').addEventListener('click', () => dialog.close());
  list.addEventListener('click', async event => {
    const action = event.target.closest('button');
    if (!action) return;
    const id = action.closest('[data-countdown-id]').dataset.countdownId;
    const record = readRecords().find(item => item.id === id);
    if (!record) return;
    if (action.hasAttribute('data-countdown-edit')) {
      open(record);
      return;
    }
    if (!await AppDialogs.confirmDelete('删除「' + record.name + '」？')) return;
    if (updateRecords(readRecords().filter(item => item.id !== id), status)) {
      status.textContent = '倒计时已删除。';
      add.focus({ preventScroll: true });
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const name = nameField.value.trim();
    if (!name) {
      error.textContent = '请填写事项名称。';
      nameField.focus();
      return;
    }
    const records = readRecords();
    const date = dateField.value;
    const index = records.findIndex(record => record.id === editingId);
    if (editingId && index === -1) {
      error.textContent = '这项倒计时已被删除。';
      return;
    }
    if (index === -1) records.push({ id: crypto.randomUUID(), name, date });
    else records[index] = { id: editingId, name, date };
    if (!updateRecords(records, error)) return;
    dialog.close();
    status.textContent = editingId ? '倒计时已更新。' : '倒计时已添加。';
    const edited = [...list.children].find(row => row.dataset.countdownId === editingId);
    (edited?.querySelector('[data-countdown-edit]') || add).focus({ preventScroll: true });
  });

  function checkDate() {
    if (localDate() !== displayedDate) render();
    clearTimeout(midnightTimer);
    const next = new Date();
    next.setHours(24, 0, 0, 0);
    midnightTimer = setTimeout(checkDate, next.getTime() - Date.now() + 50);
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDate(); });
  window.addEventListener('focus', checkDate);
  window.addEventListener('storage', event => { if (event.key === key) render(); });
  render();
  checkDate();
})();
