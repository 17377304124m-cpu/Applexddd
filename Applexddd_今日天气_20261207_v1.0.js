(function () {
  'use strict';

  const byId = id => document.getElementById(id);
  const stamp = byId('weather-stamp');
  const temperature = byId('weather-temperature');
  const condition = byId('weather-condition');
  const place = byId('weather-place');
  const notice = byId('weather-notice');
  const dialog = byId('weather-region-dialog');
  const search = byId('weather-region-search');
  const query = byId('weather-query');
  const results = byId('weather-region-results');
  const message = byId('weather-region-message');
  const locate = byId('weather-locate');
  const defaultRegion = { name: '南宁·武鸣', latitude: 23.16, longitude: 108.27 };
  const regionKey = 'mingjunWeatherRegion';
  const forecastKey = 'mingjunWeatherForecast';
  const refreshTime = 15 * 60 * 1000;
  const cacheTime = 2 * 60 * 60 * 1000;
  const weatherNames = {
    0: '晴', 1: '大致晴朗', 2: '局部多云', 3: '阴', 45: '雾', 48: '雾凇',
    51: '小毛毛雨', 53: '毛毛雨', 55: '密集毛毛雨', 56: '冻毛毛雨', 57: '冻毛毛雨',
    61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨',
    71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒', 80: '阵雨', 81: '阵雨', 82: '强阵雨',
    85: '阵雪', 86: '强阵雪', 95: '雷雨', 96: '雷雨冰雹', 99: '雷雨冰雹'
  };
  const read = key => {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  };
  const write = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  };
  const coordinatesAreValid = region => region && Number.isFinite(region.latitude) && Number.isFinite(region.longitude) &&
    Math.abs(region.latitude) <= 90 && Math.abs(region.longitude) <= 180;
  const saved = read(regionKey);
  let region = coordinatesAreValid(saved) && typeof saved.name === 'string' ? saved : defaultRegion;
  let reading = cachedForecast(region);
  let forecastRequest;
  let searchRequest;
  let locationAttempt = 0;

  function matchesForecast(record, selected) {
    return record?.latitude === selected.latitude && record.longitude === selected.longitude;
  }

  function fresh(record, maxAge) {
    if (!record || !Number.isFinite(record.temperature) || !Number.isInteger(record.weatherCode) ||
      !Number.isFinite(record.observedAt) || typeof record.timezone !== 'string') return false;
    const age = Date.now() - record.observedAt;
    if (age < -refreshTime || age > maxAge) return false;
    try {
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: record.timezone, dateStyle: 'short' });
      return day.format(record.observedAt) === day.format(Date.now());
    } catch {
      return false;
    }
  }

  function cachedForecast(selected) {
    const record = selected.nearby ? null : read(forecastKey);
    return matchesForecast(record, selected) && fresh(record, cacheTime) ? record : null;
  }

  function render(record, state = '') {
    temperature.textContent = record ? Math.round(record.temperature) + '°' : '—';
    condition.textContent = record ? (weatherNames[record.weatherCode] || '实况') : (state || '加载中');
    place.textContent = region.name;
    notice.textContent = record ? state : '';
    stamp.setAttribute('aria-label', `今日天气，${region.name}，${record ? temperature.textContent + ' ' : ''}${condition.textContent}，切换地区`);
  }

  async function request(url, params, controller) {
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(url + '?' + new URLSearchParams(params), {
        signal: controller.signal, referrerPolicy: 'no-referrer', credentials: 'omit'
      });
      if (!response.ok) throw new Error('请求失败');
      return await response.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  async function refresh(force = false) {
    if (!force && (forecastRequest || fresh(reading, refreshTime))) return;
    forecastRequest?.abort();
    const selected = region;
    const controller = new AbortController();
    forecastRequest = controller;
    if (!fresh(reading, cacheTime)) {
      reading = null;
      render(null);
    }
    try {
      const data = await request('https://api.open-meteo.com/v1/forecast', {
        latitude: selected.latitude, longitude: selected.longitude,
        current: 'temperature_2m,weather_code', timezone: 'auto', timeformat: 'unixtime', forecast_days: '1'
      }, controller);
      if (forecastRequest !== controller) return;
      const record = {
        latitude: selected.latitude, longitude: selected.longitude, temperature: data.current?.temperature_2m,
        weatherCode: data.current?.weather_code, timezone: data.timezone, observedAt: Number(data.current?.time) * 1000
      };
      if (!fresh(record, cacheTime)) throw new Error('天气已过期');
      reading = record;
      if (!selected.nearby) write(forecastKey, record);
      render(reading);
    } catch {
      if (forecastRequest !== controller) return;
      if (fresh(reading, cacheTime)) {
        const updated = new Intl.DateTimeFormat('zh-CN', {
          timeZone: reading.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
        }).format(reading.observedAt);
        render(reading, '缓存 · ' + updated);
      } else {
        reading = null;
        render(null, '暂不可用');
      }
    } finally {
      if (forecastRequest === controller) forecastRequest = null;
    }
  }

  function select(selected) {
    if (!selected.nearby) write(regionKey, selected);
    region = selected;
    reading = cachedForecast(region);
    render(reading);
    dialog.close();
    void refresh(true);
  }

  stamp.addEventListener('click', () => dialog.showModal());
  byId('weather-region-close').addEventListener('click', () => dialog.close());
  byId('weather-default').addEventListener('click', () => select(defaultRegion));
  dialog.addEventListener('close', () => {
    searchRequest?.abort();
    searchRequest = null;
    locationAttempt++;
    locate.disabled = false;
    message.textContent = '';
    results.replaceChildren();
    search.reset();
  });

  locate.addEventListener('click', () => {
    if (!navigator.geolocation) {
      message.textContent = '当前位置不可用，可以搜索城市。';
      return;
    }
    const attempt = ++locationAttempt;
    locate.disabled = true;
    message.textContent = '正在定位…';
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!dialog.open || attempt !== locationAttempt) return;
      select({ name: '当前位置', latitude: Math.round(coords.latitude * 100) / 100,
        longitude: Math.round(coords.longitude * 100) / 100, nearby: true });
    }, () => {
      if (!dialog.open || attempt !== locationAttempt) return;
      locate.disabled = false;
      message.textContent = '未能定位当前地区，可以搜索城市。';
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
    try {
      const data = await request('https://geocoding-api.open-meteo.com/v1/search', {
        name, count: '8', language: 'zh', format: 'json'
      }, controller);
      if (searchRequest !== controller || !dialog.open) return;
      const matches = (data.results || []).filter(item => coordinatesAreValid(item) && typeof item.name === 'string');
      message.textContent = matches.length ? '' : '没有匹配的地区，可换一个城市名。';
      for (const item of matches) {
        const description = [...new Set([item.admin1, item.admin2, item.country].filter(part => part && part !== item.name))].join(' · ');
        const entry = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn weather-region-result';
        button.textContent = item.name;
        if (description) {
          const extra = document.createElement('small');
          extra.textContent = description;
          button.append(extra);
        }
        button.addEventListener('click', () => select({
          name: item.admin1 && item.admin1 !== item.name ? item.admin1 + '·' + item.name : item.name,
          latitude: item.latitude, longitude: item.longitude
        }));
        entry.append(button);
        results.append(entry);
      }
    } catch {
      if (searchRequest === controller && dialog.open) message.textContent = '暂时无法搜索，请检查网络后重试。';
    } finally {
      if (searchRequest === controller) searchRequest = null;
    }
  });

  render(reading);
  void refresh();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
  window.addEventListener('online', () => void refresh(true));
  setInterval(() => { if (!document.hidden) void refresh(); }, refreshTime);
})();
