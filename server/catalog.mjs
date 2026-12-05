const locales = { ru: 'ru_KZ', kk: 'kk_KZ', en: 'en_KZ' };
const cities = { almaty: ['76.945,43.245', 'Алматы'], astana: ['71.430,51.142', 'Астана'], shymkent: ['69.596,42.319', 'Шымкент'] };
const cache = new Map();

export function catalogId(id) {
  return typeof id === 'string' && /^\d{4,22}$/.test(id);
}

export function providerError(code = 'catalogUnavailable', status = 503) {
  return Object.assign(new Error(code), { code, status });
}

export function normalize(item, fallbackBuilding = '') {
  const id = String(item.id || '').split('_')[0];
  const buildingId = String(item.address?.building_id || fallbackBuilding || '').split('_')[0];
  return {
    id, title: item.name, address: item.address_name || '', buildingName: item.address?.building_name || '',
    buildingId: catalogId(buildingId) ? buildingId : '',
    center: Number.isFinite(item.point?.lon) && Number.isFinite(item.point?.lat) ? [item.point.lon, item.point.lat] : null,
    type: item.type === 'branch' ? 'branch' : 'building',
    category: item.type === 'branch' ? 'organization' : 'building', icon: 'building', color: 'blue',
    features: [], description: ''
  };
}

async function catalog(endpoint, params, key) {
  if (!key) throw providerError('catalogMissing');
  const cacheKey = endpoint + JSON.stringify(params);
  const cached = cache.get(cacheKey);
  if (cached?.expires > Date.now()) return cached.value;
  const query = new URLSearchParams({
    ...params, key, fields: 'items.point,items.address'
  });
  let data;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch('https://catalog.api.2gis.com/3.0/items' + endpoint + '?' + query, {
        signal: AbortSignal.timeout(5500)
      });
      if (response.status >= 500 && attempt === 0) continue;
      data = await response.json();
      break;
    } catch {
      if (attempt === 1) throw providerError();
    }
  }
  if (data.meta?.code === 404) return { items: [], total: 0 };
  if (data.meta?.code !== 200) throw providerError();
  const value = { items: data.result?.items || [], total: data.result?.total || 0 };
  if (cache.size >= 350) cache.delete(cache.keys().next().value);
  cache.set(cacheKey, { value, expires: Date.now() + 180_000 });
  return value;
}

export async function searchPlaces({ q = '', city, lang, building, page = 1, key = process.env.DGIS_PLACES_KEY }) {
  const [point, cityName] = cities[city] || cities.almaty;
  const options = { locale: locales[lang] || locales.ru, page, page_size: 10 };
  let pages;
  if (building) {
    pages = [await catalog('', { ...options, type: 'branch', building_id: building, search_type: 'indoor', ...(q ? { q } : {}) }, key)];
  } else {
    const location = { q: q + ' ' + cityName, location: point };
    pages = await Promise.all(['building', 'branch'].map(type => catalog('', { ...options, ...location, type }, key)));
  }
  const items = pages.flatMap(result => result.items).map(item => normalize(item, building))
    .filter(item => catalogId(item.id) && (item.type === 'building' || item.buildingId));
  return { items, more: pages.some(result => result.total > page * options.page_size) };
}

export async function getPlace(id, lang, key = process.env.DGIS_PLACES_KEY) {
  const result = await catalog('/byid', { id, locale: locales[lang] || locales.ru }, key);
  const item = result.items.find(item => ['building', 'branch'].includes(item.type));
  return item ? normalize(item) : null;
}
