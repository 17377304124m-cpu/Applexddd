const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const filename = join(__dirname, 'Applexddd_账单数据_20261201_v1.0.js');
test('账单浏览器与 Node 共用数据模块', () => assert.ok(existsSync(filename)));
const Ledger = existsSync(filename) ? require(filename) : {};

function storage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
}

function entry(fields = {}) {
  return { bookId: 'personal', type: 'expense', date: '2026-12-01', amountCents: 499, accountId: 'cash', ...fields };
}

test('将十进制金额精确转换为整数分并拒绝含糊或不安全的金额', () => {
  assert.equal(Ledger.parseAmount('￥１，２３４．０５'), 123405);
  assert.equal(Ledger.parseAmount('.3'), 30);
  assert.equal(Ledger.parseAmount('-0.01'), -1);
  assert.equal(Ledger.parseAmount('￥-20 元'), -2000);
  assert.equal(Ledger.parseAmount('0'), 0);
  assert.equal(Ledger.parseAmount('90071992547409.91'), Number.MAX_SAFE_INTEGER);
  for (const invalid of ['', '1.005', '3e2', '12,34', '1234,567', '+￥-20', 'Infinity', '90071992547409.92']) {
    assert.equal(Ledger.parseAmount(invalid), null, invalid);
  }
});

test('按起始日计算跨年及闰月账期', () => {
  assert.deepEqual(Ledger.periodRange('2026-12', 15), { from: '2026-12-15', to: '2027-01-14' });
  assert.deepEqual(Ledger.periodRange('2028-02', 1), { from: '2028-02-01', to: '2028-02-29' });
  assert.throws(() => Ledger.periodRange('2026-13', 1));
  assert.throws(() => Ledger.periodRange('2026-02', 31));
});

test('转账只影响账户余额，退款冲减支出，开户余额独立统计', () => {
  const state = Ledger.create();
  Ledger.put(state, 'accounts', { id: 'cash', bookId: 'personal', name: '现金', openingCents: -2000 });
  Ledger.put(state, 'accounts', { id: 'card', bookId: 'personal', name: '银行卡' });
  Ledger.put(state, 'entries', entry({ type: 'income', amountCents: 10000 }));
  Ledger.put(state, 'entries', entry({ amountCents: 3000 }));
  Ledger.put(state, 'entries', entry({ type: 'refund', amountCents: 500 }));
  Ledger.put(state, 'entries', entry({ type: 'transfer', toAccountId: 'card', amountCents: 1200 }));
  assert.deepEqual(Ledger.summary(state.entries), { incomeCents: 10000, expenseCents: 2500, balanceCents: 7500 });
  assert.equal(Ledger.accountBalance(state, 'cash'), 4300);
  assert.equal(Ledger.accountBalance(state, 'card'), 1200);
});

test('验证并返回新的完整状态，拒绝失效引用、同来源标识和同类别预算', () => {
  const state = Ledger.create();
  const incomeCategory = state.categories.find(category => category.type === 'income');
  Ledger.put(state, 'books', { id: 'family', name: '家庭' });
  Ledger.put(state, 'accounts', { id: 'family-card', bookId: 'family', name: '家庭银行卡' });
  const first = Ledger.put(state, 'entries', entry({ source: 'import', sourceId: 'alipay:txn-1', tags: [' 午餐 ', '午餐'] }));
  assert.deepEqual(first.tags, ['午餐']);
  assert.throws(() => Ledger.put(state, 'entries', entry({ type: 'transfer', toAccountId: 'cash' })));
  assert.throws(() => Ledger.put(state, 'entries', entry({ type: 'transfer', toAccountId: 'family-card' })));
  assert.throws(() => Ledger.put(state, 'entries', entry({ categoryId: incomeCategory.id })));
  assert.throws(() => Ledger.put(state, 'entries', entry({ source: 'import', sourceId: 'alipay:txn-1' })));
  assert.throws(() => Ledger.put(state, 'entries', entry({ date: '2026-02-29' })));
  assert.throws(() => Ledger.put(state, 'entries', entry({ amountCents: 0 })));
  const monthly = { bookId: 'personal', period: '2026-12', amountCents: 100000 };
  Ledger.put(state, 'budgets', monthly);
  assert.throws(() => Ledger.put(state, 'budgets', monthly));
  const canonical = Ledger.validate(state);
  assert.deepEqual(canonical, state);
  assert.notEqual(canonical.books[0], state.books[0]);
  state.entries.push({ ...first, id: 'duplicate-raw' });
  assert.throws(() => Ledger.validate(state));
});

test('禁止删除正在被引用的记录，删除空账本时切换默认活动账本', () => {
  const state = Ledger.create();
  const budgetCategory = state.categories.find(category => category.type === 'expense');
  const budget = Ledger.put(state, 'budgets', { bookId: 'personal', categoryId: budgetCategory.id, period: '2026-12', amountCents: 10000 });
  const purchase = Ledger.put(state, 'entries', entry());
  assert.throws(() => Ledger.remove(state, 'accounts', 'cash'));
  assert.throws(() => Ledger.remove(state, 'categories', budgetCategory.id));
  assert.throws(() => Ledger.remove(state, 'books', 'personal'));
  assert.equal(Ledger.remove(state, 'entries', purchase.id), true);
  assert.equal(Ledger.remove(state, 'entries', purchase.id), false);
  assert.equal(Ledger.remove(state, 'budgets', budget.id), true);
  const secondary = Ledger.put(state, 'books', { name: '旅行' });
  state.settings.activeBookId = secondary.id;
  assert.equal(Ledger.remove(state, 'books', secondary.id), true);
  assert.equal(state.settings.activeBookId, 'personal');
});

test('周期规则补齐漏记日期，编辑或删除流水后不会重新生成', () => {
  const state = Ledger.create();
  const rule = Ledger.put(state, 'rules', entry({ date: '2026-01-31', frequency: 'monthly', endDate: '2026-04-30' }));
  assert.equal(Ledger.runDue(state, '2026-03-31'), 3);
  assert.deepEqual(state.entries.map(item => item.date), ['2026-01-31', '2026-02-28', '2026-03-31']);
  const [first, second] = state.entries;
  Ledger.put(state, 'entries', { ...first, note: '补充备注', date: '2026-02-01' });
  Ledger.remove(state, 'entries', second.id);
  Ledger.put(state, 'rules', { ...rule, amountCents: 500 });
  const reloaded = Ledger.validate(JSON.parse(JSON.stringify(state)));
  assert.equal(Ledger.runDue(reloaded, '2026-06-01'), 1);
  assert.equal(Ledger.runDue(reloaded, '2026-06-02'), 0);
  assert.deepEqual(reloaded.entries.map(item => item.date), ['2026-02-01', '2026-03-31', '2026-04-30']);
  assert.equal(reloaded.entries.at(-1).amountCents, 500);
});

test('每日、每周、闰日周年按规则生成，停用后不补记', () => {
  const state = Ledger.create();
  Ledger.put(state, 'rules', entry({ date: '2026-12-29', frequency: 'daily', endDate: '2026-12-30' }));
  Ledger.put(state, 'rules', entry({ date: '2027-01-03', frequency: 'weekly', endDate: '2027-01-10' }));
  Ledger.put(state, 'rules', entry({ date: '2024-02-29', frequency: 'yearly', endDate: '2026-12-31' }));
  Ledger.put(state, 'rules', entry({ date: '2026-12-20', frequency: 'daily', enabled: false }));
  assert.equal(Ledger.runDue(state, '2027-01-10'), 7);
  assert.deepEqual(state.entries.map(item => item.date), ['2026-12-29', '2026-12-30', '2027-01-03', '2027-01-10', '2024-02-29', '2025-02-28', '2026-02-28']);
});

test('更新读取最新数据、校验金额汇总并在写入失败时保留原值', () => {
  const device = storage();
  assert.equal(Ledger.read(device).books.length, 1);
  Ledger.update(state => Ledger.put(state, 'entries', entry({ amountCents: Number.MAX_SAFE_INTEGER })), device);
  const previous = device.getItem(Ledger.storageKey);
  assert.throws(() => Ledger.update(state => Ledger.put(state, 'entries', entry({ amountCents: 1 })), device));
  assert.throws(() => Ledger.update(state => {
    assert.equal(state.entries.length, 1);
    state.settings.hideAmounts = true;
  }, { getItem: device.getItem, setItem: () => { throw new Error('浏览器配额已满'); } }), /配额/);
  assert.equal(device.getItem(Ledger.storageKey), previous);
  Ledger.update(state => { state.settings.hideAmounts = true; }, device);
  assert.equal(Ledger.read(device).settings.hideAmounts, true);
});

test('损坏数据不能被静默替换，也不会覆盖回调期间保存的新数据', () => {
  const device = storage();
  device.setItem(Ledger.storageKey, '{');
  assert.throws(() => Ledger.update(() => assert.fail('回调不应被调用'), device));
  assert.equal(device.getItem(Ledger.storageKey), '{');
  const freshDevice = storage();
  assert.throws(() => Ledger.update(state => {
    Ledger.update(latest => { latest.settings.reminderTime = '20:30'; }, freshDevice);
    state.settings.hideAmounts = true;
  }, freshDevice));
  assert.equal(Ledger.read(freshDevice).settings.reminderTime, '20:30');
  assert.equal(Ledger.read(freshDevice).settings.hideAmounts, false);
});

test('浏览器在成功写入后通知账单双方界面', () => {
  const device = storage();
  const events = [];
  const window = {
    localStorage: device,
    document: { dispatchEvent: event => events.push({ name: event.type, persisted: device.getItem('ledger') }) },
    CustomEvent: class { constructor(type) { this.type = type; } }
  };
  runInNewContext(readFileSync(filename, 'utf8'), { window });
  window.Ledger.update(() => {});
  assert.equal(events.length, 0);
  window.Ledger.update(state => { state.settings.hideAmounts = true; });
  assert.equal(events.length, 1);
  assert.equal(events[0].name, 'ledger:change');
  assert.equal(JSON.parse(events[0].persisted).settings.hideAmounts, true);
});
