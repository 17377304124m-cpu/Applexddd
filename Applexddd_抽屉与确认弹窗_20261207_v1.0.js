(function () {
  'use strict';

  const confirmDialog = document.getElementById('confirm-delete-dialog');
  const confirmTitle = document.getElementById('confirm-delete-title');
  const confirmDetails = document.getElementById('confirm-delete-details');
  const cancelButton = document.getElementById('confirm-delete-cancel');
  const configuredSheets = new WeakSet();
  let settleConfirmation;

  function dismissOnBackdrop(dialog, dismiss) {
    let startedOutside = false;
    function onBackdrop(event) {
      if (event.target !== dialog) return false;
      const bounds = dialog.getBoundingClientRect();
      return event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom;
    }
    dialog.addEventListener('pointerdown', event => { startedOutside = onBackdrop(event); });
    dialog.addEventListener('click', event => {
      if (startedOutside && onBackdrop(event)) dismiss();
      startedOutside = false;
    });
  }

  function setupSheet(dialog) {
    if (configuredSheets.has(dialog)) return;
    configuredSheets.add(dialog);
    const grip = document.createElement('div');
    grip.className = 'sheet-grip';
    grip.setAttribute('aria-hidden', 'true');
    dialog.querySelector('.life-dialog-body').prepend(grip);
    let drag;

    function resetDrag() {
      drag = null;
      dialog.classList.remove('sheet-dragging');
      dialog.style.removeProperty('translate');
    }

    grip.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      grip.setPointerCapture(event.pointerId);
      dialog.classList.add('sheet-dragging');
    });
    grip.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      const down = Math.max(0, event.clientY - drag.y);
      dialog.style.translate = '0 ' + down + 'px';
    });
    grip.addEventListener('pointerup', event => {
      if (drag?.id !== event.pointerId) return;
      const down = event.clientY - drag.y;
      const close = down >= 72 && down > Math.abs(event.clientX - drag.x);
      resetDrag();
      if (close) dialog.close();
    });
    grip.addEventListener('lostpointercapture', resetDrag);
    dialog.addEventListener('close', resetDrag);
    dismissOnBackdrop(dialog, () => { if (dialog.classList.contains('bottom-sheet')) dialog.close(); });
  }

  function showModal(dialog) {
    if (dialog.open) return;
    dialog.showModal();
    dialog.dispatchEvent(new Event('app-dialog-open', { bubbles: true }));
  }

  function openForm(dialog, create) {
    if (dialog.open) return false;
    dialog.classList.toggle('bottom-sheet', create);
    if (create) {
      setupSheet(dialog);
      const heading = dialog.querySelector('.life-dialog-header h2');
      heading.tabIndex = -1;
      heading.setAttribute('autofocus', '');
      showModal(dialog);
      heading.removeAttribute('autofocus');
    } else {
      showModal(dialog);
    }
    return true;
  }

  function finishConfirmation(confirmed) {
    const settle = settleConfirmation;
    settleConfirmation = null;
    confirmDialog.close();
    settle?.(confirmed);
  }
  function confirmDelete(title, details = '删除后无法撤销。') {
    if (confirmDialog.open) return Promise.resolve(false);
    confirmTitle.textContent = title;
    confirmDetails.textContent = details;
    return new Promise(resolve => {
      settleConfirmation = resolve;
      showModal(confirmDialog);
      cancelButton.focus({ preventScroll: true });
    });
  }

  cancelButton.addEventListener('click', () => finishConfirmation(false));
  document.getElementById('confirm-delete-submit').addEventListener('click', () => finishConfirmation(true));
  confirmDialog.addEventListener('cancel', event => {
    event.preventDefault();
    finishConfirmation(false);
  });
  dismissOnBackdrop(confirmDialog, () => finishConfirmation(false));

  window.AppDialogs = { showModal, openForm, confirmDelete };
})();
