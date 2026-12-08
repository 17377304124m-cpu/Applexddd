(function () {
  'use strict';

  const localFile = new URL('Applexddd_中国天气地区_20261208_v1.0.json?v=2.9.0', document.currentScript.src);
  const limit = 12;
  let localRequest;

  function normalize(value) {
    return value.normalize('NFKC').toLowerCase().normalize('NFD').replace(/\p{M}|[\s·・,，、/—–-]/gu, '');
  }

  function forms(value) {
    const name = normalize(value);
    const short = name.replace(/(?:壮族自治区|维吾尔自治区|回族自治区|自治区|特别行政区|自治州|自治县|新区|地区|市|县|区|省|旗|盟)$/u, '');
    return short.length >= 2 && short !== name ? [name, short] : [name];
  }

  function loadChina() {
    if (!localRequest) {
      localRequest = fetch(localFile).then(response => {
        if (!response.ok) throw new Error('地区数据无法加载');
        return response.json();
      }).then(data => {
        const byCode = new Map();
        const byFullName = new Map();
        const entries = data.regions.map(([id, name, latitude, longitude, district, admin, aliases, code]) => {
          const names = [...new Set([name, ...(aliases || [])].flatMap(forms))];
          const cityNames = district ? forms(district) : [];
          const adminNames = admin ? forms(admin) : [];
          const paths = new Set();
          const place = { kind: 'place', id, name, latitude, longitude, district, admin, country: '中国', code };
          if (code) byCode.set(code, place);
          if (admin) byFullName.set(normalize(admin + district + name), place);
          for (const local of names) {
            for (const city of cityNames) {
              paths.add(city + local);
              for (const province of adminNames) paths.add(province + city + local);
            }
            for (const province of adminNames) paths.add(province + local);
          }
          return { place, names, paths: [...paths] };
        });
        return { byCode, byFullName, entries };
      }).catch(error => {
        localRequest = null;
        throw error;
      });
    }
    return localRequest;
  }

  function searchChina(index, query) {
    const term = normalize(query);
    const exact = index.byCode.get(term) || index.byFullName.get(term);
    if (exact) return [exact];
    return index.entries.flatMap(record => {
      const { place, names, paths } = record;
      let score;
      if (normalize(place.name) === term) score = 0;
      else if (names.includes(term)) score = 1;
      else if (paths.includes(term)) score = 2;
      else if (names.some(name => name.startsWith(term))) score = 3;
      else if (paths.some(path => path.startsWith(term))) score = 4;
      else return [];
      return [{ place, score }];
    }).sort((left, right) => left.score - right.score || left.place.name.localeCompare(right.place.name, 'zh-CN'))
      .slice(0, limit).map(result => result.place);
  }

  async function searchGlobal(query, signal) {
    const params = new URLSearchParams({ name: query, count: String(limit), language: 'zh', format: 'json' });
    const response = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + params, {
      signal, referrerPolicy: 'no-referrer', credentials: 'omit'
    });
    if (!response.ok) throw new Error('地区搜索失败');
    const data = await response.json();
    return (data.results || []).filter(place => Number.isFinite(place.latitude) && Number.isFinite(place.longitude) &&
      typeof place.name === 'string').map(place => ({
      kind: 'place', id: 'geonames:' + place.id, name: place.name,
      latitude: place.latitude, longitude: place.longitude,
      district: place.admin2 || '', admin: place.admin1 || '', country: place.country || ''
    }));
  }

  window.MingJunWeatherRegions = Object.freeze({
    async search(query, { signal } = {}) {
      const term = query.trim();
      if (normalize(term).length < 2) return [];
      if (signal?.aborted) throw signal.reason;
      let nearby = [];
      try {
        nearby = searchChina(await loadChina(), term);
      } catch {
        // Keep the online lookup available when the local data cannot be loaded.
      }
      if (signal?.aborted) throw signal.reason;
      return nearby.length ? nearby : searchGlobal(term, signal);
    }
  });
})();
