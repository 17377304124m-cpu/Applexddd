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
    var edge = options.edge ?? 24;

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
      if (touch.clientX <= edge || touch.clientX >= root.innerWidth - edge) return;
      var interactive = target.closest(controls);
      if (interactive && !(options.allowed && interactive.closest(options.allowed))) return;
      gesture = { id: touch.identifier, x: touch.clientX, y: touch.clientY, target: target, started: Date.now(), horizontal: false };
    }, { passive: true });

    scope.addEventListener('touchmove', function (event) {
      if (!gesture) return;
      if (event.touches.length !== 1 || hasSelection()) { gesture = null; return; }
      var touch = event.touches[0];
      if (touch.identifier !== gesture.id) { gesture = null; return; }
      var dx = Math.abs(touch.clientX - gesture.x);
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
      var direction = getSwipeDirection(touch.clientX - current.x, touch.clientY - current.y, Date.now() - current.started,
        options.minimumDistance?.(current.target));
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

  function bindTask(scope, openHistory) {
    bindTouch(scope, function (direction) {
      if (direction > 0) openHistory();
    }, {
      allowed: '#p-open-history, .home-tools button',
      excluded: pageExclusions + ', .p-message-form, .p-model-controls',
      enabled: function () { return scope.classList.contains('active') && !scope.classList.contains('p-keyboard-open'); },
      lockDistance: 8
    });
  }

  function bindHistory(dialog, handlers) {
    if (!dialog || boundScopes.has(dialog)) return;
    var historyControls = '.p-history-item, .p-history-edge, .p-history-return, .p-history-new';
    var gesture = null;
    var suppressClickUntil = 0;

    function distance(target) {
      return target.closest('.p-history-edge') ? 24 : 48;
    }

    function handleSwipe(direction, target, isTouch) {
      if (direction < 0) handlers.close();
      else if (direction > 0) {
        var row = target.closest('.p-history-item')?.closest('.p-history-row');
        if (row) handlers.reveal(row, true);
        else if (isTouch) handlers.next?.();
      }
    }

    bindTouch(dialog, function (direction, target) { handleSwipe(direction, target, true); },
      { allowed: historyControls, edge: 8, lockDistance: 8, minimumDistance: distance });

    dialog.addEventListener('pointerdown', function (event) {
      if (event.pointerType === 'touch' || !event.isPrimary || event.button !== 0) return;
      gesture = null;
      suppressClickUntil = 0;
      var target = event.target;
      if (!target.closest(historyControls) && target.closest(controls)) return;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, target: target, started: Date.now(), horizontal: false };
    });

    dialog.addEventListener('pointermove', function (event) {
      if (!gesture || event.pointerId !== gesture.id) return;
      if (event.pointerType === 'mouse' && !event.buttons) { gesture = null; return; }
      var dx = Math.abs(event.clientX - gesture.x);
      var dy = Math.abs(event.clientY - gesture.y);
      if (!gesture.horizontal) {
        if (dy > 10 && dy >= dx) { gesture = null; return; }
        if (dx <= 14 || dx < dy * 1.6) return;
        gesture.horizontal = true;
        if (event.pointerType === 'mouse') dialog.setPointerCapture(event.pointerId);
      }
    });

    dialog.addEventListener('pointerup', function (event) {
      if (!gesture || event.pointerId !== gesture.id) return;
      var current = gesture;
      gesture = null;
      var direction = getSwipeDirection(event.clientX - current.x, event.clientY - current.y, Date.now() - current.started,
        distance(current.target));
      if (current.horizontal || direction) suppressClickUntil = Date.now() + 550;
      handleSwipe(direction, current.target);
    });

    dialog.addEventListener('pointercancel', function (event) {
      if (gesture && event.pointerId === gesture.id) gesture = null;
    });
    dialog.addEventListener('click', function (event) {
      if (event.isTrusted && event.detail > 0 && Date.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
  }

  function init() {
    var tabs = Array.from(root.document.querySelectorAll('.tabbar .tab[data-page]'));
    tabs.forEach(function (tab, index) {
      if (tab.dataset.page === 'task') return;
      var page = root.document.querySelector('#page-' + tab.dataset.page);
      bindTouch(page, function (direction) {
        var next = tabs[index + direction];
        if (!next) return;
        next.click();
        if (next.dataset.page === 'task') root.document.querySelector('#p-open-history')?.click();
      }, {
        allowed: '[data-open-panel]',
        excluded: pageExclusions,
        enabled: function () { return page.classList.contains('active'); },
        lockDistance: 8
      });
    });
    bindTouch(root.document.querySelector('#calendar-grid'), function (direction) {
      root.document.querySelector(direction > 0 ? '#calendar-next' : '#calendar-prev').click();
    }, { allowed: '.calendar-day', lockDistance: 8 });
  }

  var api = { init: init, bindTask: bindTask, bindHistory: bindHistory, getSwipeDirection: getSwipeDirection };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MobileSwipes = api;
})(typeof window === 'object' ? window : globalThis);
