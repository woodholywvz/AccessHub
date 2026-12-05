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

async function catalog(endpoint, params) {
  if (!process.env.DGIS_PLACES_KEY) throw providerError('catalogMissing');
  const cacheKey = endpoint + JSON.stringify(params);
  const cached = cache.get(cacheKey);
  if (cached?.expires > Date.now()) return cached.value;
  const query = new URLSearchParams({
    ...params, key: process.env.DGIS_PLACES_KEY, fields: 'items.point,items.address'
  });
  let data;
  try {
    const response = await fetch('https://catalog.api.2gis.com/3.0/items' + endpoint + '?' + query, {
      signal: AbortSignal.timeout(8000)
    });
    data = await response.json();
  } catch {
    throw providerError();
  }
  if (data.meta?.code === 404) return { items: [], total: 0 };
  if (data.meta?.code !== 200) throw providerError();
  const value = { items: data.result?.items || [], total: data.result?.total || 0 };
  if (cache.size >= 350) cache.delete(cache.keys().next().value);
  cache.set(cacheKey, { value, expires: Date.now() + 180_000 });
  return value;
}

export async function searchPlaces({ q = '', city, lang, building, page = 1 }) {
  const [point, cityName] = cities[city] || cities.almaty;
  const options = { locale: locales[lang] || locales.ru, page, page_size: 20 };
  if (building) {
    options.type = 'branch';
    options.building_id = building;
    options.search_type = 'indoor';
    if (q) options.q = q;
  } else {
    options.type = 'building,branch';
    options.q = q + ' ' + cityName;
    options.location = point;
  }
  const found = await catalog('', options);
  const items = found.items.map(item => normalize(item, building))
    .filter(item => catalogId(item.id) && (item.type === 'building' || item.buildingId));
  return { items, more: found.total > page * options.page_size };
}

export async function getPlace(id, lang) {
  const result = await catalog('/byid', { id, locale: locales[lang] || locales.ru });
  const item = result.items.find(item => ['building', 'branch'].includes(item.type));
  return item ? normalize(item) : null;
}
