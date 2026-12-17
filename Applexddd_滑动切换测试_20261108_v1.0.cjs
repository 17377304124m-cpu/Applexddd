const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const file = path.join(__dirname, 'Applexddd_滑动切换_20261108_v1.0.js');
const gestures = fs.existsSync(file) ? require(file) : null;

test('向左划到下一项，向右划到上一项', () => {
  assert.ok(gestures, '尚未实现触摸滑动');
  assert.equal(gestures.getSwipeDirection(-100, 8, 250), 1);
  assert.equal(gestures.getSwipeDirection(100, -8, 250), -1);
});

test('轻点和短距离拖动不能切换', () => {
  assert.ok(gestures, '尚未实现触摸滑动');
  assert.equal(gestures.getSwipeDirection(0, 0, 100), 0);
  assert.equal(gestures.getSwipeDirection(30, 2, 200), 0);
});

test('竖向滚动与明显斜向移动不能切换', () => {
  assert.ok(gestures, '尚未实现触摸滑动');
  assert.equal(gestures.getSwipeDirection(15, 120, 300), 0);
  assert.equal(gestures.getSwipeDirection(80, 70, 300), 0);
  assert.equal(gestures.getSwipeDirection(-80, -70, 300), 0);
});

test('长按后移动保留文本操作，不切换分类', () => {
  assert.ok(gestures, '尚未实现触摸滑动');
  assert.equal(gestures.getSwipeDirection(100, 3, 1100), 0);
});

test('从左边缘向右滑仅在有站内上一页时返回，最外侧留给系统', () => {
  const document = new EventTarget();
  document.querySelectorAll = () => [];
  document.querySelector = () => null;
  const window = { document, innerWidth: 390, getSelection: () => ({ isCollapsed: true }) };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { window });
  let available = true;
  let backs = 0;
  window.MobileSwipes.init({ canGoBack: () => available, goBack: () => backs++ });
  const target = { closest: () => null };
  function swipe(start, end, endY = 30) {
    dispatchGesture(document, 'touchstart', target, start, 30);
    const handled = dispatchGesture(document, 'touchmove', target, end, endY);
    dispatchGesture(document, 'touchend', target, end, endY);
    return handled;
  }
  assert.equal(swipe(16, 115), true);
  assert.equal(swipe(4, 115), false);
  assert.equal(swipe(64, 155), false);
  assert.equal(swipe(16, 19, 145), false);
  dispatchGesture(document, 'touchstart', target, 16, 30);
  dispatchGesture(document, 'touchmove', target, 45, 30, { cancelable: false });
  dispatchGesture(document, 'touchend', target, 115, 30);
  assert.equal(backs, 1);
  dispatchGesture(document, 'touchstart', target, 16, 30);
  dispatchGesture(document, 'touchmove', target, 45, 30);
  dispatchGesture(document, 'touchmove', target, 80, 30, { cancelable: false });
  dispatchGesture(document, 'touchend', target, 115, 30);
  available = false;
  assert.equal(swipe(16, 115), false);
  assert.equal(backs, 2);
});

function dispatchGesture(scope, type, target, clientX, clientY, options = {}) {
  const { cancelable = true, ...properties } = options;
  const event = new Event(type, { cancelable });
  const touch = { identifier: 1, clientX, clientY };
  const ending = type === 'touchend' || type === 'touchcancel';
  Object.assign(event, { pointerId: 1, pointerType: 'touch', clientX, clientY, isPrimary: true, button: 0, buttons: 1, detail: 1,
    touches: ending ? [] : [touch], changedTouches: [touch], ...properties });
  Object.defineProperties(event, { target: { value: target }, isTrusted: { value: true } });
  scope.dispatchEvent(event);
  return event.defaultPrevented;
}

test('内容区可切换三个底栏页面，日历和打开的详情保留独立交互', () => {
  const pages = ['info', 'tools', 'personal'];
  const routes = [];
  let active = 'info';
  let subviewOpen = false;
  const scopes = Object.fromEntries(pages.map(page => {
    const scope = new EventTarget();
    scope.classList = { contains: name => name === 'active' && active === page };
    scope.querySelector = () => page === 'tools' && subviewOpen ? {} : null;
    return [page, scope];
  }));
  const controls = {
    '#calendar-grid': new EventTarget(),
    '#calendar-next': { click: () => routes.push('month-next') },
    '#calendar-prev': { click: () => routes.push('month-prev') }
  };
  const buttons = pages.map(page => ({
    dataset: { page },
    click: () => { active = page; routes.push(page); }
  }));
  const window = {
    innerWidth: 390,
    getSelection: () => ({ isCollapsed: true }),
    document: {
      querySelector: selector => selector === '.tab[data-page="info"]' ? buttons[0] : scopes[selector.slice(6)] || controls[selector],
      querySelectorAll: () => buttons
    }
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { window });
  window.MobileSwipes.init();

  function swipe(scope, direction, matches = []) {
    const target = { closest: selector => selector.split(/,\s*/u).some(part => matches.includes(part)) ? target : null };
    dispatchGesture(scope, 'touchstart', target, 180, 30);
    dispatchGesture(scope, 'touchmove', target, 180 + direction * 40, 32);
    dispatchGesture(scope, 'touchend', target, 180 + direction * 100, 35);
  }

  swipe(scopes.info, -1, ['#calendar-grid']);
  swipe(controls['#calendar-grid'], -1, ['#calendar-grid', '.calendar-day', 'button']);
  swipe(scopes.info, 1);
  swipe(scopes.info, -1);
  subviewOpen = true;
  swipe(scopes.tools, 1);
  subviewOpen = false;
  swipe(scopes.tools, -1, ['[data-swipe-ignore]']);
  swipe(scopes.tools, 1, ['textarea']);
  swipe(scopes.tools, -1, ['dialog']);
  swipe(scopes.tools, -1, ['[data-open-panel]', 'button']);
  swipe(scopes.personal, -1);
  swipe(scopes.personal, 1);
  swipe(scopes.tools, 1);
  assert.deepEqual(routes, ['month-next', 'tools', 'personal', 'tools', 'info']);
});
