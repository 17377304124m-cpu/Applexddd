(function (root) {
  'use strict';

  var boundScopes = new WeakSet();
  var controls = 'input, textarea, select, option, button, a, label, summary, [contenteditable], [role="slider"]';

  function getSwipeDirection(dx, dy, elapsed) {
    if (elapsed > 900 || Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.6) return 0;
    return dx < 0 ? 1 : -1;
  }

  function atScreenEdge(x) {
    return x <= 24 || x >= root.innerWidth - 24;
  }

  function bind(scope, onSwipe, allowCalendarDay, excluded) {
    if (!scope || boundScopes.has(scope)) return;
    boundScopes.add(scope);
    var gesture = null;
    var suppressClickUntil = 0;

    function hasSelection() {
      var selection = root.getSelection();
      return selection && !selection.isCollapsed;
    }

    scope.addEventListener('touchstart', function (event) {
      gesture = null;
      suppressClickUntil = 0;
      if (event.touches.length !== 1 || hasSelection()) return;
      if (event.target.closest('[data-reordering="true"]') || (excluded && event.target.closest(excluded))) return;
      var touch = event.touches[0];
      if (atScreenEdge(touch.clientX)) return;
      var interactive = event.target.closest(controls);
      if (interactive && !(allowCalendarDay && interactive.classList.contains('calendar-day'))) return;
      gesture = { id: touch.identifier, x: touch.clientX, y: touch.clientY, started: Date.now(), horizontal: false };
    }, { passive: true });

    scope.addEventListener('touchmove', function (event) {
      if (!gesture) return;
      if (event.touches.length !== 1 || hasSelection()) { gesture = null; return; }
      var touch = event.touches[0];
      if (touch.identifier !== gesture.id) { gesture = null; return; }
      var dx = Math.abs(touch.clientX - gesture.x);
      var dy = Math.abs(touch.clientY - gesture.y);
      if (!gesture.horizontal && dy > 10 && dy >= dx) { gesture = null; return; }
      if (dx > 14 && dx >= dy * 1.6) gesture.horizontal = true;
      if (gesture.horizontal && event.cancelable) event.preventDefault();
    }, { passive: false });

    scope.addEventListener('touchend', function (event) {
      var current = gesture;
      gesture = null;
      if (!current || event.touches.length || hasSelection()) return;
      var touch = Array.from(event.changedTouches).filter(function (item) { return item.identifier === current.id; })[0];
      if (!touch) return;
      var direction = getSwipeDirection(touch.clientX - current.x, touch.clientY - current.y, Date.now() - current.started);
      if (current.horizontal || direction) suppressClickUntil = Date.now() + 550;
      if (direction) onSwipe(direction);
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
    bind(scope, function (direction) {
      if (direction > 0) openHistory();
    }, false, '.p-composer, pre');
  }

  function bindHistory(dialog, handlers) {
    if (!dialog || boundScopes.has(dialog)) return;
    boundScopes.add(dialog);
    var gesture = null;
    var suppressClickUntil = 0;

    dialog.addEventListener('pointerdown', function (event) {
      gesture = null;
      if (!event.isPrimary || event.button !== 0) return;
      suppressClickUntil = 0;
      if (event.pointerType === 'touch' && atScreenEdge(event.clientX)) return;
      var item = event.target.closest('.p-history-item');
      var row = item && item.closest('.p-history-row');
      if (!row && event.target.closest(controls)) return;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, started: Date.now(), row: row, horizontal: false };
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
      var direction = getSwipeDirection(event.clientX - current.x, event.clientY - current.y, Date.now() - current.started);
      if (current.horizontal || direction) suppressClickUntil = Date.now() + 550;
      if (direction < 0) handlers.close();
      else if (direction > 0 && current.row) handlers.reveal(current.row, true);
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
    var page = root.document.querySelector('#page-info');
    bind(page, function (direction) {
      var buttons = Array.from(page.querySelectorAll('[data-tool]'));
      var current = buttons.findIndex(function (button) { return button.classList.contains('active'); });
      var next = buttons[current + direction];
      if (next) next.click();
    }, false);
    bind(root.document.querySelector('#calendar-grid'), function (direction) {
      root.document.querySelector(direction > 0 ? '#calendar-next' : '#calendar-prev').click();
    }, true);
  }

  var api = { init: init, bindTask: bindTask, bindHistory: bindHistory, getSwipeDirection: getSwipeDirection };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MobileSwipes = api;
})(typeof window === 'object' ? window : globalThis);
