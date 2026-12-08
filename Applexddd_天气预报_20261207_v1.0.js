(function (root) {
  'use strict';

  const weatherNames = {
    0: '晴', 1: '大致晴朗', 2: '局部多云', 3: '阴', 45: '雾', 48: '雾凇',
    51: '小毛毛雨', 53: '毛毛雨', 55: '密集毛毛雨', 56: '冻毛毛雨', 57: '冻毛毛雨',
    61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨',
    71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒', 80: '阵雨', 81: '阵雨', 82: '强阵雨',
    85: '阵雪', 86: '强阵雪', 95: '雷雨', 96: '雷雨冰雹', 99: '雷雨冰雹'
  };
  const timeFormatters = new Map();
  const metric = value => Number.isFinite(value) ? value : null;
  const weatherCode = value => Number.isInteger(value) ? value : null;
  const timestamp = value => Number.isSafeInteger(value) && Math.abs(value) <= 8.64e12 ? value * 1000 : null;

  function describeWeather(code) {
    return Number.isInteger(code) ? weatherNames[code] || '天气未知' : '—';
  }

  function timeFormatter(timezone) {
    if (!timeFormatters.has(timezone)) {
      timeFormatters.set(timezone, new Intl.DateTimeFormat('zh-CN', {
        timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }));
    }
    return timeFormatters.get(timezone);
  }

  function formatTime(time, timezone) {
    return timeFormatter(timezone).format(time);
  }

  async function fetchForecast(region, { signal } = {}) {
    const params = new URLSearchParams({
      latitude: region.latitude, longitude: region.longitude, timezone: 'auto', timeformat: 'unixtime', forecast_days: '7',
      current: 'temperature_2m,weather_code,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,precipitation',
      hourly: 'temperature_2m,weather_code,precipitation_probability',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
    });
    const response = await root.fetch('https://api.open-meteo.com/v1/forecast?' + params, {
      signal, referrerPolicy: 'no-referrer', credentials: 'omit'
    });
    if (!response.ok) throw new Error('天气请求失败');
    const data = await response.json();
    const { current, hourly, daily, timezone, utc_offset_seconds: utcOffsetSeconds } = data;
    const observedAt = timestamp(current?.time);
    const temperature = metric(current?.temperature_2m);
    const code = weatherCode(current?.weather_code);
    if (observedAt === null || temperature === null || code === null || typeof timezone !== 'string' ||
        !Number.isInteger(utcOffsetSeconds) || !Array.isArray(hourly?.time) || !Array.isArray(daily?.time)) {
      throw new Error('天气数据不完整');
    }
    timeFormatter(timezone);
    const expectedHours = [];
    const now = Date.now();
    hourly.time.forEach((seconds, i) => {
      const time = timestamp(seconds);
      if (time === null || time < now || expectedHours.length >= 24) return;
      expectedHours.push({
        time, temperature: metric(hourly.temperature_2m?.[i]), weatherCode: weatherCode(hourly.weather_code?.[i]),
        rainProbability: metric(hourly.precipitation_probability?.[i])
      });
    });
    const expectedDays = [];
    daily.time.slice(0, 7).forEach((seconds, i) => {
      const time = timestamp(seconds);
      if (time === null) return;
      // Open-Meteo 将日历日边界按响应的固定偏移编码为时间戳。
      const date = new Date(time + utcOffsetSeconds * 1000).toISOString().slice(0, 10);
      expectedDays.push({
        time, date, weatherCode: weatherCode(daily.weather_code?.[i]), high: metric(daily.temperature_2m_max?.[i]),
        low: metric(daily.temperature_2m_min?.[i]), rainProbability: metric(daily.precipitation_probability_max?.[i])
      });
    });
    return {
      observedAt, timezone, utcOffsetSeconds, temperature, weatherCode: code,
      apparentTemperature: metric(current.apparent_temperature), relativeHumidity: metric(current.relative_humidity_2m),
      windSpeed: metric(current.wind_speed_10m), windDirection: metric(current.wind_direction_10m),
      precipitation: metric(current.precipitation), hourly: expectedHours, daily: expectedDays
    };
  }

  const api = { fetch: fetchForecast, describeWeather, formatTime };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MingJunWeatherForecast = api;
})(typeof window === 'object' ? window : globalThis);
