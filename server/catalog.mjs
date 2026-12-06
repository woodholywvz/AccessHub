const locales = { ru: 'ru_KZ', kk: 'kk_KZ', en: 'en_KZ' };
const cities = { almaty: ['76.945,43.245', 'Алматы'], astana: ['71.430,51.142', 'Астана'], shymkent: ['69.596,42.319', 'Шымкент'] };
const cache = new Map();
const accessibility = {
  accessible_entrance_inclusive_environment_ramp_inclusive: 'ramp',
  accessible_entrance_inclusive_environment_elevator_inclusive: 'wideElevator',
  accessible_entrance_inclusive_environment_wc_inclusive: 'restroom',
  accessible_entrance_inclusive_environment_call_button_inclusive: 'callButton'
};

export function areaPoint(value) {
  if (typeof value !== 'string' || !/^-?\d{1,3}(?:\.\d{1,4})?,-?\d{1,2}(?:\.\d{1,4})?$/.test(value)) return '';
  const [lon, lat] = value.split(',').map(Number);
  return Math.abs(lon) <= 180 && Math.abs(lat) <= 90 ? value : '';
}

export function catalogId(id) {
  return typeof id === 'string' && /^\d{4,22}$/.test(id);
}

export function providerError(code = 'catalogUnavailable', status = 503) {
  return Object.assign(new Error(code), { code, status });
}

export function normalize(item, fallbackBuilding = '') {
  const id = String(item.id || '').split('_')[0];
  const buildingId = String(item.address?.building_id || fallbackBuilding || '').split('_')[0];
  const locality = item.adm_div?.find(part => part.type === 'city');
  const accessFacts = [...new Set((item.attribute_groups || []).flatMap(group => (group.attributes || [])
    .map(attribute => Object.hasOwn(accessibility, attribute.tag) ? accessibility[attribute.tag] : '')).filter(Boolean))];
  const schedule = Object.fromEntries(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day => [day,
    (item.schedule?.[day]?.working_hours || []).filter(hours => /^\d{2}:\d{2}$/.test(hours.from) && /^\d{2}:\d{2}$/.test(hours.to))
      .map(hours => hours.from + '–' + hours.to)]).filter(([, hours]) => hours.length));
  const citySlug = /^[a-z0-9-]+$/.test(locality?.city_alias || '') ? locality.city_alias : '';
  return {
    id, title: item.name_ex?.primary || item.name, subtitle: item.name_ex?.extension || item.purpose_name || '',
    address: item.address_name || '', addressNote: item.address_comment || '', buildingName: item.address?.building_name || '',
    citySlug, accessFacts, schedule,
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
    ...params, key, fields: 'items.point,items.address,items.address_comment,items.attribute_groups,items.adm_div,items.name_ex' + (endpoint === '/byid' ? ',items.schedule' : '')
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

export async function searchPlaces({ q = '', city, lang, building, center, page = 1, key = process.env.DGIS_PLACES_KEY }) {
  const [point, cityName] = cities[city] || cities.almaty;
  const options = { locale: locales[lang] || locales.ru, page, page_size: 10 };
  let pages;
  if (building) {
    pages = [await catalog('', { ...options, type: 'branch', building_id: building, search_type: 'indoor', ...(q ? { q } : {}) }, key)];
  } else if (!q) {
    const spot = areaPoint(center) || point;
    const terms = center ? [''] : ['поликлиника', 'аптека', 'торговый центр'];
    const matches = await Promise.allSettled(terms.map(term => catalog('', {
      ...options, ...(term ? { q: term, page_size: 4 } : {}), type: 'branch', point: spot, radius: term ? 2000 : 1400, sort: 'distance'
    }, key)));
    pages = matches.filter(result => result.status === 'fulfilled').map(result => result.value);
    if (!pages.length) throw matches[0].reason;
    if (!center) {
      const max = Math.max(...pages.map(result => result.items.length));
      const items = Array.from({ length: max }, (_, index) => pages.map(result => result.items[index]).filter(Boolean)).flat();
      const unique = new Map(items.map(item => [item.id, normalize(item)]));
      return { items: [...unique.values()].filter(item => catalogId(item.id) && item.buildingId),
        more: pages.some(result => result.total > page * 4) };
    }
  } else {
    const spot = areaPoint(center);
    const location = spot ? { q, point: spot, radius: 2000 } : { q: q + ' ' + cityName, location: point };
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

export async function searchPublishedPlaces(ids, { q, city, lang, page, key }, loadPlace = getPlace) {
  const selectedCity = Object.hasOwn(cities, city) ? city : 'almaty';
  const normalizeText = value => value.toLowerCase().replaceAll('ё', 'е');
  const words = normalizeText(q).split(/\s+/).filter(Boolean);
  const offset = (page - 1) * 10;
  if (offset >= ids.length) return { items: [], more: false };
  const matches = [];
  for (let i = 0; i < ids.length && matches.length <= offset + 10; i += 8) {
    const places = await Promise.all(ids.slice(i, i + 8).map(id => loadPlace(id, lang, key)));
    for (const place of places) {
      if (place?.citySlug !== selectedCity) continue;
      const description = normalizeText([place.title, place.subtitle, place.address, place.buildingName].join(' '));
      if (words.every(word => description.includes(word))) matches.push(place);
    }
  }
  return { items: matches.slice(offset, offset + 10), more: matches.length > offset + 10 };
}
