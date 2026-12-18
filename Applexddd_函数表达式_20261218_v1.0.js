(function (root) {
  'use strict';

  const functions = new Map([
    ['sin', Math.sin], ['cos', Math.cos], ['tan', Math.tan],
    ['sqrt', Math.sqrt], ['abs', Math.abs], ['exp', Math.exp],
    ['ln', Math.log], ['log', Math.log10]
  ]);
  const constants = new Map([['pi', Math.PI], ['π', Math.PI], ['e', Math.E]]);
  const operations = {
    '+': (left, right) => left + right,
    '-': (left, right) => left - right,
    '*': (left, right) => left * right,
    '/': (left, right) => left / right
  };

  function compile(expression) {
    if (typeof expression !== 'string' || !expression.trim()) throw new Error('请输入函数表达式。');
    if (expression.length > 180) throw new Error('函数表达式不能超过 180 个字符。');
    const source = expression.replaceAll('²', '^2').replaceAll('³', '^3').normalize('NFKC')
      .replaceAll('−', '-').replaceAll('×', '*').replaceAll('÷', '/')
      .trim().toLowerCase().replace(/^y\s*=\s*/, '');
    if (!source) throw new Error('请输入等号右边的函数表达式。');

    const tokens = [];
    const tokenPattern = /\s+|((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)|([a-z]+|π)|([+*/^()-])/y;
    while (tokenPattern.lastIndex < source.length) {
      const start = tokenPattern.lastIndex;
      const token = tokenPattern.exec(source);
      if (!token) throw new Error('无法识别第 ' + (start + 1) + ' 个字符。');
      if (token[1]) {
        const value = Number(token[1]);
        if (!Number.isFinite(value)) throw new Error('表达式中的数字太大。');
        tokens.push({ type: 'number', value });
      } else if (token[2]) tokens.push({ type: 'name', value: token[2] });
      else if (token[3]) tokens.push({ type: token[3] });
    }

    let position = 0;
    const type = () => tokens[position]?.type;
    function accept(symbol) {
      if (type() !== symbol) return false;
      position++;
      return true;
    }

    function primary() {
      if (accept('(')) {
        const inside = sum();
        if (!accept(')')) throw new Error('缺少右括号。');
        return inside;
      }
      const token = tokens[position];
      if (accept('number')) return () => token.value;
      if (accept('name')) {
        if (token.value === 'x') return x => x;
        if (constants.has(token.value)) return () => constants.get(token.value);
        const fn = functions.get(token.value);
        if (!fn) throw new Error('无法识别函数或常量「' + token.value + '」。');
        if (type() !== '(') throw new Error('请输入「' + token.value + '(x)」这样的带括号写法。');
        const argument = primary();
        return x => fn(argument(x));
      }
      throw new Error('这里需要一个数字、变量 x 或括号。');
    }

    function unary() {
      if (accept('+')) return unary();
      if (accept('-')) {
        const term = unary();
        return x => -term(x);
      }
      const base = primary();
      if (!accept('^')) return base;
      const exponent = unary();
      return x => base(x) ** exponent(x);
    }

    function product() {
      let value = unary();
      while (['*', '/', '(', 'name'].includes(type())) {
        const operator = type();
        const apply = accept('*') || accept('/') ? operations[operator] : operations['*'];
        const left = value;
        const right = unary();
        value = x => apply(left(x), right(x));
      }
      return value;
    }

    function sum() {
      let value = product();
      while (type() === '+' || type() === '-') {
        const apply = operations[tokens[position++].type];
        const left = value;
        const right = product();
        value = x => apply(left(x), right(x));
      }
      return value;
    }

    const fn = sum();
    if (position !== tokens.length) throw new Error('表达式还有未处理的字符，请检查运算符和括号。');
    return fn;
  }

  function clipPoint(point, other, yMin, yMax) {
    const y = Math.max(yMin, Math.min(yMax, point.y));
    if (point.y === y) return point;
    const span = other.y - point.y;
    const scale = Number.isFinite(span) ? 1 : Math.max(Math.abs(point.y), Math.abs(other.y));
    const ratio = (y / scale - point.y / scale) / (other.y / scale - point.y / scale);
    return { x: point.x + (other.x - point.x) * ratio, y };
  }

  function sample(fn, { xMin, xMax, yMin, yMax }, count = 1000) {
    const xSpan = xMax - xMin;
    const ySpan = yMax - yMin;
    if (![xMin, xMax, yMin, yMax, xSpan, ySpan].every(Number.isFinite) || xSpan <= 0 || ySpan <= 0) {
      throw new Error('绘图区范围必须为有限数字，下限应小于上限。');
    }
    if (!Number.isInteger(count) || count < 2 || count > 4000) {
      throw new Error('采样数应在 2 至 4000 之间。');
    }

    const segments = [];
    let segment = null;
    let previous = { x: xMin, y: fn(xMin) };
    for (let index = 1; index < count; index++) {
      const x = index === count - 1 ? xMax : xMin + xSpan * (index / (count - 1));
      const current = { x, y: fn(x) };
      const left = previous;
      previous = current;
      if (!Number.isFinite(left.y) || !Number.isFinite(current.y)
          || (left.y < yMin && current.y < yMin) || (left.y > yMax && current.y > yMax)) {
        segment = null;
        continue;
      }

      const middle = fn(left.x + (x - left.x) / 2);
      // Compare with the secant to distinguish a pole from a continuous, steep line.
      const error = Math.abs(middle - (left.y / 2 + current.y / 2));
      if (!Number.isFinite(middle) || (error > ySpan && error > Math.abs(current.y / 2 - left.y / 2) / 2)) {
        segment = null;
        continue;
      }
      if (!segment) {
        segment = [clipPoint(left, current, yMin, yMax)];
        segments.push(segment);
      }
      segment.push(clipPoint(current, left, yMin, yMax));
      if (current.y < yMin || current.y > yMax) segment = null;
    }
    return segments;
  }

  const api = { compile, sample };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FunctionPlot = api;
})(typeof window === 'object' ? window : globalThis);
