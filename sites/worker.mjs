import assets from 'accesshub-assets';
import { demos } from '../public/demo.mjs';
import { findRoute, hasNeeds } from '../public/routing.mjs';
import { areaPoint, catalogId, getPlace, searchPlaces, searchPublishedPlaces } from '../server/catalog.mjs';
import { planQr, planQrDownloadHeaders } from '../server/plan-qr.mjs';
import { fail, plain, preferences, imageBytes, publication } from '../server/validation.mjs';
import { grantAdmin } from '../server/admin.mjs';
import { issueOrganizationCode, verifyOrganizationCode } from '../server/organization-claims.mjs';
import { planImageFields, planImagePath, planImages } from '../server/plan-images.mjs';
import { demoAccess, isDemoMode } from '../server/demo-access.mjs';
import { authenticate, authInfo, passwordAccount, registerChatGPT, addAccountPassword, linkChatGPT, logOut } from './authentication.mjs';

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

async function readBody(request, budget = 15_000_000) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') fail('badRequest', 415);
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

function requireUser(user) {
  if (!user) fail('loginRequired', 401);
}

function isAdmin(user) {
  return !!user?.isAdmin;
}

function isOwner(record, user) {
  return !!user && user.demoView !== 'visitor' && record?.owner_id === user.id;
}

function canManage(record, user) {
  return isAdmin(user) || isOwner(record, user);
}

async function writeProfile(request, env, user) {
  requireUser(user);
  const data = await readBody(request, 8_192);
  const name = plain(data.name, 90);
  if (!name) fail('badAccount');
  const prefs = preferences(data.needs);
  await run(env, 'UPDATE users SET name = ?, needs = ? WHERE id = ?', name, JSON.stringify(prefs), user.id);
  return json({ user: { ...user, name, needs: prefs } });
}

function exposePlan(record) {
  const data = JSON.parse(record.data);
  for (const { group, field, item } of planImages(data.plan)) {
    item[field] = item.object ? planImagePath(record.place_id, group, item.id, record.revision) : '';
    delete item.object;
  }
  return { ...data, revision: record.revision };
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
    claimRequired: !!env.ORG_PUBLISH_SECRET && !own && !isAdmin(user),
    canIssueClaim: !!env.ORG_PUBLISH_SECRET && isAdmin(user) && !own && !place.demo,
    canEdit: !place.demo && (isAdmin(user) || user?.role === 'organization' && (!own || isOwner(own, user))),
    canModerate: canManage(record, user),
    reports: await reportList(env, scope, user, canManage(record, user))
  };
}

async function catalogSearch(env, args, user) {
  const options = { ...args, key: keyFor(env) };
  const result = args.plans
    ? await searchPublishedPlaces((await all(env, 'SELECT place_id FROM publications ORDER BY place_id')).map(row => row.place_id), options)
    : await searchPlaces(options);
  if (!result.items.length) return result;
  const ids = [...new Set(result.items.flatMap(item => [item.id, item.buildingId].filter(Boolean)))];
  const slots = ids.map(() => '?').join(',');
  const records = await all(env, 'SELECT * FROM publications WHERE place_id IN (' + slots + ')', ...ids);
  const lookup = new Map(records.map(record => [record.place_id, JSON.parse(record.data)]));
  const blocks = await all(env, "SELECT place_id AS id, edge_id AS edge FROM reports WHERE status = 'active' AND place_id IN (" + slots + ")", ...ids);
  const blocked = new Map(ids.map(id => [id, new Set()]));
  const active = new Map();
  for (const block of blocks) {
    blocked.get(block.id).add(block.edge);
    active.set(block.id, (active.get(block.id) || 0) + 1);
  }
  const profile = user?.needs;
  const checkNeeds = profile && hasNeeds(profile);
  return {
    more: result.more,
    items: result.items.map(place => {
      const scope = lookup.has(place.id) || !lookup.has(place.buildingId) ? place.id : place.buildingId;
      const data = lookup.get(scope);
      const plan = data?.plan;
      const routeFit = !!plan && !!profile && (!checkNeeds ||
        plan.nodes.slice(1).some(node => findRoute(plan, plan.nodes[0].id, node.id, profile, blocked.get(scope))));
      return { ...place, features: data?.features || [], hasPlan: !!plan, routeFit, activeCount: active.get(scope) || 0 };
    })
  };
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
  if (!isAdmin(user) && user.role !== 'organization' || demoPlace(id)) fail('forbidden', 403);
  const known = await getPlace(id, lang, keyFor(env));
  if (!known) fail('missingPlace', 404);
  const input = await readBody(request);
  const previous = await getPublication(env, id);
  if (previous && !canManage(previous, user)) fail('forbidden', 403);
  if (!previous && !isAdmin(user) && !verifyOrganizationCode(env.ORG_PUBLISH_SECRET, id, user.email, input.claim)) fail('badClaim', 403);
  if ((previous?.revision || 0) !== input.revision) fail('editConflict', 409);

  const previousPlan = previous ? JSON.parse(previous.data).plan : null;
  const oldObjects = new Map(Array.from(planImages(previousPlan), ({ slot, item }) => [slot, item.object]));
  const retained = new Map();
  for (const { group, field, slot, item } of planImages(input.plan)) {
    const old = oldObjects.get(slot);
    if (old && item[field] === planImagePath(id, group, item.id, previous.revision)) {
      retained.set(slot, old);
      item[field] = '';
    }
  }
  const data = publication(input);
  const uploaded = [];
  let writeAttempted = false;
  try {
    for (const { field, slot, item } of planImages(data.plan)) {
      const image = item[field];
      let object = retained.get(slot) || '';
      if (image) {
        object = 'plans/' + id + '/' + crypto.randomUUID();
        await storeImage(env, object, image);
        uploaded.push(object);
      }
      delete item[field];
      if (object) item.object = object;
    }

    const payload = JSON.stringify(data);
    writeAttempted = true;
    const written = previous
      ? await run(env, 'UPDATE publications SET data = ?, revision = revision + 1 WHERE place_id = ? AND (owner_id = ? OR ? = 1) AND revision = ?',
        payload, id, user.id, Number(isAdmin(user)), previous.revision)
      : await run(env, 'INSERT INTO publications (place_id, owner_id, data) VALUES (?, ?, ?) ON CONFLICT(place_id) DO NOTHING',
        id, user.id, payload);
    if (!written.meta.changes) fail('editConflict', 409);
  } catch (error) {
    if (uploaded.length && (!writeAttempted || error.code === 'editConflict')) {
      context.waitUntil(env.BUCKET.delete(uploaded).catch(() => {}));
    }
    throw error;
  }

  const obsolete = [...oldObjects].filter(([slot, object]) => object && !retained.has(slot)).map(([, object]) => object);
  if (obsolete.length) context.waitUntil(env.BUCKET.delete(obsolete).catch(() => {}));
  return json({ place: await placeData(known, env, user, false) });
}

async function mutateReport(request, env, context, id, lang, user, reportId) {
  requireUser(user);
  const record = await getPublication(env, id);
  const owner = canManage(record, user);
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
  const auth = { ...await authenticate(request, env), demoView: request.headers.get('x-accesshub-view') };
  const demoMode = isDemoMode(env);
  const user = demoAccess(auth.user, demoMode, auth.demoView);
  if (method === 'GET' && path === '/api/bootstrap') return json({
    ...await authInfo(env, auth), hosted: true,
    mapKey: env.DGIS_MAP_KEY || '', catalog: !!env.DGIS_PLACES_KEY, organizationCodes: !!env.ORG_PUBLISH_SECRET
  });
  if (method === 'POST') {
    if (path === '/api/login' || path === '/api/register') {
      return passwordAccount(request, env, context, await readBody(request, 8_192), auth, path === '/api/register');
    }
    if (path === '/api/profile/chatgpt') return json(await registerChatGPT(env, auth, await readBody(request, 8_192)), 201);
    if (path === '/api/profile/password') return json(await addAccountPassword(request, env, context, auth, await readBody(request, 8_192)));
    if (path === '/api/profile/link-chatgpt') return json(await linkChatGPT(env, auth));
    if (path === '/api/logout') return logOut(env, auth);
    if (path === '/api/admin/grants') {
      requireUser(user);
      if (!isAdmin(user) || demoMode) fail('forbidden', 403);
      const { email } = await readBody(request, 8_192);
      return json(await grantAdmin((query, value) => all(env, query, value), email));
    }
    if (path === '/api/admin/organization-codes') {
      requireUser(user);
      if (!isAdmin(user)) fail('forbidden', 403);
      limitSearch(request);
      return json(await issueOrganizationCode(await readBody(request, 8_192), env.ORG_PUBLISH_SECRET,
        id => getPlace(id, query.get('lang'), keyFor(env)), id => getPublication(env, id)));
    }
  }
  if (method === 'PUT' && path === '/api/profile') return writeProfile(request, env, user);

  const lang = query.get('lang');
  if (method === 'GET' && path === '/api/search') {
    limitSearch(request);
    const q = plain(query.get('q'), 180);
    const building = query.get('building') || '';
    if (building && !catalogId(building)) fail('badRequest');
    if (q.length === 1 && !building) return json({ items: [], more: false });
    const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(query.get('page')) || 1)));
    return json(await catalogSearch(env, { q, lang, building, page, city: query.get('city'),
      plans: !building && query.get('plans') === '1', center: areaPoint(query.get('center')) }, user));
  }

  const segments = path.split('/');
  const [,, area, id, group, object, operation] = segments;
  if (area !== 'place' || !catalogId(id) && !demoPlace(id)) fail('missingPlace', 404);
  if (group === 'plan-qr' && segments.length === 5 && method === 'GET' && catalogId(id)) {
    const record = await getPublication(env, id);
    if (!record) fail('noPlan', 404);
    if (!canManage(record, user)) fail('forbidden', 403);
    const qr = planQr('https://accesshub.sbs/', id);
    return query.get('download') === '1'
      ? new Response(qr.svg, { headers: { ...assetHeaders, ...planQrDownloadHeaders(id) } }) : json(qr);
  }
  if (Object.hasOwn(planImageFields, group) && object && operation === planImageFields[group] && segments.length === 7 && method === 'GET') {
    const record = await getPublication(env, id);
    const item = record && JSON.parse(record.data).plan[group]?.find(entry => entry.id === object);
    return serveImage(env, item?.object, 'no-cache');
  }
  if (group === 'reports' && segments.length <= 7) {
    if (operation === 'photo' && object && method === 'GET') {
      const record = await getPublication(env, id);
      const row = await first(env, `SELECT photo FROM reports WHERE place_id = ? AND id = ?
        AND (status IN ('active', 'resolved') OR user_id = ? OR ?)`, id, object, user?.id || '', Number(canManage(record, user)));
      return serveImage(env, row?.photo, 'private, no-store');
    }
    if (operation) fail('missingPlace', 404);
    if (method === 'GET' && !object) {
      return json({ reports: await reportList(env, id, user, canManage(await getPublication(env, id), user)) });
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
