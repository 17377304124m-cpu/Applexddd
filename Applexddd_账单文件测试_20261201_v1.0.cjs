const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

function files() {
  assert.ok(fs.existsSync(require('node:path').join(__dirname, 'Applexddd_账单文件_20261201_v1.0.js')), '尚未接入账单文件');
  return require('./Applexddd_账单文件_20261201_v1.0.js');
}

test('微信账单跨行备注、金额和退款保留，未成交记录不入账', () => {
  const csv = '\uFEFF微信支付账单明细\r\n-------------------\r\n交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注\r\n' +
    '2026-12-01 08:02:00,商户消费,早餐店,早餐,支出,¥12.50,零钱,支付成功,001,,"粥,包子\r\n已取餐"\r\n' +
    '2026-12-01 10:00:00,退款,商家,订单,不计收支,¥4.50,零钱,已退款,002,,/\r\n' +
    '2026-12-02 10:00:00,商户消费,商家,订单,支出,¥12.00,零钱,交易关闭,003,,/\r\n';
  const result = files().parse(csv);
  assert.equal(result.skipped, 1);
  assert.deepEqual(result.rows.map(row => [row.date, row.type, row.amountCents]), [
    ['2026-12-01', 'expense', 1250], ['2026-12-01', 'refund', 450]
  ]);
  assert.equal(result.rows[0].sourceId, 'wechat:001');
  assert.match(result.rows[1].sourceId, /^wechat:002:refund:/);
  assert.match(result.rows[0].note, /粥,包子\r\n已取餐/);
});

test('同一原订单的两笔部分退款没有专用编号时按时间和金额区分', () => {
  const heading = '交易时间,收/支,金额,交易状态,交易订单号';
  const rows = [
    '2026-12-01 10:00:00,不计收支,2.00,退款成功,001',
    '2026-12-02 09:00:00,不计收支,3.00,退款成功,001',
    '0000-12-01,支出,3.00,交易成功,003'
  ];
  const result = files().parse([heading, ...rows].join('\n'));
  assert.deepEqual(result.rows.map(row => row.amountCents), [200, 300]);
  assert.deepEqual(result.rows.map(row => row.date), ['2026-12-01', '2026-12-02']);
  assert.notEqual(result.rows[0].sourceId, result.rows[1].sourceId);
  assert.equal(result.skipped, 1);
});

test('同一订单的原交易和退款分别导入，收支列优先于平台活动列', () => {
  const csv = '交易创建时间,类型,收/支,金额,商品名称,交易状态,交易订单号,退款单号\n' +
    '2026-12-01 08:02:00,购买,支出,12.50,早餐,已部分退款,001,\n' +
    '2026-12-01 10:00:00,售后,不计收支,4.50,早餐,退款成功,001,002\n' +
    '2026-12-01 10:00:00,售后,不计收支,4.50,早餐,退款成功,001,002';
  const result = files().parse(csv);
  assert.equal(result.skipped, 1);
  assert.deepEqual(result.rows.map(row => [row.type, row.amountCents, row.sourceId]), [
    ['expense', 1250, 'alipay:001'], ['refund', 450, 'alipay:002:refund']
  ]);
});

test('支付宝交易只在收款成功后入账，并以交易号防止导入重记', () => {
  const csv = '支付宝交易明细\n交易时间,交易分类,交易对方,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号\n' +
    '2026/12/1 10:00:00,工资,公司,工资,收入,"1,050.12",余额,交易成功,AB01\n' +
    '2026/12/1 10:00:00,工资,公司,工资,收入,1050.12,余额,交易成功,AB01\n' +
    '2026/12/1 10:00:00,工资,公司,工资,收入,1050.12,余额,等待买家付款,AB02';
  const { rows, skipped } = files().parse(csv);
  assert.equal(skipped, 2);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amountCents, 105012);
  assert.equal(rows[0].sourceId, 'alipay:AB01');
});

test('含制表符备注的 CSV 仍按逗号读取', () => {
  const csv = '日期,类型,金额,备注\n2026-12-01,支出,18,金额\t已核对';
  assert.equal(files().parse(csv).rows[0].note, '金额\t已核对');
});

test('导入跳过外币、未完成交易和与收入方向冲突的负金额', () => {
  const csv = ['交易时间,收/支,金额,交易状态,交易订单号,币种',
    '2026-12-01,支出,-20.20,交易成功,001,CNY',
    '2026-12-01,收入,10.00,交易成功,002,USD',
    '2026-12-01,支出,10.00,交易进行中,003,人民币',
    '2026-12-01,收入,-10.00,交易成功,004,人民币'].join('\n');
  const { rows, skipped } = files().parse(csv);
  assert.deepEqual(rows.map(row => row.amountCents), [2020]);
  assert.equal(skipped, 3);
});

test('通用账单相同两笔均保留，同一文件重导使用相同标识', () => {
  const heading = '日期\t类型\t金额\t分类\t备注';
  const item = '2026-12-01\t支出\t18.00\t餐饮\t晚餐';
  const invalid = '2026-02-29\t支出\t12.00\t交通\t车费';
  const first = files().parse([heading, item, item, invalid].join('\n'));
  const second = files().parse([heading, item, item].join('\r\n'));
  assert.equal(first.skipped, 1);
  assert.equal(first.rows.length, 2);
  assert.notEqual(first.rows[0].sourceId, first.rows[1].sourceId);
  assert.deepEqual(first.rows.map(row => row.sourceId), second.rows.map(row => row.sourceId));
});

test('CSV 导出保护公式前缀，并保留金额符号和小数位', () => {
  const output = files().csv([['金额', '备注'], [18.5, '=1+1'], [0.04, '早餐,咖啡'], [20, '普通']]);
  assert.match(output, /18\.50,"'=1\+1"/);
  assert.match(output, /0\.04,"早餐,咖啡"/);
  assert.match(output, /20\.00,"普通"/);
  assert.match(files().csv([[{ amountCents: 7036874417766401 }]]), /70368744177664\.01/);
});
