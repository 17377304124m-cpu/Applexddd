(function () {
  'use strict';

  window.SchedulePhotoImport = {
    init: function (options) {
      var $ = function (selector) { return document.querySelector(selector); };
      var dialog = $('#schedule-dialog');
      var photo = $('#schedule-photo');
      var choosePhoto = $('#schedule-replace-photo');
      var status = $('#schedule-import-status');
      var periodEditor = $('#schedule-period-editor');
      var periodFields = $('#schedule-period-times');
      var reviewForm = $('#schedule-review-form');
      var rows = [];
      var imageUrl = '';
      var run = 0;
      var busy = false;
      var recognitionController = null;

      Object.keys(ScheduleDate.periodTimes).forEach(function (period) {
        var label = document.createElement('label');
        label.className = 'entry-field entry-field-with-hint';
        var caption = document.createElement('span');
        caption.textContent = '第' + period + '节';
        var input = document.createElement('input');
        input.type = 'text';
        input.dataset.period = period;
        input.placeholder = ScheduleDate.periodTimes[period];
        label.append(input, caption);
        periodFields.appendChild(label);
      });

      function renderPeriodTimes(times) {
        periodFields.querySelectorAll('input').forEach(function (field) {
          field.value = times[field.dataset.period] || '';
        });
        periodEditor.open = Object.values(times).some(Boolean);
      }

      function setBusy(value) {
        busy = value;
        choosePhoto.hidden = value;
        $('#schedule-cancel-recognition').hidden = !value;
        $('#schedule-progress').hidden = !value;
        reviewForm.inert = value;
        $('#schedule-save').disabled = value;
      }

      function cancelRecognition() {
        run++;
        if (recognitionController) { recognitionController.abort(); recognitionController = null; }
        setBusy(false);
      }

      function readRows() {
        return Array.from($('#schedule-course-rows').children).map(function (row) {
          var record = {};
          row.querySelectorAll('[data-field]').forEach(function (field) {
            record[field.dataset.field] = field.dataset.field === 'day' ? Number(field.value) : field.value.trim();
          });
          return record;
        });
      }

      function readPeriodTimes() {
        var values = {};
        periodFields.querySelectorAll('input').forEach(function (field) {
          values[field.dataset.period] = field.value;
        });
        return values;
      }

      function renderRows() {
        var list = $('#schedule-course-rows');
        list.innerHTML = '';
        rows.forEach(function (record, index) {
          var row = document.createElement('section');
          row.className = 'schedule-course-row';
          var header = document.createElement('div');
          header.className = 'schedule-course-header';
          var title = document.createElement('h3');
          title.textContent = '课程 ' + (index + 1);
          var remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'btn';
          remove.textContent = '移除';
          remove.setAttribute('aria-label', '移除课程' + (index + 1));
          remove.addEventListener('click', function () {
            rows = readRows(); rows.splice(index, 1); renderRows();
          });
          header.appendChild(title); header.appendChild(remove); row.appendChild(header);
          var fields = document.createElement('div');
          fields.className = 'schedule-course-fields';
          [
            ['name', '课程名称', '如：高等数学'], ['day', '星期'],
            ['periodsText', '节次', '如：1-2'], ['weeksText', '周次', '如：1-16 或 1-16单周'],
            ['room', '教室（选填）', '如：A-210'], ['teacher', '老师（选填）', ''],
            ['time', '上课时间（选填）', '如：08:30–10:15']
          ].forEach(function (spec) {
            var label = document.createElement('label');
            label.className = spec[0] === 'name' ? 'entry-field course-name-field' : 'entry-field';
            var caption = document.createElement('span');
            caption.textContent = spec[1];
            var input = document.createElement(spec[0] === 'day' ? 'select' : 'input');
            input.dataset.field = spec[0];
            if (spec[0] === 'day') {
              ['请选择', '周一', '周二', '周三', '周四', '周五', '周六', '周日'].forEach(function (day, value) {
                var option = document.createElement('option');
                option.value = value || ''; option.textContent = day; input.appendChild(option);
              });
            } else {
              input.type = 'text'; input.maxLength = 120; input.placeholder = spec[2] || ' ';
            }
            input.required = ['name', 'day', 'periodsText', 'weeksText'].indexOf(spec[0]) !== -1;
            input.value = record[spec[0]] || '';
            label.append(input, caption); fields.appendChild(label);
          });
          row.appendChild(fields); list.appendChild(row);
        });
      }

      function open() {
        $('#schedule-review').hidden = false;
        $('#schedule-review-hint').hidden = true;
        $('#schedule-image-details').hidden = true;
        $('#schedule-image-details').open = false;
        choosePhoto.textContent = '识别课表图片';
        status.textContent = '';
        rows = [];
        var schedule = options.getSchedule();
        renderPeriodTimes(schedule.periodTimes || {});
        schedule.courses.forEach(function (course) {
          var groups = [{ weeks: course.weeks, room: course.room }];
          if (course.roomWeek10 && course.weeks.indexOf(10) !== -1) {
            groups = [{ weeks: [10], room: course.roomWeek10 }, {
              weeks: course.weeks.filter(function (week) { return week !== 10; }), room: course.room
            }];
          }
          groups.filter(function (group) { return group.weeks.length; }).forEach(function (group) {
            rows.push({ name: course.name, teacher: course.teacher, day: course.day,
              periodsText: ScheduleImport.formatRanges(course.periods),
              weeksText: ScheduleImport.formatRanges(group.weeks), room: group.room, time: course.time });
          });
        });
        renderRows(); setBusy(false); AppDialogs.showModal(dialog);
      }

      function selectPhoto() {
        photo.value = '';
        photo.click();
      }

      choosePhoto.addEventListener('click', selectPhoto);
      $('#schedule-edit').addEventListener('click', open);
      $('#schedule-close').addEventListener('click', function () { dialog.close(); });
      dialog.addEventListener('close', function () {
        cancelRecognition();
        if (imageUrl) { URL.revokeObjectURL(imageUrl); imageUrl = ''; }
        $('#schedule-image').removeAttribute('src');
      });
      $('#schedule-cancel-recognition').addEventListener('click', function () {
        cancelRecognition(); status.textContent = '已取消识别，原课表未修改。';
      });

      photo.addEventListener('change', function () {
        var file = photo.files[0];
        if (!file || busy || !dialog.open) return;
        if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 15 * 1024 * 1024) {
          status.textContent = '请选择 15MB 以内的 PNG、JPG 或 WEBP 图片。';
          return;
        }
        if (imageUrl) URL.revokeObjectURL(imageUrl);
        imageUrl = URL.createObjectURL(file);
        $('#schedule-image').src = imageUrl;
        $('#schedule-image-details').hidden = false;
        choosePhoto.textContent = '重新选图';
        recognize(file);
      });

      async function recognize(file) {
        var currentRun = ++run;
        var controller = new AbortController();
        recognitionController = controller;
        setBusy(true); $('#schedule-progress').value = 0;
        status.textContent = '正在读取图片…';
        try {
          var grid;
          var data = await ImageTextRecognizer.recognize(file, {
            signal: controller.signal,
            prepareCanvas: function (canvas) {
              grid = ScheduleImport.prepareGrid(canvas);
              return grid ? { canvas: grid.canvas, sparseText: true } : null;
            },
            onProgress: function (message) {
              if (run !== currentRun) return;
              if (message.phase === 'loading') status.textContent = '正在加载识别资源…';
              if (message.phase === 'recognizing') {
                $('#schedule-progress').value = message.progress;
                status.textContent = '正在识别课表… ' + Math.round(message.progress * 100) + '%';
              }
            }
          });
          if (run !== currentRun) return;
          var result = ScheduleImport.parseScreenshot(data, grid);
          if (!result.rows.some(function (row) { return row.name && (row.periodsText || row.weeksText || row.time); })) {
            status.textContent = '未识别到课程，当前草稿已保留。请换一张清晰的课表截图后重试。';
            return;
          }
          rows = result.rows;
          renderPeriodTimes(Object.assign(readPeriodTimes(), result.periodTimes));
          $('#schedule-review-hint').hidden = false;
          renderRows();
          status.textContent = '已识别到 ' + rows.length + ' 条课程。请核对后再保存。';
        } catch (error) {
          if (run === currentRun) status.textContent = '识别失败：' + error.message + '原课表未修改。';
        } finally {
          if (recognitionController === controller) recognitionController = null;
          if (run === currentRun) setBusy(false);
        }
      }

      $('#schedule-add-course').addEventListener('click', function () {
        rows = readRows(); rows.push({ name: '', day: 0, periodsText: '', weeksText: '', room: '', teacher: '' });
        renderRows(); $('#schedule-course-rows').lastElementChild.querySelector('input').focus();
      });
      reviewForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (busy) return;
        var checked = ScheduleImport.validateRows(readRows());
        var checkedTimes = ScheduleImport.validatePeriodTimes(readPeriodTimes());
        var errors = checked.errors.concat(checkedTimes.errors);
        if (errors.length) { status.textContent = errors.join('\n'); return; }
        if (!confirm('确认用这 ' + checked.courses.length + ' 条课程替换当前课表？')) return;
        try { options.save(checked.courses, checkedTimes.periodTimes); dialog.close(); }
        catch (error) { status.textContent = '保存失败，请检查浏览器本地存储权限后重试；原课表未修改。'; }
      });
    }
  };
})();
