(function () {
  'use strict';

  var store = {
    get: function (key, fallback) {
      try {
        var raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    set: function (key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    }
  };

  var $ = function (s) { return document.querySelector(s); };

  function svgIcon(name) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#mj-icon-' +
      name + '"></use></svg>';
  }

  function el(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function showSuccess(status, message) {
    var check = el('span', 'action-check');
    check.innerHTML = svgIcon('check');
    status.replaceChildren(check, document.createTextNode(message));
  }

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  document.addEventListener('click', function (event) {
    var button = event.target.closest('button');
    if (!event.isTrusted || !button || button.disabled || button.id === 'p-voice-hold') return;
    if (!button.matches('.tabbar .tab') && (event.pointerType === 'touch' || event.sourceCapabilities?.firesTouchEvents)) {
      navigator.vibrate?.(12);
    }
    if (reducedMotion.matches) return;

    var rect = button.getBoundingClientRect();
    var x = event.detail ? event.clientX - rect.left : rect.width / 2;
    var y = event.detail ? event.clientY - rect.top : rect.height / 2;
    var diameter = 2 * Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));
    var ripple = el('span', 'action-ripple');
    ripple.setAttribute('aria-hidden', 'true');
    ripple.style.setProperty('--ripple-x', x + 'px');
    ripple.style.setProperty('--ripple-y', y + 'px');
    ripple.style.setProperty('--ripple-size', diameter + 'px');
    window.requestAnimationFrame(function () {
      if (!button.isConnected || !button.getClientRects().length) return;
      if (getComputedStyle(button).position === 'static') button.classList.add('action-ripple-anchor');
      button.querySelector(':scope > .action-ripple')?.remove();
      button.appendChild(ripple);
      window.setTimeout(function () {
        ripple.remove();
        if (!button.querySelector(':scope > .action-ripple')) button.classList.remove('action-ripple-anchor');
      }, 420);
    });
  }, true);

  var pressedCard;
  function releaseCard(event) {
    if (!pressedCard || (event?.pointerId !== undefined && event.pointerId !== pressedCard.id)) return;
    pressedCard.element.classList.remove('is-card-pressed');
    pressedCard = null;
  }
  document.addEventListener('pointerdown', function (event) {
    if (!event.isPrimary || event.button !== 0) return;
    releaseCard();
    var card = event.target.closest('.menu-row, .tool-option, .item, .link-item, .theme-options label');
    var control = event.target.closest('button, input, textarea, select');
    if (!card || (control && control !== card)) return;
    pressedCard = { element: card, id: event.pointerId, x: event.clientX, y: event.clientY };
    card.classList.add('is-card-pressed');
  }, { passive: true });
  document.addEventListener('pointermove', function (event) {
    if (pressedCard && Math.hypot(event.clientX - pressedCard.x, event.clientY - pressedCard.y) > 12) releaseCard(event);
  }, { passive: true });
  window.addEventListener('pointerup', releaseCard, true);
  window.addEventListener('pointercancel', releaseCard, true);
  window.addEventListener('blur', releaseCard);

  /* ================= 主导航 ================= */
  var tabs = document.querySelectorAll('.tabbar .tab');
  var homeScreen = { page: 'info', panel: '', depth: 0, hierarchy: true };
  var shownScreen = homeScreen;
  var openDialogs = [];
  var nextDialogId = 0;
  var pendingRootPage;

  function openSubview(page, name) {
    page.querySelector('[data-section-menu]').hidden = Boolean(name);
    page.querySelectorAll('[data-subview]').forEach(function (panel) {
      panel.hidden = panel.dataset.subview !== name;
      if (!panel.hidden) panel.querySelector('h1').focus({ preventScroll: true });
    });
    if (name === 'schedule') showTodaySchedule();
  }

  function showScreen(screen) {
    var tab = Array.from(tabs).find(function (item) { return item.dataset.page === screen.page; });
    if (!tab) screen = homeScreen;
    var page = $('#page-' + screen.page);
    var isWeather = screen.page === 'info' && screen.panel === 'weather';
    if (screen.panel && !isWeather && !page.querySelector('[data-subview="' + CSS.escape(screen.panel) + '"]')) {
      screen = Object.assign({}, screen, { panel: '' });
    }
    var todo = screen.todoId && todos.find(function (item) { return item.id === screen.todoId; });
    if (screen.todoId && !todo) {
      history.back();
      return;
    }
    if (shownScreen.page === screen.page && shownScreen.panel === screen.panel && shownScreen.todoId === screen.todoId) return;

    var previous = shownScreen;
    shownScreen = screen;
    tabs.forEach(function (item) {
      var selected = item.dataset.page === screen.page;
      item.classList.toggle('active', selected);
      if (selected) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    var weather = $('#page-weather');
    weather.hidden = !isWeather;
    document.querySelectorAll('.page').forEach(function (item) {
      item.classList.toggle('active', item === (isWeather ? weather : page));
    });
    if (screen.panel === 'todo-detail') renderTodoDetail(todo);
    if (screen.panel === 'todo-form') openTodoForm(todo);
    if (page.classList.contains('menu-page')) openSubview(page, screen.panel);
    if (screen.page === 'tools') renderTodos();
    window.scrollTo(0, 0);

    if (isWeather) window.MingJunWeatherView.open();
    else if (previous.page === screen.page && previous.panel) {
      var todoSelector = previous.todoId ? '[data-todo-id="' + CSS.escape(previous.todoId) + '"]' : '';
      var trigger = previous.panel === 'weather' ? $('#weather-stamp') :
        page.querySelector('[data-open-panel="' + CSS.escape(previous.panel) + '"]' + todoSelector);
      if (trigger?.getClientRects().length) trigger.focus({ preventScroll: true });
      else if (screen.page === 'tools' && !screen.panel) $('#manage-tool-visibility').focus({ preventScroll: true });
    }
  }

  function pushScreen(screen) {
    screen.depth = (history.state?.mingJun?.depth ?? shownScreen.depth) + 1;
    screen.hierarchy = true;
    history.pushState({ mingJun: screen }, '');
    showScreen(screen);
  }

  function setRootPage(page) {
    var screen = Object.assign({}, homeScreen, { page: page });
    history.replaceState({ mingJun: screen }, '');
    showScreen(screen);
  }

  document.addEventListener('click', function (event) {
    if (event.target.closest('.skip-link')) {
      event.preventDefault();
      $('#main-area').focus();
      return;
    }
    var tab = event.target.closest('.tabbar .tab');
    if (tab) {
      if (pendingRootPage) return;
      if (tab.dataset.page !== shownScreen.page) {
        var depth = history.state?.mingJun?.depth || 0;
        if (depth) {
          pendingRootPage = tab.dataset.page;
          history.go(-depth);
        } else setRootPage(tab.dataset.page);
        if (event.isTrusted) navigator.vibrate?.(18);
      } else if (shownScreen.panel) history.back();
      return;
    }
    var open = event.target.closest('[data-open-panel]');
    if (open) pushScreen({ page: shownScreen.page, panel: open.dataset.openPanel, todoId: open.dataset.todoId });
    else if (event.target.closest('#weather-stamp')) pushScreen({ page: 'info', panel: 'weather' });
    else if (event.target.closest('[data-panel-back], #weather-detail-back')) history.back();
  });

  document.addEventListener('app-dialog-open', function (event) {
    var dialog = event.target;
    var entry = { dialog: dialog, id: performance.timeOrigin + ':' + ++nextDialogId };
    openDialogs.push(entry);
    pushScreen({ page: shownScreen.page, panel: shownScreen.panel, todoId: shownScreen.todoId, dialog: entry.id });
    dialog.addEventListener('close', function () {
      var index = openDialogs.indexOf(entry);
      if (index !== -1) openDialogs.splice(index, 1);
      if (history.state?.mingJun?.dialog === entry.id) history.back();
    }, { once: true });
  });

  window.addEventListener('popstate', function (event) {
    var screen = event.state?.mingJun;
    if (pendingRootPage) {
      var page = pendingRootPage;
      pendingRootPage = null;
      setRootPage(page);
      return;
    }
    if (!screen?.hierarchy || screen.page !== shownScreen.page) {
      setRootPage(shownScreen.page);
      return;
    }
    if (screen.dialog && !openDialogs.some(function (entry) { return entry.id === screen.dialog; })) {
      history.back();
      return;
    }
    while (openDialogs.length && openDialogs[openDialogs.length - 1].id !== screen.dialog) {
      var dialog = openDialogs[openDialogs.length - 1].dialog;
      if (dialog.open && dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
      if (dialog.open) {
        history.forward();
        return;
      }
      openDialogs.pop();
    }
    showScreen(screen);
  });

  /* ================= 工具目录 ================= */
  {
    const directory = $('#tool-directory');
    const manage = $('#manage-tool-visibility');
    const options = $('#tool-tag-options');
    const toolStatus = $('#tool-visibility-feedback');
    const toolEmpty = $('#tool-directory-empty');
    const storedHidden = store.get('hiddenTools', []);
    let hiddenTools = new Set(Array.isArray(storedHidden) ? storedHidden : []);
    let isManaging = false;
    const toolRows = Array.from(directory.querySelectorAll('[data-open-panel]'), function (entry) {
      var id = entry.dataset.openPanel;
      var name = entry.querySelector('.menu-label strong').textContent;
      var icon = entry.querySelector('.menu-symbol').innerHTML;
      var row = el('div', 'tool-option');
      var label = el('span');
      label.innerHTML = icon;
      label.append(name);
      var toggle = el('button', 'btn tool-visibility-toggle');
      toggle.type = 'button';
      row.append(label, toggle);
      options.appendChild(row);
      toggle.addEventListener('click', function () {
        var wasHidden = hiddenTools.has(id);
        var next = new Set(hiddenTools);
        if (wasHidden) next.delete(id);
        else next.add(id);
        if (!store.set('hiddenTools', Array.from(next))) {
          toolStatus.textContent = '保存失败，请检查浏览器存储权限。';
          return;
        }
        hiddenTools = next;
        renderToolVisibility();
        showSuccess(toolStatus, (wasHidden ? '已显示' : '已隐藏') + name + '。');
      });
      return { id: id, name: name, entry: entry, toggle: toggle };
    });

    function renderToolVisibility() {
      toolRows.forEach(function (tool) {
        var visible = !hiddenTools.has(tool.id);
        var action = visible ? '移除' : '添加';
        tool.entry.hidden = !visible;
        tool.toggle.textContent = action;
        tool.toggle.setAttribute('aria-label', action + tool.name);
      });
      directory.querySelectorAll('.tool-group').forEach(function (group) {
        group.hidden = !group.querySelector('.menu-row:not([hidden])');
      });
      directory.hidden = isManaging;
      options.hidden = !isManaging;
      toolEmpty.hidden = isManaging || toolRows.some(function (tool) { return !tool.entry.hidden; });
    }

    manage.addEventListener('click', function () {
      isManaging = !isManaging;
      manage.innerHTML = svgIcon(isManaging ? 'check' : 'gear');
      manage.title = isManaging ? '完成' : '管理工具';
      manage.setAttribute('aria-label', manage.title);
      manage.setAttribute('aria-expanded', String(isManaging));
      toolStatus.textContent = '';
      renderToolVisibility();
    });
    renderToolVisibility();
  }

  var savedTheme = store.get('theme', 'system');
  var theme = AppTheme.migrate(savedTheme);
  if (theme !== savedTheme) store.set('theme', theme);
  if (!AppTheme.isValid(theme)) theme = 'system';
  var systemTheme = window.matchMedia('(prefers-color-scheme: dark)');

  function renderTheme() {
    AppTheme.apply(theme, systemTheme.matches);
    $('[name="mingjun-theme"][value="' + theme + '"]').checked = true;
    $('#theme-current').textContent = AppTheme.labels[theme];
  }

  document.querySelectorAll('[name="mingjun-theme"]').forEach(function (option) {
    option.addEventListener('change', function () {
      if (store.set('theme', option.value)) {
        theme = option.value;
        $('#theme-feedback').textContent = '';
      } else {
        $('#theme-feedback').textContent = '主题保存失败，请检查浏览器存储权限。';
      }
      renderTheme();
    });
  });
  systemTheme.addEventListener('change', function () {
    if (theme === 'system') renderTheme();
  });
  renderTheme();

  /* ================= 个人资料 ================= */
  var profile = store.get('profile', {
    name: '明军',
    tagline: '保持好奇，持续行动'
  });

  var profileName = $('#profile-name');
  var profileTagline = $('#profile-tagline');
  var profileAvatar = $('#profile-avatar');
  var menuAvatar = $('#menu-profile-avatar');
  var menuTagline = $('#menu-profile-tagline');
  var defaultAvatar = profileAvatar.getAttribute('src');
  var avatarFile = $('#profile-photo');
  var profileSave = $('#profile-save');
  var profileFeedback = $('#profile-feedback');
  var draftAvatar = DataBackup.isProfileAvatar(profile.avatar) ? profile.avatar : '';
  var avatarReadId = 0;
  profileName.value = profile.name;
  profileTagline.value = profile.tagline || '';
  $('#menu-profile-name').textContent = profile.name;
  menuTagline.textContent = profileTagline.value || '添加个性签名';
  [profileAvatar, menuAvatar].forEach(function (image) {
    image.addEventListener('error', function () {
      var source = image.getAttribute('src');
      if (source === defaultAvatar) return;
      if (image === profileAvatar && source === draftAvatar) draftAvatar = '';
      image.src = defaultAvatar;
    });
  });
  profileAvatar.src = menuAvatar.src = draftAvatar || defaultAvatar;

  $('#profile-avatar-pick').addEventListener('click', function () { avatarFile.click(); });
  avatarFile.addEventListener('change', async function () {
    var file = avatarFile.files[0];
    if (!file) return;
    avatarFile.value = '';
    var readId = ++avatarReadId;
    if (!/^image\/(png|jpeg|webp|heic|heif|gif|avif)$/.test(file.type) || file.size > 15 * 1024 * 1024) {
      profileSave.disabled = false;
      profileFeedback.textContent = '请选择 15MB 以内的照片。';
      return;
    }
    profileSave.disabled = true;
    profileFeedback.textContent = '正在读取头像…';
    var photoUrl = URL.createObjectURL(file);
    try {
      var photo = new Image();
      photo.src = photoUrl;
      await photo.decode();
      if (readId !== avatarReadId) return;
      var side = Math.min(photo.naturalWidth, photo.naturalHeight);
      var canvas = el('canvas');
      canvas.width = canvas.height = 256;
      var context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, 256, 256);
      context.drawImage(photo, (photo.naturalWidth - side) / 2, (photo.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
      var avatar = canvas.toDataURL('image/jpeg', 0.88);
      if (!DataBackup.isProfileAvatar(avatar)) throw new Error('头像生成失败');
      draftAvatar = avatar;
      profileAvatar.src = draftAvatar;
      profileFeedback.textContent = '';
    } catch (error) {
      if (readId === avatarReadId) profileFeedback.textContent = '无法读取这张照片，请换一张 PNG 或 JPG 图片。';
    } finally {
      URL.revokeObjectURL(photoUrl);
      if (readId === avatarReadId) profileSave.disabled = false;
    }
  });
  $('#profile-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var name = profileName.value.trim();
    if (!name) {
      profileFeedback.textContent = '请填写名字。';
      profileName.focus();
      return;
    }
    var next = Object.assign({}, profile, { name: name, tagline: profileTagline.value.trim() });
    if (draftAvatar) next.avatar = draftAvatar;
    else delete next.avatar;
    if (!store.set('profile', next)) {
      profileFeedback.textContent = '资料保存失败，请检查浏览器存储权限。';
      return;
    }
    profile = next;
    profileName.value = profile.name;
    profileTagline.value = profile.tagline;
    $('#menu-profile-name').textContent = profile.name;
    menuTagline.textContent = profile.tagline || '添加个性签名';
    menuAvatar.src = draftAvatar || defaultAvatar;
    profileFeedback.textContent = '';
    event.currentTarget.closest('[data-subview]').querySelector('[data-panel-back]').click();
  });

  /* ================= 生活日历 ================= */
  var calendarNow = new Date();
  var calendarYear = calendarNow.getFullYear();
  var calendarMonth = calendarNow.getMonth() + 1;
  var calendarSelected = calendarNow.getDate();
  var birthdays = store.get('birthdays', []);
  var personalEvents = store.get('personalEvents', []);
  var weekdays = '日一二三四五六';
  var calendarRecordFeedback = $('#calendar-record-feedback');

  function renderToday(today) {
    var year = today.getFullYear();
    var month = today.getMonth() + 1;
    var day = today.getDate();
    var info = LifeCalendar.getDayInfo(year, month, day);
    var almanac = LifeCalendar.getDailyAlmanac(year, month, day);
    $('#home-date').dateTime = info.key;
    $('#home-date-day').textContent = today.getDate();
    $('#home-date-label').textContent = month + '月 · 周' + weekdays[today.getDay()];
    $('#daily-almanac-lunar').textContent = '农历 ' + info.lunar;
    $('#daily-almanac-yi').textContent = almanac.yi.join('、') || '无宜事项';
    $('#daily-almanac-ji').textContent = almanac.ji.join('、') || '无忌事项';
    var terms = window.AlmanacTermDescriptions;
    $('#daily-almanac-details').hidden = !terms;
    if (terms) {
      ['yi', 'ji'].forEach(function (type) {
        var list = $('#daily-almanac-' + type + '-guide');
        list.replaceChildren();
        var entries = almanac[type].length ? almanac[type] : ['无所列事项'];
        entries.forEach(function (term) {
          var row = el('div');
          var name = el('dt');
          name.textContent = term;
          var description = el('dd');
          description.textContent = terms[term] || '黄历未另列条目。';
          row.append(name, description);
          list.appendChild(row);
        });
      });
    }

    var culture = window.TodayCulture?.forDate(today);
    document.querySelectorAll('[data-culture]').forEach(function (card) {
      var item = culture?.[card.dataset.culture];
      card.hidden = !item;
      if (!item) return;
      card.querySelector('[data-title]').textContent = item.title;
      card.querySelector('[data-subtitle]').textContent = item.subtitle;
      card.querySelector('[data-description]').textContent = item.description;
      var excerpt = card.querySelector('[data-excerpt]');
      if (excerpt) excerpt.textContent = item.excerpt;
      var source = card.querySelector('[data-source]');
      source.href = item.url;
      source.textContent = item.source;
    });

    var anniversary = window.CalendarAnniversaries?.[info.key.slice(5)];
    $('#calendar-history').hidden = !anniversary;
    if (anniversary) {
      $('#calendar-history-year').textContent = anniversary[0];
      $('#calendar-history-title').textContent = anniversary[1];
      $('#calendar-history-description').textContent = anniversary[2];
      var historySource = $('#calendar-history-source');
      historySource.href = anniversary[3] || 'https://zh.wikipedia.org/zh-cn/' +
        encodeURIComponent('Wikipedia:历史上的今天/' + month + '月' + day + '日');
      historySource.textContent = anniversary[3] ? '查看史料来源' : '来源：中文维基百科';
      $('#calendar-history-license').hidden = Boolean(anniversary[3]);
    }
  }

  function renderCalendar() {
    calendarRecordFeedback.textContent = '';
    var today = new Date();
    var todayKey = LifeCalendar.getDayInfo(today.getFullYear(), today.getMonth() + 1, today.getDate()).key;
    var selected = LifeCalendar.getDayInfo(calendarYear, calendarMonth, calendarSelected);
    var selectedEntries = LifeCalendar.getPersonalEntries(selected.key, birthdays, personalEvents);
    var selectedFestivals = LifeCalendar.getFestivalDetails(selected);
    $('#calendar-month').textContent = calendarYear + ' 年 ' + calendarMonth + ' 月';
    var grid = $('#calendar-grid');
    grid.setAttribute('aria-label', calendarYear + '年' + calendarMonth + '月日期');
    grid.innerHTML = '';
    LifeCalendar.getMonthDays(calendarYear, calendarMonth).forEach(function (info) {
      if (!info) {
        var blank = el('span', 'calendar-blank');
        blank.setAttribute('aria-hidden', 'true');
        grid.appendChild(blank);
        return;
      }
      var button = el('button', 'calendar-day');
      var personal = LifeCalendar.getPersonalEntries(info.key, birthdays, personalEvents);
      button.type = 'button';
      button.dataset.date = info.key;
      button.classList.toggle('is-today', info.key === todayKey);
      button.classList.toggle('is-selected', info.key === selected.key);
      button.classList.toggle('is-weekend', info.weekday === 0 || info.weekday === 6);
      button.classList.toggle('has-event', info.events.length > 0);
      button.classList.toggle('has-personal', personal.length > 0);
      button.setAttribute('aria-pressed', String(info.key === selected.key));
      if (info.key === todayKey) button.setAttribute('aria-current', 'date');
      var description = info.key + '，农历' + info.lunar;
      if (info.events.length) description += '，' + info.events.join('、');
      if (personal.length) description += '，' + personal.map(function (entry) { return entry.title; }).join('、');
      if (info.holiday) description += '，' + info.holiday + '放假';
      if (info.workday) description += '，调休补班';
      button.setAttribute('aria-label', description);
      var number = el('span', 'calendar-number');
      number.textContent = info.day;
      var label = el('span', 'calendar-day-label');
      label.textContent = personal.length ? personal[0].title : info.events[0] || info.lunarShort;
      button.appendChild(number);
      button.appendChild(label);
      if (info.holiday || info.workday) {
        var badge = el('span', 'calendar-badge ' + (info.holiday ? 'badge-holiday' : 'badge-workday'));
        badge.textContent = info.holiday ? '休' : '班';
        button.appendChild(badge);
      }
      button.addEventListener('click', function () {
        calendarSelected = info.day;
        renderCalendar();
        grid.querySelector('[data-date="' + info.key + '"]').focus({ preventScroll: true });
      });
      grid.appendChild(button);
    });
    var detail = $('#calendar-detail');
    detail.innerHTML = '';
    var heading = el('h2');
    heading.tabIndex = -1;
    heading.textContent = calendarMonth + '月' + calendarSelected + '日 · 周' + weekdays[selected.weekday];
    if (selected.key === todayKey) heading.textContent += ' · 今天';
    var lunar = el('p', 'calendar-lunar');
    lunar.textContent = '农历 ' + selected.lunar;
    var detailHeading = el('div', 'calendar-detail-heading');
    detailHeading.appendChild(heading);
    detailHeading.appendChild(lunar);
    detail.appendChild(detailHeading);
    if (selected.holiday || selected.workday) {
      var status = el('p', 'calendar-status');
      status.textContent = selected.holiday ? selected.holiday + '假期 · 休息日' : '调休补班 · 工作日';
      detail.appendChild(status);
    }
    if (selectedFestivals.length) {
      var festivalList = el('ul', 'calendar-festivals');
      selectedFestivals.forEach(function (festival) {
        var item = el('li');
        var name = el('h3');
        name.textContent = festival.name;
        var description = el('p');
        description.textContent = festival.description;
        item.appendChild(name);
        item.appendChild(description);
        festivalList.appendChild(item);
      });
      detail.appendChild(festivalList);
    } else if (!selectedEntries.length) {
      var emptyNotice = el('p', 'calendar-events');
      emptyNotice.textContent = '暂无安排';
      detail.appendChild(emptyNotice);
    }
    if (selectedEntries.length) {
      var dayList = el('ul', 'day-events');
      selectedEntries.forEach(function (entry) {
        var item = el('li');
        var content = el('div');
        var title = el('h3');
        title.textContent = entry.title;
        content.appendChild(title);
        if (entry.note) {
          var note = el('p');
          note.textContent = entry.note;
          content.appendChild(note);
        }
        var remove = el('button', 'icon-btn calendar-record-delete');
        remove.type = 'button';
        remove.innerHTML = svgIcon('close');
        remove.title = '删除「' + entry.title + '」';
        remove.setAttribute('aria-label', remove.title);
        remove.addEventListener('click', function () { removeCalendarEntry(entry); });
        item.appendChild(content);
        item.appendChild(remove);
        dayList.appendChild(item);
      });
      detail.appendChild(dayList);
    }
  }

  function changeCalendarMonth(offset) {
    var date = new Date(calendarYear, calendarMonth - 1 + offset, 1);
    calendarYear = date.getFullYear();
    calendarMonth = date.getMonth() + 1;
    calendarSelected = 1;
    renderCalendar();
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      $('#calendar-grid').animate([
        { opacity: 0.3, transform: 'translateX(' + (offset > 0 ? 8 : -8) + 'px)' },
        { opacity: 1, transform: 'translateX(0)' }
      ], { duration: 180, easing: 'ease-out' });
    }
  }

  $('#calendar-prev').addEventListener('click', function () { changeCalendarMonth(-1); });
  $('#calendar-next').addEventListener('click', function () { changeCalendarMonth(1); });

  /* ================= 好友生日与事件 ================= */
  LifeCalendar.lunarMonthNames.forEach(function (name, index) {
    var option = el('option');
    option.value = index + 1;
    option.textContent = name;
    $('#birthday-month').appendChild(option);
  });
  LifeCalendar.lunarDayNames.forEach(function (name, index) {
    var option = el('option');
    option.value = index + 1;
    option.textContent = name;
    $('#birthday-day').appendChild(option);
  });

  function jumpToCalendar(key) {
    var parts = key.split('-').map(Number);
    calendarYear = parts[0];
    calendarMonth = parts[1];
    calendarSelected = parts[2];
    renderCalendar();
    $('#calendar-grid').querySelector('[data-date="' + key + '"]').focus({ preventScroll: true });
    $('.calendar-section').scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start'
    });
  }

  var lifeEntryDialog = $('#life-entry-dialog');
  var lifeEntryFeedback = $('#life-entry-feedback');
  var calendarEventSuccess = $('#calendar-event-success');
  var calendarEventSuccessTimer;

  function savePersonalRecords(key, records, feedback) {
    try {
      localStorage.setItem(key, JSON.stringify(records));
      return true;
    } catch (error) {
      (feedback || lifeEntryFeedback).textContent = '保存失败，请检查浏览器是否允许本地存储后重试。';
      return false;
    }
  }

  function addBirthday(record) {
    var added = Object.assign({ id: crypto.randomUUID() }, record);
    var next = store.get('birthdays', birthdays).concat(added);
    if (!savePersonalRecords('birthdays', next)) return false;
    birthdays = next;
    renderCalendar();
    return true;
  }

  function addCalendarEvents(events) {
    var added = events.map(function (event) { return Object.assign({ id: crypto.randomUUID() }, event); });
    var next = store.get('personalEvents', personalEvents).concat(added);
    if (!savePersonalRecords('personalEvents', next)) return false;
    personalEvents = next;
    renderCalendar();
    return true;
  }

  async function removeCalendarEntry(entry) {
    var isBirthday = entry.type === 'birthday';
    var details = isBirthday ? '这条每年重复的生日记录会被移除。' : '删除后无法撤销。';
    if (!await AppDialogs.confirmDelete('删除「' + entry.title + '」？', details)) return;
    var key = isBirthday ? 'birthdays' : 'personalEvents';
    var records = store.get(key, isBirthday ? birthdays : personalEvents);
    var next = records.filter(function (record) { return record.id !== entry.id; });
    if (next.length === records.length) return;
    if (!savePersonalRecords(key, next, calendarRecordFeedback)) return;
    if (isBirthday) {
      birthdays = next;
    } else {
      personalEvents = next;
    }
    renderCalendar();
    calendarRecordFeedback.textContent = '已删除「' + entry.title + '」。';
    $('#calendar-detail h2').focus({ preventScroll: true });
  }

  function openPersonalEntry(kind) {
    var isBirthday = kind === 'birthday';
    $('#life-entry-title').textContent = isBirthday ? '添加好友生日' : '添加事件';
    $('#birthday-form').hidden = !isBirthday;
    $('#event-form').hidden = isBirthday;
    if (!isBirthday) $('#event-date').value = LifeCalendar.getDayInfo(calendarYear, calendarMonth, calendarSelected).key;
    lifeEntryFeedback.textContent = '';
    AppDialogs.openForm(lifeEntryDialog, true);
  }

  $('#birthday-open').addEventListener('click', function () { openPersonalEntry('birthday'); });
  $('#event-open').addEventListener('click', function () { openPersonalEntry('event'); });
  $('#life-entry-close').addEventListener('click', function () { lifeEntryDialog.close(); });

  $('#birthday-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var name = $('#birthday-name').value.trim();
    if (!name) { lifeEntryFeedback.textContent = '请填写好友姓名'; return; }
    var record = {
      name: name,
      month: Number($('#birthday-month').value), day: Number($('#birthday-day').value),
      leap: $('#birthday-leap').checked, note: $('#birthday-note').value.trim()
    };
    if (!addBirthday(record)) return;
    event.target.reset();
    showSuccess(lifeEntryFeedback, '已保存“' + name + '”的农历生日');
  });

  $('#event-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var title = $('#event-title').value.trim();
    if (!title) { lifeEntryFeedback.textContent = '请填写事件名称'; return; }
    var record = { title: title, date: $('#event-date').value, note: $('#event-note').value.trim() };
    if (!addCalendarEvents([record])) return;
    event.target.reset();
    lifeEntryDialog.close();
    showSuccess(calendarEventSuccess, '事件添加成功');
    window.clearTimeout(calendarEventSuccessTimer);
    calendarEventSuccessTimer = window.setTimeout(function () {
      calendarEventSuccess.textContent = '';
    }, 3500);
  });

  /* ================= 常用链接 ================= */
  var links = store.get('links', [
    { title: 'GitHub', url: 'https://github.com' },
    { title: '哔哩哔哩', url: 'https://www.bilibili.com' }
  ]);
  var linkList = $('#link-list');

  function renderLinks() {
    linkList.innerHTML = '';
    if (!links.length) {
      var empty = el('li', 'list-empty');
      empty.textContent = '暂无链接';
      linkList.appendChild(empty);
    }
    links.forEach(function (link, i) {
      var li = el('li', 'link-item');
      li.dataset.linkIndex = i;
      var icon = el('span', 'link-icon');
      icon.innerHTML = svgIcon('link');
      var a = el('a');
      if (DataBackup.isLinkUrl(link.url)) a.href = link.url;
      a.draggable = false;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = link.title;
      var small = el('small');
      small.textContent = link.url;
      a.appendChild(small);
      var actions = el('div', 'link-actions');
      var copy = el('button', 'icon-btn link-copy copy-btn');
      copy.title = '复制网址';
      copy.setAttribute('aria-label', '复制网址');
      copy.innerHTML = svgIcon('copy');
      copy.addEventListener('click', function () { copyText(link.url, copy); });
      var del = el('button', 'icon-btn link-del');
      del.title = '删除链接';
      del.setAttribute('aria-label', '删除链接');
      del.innerHTML = svgIcon('trash');
      del.addEventListener('click', async function () {
        if (!await AppDialogs.confirmDelete('删除「' + link.title + '」？')) return;
        var position = links.indexOf(link);
        if (position < 0) return;
        var next = links.slice();
        next.splice(position, 1);
        if (!store.set('links', next)) {
          $('#info-feedback').textContent = '删除失败，请检查浏览器本地存储权限后重试。';
          return;
        }
        links = next;
        renderLinks();
        showSuccess($('#info-feedback'), '链接已删除。');
        $('#link-add-open').focus({ preventScroll: true });
      });
      li.appendChild(icon);
      li.appendChild(a);
      actions.appendChild(copy);
      actions.appendChild(del);
      li.appendChild(actions);
      linkList.appendChild(li);
    });
  }

  $('#link-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var title = $('#link-title').value.trim();
    var url = $('#link-url').value.trim();
    if (!title || !url) { $('#link-form-feedback').textContent = '请填写名称和网址。'; return; }
    if (!DataBackup.isLinkUrl(url)) { $('#link-form-feedback').textContent = '请填写受支持的网址。'; return; }
    var next = links.concat([{ title: title, url: url }]);
    if (!store.set('links', next)) { $('#link-form-feedback').textContent = '保存失败，请检查浏览器本地存储权限后重试。'; return; }
    links = next;
    e.target.reset();
    renderLinks();
    $('#link-dialog').close();
    showSuccess($('#info-feedback'), '链接已添加。');
  });

  $('#link-add-open').addEventListener('click', function () {
    $('#link-form').reset();
    $('#link-form-feedback').textContent = '';
    AppDialogs.openForm($('#link-dialog'), true);
  });
  $('#link-dialog-close').addEventListener('click', function () { $('#link-dialog').close(); });

  LinkReorder.init(linkList, {
    move: function (from, to) {
      if (from === to || from < 0 || to < 0 || from >= links.length || to >= links.length) return false;
      var next = links.slice();
      next.splice(to, 0, next.splice(from, 1)[0]);
      if (!store.set('links', next)) { $('#info-feedback').textContent = '排序保存失败，原顺序未修改。'; return false; }
      links = next;
      renderLinks();
      showSuccess($('#info-feedback'), '链接顺序已更新。');
      return true;
    }
  });

  /* ================= 信息分段切换 ================= */
  var infoTabs = $('#info-tabs');
  var segments = infoTabs.querySelectorAll('[data-tool]');
  segments.forEach(function (seg) {
    seg.addEventListener('click', function () {
      var selected = seg.dataset.tool;
      if (selected === infoTabs.dataset.selected) return;
      infoTabs.dataset.selected = selected;
      segments.forEach(function (tab) {
        setSelectedTab(tab, tab === seg);
        $('#' + tab.getAttribute('aria-controls')).classList.toggle('active', tab === seg);
      });
      if (selected === 'today') renderToday(new Date());
    });
  });

  function setSelectedTab(tab, selected) {
    tab.classList.toggle('active', selected);
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }

  document.querySelectorAll('.segmented[role="tablist"]').forEach(function (list) {
    var buttons = Array.from(list.querySelectorAll('[role="tab"]'));
    buttons.forEach(function (button) { setSelectedTab(button, button.classList.contains('active')); });
    list.addEventListener('keydown', function (event) {
      var index = buttons.indexOf(event.target);
      if (index === -1) return;
      if (event.key === 'ArrowLeft') index = (index - 1 + buttons.length) % buttons.length;
      else if (event.key === 'ArrowRight') index = (index + 1) % buttons.length;
      else if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = buttons.length - 1;
      else return;
      event.preventDefault();
      buttons[index].click();
      buttons[index].focus();
    });
  });

  /* ================= 待办 ================= */
  var todoList = $('#todo-list');
  var todoArchive = $('#todo-archive');
  var todoArchiveList = $('#todo-archive-list');
  var todoTitle = $('#todo-title');
  var todoDetails = $('#todo-details');
  var todoInputs = $('#todo-item-inputs');
  var todoChecklist = $('#todo-checklist');
  var todoFormFeedback = $('#todo-add-feedback');
  var todoDetailFeedback = $('#todo-detail-feedback');
  var todoArchiveTimer;
  var todos = loadTodos();

  function newTodoId() {
    return crypto.getRandomValues(new Uint32Array(4)).join('-');
  }

  function loadTodos() {
    var saved = store.get('todos', []);
    var normalized = TodoManager.normalize(saved, new Date().toISOString(), newTodoId);
    if (JSON.stringify(normalized) !== JSON.stringify(saved) && !store.set('todos', normalized)) {
      $('#todo-feedback').textContent = '无法更新待办，请检查浏览器本地存储权限。';
    }
    return normalized;
  }

  function saveTodos(next, feedback) {
    next = TodoManager.normalize(next, new Date().toISOString(), newTodoId);
    if (!store.set('todos', next)) {
      feedback.textContent = '保存失败，请检查浏览器本地存储权限后重试。';
      return false;
    }
    todos = next;
    feedback.textContent = '';
    renderTodos();
    return true;
  }

  function renderTodos() {
    clearTimeout(todoArchiveTimer);
    var now = new Date();
    var groups = TodoManager.partition(todos, now.toISOString());
    todoList.replaceChildren();
    todoArchiveList.replaceChildren();
    todoArchive.hidden = !groups.archived.length;
    $('#todo-archive-summary').textContent = '已归档（' + groups.archived.length + '）';
    if (!groups.archived.length) todoArchive.open = false;
    if (!groups.active.length) {
      var empty = el('li', 'list-empty');
      empty.textContent = '暂无待办';
      todoList.appendChild(empty);
    }
    for (var list of [todoList, todoArchiveList]) {
      for (var todo of list === todoList ? groups.active : groups.archived) {
        var row = el('li');
        var card = el('button', 'item todo-card');
        card.type = 'button';
        card.dataset.openPanel = 'todo-detail';
        card.dataset.todoId = todo.id;
        var title = el('span', 'item-text');
        title.textContent = todo.text;
        var arrow = el('span');
        arrow.innerHTML = svgIcon('next');
        card.append(title, arrow);
        row.appendChild(card);
        list.appendChild(row);
      }
    }
    var nextArchive = Infinity;
    groups.active.forEach(function (todo) {
      if (!todo.done) return;
      var remaining = Date.parse(todo.completedAt) + 604800000 - now.getTime();
      if (remaining > 0) nextArchive = Math.min(nextArchive, remaining);
    });
    if (isFinite(nextArchive)) todoArchiveTimer = setTimeout(renderTodos, Math.min(nextArchive, 2147483647));
  }

  function todoCheck(done) {
    var label = el('label', 'todo-check');
    var box = el('input');
    box.type = 'checkbox';
    box.checked = done;
    var mark = el('span', 'todo-check-mark');
    mark.setAttribute('aria-hidden', 'true');
    label.append(box, mark);
    return label;
  }

  function renderTodoDetail(todo) {
    $('#heading-todo-detail').textContent = todo.text;
    $('#todo-edit').dataset.todoId = todo.id;
    var note = $('#todo-legacy-details');
    note.textContent = todo.details || '';
    note.hidden = !todo.details;
    todoDetailFeedback.textContent = '';
    todoChecklist.replaceChildren();
    var items = todo.items?.length ? todo.items : [{ text: '完成此待办', done: todo.done }];
    items.forEach(function (item, index) {
      var row = el('li');
      var label = todoCheck(item.done);
      var text = el('span', 'todo-check-text');
      text.textContent = item.text;
      label.appendChild(text);
      var box = label.querySelector('input');
      box.addEventListener('change', function () {
        var position = todos.findIndex(function (entry) { return entry.id === todo.id; });
        if (position < 0) return;
        var now = new Date().toISOString();
        var current = todos[position];
        var next;
        if (current.items?.length) {
          var updated = current.items.map(function (entry, number) {
            return index === number ? Object.assign({}, entry, { done: box.checked }) : entry;
          });
          next = TodoManager.updateChecklist(todos, position, updated, now);
        } else next = TodoManager.toggle(todos, position, now);
        if (!saveTodos(next, todoDetailFeedback)) box.checked = !box.checked;
      });
      row.appendChild(label);
      todoChecklist.appendChild(row);
    });
  }

  function appendTodoItemInput(item) {
    var row = el('li', 'todo-edit-item');
    var check = todoCheck(item.done);
    var entry = el('label', 'entry-field');
    var field = el('input', 'todo-item-text');
    field.type = 'text';
    field.placeholder = ' ';
    field.maxLength = Math.max(200, item.text.length);
    field.required = true;
    field.value = item.text;
    var label = el('span');
    label.textContent = '待办事项';
    entry.append(field, label);
    var checkBox = check.querySelector('input');
    checkBox.setAttribute('aria-label', '完成此事项');
    var remove = el('button', 'icon-btn danger');
    remove.type = 'button';
    remove.setAttribute('aria-label', '移除此事项');
    remove.innerHTML = svgIcon('close');
    remove.addEventListener('click', function () {
      var neighbor = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      (neighbor?.querySelector('.todo-item-text') || $('#todo-item-add')).focus();
    });
    row.append(check, entry, remove);
    todoInputs.appendChild(row);
    return field;
  }

  function openTodoForm(todo) {
    $('#heading-todo-form').textContent = todo ? '编辑待办' : '添加待办';
    todoTitle.value = todo?.text || '';
    todoTitle.maxLength = Math.max(80, todoTitle.value.length);
    todoDetails.value = todo?.details || '';
    todoDetails.maxLength = Math.max(1000, todoDetails.value.length);
    $('#todo-notes-label').hidden = !todo?.details;
    todoFormFeedback.textContent = '';
    todoInputs.replaceChildren();
    var items = todo ? (todo.items || []) : [{ text: '', done: false }];
    items.forEach(appendTodoItemInput);
  }

  $('#todo-item-add').addEventListener('click', function () {
    appendTodoItemInput({ text: '', done: false }).focus();
  });

  $('#todo-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var text = todoTitle.value.trim();
    if (!text) {
      todoFormFeedback.textContent = '请填写标题。';
      todoTitle.focus();
      return;
    }
    var position = todos.findIndex(function (todo) { return todo.id === shownScreen.todoId; });
    var existing = todos[position];
    if (shownScreen.todoId && !existing) {
      todoFormFeedback.textContent = '这条待办已删除。';
      return;
    }
    if ((!existing || existing.items?.length) && !todoInputs.children.length) {
      todoFormFeedback.textContent = '请至少添加一项待办事项。';
      $('#todo-item-add').focus();
      return;
    }
    var items = [];
    for (var row of todoInputs.children) {
      var field = row.querySelector('.todo-item-text');
      var item = { text: field.value.trim(), done: row.querySelector('input[type="checkbox"]').checked };
      if (!item.text) {
        todoFormFeedback.textContent = '请填写待办事项。';
        field.focus();
        return;
      }
      items.push(item);
    }

    var todo = Object.assign({}, existing || { id: newTodoId(), done: false }, { text: text });
    if (todoDetails.value.trim()) todo.details = todoDetails.value.trim();
    else delete todo.details;
    var next = todos.slice();
    if (existing) next[position] = todo;
    else { next.unshift(todo); position = 0; }
    if (items.length) next = TodoManager.updateChecklist(next, position, items, new Date().toISOString());
    if (saveTodos(next, todoFormFeedback)) {
      if (!existing) showSuccess($('#todo-feedback'), '待办已添加。');
      history.back();
    }
  });

  $('#todo-delete').addEventListener('click', async function () {
    var todo = todos.find(function (item) { return item.id === shownScreen.todoId; });
    if (!todo || !await AppDialogs.confirmDelete('删除「' + todo.text + '」？')) return;
    var next = todos.filter(function (item) { return item.id !== todo.id; });
    if (saveTodos(next, todoDetailFeedback)) showSuccess($('#todo-feedback'), '待办已删除。');
  });

  window.addEventListener('storage', function (event) {
    if (event.key === 'todos') {
      todos = loadTodos();
      renderTodos();
      if (shownScreen.panel === 'todo-detail') {
        var todo = todos.find(function (item) { return item.id === shownScreen.todoId; });
        if (todo) renderTodoDetail(todo);
        else history.back();
      }
    }
    if (event.key === 'birthdays' || event.key === 'personalEvents') {
      birthdays = store.get('birthdays', []);
      personalEvents = store.get('personalEvents', []);
      renderCalendar();
    }
  });

  /* ================= 课表 ================= */
  var PERIODS = ScheduleDate.periodTimes;

  function weekRange(a, b) {
    var list = [];
    for (var w = a; w <= b; w++) list.push(w);
    return list;
  }

  // 2026–2027 学年第一学期 · 武鸣校区（第10周起剩余课程）
  var defaultCourses = [
    { name: '大数据与商务智能', teacher: '邹帆', day: 1, periods: [3, 4, 5], weeks: weekRange(10, 13), room: 'A-210', color: 'orange' },
    { name: '运营管理', teacher: '杨从平', day: 1, periods: [6, 7, 8], weeks: [10], room: 'A-210', color: 'green' },
    { name: '运营管理', teacher: '杨从平', day: 2, periods: [1, 2], weeks: [10], room: 'A-210', color: 'green' },
    { name: '大数据与商务智能', teacher: '邹帆', day: 2, periods: [3, 4, 5], weeks: weekRange(10, 13), room: 'B-313', color: 'orange' },
    { name: '跨境电子商务', teacher: '尹叶青', day: 3, periods: [3, 4, 5], weeks: weekRange(10, 16), room: 'B412', roomWeek10: 'A-306', color: 'teal' },
    { name: '统计学', teacher: '陈桃红', day: 3, periods: [6, 7, 8], weeks: weekRange(12, 16), room: 'A-209', color: 'red' },
    { name: '统计学', teacher: '陈桃红', day: 4, periods: [3, 4, 5], weeks: weekRange(11, 16), room: 'A-209', color: 'red' },
    { name: '战略管理', teacher: '余琨岳', day: 4, periods: [6, 7], weeks: weekRange(10, 12), room: 'A-208', color: 'green' },
    { name: '统计学', teacher: '陈桃红', day: 5, periods: [3, 4, 5], weeks: weekRange(11, 16), room: 'A-209', color: 'red' },
    { name: '战略管理', teacher: '余琨岳', day: 5, periods: [8, 9], weeks: weekRange(10, 12), room: 'A-208', color: 'green' }
  ];

  function readSchedule() {
    var importedSchedule = store.get('importedSchedule', null);
    if (importedSchedule && importedSchedule.version === 1 && Array.isArray(importedSchedule.courses) && importedSchedule.courses.length) {
      return importedSchedule;
    }
    return { version: 1, courses: defaultCourses };
  }
  var scheduleData = readSchedule();
  var WEEK_MIN, WEEK_MAX;
  function updateScheduleBounds() {
    var currentWeek = Math.min(60, Math.max(1, ScheduleDate.getCurrent(new Date()).week));
    WEEK_MIN = currentWeek;
    WEEK_MAX = currentWeek;
    scheduleData.courses.forEach(function (course) {
      course.weeks.forEach(function (week) {
        WEEK_MIN = Math.min(WEEK_MIN, week);
        WEEK_MAX = Math.max(WEEK_MAX, week);
      });
    });
  }
  updateScheduleBounds();
  var currentSchedule = ScheduleDate.getCurrent(new Date());
  var scheduleWeek = Math.min(60, Math.max(1, currentSchedule.week));
  var scheduleDay = currentSchedule.day;
  var scheduleOutsideTerm = currentSchedule.week < 1 || currentSchedule.week > 60;
  var scheduleDateKey = new Date().toDateString();
  var scheduleDayTabs = document.querySelectorAll('.day-tabs [data-day]');
  var scheduleList = $('#schedule-list');

  function showTodaySchedule() {
    var now = new Date();
    currentSchedule = ScheduleDate.getCurrent(now);
    scheduleWeek = Math.min(60, Math.max(1, currentSchedule.week));
    scheduleDay = currentSchedule.day;
    scheduleOutsideTerm = currentSchedule.week < 1 || currentSchedule.week > 60;
    scheduleDateKey = now.toDateString();
    updateScheduleBounds();
    renderSchedule();
  }

  function periodText(course) {
    if (course.time) return '第' + ScheduleImport.formatRanges(course.periods) + '节 · ' + course.time;
    var groups = [];
    course.periods.forEach(function (period) {
      var previous = groups[groups.length - 1];
      if (previous && period === previous[previous.length - 1] + 1) previous.push(period);
      else groups.push([period]);
    });
    return groups.map(function (group) {
      var first = group[0];
      var last = group[group.length - 1];
      var start = scheduleData.periodTimes?.[first] || PERIODS[first];
      var end = scheduleData.periodTimes?.[last] || PERIODS[last];
      var range = first === last ? first : first + '–' + last;
      return '第' + range + '节 · ' + start.slice(0, 5) + '–' + end.slice(-5);
    }).join('；');
  }

  function renderSchedule() {
    $('#week-label').textContent = scheduleOutsideTerm ? '本学期外' : '第' + scheduleWeek + '周';
    $('#week-prev').disabled = scheduleOutsideTerm ? scheduleWeek === 1 : scheduleWeek <= WEEK_MIN;
    $('#week-next').disabled = scheduleOutsideTerm ? scheduleWeek === 60 : scheduleWeek >= WEEK_MAX;
    var today = !scheduleOutsideTerm && scheduleWeek === currentSchedule.week ? currentSchedule.day : 0;
    scheduleDayTabs.forEach(function (tab) {
      var day = Number(tab.dataset.day);
      setSelectedTab(tab, day === scheduleDay);
      if (day === today) tab.setAttribute('aria-current', 'date');
      else tab.removeAttribute('aria-current');
    });
    $('#schedule-day-panel').setAttribute('aria-labelledby', 'schedule-day-' + scheduleDay);
    var courses = scheduleOutsideTerm ? [] : scheduleData.courses.filter(function (course) {
      return course.day === scheduleDay && course.weeks.includes(scheduleWeek);
    }).sort(function (a, b) { return a.periods[0] - b.periods[0]; });
    if (!courses.length) {
      var empty = el('li', 'schedule-empty');
      empty.textContent = '这一天没有课';
      scheduleList.replaceChildren(empty);
      return;
    }
    var list = document.createDocumentFragment();
    courses.forEach(function (course) {
      var item = el('li', 'item course-item course-' + course.color);
      var details = el('div', 'item-text');
      var name = el('strong', 'course-name');
      name.textContent = course.name;
      var time = el('div', 'course-time');
      time.textContent = periodText(course);
      var meta = el('div', 'item-meta');
      meta.textContent = (course.teacher ? course.teacher + ' · ' : '') + '第' + ScheduleImport.formatRanges(course.weeks) + '周';
      details.append(name, time, meta);
      item.appendChild(details);
      var roomName = scheduleWeek === 10 && course.roomWeek10 ? course.roomWeek10 : course.room;
      if (roomName) {
        var room = el('div', 'course-room');
        room.textContent = roomName;
        if (course.roomWeek10) {
          var tag = el('div', 'course-tag');
          tag.textContent = '教室有变';
          room.appendChild(tag);
        }
        item.appendChild(room);
      }
      list.appendChild(item);
    });
    scheduleList.replaceChildren(list);
  }

  $('#week-prev').addEventListener('click', function () {
    if (scheduleOutsideTerm || scheduleWeek > WEEK_MIN) {
      if (!scheduleOutsideTerm) scheduleWeek--;
      scheduleOutsideTerm = false;
      store.set('scheduleWeek', scheduleWeek);
      renderSchedule();
    }
  });
  $('#week-next').addEventListener('click', function () {
    if (scheduleOutsideTerm || scheduleWeek < WEEK_MAX) {
      if (!scheduleOutsideTerm) scheduleWeek++;
      scheduleOutsideTerm = false;
      store.set('scheduleWeek', scheduleWeek);
      renderSchedule();
    }
  });
  scheduleDayTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      scheduleDay = Number(tab.dataset.day);
      renderSchedule();
    });
  });
  SchedulePhotoImport.init({
    getSchedule: function () { return scheduleData; },
    save: function (courses, periodTimes) {
      var nextSchedule = { version: 1, courses: courses };
      if (Object.keys(periodTimes).length) nextSchedule.periodTimes = periodTimes;
      localStorage.setItem('importedSchedule', JSON.stringify(nextSchedule));
      scheduleData = nextSchedule;
      showSuccess($('#schedule-feedback'), '课表已更新，共 ' + courses.length + ' 条课程。');
      $('#schedule-feedback').hidden = false;
      showTodaySchedule();
    }
  });

  /* ================= 账号本 ================= */
  var accounts = store.get('accounts', []);
  var accountList = $('#account-list');
  var accountSearch = $('#account-search');
  var accountSearchToggle = $('#account-search-toggle');

  function setAccountSearch(open) {
    accountSearch.hidden = !open;
    accountSearchToggle.setAttribute('aria-expanded', String(open));
    accountSearchToggle.title = open ? '收起搜索' : '搜索账号';
    accountSearchToggle.setAttribute('aria-label', accountSearchToggle.title);
    accountSearchToggle.innerHTML = svgIcon(open ? 'close' : 'search');
    if (!open) {
      accountSearch.value = '';
      renderAccounts();
    }
    (open ? accountSearch : accountSearchToggle).focus({ preventScroll: true });
  }

  accountSearchToggle.addEventListener('click', function () { setAccountSearch(accountSearch.hidden); });
  accountSearch.addEventListener('input', renderAccounts);
  accountSearch.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    setAccountSearch(false);
  });
  var totpUpdaters = [];
  var editingAccountIndex = -1;

  /* TOTP（兼容谷歌验证器）：Base32 解码 + HMAC-SHA1 */
  function base32Decode(str) {
    var alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    var clean = String(str).replace(/[\s=]+/g, '').toUpperCase();
    var bits = 0, value = 0, out = [];
    for (var i = 0; i < clean.length; i++) {
      var idx = alphabet.indexOf(clean[i]);
      if (idx === -1) return null;
      value = (value << 5) | idx;
      bits += 5;
      if (bits >= 8) {
        out.push((value >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    return out.length ? new Uint8Array(out) : null;
  }

  function totpCode(secretBytes, step) {
    return crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
      .then(function (key) {
        var buf = new ArrayBuffer(8);
        new DataView(buf).setUint32(4, step);
        return crypto.subtle.sign('HMAC', key, buf);
      })
      .then(function (sig) {
        var h = new Uint8Array(sig);
        var off = h[h.length - 1] & 0xf;
        var num = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
        return ('000000' + (num % 1000000)).slice(-6);
      });
  }

  function tickTotp() {
    var now = Math.floor(Date.now() / 1000);
    var step = Math.floor(now / 30);
    var remain = 30 - (now % 30);
    totpUpdaters.forEach(function (u) { u(step, remain); });
  }

  function copyText(text, btn) {
    var feedback = $(btn.closest('#tool-account') ? '#account-feedback' : '#info-feedback');
    function done() {
      btn.innerHTML = svgIcon('check');
      btn.classList.add('copied');
      showSuccess(feedback, btn.title.replace(/^复制/, '') + '已复制。');
      setTimeout(function () {
        btn.innerHTML = svgIcon('copy');
        btn.classList.remove('copied');
      }, 1200);
    }
    function failed() { feedback.textContent = '复制失败，请重试。'; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text, done, failed); });
    } else {
      legacyCopy(text, done, failed);
    }
  }

  function legacyCopy(text, done, failed) {
    var ta = el('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { if (document.execCommand('copy')) done(); else failed(); } catch (e) { failed(); }
    document.body.removeChild(ta);
  }

  function renderAccounts() {
    accountList.innerHTML = '';
    totpUpdaters = [];
    var query = accountSearch.value.trim().toLowerCase();
    accounts.forEach(function (acc, i) {
      if (query && !acc.site.toLowerCase().includes(query) && !acc.user.toLowerCase().includes(query)) return;
      var li = el('li', 'item account-item');
      var wrap = el('div', 'item-text');
      var site = el('div', 'account-site');
      site.textContent = acc.site;
      var user = el('span', 'account-user');
      user.textContent = acc.user;
      var userLine = el('div', 'account-line');
      userLine.append('账号：', user);
      var pass = el('span', 'account-pass');
      pass.textContent = '••••••';
      var passLine = el('div', 'account-line');
      passLine.append('密码：', pass);
      wrap.appendChild(site);
      wrap.appendChild(userLine);
      wrap.appendChild(passLine);

      var copyCode = null;
      if (acc.secret) {
        var secretBytes = base32Decode(acc.secret);
        if (secretBytes) {
          var totpRow = el('div', 'totp-row');
          var codeEl = el('span', 'totp-code');
          codeEl.textContent = '------';
          var remainEl = el('span', 'totp-remain');
          totpRow.appendChild(codeEl);
          totpRow.appendChild(remainEl);
          wrap.appendChild(totpRow);
          var lastStep = -1;
          totpUpdaters.push(function (step, remain) {
            remainEl.textContent = remain + 's';
            remainEl.classList.toggle('urgent', remain <= 5);
            if (step !== lastStep) {
              lastStep = step;
              totpCode(secretBytes, step).then(function (code) {
                codeEl.textContent = code.slice(0, 3) + ' ' + code.slice(3);
              });
            }
          });
          copyCode = true;
        }
      }

      var actions = el('div', 'account-actions');

      var copyUser = el('button', 'icon-btn copy-btn copy-user');
      copyUser.title = '复制账号';
      copyUser.setAttribute('aria-label', '复制账号');
      copyUser.innerHTML = svgIcon('copy');
      copyUser.addEventListener('click', function () { copyText(acc.user, copyUser); });

      var copyPass = el('button', 'icon-btn copy-btn copy-pass');
      copyPass.title = '复制密码';
      copyPass.setAttribute('aria-label', '复制密码');
      copyPass.innerHTML = svgIcon('copy');
      copyPass.addEventListener('click', function () { copyText(acc.pass, copyPass); });

      if (copyCode) {
        var secretBytesForCopy = base32Decode(acc.secret);
        var cc = el('button', 'icon-btn copy-btn totp-copy');
        cc.title = '复制验证码';
        cc.setAttribute('aria-label', '复制验证码');
        cc.innerHTML = svgIcon('copy');
        cc.addEventListener('click', function () {
          var step = Math.floor(Date.now() / 1000 / 30);
          totpCode(secretBytesForCopy, step).then(function (code) { copyText(code, cc); });
        });
        actions.appendChild(cc);
      }

      var visible = false;
      var eye = el('button', 'icon-btn');
      eye.title = '显示 / 隐藏密码';
      eye.setAttribute('aria-label', '显示或隐藏密码');
      eye.innerHTML = svgIcon('eye');
      eye.addEventListener('click', function () {
        visible = !visible;
        pass.textContent = visible ? acc.pass : '••••••';
        eye.innerHTML = svgIcon(visible ? 'eye-off' : 'eye');
      });

      var edit = el('button', 'icon-btn account-edit');
      edit.title = '修改账号';
      edit.setAttribute('aria-label', '修改账号');
      edit.innerHTML = svgIcon('edit');
      edit.addEventListener('click', function () { openAccountDialog(i); });

      var del = el('button', 'icon-btn danger');
      del.title = '删除账号';
      del.setAttribute('aria-label', '删除账号');
      del.innerHTML = svgIcon('trash');
      del.addEventListener('click', async function () {
        if (!await AppDialogs.confirmDelete('删除这条账号记录？')) return;
        var position = accounts.indexOf(acc);
        if (position < 0) return;
        var next = accounts.slice();
        next.splice(position, 1);
        if (!saveAccounts(next)) {
          $('#account-feedback').textContent = '删除失败，请检查浏览器本地存储权限后重试。';
          return;
        }
        showSuccess($('#account-feedback'), '账号已删除。');
        $('#account-add-open').focus({ preventScroll: true });
      });

      actions.appendChild(copyUser);
      actions.appendChild(copyPass);
      actions.appendChild(eye);
      actions.appendChild(edit);
      actions.appendChild(del);
      li.appendChild(wrap);
      li.appendChild(actions);
      accountList.appendChild(li);
    });
    if (!accountList.childElementCount) {
      var empty = el('li', 'list-empty');
      empty.textContent = query ? '没有匹配的账号' : '暂无账号';
      accountList.appendChild(empty);
    }
    tickTotp();
  }

  function saveAccounts(next) {
    if (!store.set('accounts', next)) return false;
    accounts = next;
    renderAccounts();
    return true;
  }

  var accountDialog = $('#account-dialog');
  var accountForm = $('#account-form');
  var accountPassword = $('#account-pass');

  accountForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var site = $('#account-site').value.trim();
    var user = $('#account-user').value.trim();
    var pass = accountPassword.value;
    var secret = $('#account-secret').value.trim();
    if (!site || !user || !pass) { $('#account-form-feedback').textContent = '请填写名称、账号和密码。'; return; }
    if (secret && !base32Decode(secret)) {
      $('#account-form-feedback').textContent = '2FA 密钥格式不正确，请检查后重试。';
      return;
    }
    var entry = { site: site, user: user, pass: pass };
    if (secret) entry.secret = secret.replace(/\s+/g, '').toUpperCase();
    var isEditing = editingAccountIndex >= 0;
    var next = isEditing ? accounts.slice() : [entry].concat(accounts);
    if (isEditing) next[editingAccountIndex] = entry;
    if (!saveAccounts(next)) { $('#account-form-feedback').textContent = '保存失败，请检查浏览器本地存储权限后重试。'; return; }
    accountDialog.close();
    showSuccess($('#account-feedback'), isEditing ? '账号已修改。' : '账号已添加。');
  });

  function openAccountDialog(index) {
    if (accountDialog.open) return;
    var account = index >= 0 ? accounts[index] : null;
    editingAccountIndex = account ? index : -1;
    accountForm.reset();
    $('#account-form-feedback').textContent = '';
    $('#account-dialog-title').textContent = account ? '修改账号' : '添加账号';
    $('#account-save').textContent = editingAccountIndex >= 0 ? '保存修改' : '保存账号';
    if (account) {
      $('#account-site').value = account.site;
      $('#account-user').value = account.user;
      accountPassword.value = account.pass;
      $('#account-secret').value = account.secret || '';
    }
    AppDialogs.openForm(accountDialog, !account);
  }

  $('#account-add-open').addEventListener('click', function () {
    openAccountDialog(-1);
  });
  $('#account-dialog-close').addEventListener('click', function () {
    accountDialog.close();
  });
  accountDialog.addEventListener('close', function () {
    editingAccountIndex = -1;
    accountForm.reset();
    $('#account-form-feedback').textContent = '';
  });

  /* ================= 初始化 ================= */
  var dateRefreshTimer;
  function refreshDateViews() {
    if (document.hidden) return;
    renderTodos();
    var now = new Date();
    var dateKey = now.toDateString();
    if (dateKey !== calendarNow.toDateString()) {
      if (calendarYear === calendarNow.getFullYear() && calendarMonth === calendarNow.getMonth() + 1 &&
          calendarSelected === calendarNow.getDate()) {
        calendarYear = now.getFullYear();
        calendarMonth = now.getMonth() + 1;
        calendarSelected = now.getDate();
      }
      calendarNow = now;
      renderToday(now);
      renderCalendar();
    }
    if (dateKey !== scheduleDateKey) showTodaySchedule();
    clearTimeout(dateRefreshTimer);
    var nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    dateRefreshTimer = setTimeout(refreshDateViews, nextDay.getTime() - now.getTime() + 50);
  }
  window.addEventListener('focus', refreshDateViews);
  window.addEventListener('pageshow', refreshDateViews);
  document.addEventListener('visibilitychange', refreshDateViews);
  BackupUI.init({
    getData: function () {
      var chatHistory = store.get('chatHistory', []).flatMap(function (chat) {
        var messages = chat.messages.filter(function (message) { return !message.ledger; });
        if (messages.length === chat.messages.length) return [chat];
        return messages.length ? [Object.assign({}, chat, { messages: messages })] : [];
      });
      return {
        profile: profile, links: links, todos: todos, scheduleWeek: scheduleWeek,
        accounts: accounts, birthdays: birthdays, personalEvents: personalEvents,
        importedSchedule: scheduleData,
        library: store.get('library', []), memory: store.get('memory', ''),
        chatHistory: chatHistory, theme: theme
      };
    }
  });
  QuickEventCapture.init({
    save: function (events) {
      if (!addCalendarEvents(events)) throw new Error('日程保存失败');
    },
    reveal: jumpToCalendar
  });
  var savedScreen = history.state?.mingJun;
  var startScreen = savedScreen?.hierarchy ? savedScreen : Object.assign({}, homeScreen, { page: savedScreen?.page || 'info' });
  history.replaceState({ mingJun: startScreen }, '');
  showScreen(startScreen);
  if (startScreen.dialog) history.back();
  MobileSwipes.init({
    canGoBack: function () { return history.state?.mingJun?.depth > 0; },
    goBack: function () { history.back(); }
  });
  FixedViewport.init();
  renderCalendar();
  renderToday(calendarNow);
  renderLinks();
  renderTodos();
  renderSchedule();
  refreshDateViews();
  renderAccounts();
  tickTotp();
  setInterval(tickTotp, 1000);
})();
