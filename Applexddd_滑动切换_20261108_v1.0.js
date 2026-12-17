(function (root) {
  'use strict';

  var boundScopes = new WeakSet();
  var controls = 'input, textarea, select, option, button, a, label, summary, [contenteditable], [role="slider"]';
  var pageExclusions = 'dialog, pre, #calendar-grid, [role="tablist"], [data-swipe-ignore]';

  function getSwipeDirection(dx, dy, elapsed, minimum = 48) {
    if (elapsed > 900 || Math.abs(dx) < minimum || Math.abs(dx) < Math.abs(dy) * 1.6) return 0;
    return dx < 0 ? 1 : -1;
  }

  function bindTouch(scope, onSwipe, options = {}) {
    if (!scope || boundScopes.has(scope)) return;
    boundScopes.add(scope);
    var gesture = null;
    var suppressClickUntil = 0;
    var edge = 24;

    function hasSelection() {
      var selection = root.getSelection();
      return selection && !selection.isCollapsed;
    }

    scope.addEventListener('touchstart', function (event) {
      gesture = null;
      suppressClickUntil = 0;
      if (event.touches.length !== 1 || hasSelection() || (options.enabled && !options.enabled())) return;
      var target = event.target;
      if (target.closest('[data-reordering="true"]') || (options.excluded && target.closest(options.excluded))) return;
      var touch = event.touches[0];
      if (options.backGesture) {
        if (touch.clientX <= 8 || touch.clientX > edge) return;
      } else if (touch.clientX <= edge || touch.clientX >= root.innerWidth - edge) return;
      var interactive = target.closest(controls);
      if (interactive && !(options.allowed && interactive.closest(options.allowed))) return;
      gesture = { id: touch.identifier, x: touch.clientX, y: touch.clientY, target: target, started: Date.now(), horizontal: false };
    }, { passive: true });

    scope.addEventListener('touchmove', function (event) {
      if (!gesture) return;
      if (event.touches.length !== 1 || hasSelection()) { gesture = null; return; }
      var touch = event.touches[0];
      if (touch.identifier !== gesture.id) { gesture = null; return; }
      var movementX = touch.clientX - gesture.x;
      if (options.backGesture && (movementX < -10 || (!gesture.horizontal && !event.cancelable))) {
        gesture = null;
        return;
      }
      var dx = Math.abs(movementX);
      var dy = Math.abs(touch.clientY - gesture.y);
      if (!gesture.horizontal && dy > 10 && dy >= dx) { gesture = null; return; }
      if (dx > (options.lockDistance ?? 14) && dx >= dy * 1.6) gesture.horizontal = true;
      if (gesture.horizontal && event.cancelable) event.preventDefault();
    }, { passive: false });

    scope.addEventListener('touchend', function (event) {
      var current = gesture;
      gesture = null;
      if (!current || event.touches.length || hasSelection()) return;
      var touch = Array.from(event.changedTouches).filter(function (item) { return item.identifier === current.id; })[0];
      if (!touch) return;
      var direction = getSwipeDirection(touch.clientX - current.x, touch.clientY - current.y, Date.now() - current.started);
      if (options.backGesture && (!current.horizontal || direction !== -1 || !options.enabled())) return;
      if (current.horizontal || direction) suppressClickUntil = Date.now() + 550;
      if (direction) onSwipe(direction, current.target);
    }, { passive: true });

    scope.addEventListener('touchcancel', function () { gesture = null; }, { passive: true });
    scope.addEventListener('pointerdown', function () { suppressClickUntil = 0; }, { passive: true });
    scope.addEventListener('click', function (event) {
      if (event.isTrusted && event.detail > 0 && Date.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
  }

  function init(navigation) {
    if (navigation) {
      bindTouch(root.document, navigation.goBack, {
        backGesture: true,
        enabled: navigation.canGoBack,
        allowed: 'button, a',
        excluded: '.sheet-grip, [data-swipe-ignore]'
      });
    }
    var tabs = Array.from(root.document.querySelectorAll('.tabbar .tab[data-page]'));
    tabs.forEach(function (tab, index) {
      var page = root.document.querySelector('#page-' + tab.dataset.page);
      bindTouch(page, function (direction) {
        var next = tabs[index + direction];
        if (next) next.click();
      }, {
        allowed: '[data-open-panel]',
        excluded: pageExclusions,
        enabled: function () { return page.classList.contains('active') && !page.querySelector('[data-subview]:not([hidden])'); },
        lockDistance: 8
      });
    });
    bindTouch(root.document.querySelector('#calendar-grid'), function (direction) {
      root.document.querySelector(direction > 0 ? '#calendar-next' : '#calendar-prev').click();
    }, { allowed: '.calendar-day', lockDistance: 8 });
  }

  var api = { init: init, getSwipeDirection: getSwipeDirection };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MobileSwipes = api;
})(typeof window === 'object' ? window : globalThis);
