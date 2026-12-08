const test = require('node:test');
const assert = require('node:assert/strict');
const forecast = require('./Applexddd_天气预报_20261207_v1.0.js');

const seconds = value => Date.parse(value) / 1000;

test('小时预报从当前时刻后开始并限 24 条，日预报沿用 API 的本地日历', async t => {
  const now = seconds('2026-12-07T10:23:00Z');
  const hour = seconds('2026-12-07T09:00:00Z');
  const firstDay = seconds('2026-12-06T16:00:00Z');
  const hours = Array.from({ length: 48 }, (_, i) => hour + i * 3600);
  t.mock.method(Date, 'now', () => now * 1000);
  const controller = new AbortController();
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    assert.equal(url.origin + url.pathname, 'https://api.open-meteo.com/v1/forecast');
    assert.equal(url.searchParams.get('latitude'), '23.16');
    assert.equal(url.searchParams.get('longitude'), '108.27');
    assert.equal(url.searchParams.get('timezone'), 'auto');
    assert.equal(url.searchParams.get('timeformat'), 'unixtime');
    assert.equal(url.searchParams.get('forecast_days'), '7');
    assert.equal(options.signal, controller.signal);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    return { ok: true, json: async () => ({
      timezone: 'Asia/Shanghai',
      utc_offset_seconds: 28800,
      current: {
        time: now - 180, temperature_2m: 20.6, weather_code: 2, apparent_temperature: 19.4,
        relative_humidity_2m: 68, wind_speed_10m: 12.7, wind_direction_10m: 80, precipitation: 0
      },
      hourly: {
        time: hours, temperature_2m: hours.map((_, i) => i), weather_code: [0, 1, 3],
        precipitation_probability: [null, null, 18]
      },
      daily: {
        time: Array.from({ length: 7 }, (_, i) => firstDay + i * 86400), weather_code: [61],
        temperature_2m_max: [23.3], temperature_2m_min: [9.9], precipitation_probability_max: [37]
      }
    }) };
  });
  const result = await forecast.fetch({ latitude: 23.16, longitude: 108.27 }, { signal: controller.signal });
  assert.equal(result.observedAt, (now - 180) * 1000);
  assert.equal(result.timezone, 'Asia/Shanghai');
  assert.equal(result.utcOffsetSeconds, 28800);
  assert.equal(result.temperature, 20.6);
  assert.equal(result.apparentTemperature, 19.4);
  assert.equal(result.relativeHumidity, 68);
  assert.equal(result.windSpeed, 12.7);
  assert.equal(result.windDirection, 80);
  assert.equal(result.precipitation, 0);
  assert.equal(result.hourly.length, 24);
  assert.deepEqual(result.hourly[0], { time: hours[2] * 1000, temperature: 2, weatherCode: 3, rainProbability: 18 });
  assert.equal(result.hourly[23].time, hours[25] * 1000);
  assert.equal(result.hourly[1].rainProbability, null);
  assert.equal(result.daily.length, 7);
  assert.deepEqual(result.daily[0], { time: firstDay * 1000, date: '2026-12-07', weatherCode: 61,
    high: 23.3, low: 9.9, rainProbability: 37 });
  assert.equal(result.daily[6].date, '2026-12-13');
});

test('小时标签依照目的地的夏令时变化，同一时区跨天按本地钟点显示', () => {
  assert.equal(forecast.formatTime(Date.parse('2026-03-08T06:00:00Z'), 'America/New_York'), '01:00');
  assert.equal(forecast.formatTime(Date.parse('2026-03-08T07:00:00Z'), 'America/New_York'), '03:00');
  assert.equal(forecast.formatTime(Date.parse('2026-12-07T16:00:00Z'), 'Asia/Shanghai'), '00:00');
  assert.equal(forecast.describeWeather(96), '雷雨冰雹');
  assert.equal(forecast.describeWeather(null), '—');
});
