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

function dispatchGesture(scope, type, target, clientX, clientY, options = {}) {
  const event = new Event(type, { cancelable: true });
  const touch = { identifier: 1, clientX, clientY };
  const ending = type === 'touchend' || type === 'touchcancel';
  Object.assign(event, { pointerId: 1, pointerType: 'touch', clientX, clientY, isPrimary: true, button: 0, buttons: 1, detail: 1,
    touches: ending ? [] : [touch], changedTouches: [touch], ...options });
  Object.defineProperties(event, { target: { value: target }, isTrusted: { value: true } });
  scope.dispatchEvent(event);
  return event.defaultPrevented;
}

function createHistoryGesture(withNext = false) {
  assert.equal(typeof gestures.bindHistory, 'function');
  const dialog = new EventTarget();
  dialog.setPointerCapture = () => {};
  const window = { innerWidth: 390, getSelection: () => ({ isCollapsed: true }) };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { window });
  const row = {};
  const item = { closest: selector => selector.includes('.p-history-item') || selector.startsWith('input,') ? item
    : selector === '.p-history-row' ? row : null };
  const backdrop = { closest: () => null };
  const edge = { closest: selector => selector.includes('.p-history-edge') || selector.startsWith('input,') ? edge : null };
  const actions = [];
  window.MobileSwipes.bindHistory(dialog, {
    reveal: (swipedRow, open) => actions.push([swipedRow, open]),
    close: () => actions.push('close'),
    ...(withNext ? { next: () => actions.push('next') } : {})
  });

  function dispatch(type, target, clientX, clientY, options = {}) {
    return dispatchGesture(dialog, type, target, clientX, clientY, options);
  }

  return { row, item, backdrop, edge, actions, dispatch };
}

test('历史页仅收到触摸事件时仍能右划返回，水平移动在滚动前拦截', () => {
  const { item, actions, dispatch } = createHistoryGesture();
  dispatch('touchstart', item, 55, 30);
  assert.equal(dispatch('touchmove', item, 65, 32), true);
  dispatch('pointercancel', item, 66, 32);
  dispatch('touchend', item, 155, 35);
  assert.deepEqual(actions, ['close']);
});

test('历史右侧预览的短滑也能返回，保留最外侧系统手势', () => {
  const { edge, actions, dispatch } = createHistoryGesture();
  dispatch('touchstart', edge, 350, 30);
  dispatch('touchmove', edge, 370, 30);
  dispatch('touchend', edge, 380, 30);
  assert.deepEqual(actions, ['close']);
  dispatch('touchstart', edge, 386, 30);
  dispatch('touchend', edge, 418, 30);
  assert.deepEqual(actions, ['close']);
});

test('历史行左划露出删除，右划返回任务', () => {
  const { row, item, actions, dispatch } = createHistoryGesture();
  dispatch('touchstart', item, 140, 30);
  dispatch('touchmove', item, 90, 31);
  dispatch('touchend', item, 50, 32);
  dispatch('touchstart', item, 50, 30);
  dispatch('touchend', item, 140, 32);
  assert.deepEqual(actions, [[row, true], 'close']);
});

test('历史空白右划关闭，纵向滚动和屏幕边缘手势保留原操作', () => {
  const { item, backdrop, actions, dispatch } = createHistoryGesture();
  dispatch('touchstart', item, 50, 30);
  assert.equal(dispatch('touchmove', item, 55, 90), false);
  dispatch('touchend', item, 155, 95);
  dispatch('touchstart', backdrop, 8, 30);
  dispatch('touchend', backdrop, 130, 30);
  dispatch('touchstart', backdrop, 50, 30);
  dispatch('touchcancel', backdrop, 130, 30);
  dispatch('touchend', backdrop, 130, 30);
  dispatch('touchstart', backdrop, 190, 30);
  dispatch('touchend', backdrop, 100, 31);
  assert.deepEqual(actions, []);
  dispatch('touchstart', backdrop, 100, 30);
  dispatch('touchend', backdrop, 190, 30);
  assert.deepEqual(actions, ['close']);
});

test('历史行横向拖动不会误触，下一次点击和键盘激活仍然有效', () => {
  const { item, actions, dispatch } = createHistoryGesture();
  dispatch('touchstart', item, 50, 30);
  dispatch('touchmove', item, 75, 30);
  dispatch('touchend', item, 75, 30);
  assert.deepEqual(actions, []);
  assert.equal(dispatch('click', item, 75, 30), true);
  assert.equal(dispatch('click', item, 75, 30, { detail: 0 }), false);
  dispatch('touchstart', item, 75, 30);
  dispatch('touchend', item, 75, 30);
  assert.equal(dispatch('click', item, 75, 30), false);
});

test('桌面鼠标拖动仍可关闭历史并避免误触打开会话', () => {
  const { item, actions, dispatch } = createHistoryGesture();
  const mouse = { pointerType: 'mouse' };
  dispatch('pointerdown', item, 50, 30, mouse);
  dispatch('pointermove', item, 90, 32, mouse);
  dispatch('pointerup', item, 152, 32, mouse);
  assert.deepEqual(actions, ['close']);
  assert.equal(dispatch('click', item, 152, 32), true);
});

test('历史空白区域左划衔接下一页，左划历史记录仍展开删除', () => {
  const { row, item, backdrop, actions, dispatch } = createHistoryGesture(true);
  dispatch('touchstart', item, 140, 30);
  dispatch('touchend', item, 50, 30);
  dispatch('touchstart', backdrop, 140, 30);
  dispatch('touchend', backdrop, 50, 30);
  assert.deepEqual(actions, [[row, true], 'next']);
});

test('信息左滑进入对话，对话右滑回信息，工具右滑回对话', () => {
  const pages = ['info', 'task', 'tools', 'personal'];
  const routes = [];
  let active = 'info';
  const scopes = Object.fromEntries(pages.map(page => {
    const scope = new EventTarget();
    scope.classList = { contains: name => name === 'active' && active === page };
    return [page, scope];
  }));
  const controls = {
    '#calendar-grid': new EventTarget(),
    '#calendar-next': { click: () => routes.push('month-next') },
    '#calendar-prev': { click: () => routes.push('month-prev') },
    '#p-open-history': { click: () => routes.push('history') }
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
  window.MobileSwipes.bindTask(scopes.task, () => routes.push('history'));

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
  swipe(scopes.task, -1, ['textarea']);
  swipe(scopes.task, -1);
  swipe(scopes.task, 1);
  buttons[2].click();
  swipe(scopes.tools, -1, ['[data-swipe-ignore]']);
  swipe(scopes.tools, 1, ['textarea']);
  swipe(scopes.tools, -1, ['dialog']);
  swipe(scopes.tools, -1, ['[data-open-panel]', 'button']);
  swipe(scopes.personal, -1);
  swipe(scopes.personal, 1);
  swipe(scopes.tools, 1);
  assert.deepEqual(routes, ['month-next', 'task', 'history', 'info', 'tools', 'personal', 'tools', 'task']);
});
