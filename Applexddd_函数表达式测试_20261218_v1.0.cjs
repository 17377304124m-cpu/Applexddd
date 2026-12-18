const test = require('node:test');
const assert = require('node:assert/strict');
const { compile, sample } = require('./Applexddd_函数表达式_20261218_v1.0.js');

test('函数表达式识别等号、隐式乘法和常用数学符号', () => {
  assert.equal(compile('y＝2x＋3（x－1）')(2), 7);
  assert.equal(compile('x²−2×x÷2')(3), 6);
  assert.equal(compile('(x+1)(x-1)')(4), 15);
  assert.equal(compile('2π')(), 2 * Math.PI);
  assert.equal(compile('e^0')(), 1);
});

test('乘除、负号和幂遵循运算优先级', () => {
  assert.equal(compile('-2^2')(), -4);
  assert.equal(compile('(-2)^2')(), 4);
  assert.equal(compile('2^-2')(), .25);
  assert.equal(compile('2^3^2')(), 512);
  assert.equal(compile('8/4*2')(), 4);
});

test('计算常见初等函数', () => {
  assert.equal(compile('sqrt(abs(x)) + ln(exp(1)) + log(100)')(-9), 6);
  assert.equal(compile('sin(π/2)')(), 1);
  assert.equal(compile('cos(0)+tan(0)')(), 1);
  assert.ok(Number.isNaN(compile('sqrt(x)')(-1)));
});

test('拒绝不完整、无法识别及超长表达式', () => {
  for (const expression of ['', 'y=', '1+', 'x)', '(x+1', '2 3', 'y=x;alert(1)', 'x.constructor', 'log(x,2)', 'sin x', 'x+'.repeat(100)]) {
    assert.throws(() => compile(expression), /[\u4e00-\u9fff]/u, expression);
  }
});

test('图像沿绘图区边界裁剪陡峭直线，保持曲线连接', () => {
  const segments = sample(compile('1000000*x'), {xMin: -1, xMax: 1, yMin: -2, yMax: 2}, 12);
  assert.equal(segments.length, 1);
  assert.equal(segments[0][0].y, -2);
  assert.equal(segments[0].at(-1).y, 2);
  assert.ok(Math.abs(segments[0][0].x - (-2e-6)) < 1e-12);
});

test('倒数和正切不会跨渐近线连线，根号只绘制有定义的一侧', () => {
  const bounds = {xMin: -4, xMax: 4, yMin: -6, yMax: 6};
  for (const [expression, poles] of [['1/(x-.013)', [.013]], ['tan(x)', [-Math.PI / 2, Math.PI / 2]]]) {
    const segments = sample(compile(expression), bounds, 200);
    assert.equal(segments.length, poles.length + 1);
    for (const segment of segments) {
      assert.ok(segment.every(({x, y}) => Number.isFinite(x) && y >= bounds.yMin && y <= bounds.yMax));
      assert.ok(poles.every(pole => segment[0].x > pole || segment.at(-1).x < pole));
    }
  }
  const [squareRoot] = sample(compile('sqrt(x)'), bounds, 201);
  assert.equal(squareRoot[0].x, 0);
  assert.ok(squareRoot.every(({x, y}) => x >= 0 && y >= 0));
});

test('全部超出视窗时返回空图，拒绝无法绘制的范围和采样数', () => {
  const bounds = {xMin: -2, xMax: 2, yMin: -3, yMax: 3};
  assert.deepEqual(sample(compile('100'), bounds), []);
  assert.throws(() => sample(compile('x'), {...bounds, xMin: 5}), /范围/);
  assert.throws(() => sample(compile('x'), {...bounds, yMax: Infinity}), /范围/);
  assert.throws(() => sample(compile('x'), {...bounds, xMin: '-2'}), /范围/);
  assert.throws(() => sample(compile('x'), bounds, 500000), /采样/);
});
