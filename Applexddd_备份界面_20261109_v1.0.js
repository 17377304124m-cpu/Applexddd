(function (root) {
  'use strict';

  function init(options) {
    var exportButton = document.getElementById('backup-export');
    var importButton = document.getElementById('backup-import');
    var fileInput = document.getElementById('backup-file');
    var feedback = document.getElementById('backup-feedback');
    var dialog = document.getElementById('backup-dialog');
    var restoreFeedback = document.getElementById('backup-restore-feedback');
    var confirmButton = document.getElementById('backup-confirm');
    var pending = null;
    var restoring = false;
    var downloadCount = 0;

    exportButton.addEventListener('click', async function () {
      feedback.textContent = '';
      exportButton.disabled = true;
      try {
        var now = new Date();
        var backup = DataBackup.create(options.getData(), now.toISOString());
        var day = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('');
        var filename = 'Applexddd_数据备份_' + day + '_v' + backup.version + '.0.json';
        var content = JSON.stringify(backup);
        var file = new File([content], filename, { type: 'application/json' });
        var shareData = { files: [file] };
        if (navigator.canShare?.(shareData)) {
          await navigator.share(shareData);
          feedback.textContent = '备份文件已交给系统处理。';
        } else {
          // 即使浏览器忽略 download，备份也只会进入隐藏框架。
          var frame = document.createElement('iframe');
          frame.hidden = true;
          frame.name = 'mingjun-backup-' + ++downloadCount;
          frame.setAttribute('sandbox', 'allow-downloads');
          var url = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }));
          var anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = filename;
          anchor.target = frame.name;
          document.body.append(frame, anchor);
          try {
            anchor.click();
            feedback.textContent = '已请求下载备份文件。';
          } finally {
            anchor.remove();
            setTimeout(function () { frame.remove(); URL.revokeObjectURL(url); }, 60000);
          }
        }
      } catch (error) {
        if (error.name !== 'AbortError') feedback.textContent = '导出失败，请确认本地数据完整后重试。';
      } finally {
        exportButton.disabled = false;
      }
    });

    importButton.addEventListener('click', function () {
      fileInput.value = '';
      fileInput.click();
    });

    fileInput.addEventListener('change', async function () {
      var file = fileInput.files[0];
      if (!file) return;
      pending = null;
      feedback.textContent = '';
      restoreFeedback.textContent = '';
      if (file.size > 20 * 1024 * 1024) {
        feedback.textContent = '备份文件不能超过20MB，请选择本站导出的JSON备份。';
        fileInput.value = '';
        return;
      }
      exportButton.disabled = true;
      importButton.disabled = true;
      try {
        pending = DataBackup.parse(await file.text());
        var summary = document.getElementById('backup-summary');
        summary.replaceChildren();
        var time = document.createElement('p');
        time.className = 'backup-time';
        time.textContent = '备份时间：' + new Date(pending.exportedAt).toLocaleString('zh-CN', { hour12: false });
        summary.appendChild(time);
        var data = pending.data;
        var counts = document.createElement('dl');
        counts.className = 'backup-counts';
        var rows = [
          ['个人资料', '1份'],
          ['好友生日', data.birthdays.length + '位'],
          ['日历事件', data.personalEvents.length + '条'],
          ['待办', data.todos.length + '条'],
          ['课表', data.importedSchedule ? data.importedSchedule.courses.length + '条课程' : '默认课表'],
          ['账号', data.accounts.length + '个'],
          ['常用链接', data.links.length + '个']
        ];
        if (pending.version >= 2) {
          rows.push(
            ['资料库', data.library.length + '条'],
            ['记忆', data.memory.length + '字'],
            ['聊天记录', data.chatHistory.length + '个对话'],
            ['主题', AppTheme.labels[data.theme]]
          );
        }
        if (pending.version === 3) rows.push(['账单', data.ledger.books.length + '个账本，' + data.ledger.entries.length + '笔流水']);
        rows.forEach(function (item) {
          var row = document.createElement('div');
          var label = document.createElement('dt');
          var value = document.createElement('dd');
          label.textContent = item[0];
          value.textContent = item[1];
          row.append(label, value);
          counts.appendChild(row);
        });
        summary.appendChild(counts);
        var replaceHint = pending.version === 3
          ? '确认后将替换上方列出的本机数据。可先导出当前数据留存。'
          : '确认后将替换上方列出的数据，保留本机账单。';
        if (pending.version === 1) replaceHint = '这是第 1 版备份。确认后将替换上方列出的数据，保留本机账单、资料库、记忆、聊天记录和主题。';
        document.getElementById('backup-replace-hint').textContent = replaceHint;
        confirmButton.disabled = false;
        AppDialogs.showModal(dialog);
        document.getElementById('backup-cancel').focus();
      } catch (error) {
        pending = null;
        feedback.textContent = error.message || '无法读取备份，请重新选择本站导出的JSON文件。';
      } finally {
        exportButton.disabled = false;
        importButton.disabled = false;
        fileInput.value = '';
      }
    });

    function cancel() { if (!restoring) dialog.close(); }
    document.getElementById('backup-close').addEventListener('click', cancel);
    document.getElementById('backup-cancel').addEventListener('click', cancel);
    dialog.addEventListener('close', function () { pending = null; });
    dialog.addEventListener('cancel', function (event) { if (restoring) event.preventDefault(); });

    confirmButton.addEventListener('click', function () {
      if (!pending || restoring) return;
      restoring = true;
      confirmButton.disabled = true;
      restoreFeedback.textContent = '';
      try {
        DataBackup.restore(root.localStorage, pending);
        pending = null;
        dialog.close();
        feedback.textContent = '数据已恢复，正在刷新。';
        root.location.reload();
      } catch (error) {
        restoreFeedback.textContent = error.message || '恢复失败，请重试。';
        feedback.textContent = restoreFeedback.textContent;
        restoring = false;
        confirmButton.disabled = false;
      }
    });
  }

  root.BackupUI = { init: init };
})(window);
