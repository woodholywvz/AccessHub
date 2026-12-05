import assets from 'accesshub-assets';
import { demos } from '../public/demo.mjs';
import { findRoute, needs } from '../public/routing.mjs';
import { catalogId, getPlace, searchPlaces } from '../server/catalog.mjs';
import { fail, plain, preferences, imageBytes, publication } from '../server/validation.mjs';

const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
const assetHeaders = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
const demoPlace = id => demos.find(item => item.id === id);
const keyFor = env => env.DGIS_PLACES_KEY || '';
const sql = (env, query, ...values) => env.DB.prepare(query).bind(...values);
const first = (env, query, ...values) => sql(env, query, ...values).first();
const all = async (env, query, ...values) => (await sql(env, query, ...values).all()).results;
const run = (env, query, ...values) => sql(env, query, ...values).run();
const getPublication = (env, id) => first(env, 'SELECT * FROM publications WHERE place_id = ?', id);
const searchLimits = new Map();

function limitSearch(request) {
  const address = request.headers.get('cf-connecting-ip');
  if (!address) return;
  const now = Date.now();
  let bucket = searchLimits.get(address);
  if (!bucket || bucket.expires <= now) {
    if (searchLimits.size >= 5000) {
      for (const [key, item] of searchLimits) if (item.expires <= now) searchLimits.delete(key);
      if (searchLimits.size >= 5000) searchLimits.delete(searchLimits.keys().next().value);
    }
    bucket = { expires: now + 60_000, count: 0 };
    searchLimits.set(address, bucket);
  }
  if (++bucket.count > 150) fail('tooMany', 429);
}

function visitorIdentity(request) {
  const id = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email');
  if (!id || !email) return null;
  let name = '';
  if (request.headers.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8') {
    try { name = decodeURIComponent(request.headers.get('oai-authenticated-user-full-name') || ''); } catch {}
  }
  return { id, email, name: name || email.split('@')[0] };
}

async function readBody(request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') fail('badRequest', 415);
  const budget = 15_000_000;
  if (Number(request.headers.get('content-length')) > budget) fail('tooLarge', 413);
  const decoder = new TextDecoder();
  const reader = request.body?.getReader();
  if (!reader) fail('badRequest');
  let size = 0;
  let text = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > budget) { await reader.cancel(); fail('tooLarge', 413); }
    text += decoder.decode(value, { stream: true });
  }
  try {
    const value = JSON.parse(text + decoder.decode());
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {}
  fail('badRequest');
}

function availableOrigin(request, env) {
  const origin = request.headers.get('origin');
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false;
  if (!origin) return true;
  if (origin === new URL(request.url).origin) return true;
  return (env.APP_ORIGINS || '').split(' ').includes(origin);
}

function publicUser(row, identity) {
  return row && { id: row.id, name: row.name, email: identity.email, role: row.role, needs: JSON.parse(row.needs) };
}

async function getUser(env, identity) {
  if (!identity) return null;
  return publicUser(await first(env, 'SELECT id, name, role, needs FROM users WHERE id = ?', identity.id), identity);
}

function requireUser(user) {
  if (!user) fail('loginRequired', 401);
}

function isOwner(record, user) {
  return !!user && record?.owner_id === user.id;
}

async function writeProfile(request, env, identity, user, register) {
  if (!identity) fail('loginRequired', 401);
  const data = await readBody(request);
  const name = plain(data.name, 90);
  if (!name) fail('badAccount');
  if (register) {
    if (!['visitor', 'organization'].includes(data.role)) fail('badAccount');
    await run(env, 'INSERT INTO users (id, email, name, role) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
      identity.id, identity.email, name, data.role);
    return json({ user: await getUser(env, identity) }, 201);
  }
  requireUser(user);
  const prefs = preferences(data.needs);
  await run(env, 'UPDATE users SET name = ?, needs = ?, email = ? WHERE id = ?', name, JSON.stringify(prefs), identity.email, user.id);
  return json({ user: { ...user, name, needs: prefs } });
}

function floorImagePath(place, floor, revision) {
  return '/api/place/' + place + '/floors/' + floor + '/image?v=' + revision;
}

function exposePlan(record) {
  const data = JSON.parse(record.data);
  const floors = data.plan.floors.map(({ object, ...floor }) => ({
    ...floor, image: object ? floorImagePath(record.place_id, floor.id, record.revision) : ''
  }));
  return { ...data, plan: { ...data.plan, floors }, revision: record.revision };
}

function reportPhotoPath(place, id) {
  return '/api/place/' + place + '/reports/' + id + '/photo';
}

async function reportList(env, id, user, owner) {
  const rows = await all(env, `
    SELECT id, edge_id AS edgeId, location, description, status, created, photo <> '' AS hasPhoto
    FROM reports
    WHERE place_id = ? AND (status IN ('active', 'resolved') OR user_id = ? OR ?)
    ORDER BY created DESC
    LIMIT 150
  `, id, user?.id || '', Number(owner));
  return rows.map(({ hasPhoto, ...row }) => ({ ...row, photo: hasPhoto ? reportPhotoPath(id, row.id) : '' }));
}

async function placeData(place, env, user, forEditor) {
  const own = await getPublication(env, place.id);
  const parent = !forEditor && !own && place.type === 'branch' && place.buildingId !== place.id && place.buildingId;
  const record = own || (parent ? await getPublication(env, parent) : null);
  const scope = record?.place_id || place.id;
  return {
    ...place,
    ...(record ? exposePlan(record) : {}),
    ...(scope !== place.id ? { planScope: scope } : {}),
    hasOwner: !!own,
    claimRequired: !!env.ORG_PUBLISH_SECRET && !own,
    canEdit: user?.role === 'organization' && !place.demo && (!own || isOwner(own, user)),
    canModerate: isOwner(record, user),
    reports: await reportList(env, scope, user, isOwner(record, user))
  };
}

async function catalogSearch(env, args, user) {
  const result = await searchPlaces({ ...args, key: keyFor(env) });
  if (!result.items.length) return result;
  const ids = [...new Set(result.items.flatMap(item => [item.id, item.buildingId].filter(Boolean)))];
  const slots = ids.map(() => '?').join(',');
  const records = await all(env, 'SELECT * FROM publications WHERE place_id IN (' + slots + ')', ...ids);
  const lookup = new Map(records.map(record => [record.place_id, JSON.parse(record.data)]));
  const blocks = await all(env, "SELECT place_id AS id, edge_id AS edge FROM reports WHERE status = 'active' AND place_id IN (" + slots + ")", ...ids);
  const blocked = new Map(ids.map(id => [id, new Set()]));
  for (const block of blocks) blocked.get(block.id).add(block.edge);
  const profile = user?.needs;
  const hasNeeds = profile && (profile.width || needs.some(key => profile[key]));
  return {
    more: result.more,
    items: result.items.map(place => {
      const scope = lookup.has(place.id) ? place.id : place.buildingId;
      const data = lookup.get(scope);
      const plan = data?.plan;
      const routeFit = !!plan && !!profile && (!hasNeeds ||
        plan.nodes.slice(1).some(node => findRoute(plan, plan.nodes[0].id, node.id, profile, blocked.get(scope))));
      return { ...place, features: data?.features || [], hasPlan: !!plan, routeFit };
    })
  };
}

async function verifyClaim(env, id, email, code) {
  if (!env.ORG_PUBLISH_SECRET) return true;
  if (typeof code !== 'string' || !/^[\w-]{43}$/.test(code.trim())) return false;
  try {
    const signature = Uint8Array.from(atob(code.trim().replace(/-/g, '+').replace(/_/g, '/') + '='), char => char.charCodeAt(0));
    const secret = new TextEncoder().encode(env.ORG_PUBLISH_SECRET);
    const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    return crypto.subtle.verify('HMAC', key, signature, new TextEncoder().encode(id + '\n' + email.trim().toLowerCase()));
  } catch {
    return false;
  }
}

async function storeImage(env, key, data) {
  const { bytes, type } = imageBytes(data);
  await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: type } });
}

async function serveImage(env, key, cache) {
  if (!key) fail('missingPlace', 404);
  const result = await env.BUCKET.get(key);
  if (!result) fail('missingPlace', 404);
  const headers = new Headers({ ...assetHeaders, 'Cache-Control': cache });
  result.writeHttpMetadata(headers);
  headers.set('ETag', result.httpEtag);
  return new Response(result.body, { headers });
}

async function savePublication(request, env, context, id, lang, user) {
  requireUser(user);
  if (user.role !== 'organization' || demoPlace(id)) fail('forbidden', 403);
  const known = await getPlace(id, lang, keyFor(env));
  if (!known) fail('missingPlace', 404);
  const input = await readBody(request);
  const previous = await getPublication(env, id);
  if (previous && !isOwner(previous, user)) fail('forbidden', 403);
  if (!previous && !await verifyClaim(env, id, user.email, input.claim)) fail('badClaim', 403);
  if ((previous?.revision || 0) !== input.revision) fail('editConflict', 409);

  const oldFloors = new Map((previous ? JSON.parse(previous.data).plan.floors : []).map(floor => [floor.id, floor]));
  const retained = new Map();
  if (Array.isArray(input.plan?.floors)) {
    for (const floor of input.plan.floors) {
      const old = oldFloors.get(floor.id);
      if (old?.object && floor.image === floorImagePath(id, floor.id, previous.revision)) {
        retained.set(floor.id, old.object);
        floor.image = '';
      }
    }
  }
  const data = publication(input);
  const uploaded = [];
  let writeAttempted = false;
  try {
    for (const floor of data.plan.floors) {
      const { image } = floor;
      let object = retained.get(floor.id) || '';
      if (image) {
        object = 'plans/' + id + '/' + crypto.randomUUID();
        await storeImage(env, object, image);
        uploaded.push(object);
      }
      delete floor.image;
      floor.object = object;
    }

    const payload = JSON.stringify(data);
    writeAttempted = true;
    const written = previous
      ? await run(env, 'UPDATE publications SET data = ?, revision = revision + 1 WHERE place_id = ? AND owner_id = ? AND revision = ?',
        payload, id, user.id, previous.revision)
      : await run(env, 'INSERT INTO publications (place_id, owner_id, data) VALUES (?, ?, ?) ON CONFLICT(place_id) DO NOTHING',
        id, user.id, payload);
    if (!written.meta.changes) fail('editConflict', 409);
  } catch (error) {
    if (uploaded.length && (!writeAttempted || error.code === 'editConflict')) {
      context.waitUntil(env.BUCKET.delete(uploaded).catch(() => {}));
    }
    throw error;
  }

  const obsolete = [...oldFloors.values()].filter(floor => floor.object && !retained.has(floor.id)).map(floor => floor.object);
  if (obsolete.length) context.waitUntil(env.BUCKET.delete(obsolete).catch(() => {}));
  return json({ place: await placeData(known, env, user, false) });
}

async function mutateReport(request, env, context, id, lang, user, reportId) {
  requireUser(user);
  const record = await getPublication(env, id);
  const owner = isOwner(record, user);
  const input = await readBody(request);
  if (request.method === 'PATCH' && reportId) {
    if (!owner) fail('forbidden', 403);
    if (!['active', 'resolved', 'dismissed'].includes(input.status)) fail('badRequest');
    const written = await run(env, 'UPDATE reports SET status = ? WHERE id = ? AND place_id = ?', input.status, reportId, id);
    if (!written.meta.changes) fail('missingPlace', 404);
    return json({ reports: await reportList(env, id, user, owner) });
  }
  if (request.method !== 'POST' || reportId) fail('badRequest', 405);
  const recent = await first(env, 'SELECT COUNT(*) AS total FROM reports WHERE user_id = ? AND created > ?', user.id, Date.now() - 900_000);
  if (recent.total >= 35) fail('tooMany', 429);
  const demo = demoPlace(id);
  if (!demo && !record && !await getPlace(id, lang, keyFor(env))) fail('missingPlace', 404);
  const plan = demo?.plan || (record && JSON.parse(record.data).plan);
  const edge = plain(input.edgeId, 64);
  const location = plain(input.location, 160);
  const description = plain(input.description, 700);
  if (edge && !plan?.edges.some(item => item.id === edge) || !description || (!edge && !location)) fail('badReport');
  const identifier = crypto.randomUUID();
  const photo = 'reports/' + id + '/' + identifier;
  await storeImage(env, photo, input.photo);
  try {
    await run(env, 'INSERT INTO reports (id, place_id, user_id, edge_id, location, description, photo, status, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      identifier, id, user.id, edge, location, description, photo, owner ? 'active' : 'pending', Date.now());
  } catch (error) {
    context.waitUntil(env.BUCKET.delete(photo).catch(() => {}));
    throw error;
  }
  return json({ reports: await reportList(env, id, user, owner) }, 201);
}

async function api(request, env, context, url) {
  const { pathname: path, searchParams: query } = url;
  const method = request.method;
  if (method !== 'GET' && !availableOrigin(request, env)) fail('forbidden', 403);
  const identity = visitorIdentity(request);
  const user = await getUser(env, identity);
  if (method === 'GET' && path === '/api/bootstrap') return json({
    user, hosted: true, identity: identity ? { email: identity.email, name: identity.name } : null,
    mapKey: env.DGIS_MAP_KEY || '', catalog: !!env.DGIS_PLACES_KEY
  });
  if (method === 'POST' && path === '/api/register') return writeProfile(request, env, identity, user, true);
  if (method === 'PUT' && path === '/api/profile') return writeProfile(request, env, identity, user, false);

  const lang = query.get('lang');
  if (method === 'GET' && path === '/api/search') {
    limitSearch(request);
    const q = plain(query.get('q'), 180);
    const building = query.get('building') || '';
    if (building && !catalogId(building)) fail('badRequest');
    if (q.length < 2 && !building) return json({ items: [], more: false });
    const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(query.get('page')) || 1)));
    return json(await catalogSearch(env, { q, lang, building, page, city: query.get('city') }, user));
  }

  const segments = path.split('/');
  const [,, area, id, group, object, operation] = segments;
  if (area !== 'place' || !catalogId(id) && !demoPlace(id)) fail('missingPlace', 404);
  if (group === 'floors' && object && operation === 'image' && segments.length === 7 && method === 'GET') {
    const record = await getPublication(env, id);
    const floor = record && JSON.parse(record.data).plan.floors.find(item => item.id === object);
    return serveImage(env, floor?.object, 'no-cache');
  }
  if (group === 'reports' && segments.length <= 7) {
    if (operation === 'photo' && object && method === 'GET') {
      const record = await getPublication(env, id);
      const row = await first(env, `SELECT photo FROM reports WHERE place_id = ? AND id = ?
        AND (status IN ('active', 'resolved') OR user_id = ? OR ?)`, id, object, user?.id || '', Number(isOwner(record, user)));
      return serveImage(env, row?.photo, 'private, no-store');
    }
    if (operation) fail('missingPlace', 404);
    if (method === 'GET' && !object) {
      return json({ reports: await reportList(env, id, user, isOwner(await getPublication(env, id), user)) });
    }
    return mutateReport(request, env, context, id, lang, user, object);
  }
  if (segments.length !== 4) fail('missingPlace', 404);
  if (method === 'PUT') return savePublication(request, env, context, id, lang, user);
  if (method !== 'GET') fail('badRequest', 405);
  if (!demoPlace(id)) limitSearch(request);
  const place = demoPlace(id) || await getPlace(id, lang, keyFor(env));
  if (!place) fail('missingPlace', 404);
  return json({ place: await placeData(place, env, user, query.get('mode') === 'edit') });
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/')) return await api(request, env, context, url);
      if (request.method !== 'GET' && request.method !== 'HEAD') fail('badRequest', 405);
      const asset = Object.hasOwn(assets, url.pathname) && assets[url.pathname];
      if (!asset) fail('missingPlace', 404);
      const body = request.method === 'HEAD' ? null : asset.binary
        ? Uint8Array.from(atob(asset.body), char => char.charCodeAt(0)) : asset.body;
      return new Response(body, {
        headers: { ...assetHeaders, 'Content-Type': asset.type,
          'Cache-Control': url.pathname.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache' }
      });
    } catch (error) {
      if (!error.status) console.error(error);
      return json({ error: error.status ? error.code : 'serverError' }, error.status || 500);
    }
  }
};
