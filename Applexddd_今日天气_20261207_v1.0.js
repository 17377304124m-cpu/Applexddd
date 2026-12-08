(function () {
  'use strict';

  const forecast = window.MingJunWeatherForecast;
  const regionsApi = window.MingJunWeatherRegions;
  const byId = id => document.getElementById(id);
  const home = byId('page-info');
  const detail = byId('page-weather');
  const stamp = byId('weather-stamp');
  const temperature = byId('weather-temperature');
  const condition = byId('weather-condition');
  const notice = byId('weather-notice');
  const detailPlace = byId('weather-detail-place');
  const detailTemperature = byId('weather-detail-temp');
  const detailCondition = byId('weather-detail-condition');
  const detailRange = byId('weather-detail-high-low');
  const detailZone = byId('weather-detail-zone');
  const detailUpdated = byId('weather-detail-updated');
  const detailNotice = byId('weather-detail-notice');
  const hourlyList = byId('weather-detail-hourly');
  const dailyList = byId('weather-detail-daily');
  const metrics = byId('weather-detail-metrics');
  const regionTabs = byId('weather-region-tabs');
  const dialog = byId('weather-region-dialog');
  const openRegion = byId('weather-region-open');
  const search = byId('weather-region-search');
  const query = byId('weather-query');
  const results = byId('weather-region-results');
  const message = byId('weather-region-message');
  const locate = byId('weather-locate');
  const selection = byId('weather-region-selected');
  const apply = byId('weather-region-apply');

  const defaultRegion = {
    id: 'cn:450110', name: '武鸣区', district: '南宁市', admin: '广西壮族自治区',
    latitude: 23.16, longitude: 108.27
  };
  const regionKey = 'mingjunWeatherRegion';
  const regionsKey = 'mingjunWeatherRegions';
  const forecastKey = 'mingjunWeatherForecast';
  const refreshTime = 15 * 60 * 1000;
  const cacheTime = 2 * 60 * 60 * 1000;
  const read = key => {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  };
  const write = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  };
  const validRegion = item => item && typeof item.name === 'string' &&
    Number.isFinite(item.latitude) && Math.abs(item.latitude) <= 90 &&
    Number.isFinite(item.longitude) && Math.abs(item.longitude) <= 180;
  const samePoint = (a, b) => a?.latitude === b.latitude && a.longitude === b.longitude;
  const regionId = item => String(item.id ?? item.latitude + ',' + item.longitude);
  const shortName = item => item.name.split('·').at(-1).trim();
  const regionParts = item => [...new Set([item.admin, item.district, item.country]
    .filter(part => part && part !== item.name && part !== '中国'))];
  const regionName = item => [...regionParts(item), item.name].join(' · ');
  const saved = read(regionsKey);
  const legacy = read(regionKey);
  const regions = new Map([[regionId(defaultRegion), defaultRegion]]);
  const remembered = Array.isArray(saved?.regions) ? saved.regions : [legacy];
  remembered.filter(validRegion).forEach(item => {
    if (!samePoint(item, defaultRegion)) regions.set(regionId(item), item);
  });
  let region = regions.get(saved?.activeId) ||
    (validRegion(legacy) && regions.get(regionId(legacy))) || defaultRegion;
  let lastSavedId = regionId(region);
  const memoryForecasts = new Map();
  let nearby;
  let reading = cachedForecast(region);
  let forecastStatus = '';
  let forecastRequest;
  let searchRequest;
  let locationAttempt = 0;
  const pending = new Map();

  function fresh(record, maxAge) {
    if (!record || !Number.isFinite(record.temperature) || !Number.isInteger(record.weatherCode) ||
      !Number.isFinite(record.observedAt) || typeof record.timezone !== 'string') return false;
    const age = Date.now() - record.observedAt;
    if (age < -refreshTime || age > maxAge) return false;
    try {
      new Intl.DateTimeFormat('zh-CN', { timeZone: record.timezone });
      return true;
    } catch {
      return false;
    }
  }

  function cachedForecast(selected) {
    const record = memoryForecasts.get(regionId(selected)) || (!selected.nearby && read(forecastKey));
    return samePoint(record, selected) && fresh(record, cacheTime) ? record : null;
  }

  function element(tag, value, className) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function degrees(value) {
    return Number.isFinite(value) ? Math.round(value) + '°' : '—';
  }

  function range(day) {
    if (!Number.isFinite(day.low) && !Number.isFinite(day.high)) return '';
    return '低 ' + degrees(day.low) + ' / 高 ' + degrees(day.high);
  }

  function offsetLabel(seconds) {
    if (!Number.isFinite(seconds)) return '';
    const minutes = Math.abs(Math.round(seconds / 60));
    return 'UTC' + (seconds < 0 ? '−' : '+') +
      String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
  }

  function syncForecastView() {
    const label = reading ? forecast.describeWeather(reading.weatherCode) : (forecastStatus || '加载中');
    temperature.textContent = degrees(reading?.temperature);
    condition.textContent = label;
    notice.textContent = reading ? forecastStatus : '';
    stamp.setAttribute('aria-label', ['今日天气', reading && temperature.textContent, label, '查看天气详情'].filter(Boolean).join('，'));
    if (detail.hidden) return;

    detailPlace.textContent = regionName(region);
    detailTemperature.textContent = temperature.textContent;
    detailCondition.textContent = label;
    detailNotice.textContent = reading ? forecastStatus : '';
    detailZone.textContent = reading ? [reading.timezone, offsetLabel(reading.utcOffsetSeconds)].filter(Boolean).join(' · ') : '';
    detailUpdated.textContent = reading ? '当地 ' + forecast.formatTime(reading.observedAt, reading.timezone) + ' 更新' : '';
    detailUpdated.dateTime = reading ? new Date(reading.observedAt).toISOString() : '';

    const hours = (reading?.hourly || []).filter(item => item.time >= Date.now()).slice(0, 24);
    hourlyList.replaceChildren(...hours.map(item => {
      const row = element('li');
      const time = element('time', forecast.formatTime(item.time, reading.timezone));
      time.dateTime = new Date(item.time).toISOString();
      row.append(time, element('strong', degrees(item.temperature)), element('span', forecast.describeWeather(item.weatherCode)));
      if (Number.isFinite(item.rainProbability)) row.append(element('small', '降水 ' + item.rainProbability + '%'));
      return row;
    }));

    const localDate = reading && new Intl.DateTimeFormat('sv-SE', {
      timeZone: reading.timezone, year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(Date.now());
    const days = (reading?.daily || []).filter(item => item.date >= localDate);
    detailRange.textContent = days[0]?.date === localDate ? range(days[0]) : '';
    dailyList.replaceChildren(...days.map(item => {
      const row = element('li');
      const [, month, day] = item.date.split('-').map(Number);
      const time = element('time', item.date === localDate ? '今天' : month + '月' + day + '日', 'weather-day-date');
      time.dateTime = item.date;
      row.append(time, element('span', forecast.describeWeather(item.weatherCode), 'weather-day-condition'));
      row.append(element('span', range(item), 'weather-day-range'));
      if (Number.isFinite(item.rainProbability)) row.append(element('small', '降水 ' + item.rainProbability + '%', 'weather-day-rain'));
      return row;
    }));

    const directions = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
    const windDirection = Number.isFinite(reading?.windDirection) ? ' · ' +
      directions[Math.round(reading.windDirection / 45) % 8] + '风' : '';
    const values = reading ? [
      ['体感', reading.apparentTemperature, degrees(reading.apparentTemperature)],
      ['湿度', reading.relativeHumidity, reading.relativeHumidity + '%'],
      ['风速', reading.windSpeed, reading.windSpeed + ' km/h' + windDirection],
      ['降水量', reading.precipitation, reading.precipitation + ' mm']
    ] : [];
    metrics.replaceChildren(...values.filter(([, value]) => Number.isFinite(value)).map(([title, , value]) => {
      const item = element('div');
      item.append(element('dt', title), element('dd', value));
      return item;
    }));
  }

  async function refresh(force = false) {
    if (!force && (forecastRequest || (fresh(reading, refreshTime) && reading.hourly?.length))) return;
    forecastRequest?.abort();
    const selected = region;
    const controller = new AbortController();
    forecastRequest = controller;
    if (!fresh(reading, cacheTime)) {
      reading = null;
      forecastStatus = '';
      syncForecastView();
    }
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const data = await forecast.fetch(selected, { signal: controller.signal });
      if (forecastRequest !== controller) return;
      const record = { ...data, latitude: selected.latitude, longitude: selected.longitude };
      if (!fresh(record, cacheTime)) throw new Error('天气已过期');
      reading = record;
      memoryForecasts.set(regionId(selected), record);
      if (!selected.nearby) write(forecastKey, record);
      forecastStatus = '';
    } catch {
      if (forecastRequest !== controller) return;
      if (fresh(reading, cacheTime)) {
        forecastStatus = '缓存 · ' + forecast.formatTime(reading.observedAt, reading.timezone);
      } else {
        reading = null;
        forecastStatus = '暂不可用';
      }
    } finally {
      clearTimeout(timeout);
      if (forecastRequest === controller) {
        forecastRequest = null;
        syncForecastView();
      }
    }
  }

  function saveRegions() {
    if (!region.nearby) lastSavedId = regionId(region);
    if (!regions.has(lastSavedId)) lastSavedId = regionId(defaultRegion);
    write(regionsKey, { activeId: lastSavedId, regions: [...regions.values()] });
  }

  function renderRegions() {
    const places = nearby ? [...regions.values(), nearby] : [...regions.values()];
    regionTabs.replaceChildren(...places.map(item => {
      const id = regionId(item);
      const row = element('li', '', 'weather-region-chip');
      const button = element('button', shortName(item), 'weather-chip-select');
      button.type = 'button';
      button.dataset.regionId = id;
      button.title = regionName(item);
      button.setAttribute('aria-pressed', String(id === regionId(region)));
      row.append(button);
      if (id !== regionId(defaultRegion)) {
        const remove = element('button', '×', 'weather-chip-remove');
        remove.type = 'button';
        remove.dataset.removeRegion = id;
        remove.setAttribute('aria-label', '移除' + regionName(item));
        row.append(remove);
      }
      return row;
    }));
  }

  function selectRegion(selected) {
    const changed = region !== selected;
    region = selected;
    if (changed) {
      forecastRequest?.abort();
      forecastRequest = null;
      reading = cachedForecast(region);
      forecastStatus = '';
      hourlyList.scrollLeft = 0;
    }
    saveRegions();
    for (const button of regionTabs.querySelectorAll('.weather-chip-select')) {
      button.setAttribute('aria-pressed', String(button.dataset.regionId === regionId(region)));
    }
    syncForecastView();
    void refresh();
  }

  regionTabs.addEventListener('click', event => {
    const chip = event.target.closest('[data-region-id]');
    if (chip) {
      const selected = regions.get(chip.dataset.regionId) || nearby;
      if (selected) selectRegion(selected);
    }
    const remove = event.target.closest('[data-remove-region]');
    if (!remove) return;
    const id = remove.dataset.removeRegion;
    if (nearby && id === regionId(nearby)) nearby = null;
    regions.delete(id);
    memoryForecasts.delete(id);
    if (id === regionId(region)) selectRegion(regions.values().next().value);
    else saveRegions();
    renderRegions();
    regionTabs.querySelector('[aria-pressed="true"]').focus();
  });

  stamp.addEventListener('click', () => {
    home.classList.remove('active');
    detail.hidden = false;
    detail.classList.add('active');
    renderRegions();
    syncForecastView();
    window.scrollTo(0, 0);
    detail.querySelector('h1').focus({ preventScroll: true });
    void refresh();
  });
  byId('weather-detail-back').addEventListener('click', () => {
    detail.classList.remove('active');
    detail.hidden = true;
    home.classList.add('active');
    window.scrollTo(0, 0);
    stamp.focus({ preventScroll: true });
  });
  document.querySelector('.tabbar').addEventListener('click', event => {
    if (event.target.closest('.tab') && !detail.hidden) detail.hidden = true;
  });

  function matchingId(item) {
    const inDefaultRegion = item.name === defaultRegion.name &&
      Math.abs(item.latitude - defaultRegion.latitude) < 0.3 && Math.abs(item.longitude - defaultRegion.longitude) < 0.3;
    return inDefaultRegion ? regionId(defaultRegion) : regionId(item);
  }

  function renderSelection() {
    selection.hidden = !pending.size;
    selection.replaceChildren(...Array.from(pending, ([id, item]) => {
      const entry = element('li', shortName(item));
      const remove = element('button', '×', 'weather-selection-remove');
      remove.type = 'button';
      remove.setAttribute('aria-label', '取消选择' + regionName(item));
      remove.addEventListener('click', () => {
        pending.delete(id);
        for (const checkbox of results.querySelectorAll('input[type="checkbox"]')) {
          if (checkbox.value === id) checkbox.checked = false;
        }
        renderSelection();
        query.focus();
      });
      entry.append(remove);
      return entry;
    }));
    apply.disabled = !pending.size;
    apply.textContent = pending.size ? '添加所选（' + pending.size + '）' : '添加所选';
  }

  openRegion.addEventListener('click', () => dialog.showModal());
  byId('weather-region-close').addEventListener('click', () => dialog.close());
  byId('weather-default').addEventListener('click', () => {
    selectRegion(defaultRegion);
    dialog.close();
  });
  apply.addEventListener('click', () => {
    const added = [...pending.values()];
    if (!added.length) return;
    added.forEach(item => regions.set(regionId(item), item));
    selectRegion(added[0]);
    renderRegions();
    dialog.close();
    regionTabs.querySelector('[aria-pressed="true"]').focus();
  });
  dialog.addEventListener('close', () => {
    searchRequest?.abort();
    searchRequest = null;
    locationAttempt++;
    locate.disabled = false;
    message.textContent = '';
    results.replaceChildren();
    search.reset();
    pending.clear();
    renderSelection();
  });

  locate.addEventListener('click', () => {
    if (!navigator.geolocation) {
      message.textContent = '当前位置不可用，可以搜索城市或区县。';
      return;
    }
    const attempt = ++locationAttempt;
    locate.disabled = true;
    message.textContent = '正在定位…';
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!dialog.open || attempt !== locationAttempt) return;
      nearby = { id: 'nearby', name: '当前位置', latitude: Math.round(coords.latitude * 100) / 100,
        longitude: Math.round(coords.longitude * 100) / 100, nearby: true };
      selectRegion(nearby);
      renderRegions();
      dialog.close();
    }, () => {
      if (!dialog.open || attempt !== locationAttempt) return;
      locate.disabled = false;
      message.textContent = '未能定位当前地区，可以搜索城市或区县。';
    }, { enableHighAccuracy: false, maximumAge: 300000, timeout: 8000 });
  });

  search.addEventListener('submit', async event => {
    event.preventDefault();
    searchRequest?.abort();
    searchRequest = null;
    results.replaceChildren();
    const name = query.value.trim();
    if (name.length < 2) {
      message.textContent = '请至少输入两个字符。';
      return;
    }
    const controller = new AbortController();
    searchRequest = controller;
    message.textContent = '正在搜索…';
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const matches = (await regionsApi.search(name, { signal: controller.signal })).filter(validRegion);
      if (searchRequest !== controller || !dialog.open) return;
      message.textContent = matches.length ? '' : '没有找到该地区，可试试完整的区县名。';
      results.replaceChildren(...matches.map(item => {
        const id = matchingId(item);
        const alreadySaved = regions.has(id);
        const entry = element('li');
        const label = element('label', '', 'weather-region-choice');
        const checkbox = element('input');
        checkbox.type = 'checkbox';
        checkbox.value = id;
        checkbox.disabled = alreadySaved;
        checkbox.checked = alreadySaved || pending.has(id);
        const title = element('span');
        title.append(element('strong', item.name));
        const context = regionParts(item);
        if (alreadySaved) context.push('已添加');
        if (context.length) title.append(element('small', context.join(' · ')));
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) pending.set(id, item);
          else pending.delete(id);
          renderSelection();
        });
        label.append(checkbox, title);
        entry.append(label);
        return entry;
      }));
    } catch {
      if (searchRequest === controller && dialog.open) message.textContent = '暂时无法搜索，请检查网络后重试。';
    } finally {
      clearTimeout(timeout);
      if (searchRequest === controller) searchRequest = null;
    }
  });

  syncForecastView();
  void refresh();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
  window.addEventListener('online', () => void refresh(true));
  setInterval(() => { if (!document.hidden) void refresh(); }, refreshTime);
})();
