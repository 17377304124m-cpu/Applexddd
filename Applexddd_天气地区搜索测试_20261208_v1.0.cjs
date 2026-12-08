const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { runInNewContext } = require('node:vm');

async function searchWith(fetchOnline) {
  const script = path.join(__dirname, 'Applexddd_天气地区搜索_20261207_v1.0.js');
  const window = {};
  runInNewContext(await readFile(script, 'utf8'), {
    window, URL, URLSearchParams, document: { currentScript: { src: pathToFileURL(script) } },
    fetch: async (url, options) => {
      const address = new URL(url);
      if (address.protocol === 'file:') {
        return { ok: true, json: async () => JSON.parse(await readFile(address, 'utf8')) };
      }
      return fetchOnline(address, options);
    }
  }, { filename: script });
  return window.MingJunWeatherRegions.search;
}

test('离线地区索引可在同名县区之间按行政区划搜索', async () => {
  const search = await searchWith(() => assert.fail('中国区县应在本地索引中找到'));
  for (const [query, name] of [
    ['南宁武鸣', '武鸣区'], ['上林县', '上林县'], ['广西南宁青秀区', '青秀区'],
    ['宾阳县', '宾阳县'], ['横州市', '横州市'], ['北京朝阳区', '朝阳区']
  ]) {
    const [place] = await search(query);
    assert.equal(place?.name, name, query);
    assert.ok(Number.isFinite(place.latitude) && Number.isFinite(place.longitude), query);
    if (query === '北京朝阳区') assert.match(place.admin + place.district, /北京/);
  }
});

test('兴安县归属桂林市，保留原有收藏标识', async () => {
  const search = await searchWith(() => assert.fail('兴安县应在本地索引中找到'));
  for (const query of ['兴安县', '桂林兴安', '桂林市兴安县', '广西桂林兴安县', '450325']) {
    const [place] = await search(query);
    assert.equal(place.name, '兴安县', query);
    assert.equal(place.district, '桂林市', query);
    assert.equal(place.id, 'geonames:1789055', query);
  }
});

test('县区索引中的每个县级建制都可按代码和省市县全称检索', async () => {
  const data = JSON.parse(await readFile(path.join(__dirname, 'Applexddd_中国天气地区_20261208_v1.0.json'), 'utf8'));
  const counties = data.regions.filter(row => /^\d{4}(?!00)\d{2}$/.test(row[7]));
  assert.equal(counties.length, 2847);
  assert.equal(new Set(counties.map(row => row[7])).size, counties.length);

  const search = await searchWith(() => assert.fail('有代码的县级建制应在本地索引中找到'));
  for (const [id, name, latitude, longitude, district, admin, , code] of counties) {
    assert.ok(latitude >= 3 && latitude <= 54 && longitude >= 73 && longitude <= 135, code);
    const [byCode] = await search(code);
    assert.equal(byCode.id, id, code);
    const [byName] = await search(admin + district + name);
    assert.equal(byName.id, id, admin + district + name);
  }
});

test('本地索引未命中时可在线查询海外城市', async () => {
  const search = await searchWith((url, options) => {
    assert.equal(url.hostname, 'geocoding-api.open-meteo.com');
    assert.equal(url.searchParams.get('name'), 'Tokyo');
    assert.equal(options.credentials, 'omit');
    return { ok: true, json: async () => ({
      results: [{ id: 1850147, name: '东京', latitude: 35.68, longitude: 139.69, country: '日本' }]
    }) };
  });
  const [place] = await search('Tokyo');
  assert.equal(place.name, '东京');
  assert.equal(place.country, '日本');
});
