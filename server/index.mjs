import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { demos } from '../public/demo.mjs';
import { findRoute, hasNeeds } from '../public/routing.mjs';
import { areaPoint, catalogId, getPlace, searchPlaces, searchPublishedPlaces } from './catalog.mjs';
import { planQr, planQrDownloadHeaders } from './plan-qr.mjs';
import { fail, plain, preferences, image, imageBytes, publication } from './validation.mjs';
import { planImagePath, planImages } from './plan-images.mjs';
import { demoAccess, isDemoMode } from './demo-access.mjs';
import { grantAdmin } from './admin.mjs';
import { validInvite } from './claims.mjs';
import { issueOrganizationCode } from './organization-claims.mjs';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const dataPath = resolve(process.env.ACCESSHUB_DATA || fileURLToPath(new URL('../data/', import.meta.url)));
await mkdir(dataPath, { recursive: true });
const db = new DatabaseSync(resolve(dataPath, 'accesshub.sqlite'));
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA foreign_keys=ON;
  PRAGMA busy_timeout=3000;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0, password TEXT NOT NULL, needs TEXT NOT NULL DEFAULT '{}'
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, expiry INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS publications (
    place_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id),
    data TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY, place_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id),
    edge_id TEXT NOT NULL, location TEXT NOT NULL DEFAULT '', description TEXT NOT NULL, photo TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS reports_by_place ON reports(place_id, created DESC);
`);
if (!db.prepare('PRAGMA table_info(users)').all().some(column => column.name === 'is_admin')) {
  db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0; UPDATE users SET is_admin = 1;');
}

const sessionSeconds = 30 * 24 * 60 * 60;
const hash = value => createHash('sha256').update(value).digest('hex');
const derive = promisify(scrypt);
const buckets = new Map();

function limit(req, group, max, duration) {
  const key = group + ':' + req.socket.remoteAddress;
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || bucket.expiry < now) {
    if (buckets.size >= 5000) {
      for (const [id, item] of buckets) if (item.expiry < now) buckets.delete(id);
      if (buckets.size >= 5000) buckets.delete(buckets.keys().next().value);
    }
    bucket = { count: 0, expiry: now + duration };
    buckets.set(key, bucket);
  }
  if (++bucket.count > max) fail('tooMany', 429);
}

function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function body(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail('badRequest', 415);
  const chunks = [];
  let bytes = 0;
  let oversize = false;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 15_000_000) oversize = true;
    if (!oversize) chunks.push(chunk);
  }
  if (oversize) fail('tooLarge', 413);
  try {
    const result = JSON.parse(Buffer.concat(chunks));
    if (result && typeof result === 'object' && !Array.isArray(result)) return result;
  } catch {}
  fail('badRequest');
}

function sessionToken(req) {
  return /(?:^|;\s*)accesshub=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
}
function session(req) {
  const token = sessionToken(req);
  return token && db.prepare('SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE token = ? AND expiry > ?')
    .get(hash(token), Date.now());
}
function sessionCookie(req, token, age) {
  const secure = process.env.APP_ORIGIN?.startsWith('https:') || req.socket.encrypted;
  return 'accesshub=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + age + (secure ? '; Secure' : '');
}
function issueSession(req, res, id) {
  const token = randomBytes(32).toString('hex');
  const previous = sessionToken(req);
  if (previous) db.prepare('DELETE FROM sessions WHERE token = ?').run(hash(previous));
  db.prepare('DELETE FROM sessions WHERE expiry <= ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(hash(token), id, Date.now() + sessionSeconds * 1000);
  res.setHeader('Set-Cookie', sessionCookie(req, token, sessionSeconds));
}
function visitor(user) {
  return user ? { id: user.id, name: user.name, role: user.role, isAdmin: !!user.is_admin, email: user.email, needs: JSON.parse(user.needs) } : null;
}
function requireUser(user) {
  if (!user) fail('loginRequired', 401);
}
function requireOrg(user) {
  requireUser(user);
  if (!user.is_admin && user.role !== 'organization') fail('forbidden', 403);
}

async function account(req, res, register) {
  limit(req, 'account', 30, 900_000);
  const input = await body(req);
  const email = plain(input.email, 250).toLowerCase();
  const name = plain(input.name, 90);
  const password = typeof input.password === 'string' ? input.password : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 128) fail('badCredentials');
  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (register) {
    if (!name || !['visitor', 'organization'].includes(input.role)) fail('badAccount');
    const salt = randomBytes(16).toString('hex');
    const digest = (await derive(password, salt, 64)).toString('hex');
    if (user) fail('emailExists', 409);
    user = { id: randomUUID(), email, name, role: input.role, is_admin: 0, needs: '{}' };
    const inserted = db.prepare('INSERT INTO users (id, email, name, role, password) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING')
      .run(user.id, email, name, user.role, salt + ':' + digest);
    if (!inserted.changes) fail('emailExists', 409);
  } else {
    const [salt, stored] = user ? user.password.split(':') : ['invalid-user-salt', '00'.repeat(64)];
    const digest = await derive(password, salt, 64);
    if (!timingSafeEqual(digest, Buffer.from(stored, 'hex')) || !user) fail('wrongCredentials', 401);
  }
  issueSession(req, res, user.id);
  const demoMode = isDemoMode(process.env);
  json(res, { user: visitor(demoAccess(user, demoMode, req.headers['x-accesshub-view'], 'is_admin')), demoMode }, register ? 201 : 200);
}

const findDemo = id => demos.find(demo => demo.id === id);
const published = id => db.prepare('SELECT * FROM publications WHERE place_id = ?').get(id);
const photoGroups = ['nodes', 'edges'];
const canManagePlace = (record, user) => !!user?.is_admin || !!user && user.demoView !== 'visitor' && record?.owner_id === user.id;
function reportList(id, user, owner) {
  return db.prepare(`
    SELECT id, edge_id AS edgeId, location, description, status, created, photo <> '' AS hasPhoto
    FROM reports WHERE place_id = ? AND (status IN ('active','resolved') OR user_id = ? OR ?) ORDER BY created DESC
  `).all(id, user?.id || '', Number(owner)).map(report => ({
    ...report, photo: report.hasPhoto ? '/api/place/' + id + '/reports/' + report.id + '/photo' : ''
  }));
}
function localPlace(id, user, includeReports = true) {
  const record = published(id);
  const data = record ? JSON.parse(record.data) : {};
  for (const { group, item } of planImages(data.plan, photoGroups)) {
    if (item.photo) item.photo = planImagePath(id, group, item.id, record.revision);
  }
  const admin = !!user?.is_admin;
  const owner = canManagePlace(record, user);
  return {
    ...data,
    ...(record ? { revision: record.revision } : {}),
    hasOwner: !!record,
    canEdit: !findDemo(id) && (admin || user?.role === 'organization' && (!record || owner)),
    claimRequired: !!process.env.ORG_PUBLISH_SECRET && !record && !admin,
    canIssueClaim: !!process.env.ORG_PUBLISH_SECRET && admin && !record && !findDemo(id),
    canModerate: owner,
    ...(includeReports ? { reports: reportList(id, user, owner) } : {})
  };
}

function placeData(place, user, forEditor = false, includeReports = true) {
  const data = localPlace(place.id, user, includeReports);
  const parent = place.type === 'branch' && place.buildingId && place.buildingId !== place.id ? place.buildingId : '';
  if (forEditor || data.plan || !parent) return { ...place, ...data };
  const building = localPlace(parent, user, includeReports);
  if (!building.plan) return { ...place, ...data };
  return {
    ...place, ...data, features: building.features, plan: building.plan, planScope: parent,
    canModerate: building.canModerate, ...(includeReports ? { reports: building.reports } : {})
  };
}

function reportPhoto(res, id, reportId, user) {
  const row = db.prepare(`SELECT photo FROM reports WHERE place_id = ? AND id = ?
    AND (status IN ('active','resolved') OR user_id = ? OR ?)`)
    .get(id, reportId, user?.id || '', Number(canManagePlace(published(id), user)));
  const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(row?.photo || '');
  if (!match) fail('missingPlace', 404);
  const bytes = Buffer.from(match[2], 'base64');
  res.writeHead(200, { 'Content-Type': match[1], 'Content-Length': bytes.length, 'Cache-Control': 'private, no-store' });
  res.end(bytes);
}

function planPhoto(res, place, group, id) {
  const record = published(place);
  const data = record && JSON.parse(record.data);
  const photo = data?.plan[group]?.find(item => item.id === id)?.photo;
  if (!photo) fail('missingPlace', 404);
  const { bytes, type } = imageBytes(photo);
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': bytes.length, 'Cache-Control': 'no-cache' });
  res.end(bytes);
}

async function updatePlace(req, res, id, user, lang) {
  requireOrg(user);
  if (findDemo(id)) fail('forbidden', 403);
  const known = await getPlace(id, lang);
  if (!known) fail('missingPlace', 404);
  const input = await body(req);
  db.exec('BEGIN IMMEDIATE');
  try {
    const record = published(id);
    const admin = !!user.is_admin;
    if (record && !admin && record.owner_id !== user.id) fail('forbidden', 403);
    if (!record && !admin && !validInvite(id, user.email, typeof input.claim === 'string' ? input.claim.trim() : '')) fail('badClaim', 403);
    if ((record?.revision || 0) !== input.revision) fail('editConflict', 409);
    if (record) {
      const previous = JSON.parse(record.data).plan;
      const oldPhotos = new Map(Array.from(planImages(previous, photoGroups), ({ slot, item }) => [slot, item.photo]));
      for (const { group, slot, item } of planImages(input.plan, photoGroups)) {
        const old = oldPhotos.get(slot);
        if (old && item.photo === planImagePath(id, group, item.id, record.revision)) item.photo = old;
      }
    }
    const payload = publication(input);
    db.prepare(`INSERT INTO publications (place_id, owner_id, data) VALUES (?, ?, ?)
      ON CONFLICT(place_id) DO UPDATE SET data = excluded.data, revision = revision + 1`)
      .run(id, user.id, JSON.stringify(payload));
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  json(res, { place: { ...known, ...localPlace(id, user) } });
}

async function reports(req, res, id, reportId, user, lang) {
  requireUser(user);
  const record = published(id);
  const canManage = canManagePlace(record, user);
  const input = await body(req);
  if (req.method === 'PATCH' && reportId) {
    if (!canManage) fail('forbidden', 403);
    if (!['active', 'resolved', 'dismissed'].includes(input.status)) fail('badRequest');
    const result = db.prepare('UPDATE reports SET status = ? WHERE place_id = ? AND id = ?').run(input.status, id, reportId);
    if (!result.changes) fail('missingPlace', 404);
  } else if (req.method === 'POST' && !reportId) {
    limit(req, 'report', 35, 900_000);
    const demo = findDemo(id);
    if (!demo && !record && !await getPlace(id, lang)) fail('missingPlace', 404);
    const plan = demo?.plan || (record && JSON.parse(record.data).plan);
    const edgeId = plain(input.edgeId, 64);
    const location = plain(input.location, 160);
    const description = plain(input.description, 700);
    if (edgeId && !plan?.edges.some(edge => edge.id === edgeId)) fail('badReport');
    if (!description || (!edgeId && !location)) fail('badReport');
    db.prepare('INSERT INTO reports (id, place_id, user_id, edge_id, location, description, photo, status, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(randomUUID(), id, user.id, edgeId, location, description, image(input.photo, true),
        canManage ? 'active' : 'pending', Date.now());
  } else fail('badRequest', 405);
  json(res, { reports: reportList(id, user, canManage) }, req.method === 'POST' ? 201 : 200);
}

async function api(req, res, url) {
  const path = url.pathname;
  const method = req.method;
  if (!['GET', 'HEAD'].includes(method)) {
    const expected = process.env.APP_ORIGIN || 'http://' + req.headers.host;
    if ((req.headers.origin && req.headers.origin !== expected) || req.headers['sec-fetch-site'] === 'cross-site') fail('forbidden', 403);
  }
  const demoMode = isDemoMode(process.env);
  const user = demoAccess(session(req), demoMode, req.headers['x-accesshub-view'], 'is_admin');
  if (method === 'GET' && path === '/api/bootstrap') {
    return json(res, { user: visitor(user), mapKey: process.env.DGIS_MAP_KEY || '', catalog: !!process.env.DGIS_PLACES_KEY,
      organizationCodes: !!process.env.ORG_PUBLISH_SECRET, demoMode });
  }
  if (method === 'POST' && ['/api/register', '/api/login'].includes(path)) return account(req, res, path.endsWith('/register'));
  if (method === 'POST' && path === '/api/logout') {
    const token = sessionToken(req);
    if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(hash(token));
    res.setHeader('Set-Cookie', sessionCookie(req, '', 0));
    return json(res, { user: null });
  }
  if (method === 'POST' && path === '/api/admin/grants') {
    requireUser(user);
    if (!user.is_admin || demoMode) fail('forbidden', 403);
    const { email } = await body(req);
    return json(res, await grantAdmin((query, value) => db.prepare(query).all(value), email));
  }
  if (method === 'POST' && path === '/api/admin/organization-codes') {
    requireUser(user);
    if (!user.is_admin) fail('forbidden', 403);
    return json(res, await issueOrganizationCode(await body(req), process.env.ORG_PUBLISH_SECRET,
      id => getPlace(id, url.searchParams.get('lang')), published));
  }
  if (method === 'PUT' && path === '/api/profile') {
    requireUser(user);
    const input = await body(req);
    const name = plain(input.name, 90);
    if (!name) fail('badAccount');
    user.name = name;
    user.needs = JSON.stringify(preferences(input.needs));
    db.prepare('UPDATE users SET name = ?, needs = ? WHERE id = ?').run(user.name, user.needs, user.id);
    return json(res, { user: visitor(user) });
  }
  const lang = url.searchParams.get('lang');
  if (method === 'GET' && path === '/api/search') {
    limit(req, 'catalog', 150, 60_000);
    const q = plain(url.searchParams.get('q'), 180);
    const building = url.searchParams.get('building') || '';
    if (building && !catalogId(building)) fail('badRequest');
    if (q.length === 1 && !building) return json(res, { items: [], more: false });
    const args = {
      q, building, lang, city: url.searchParams.get('city'), center: areaPoint(url.searchParams.get('center')),
      page: Math.max(1, Math.min(1_000_000, Math.floor(Number(url.searchParams.get('page')) || 1)))
    };
    const search = !building && url.searchParams.get('plans') === '1'
      ? await searchPublishedPlaces(db.prepare('SELECT place_id FROM publications ORDER BY place_id').all().map(row => row.place_id), args)
      : await searchPlaces(args);
    const profile = user && JSON.parse(user.needs);
    const items = search.items.map(place => {
      const data = placeData(place, user, false, false);
      const plan = data.plan;
      const active = db.prepare("SELECT edge_id FROM reports WHERE place_id = ? AND status = 'active'").all(data.planScope || place.id);
      const blocked = new Set(active.map(row => row.edge_id));
      const routeFit = !!plan && !!profile && (!hasNeeds(profile) ||
        plan.nodes.slice(1).some(node => findRoute(plan, plan.nodes[0].id, node.id, profile, blocked)));
      return { ...place, features: data.features, hasPlan: !!plan, routeFit, activeCount: active.length };
    });
    return json(res, { items, more: search.more });
  }
  const planCode = /^\/api\/place\/(\d{4,22})\/plan-qr$/.exec(path);
  if (method === 'GET' && planCode) {
    const id = planCode[1];
    const record = published(id);
    if (!record) fail('noPlan', 404);
    if (!canManagePlace(record, user)) fail('forbidden', 403);
    const base = process.env.APP_ORIGIN || 'http://' + req.headers.host;
    const qr = planQr(base, id);
    if (url.searchParams.get('download') === '1') {
      res.writeHead(200, planQrDownloadHeaders(id));
      return res.end(qr.svg);
    }
    return json(res, qr);
  }
  const planImage = /^\/api\/place\/(\d{4,22})\/(nodes|edges)\/([\w-]{1,64})\/photo$/.exec(path);
  if (method === 'GET' && planImage) return planPhoto(res, ...planImage.slice(1));
  const match = /^\/api\/place\/([\w-]+)(?:\/(reports)(?:\/([\w-]+)(\/photo)?)?)?$/.exec(path);
  if (!match) fail('missingPlace', 404);
  const [, id, area, reportId, photo] = match;
  const demo = findDemo(id);
  if (!demo && !catalogId(id)) fail('missingPlace', 404);
  if (area) {
    if (photo) {
      if (method !== 'GET') fail('badRequest', 405);
      return reportPhoto(res, id, reportId, user);
    }
    if (method === 'GET' && !reportId) return json(res, { reports: reportList(id, user, canManagePlace(published(id), user)) });
    return reports(req, res, id, reportId, user, lang);
  }
  if (method === 'PUT') return updatePlace(req, res, id, user, lang);
  if (method !== 'GET') fail('badRequest', 405);
  if (!demo) limit(req, 'catalog', 150, 60_000);
  const place = demo || await getPlace(id, lang);
  if (!place) fail('missingPlace', 404);
  return json(res, { place: placeData(place, user, url.searchParams.get('mode') === 'edit') });
}

const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json; charset=utf-8'
};

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') fail('badRequest', 405);
    const path = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
    if (!path.startsWith(resolve(root) + sep) || !mime[extname(path)]) fail('missingPlace', 404);
    const bytes = await readFile(path);
    res.writeHead(200, {
      'Content-Type': mime[extname(path)], 'Content-Length': bytes.length,
      'Cache-Control': url.pathname.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache'
    });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch (error) {
    const status = error.status || (error.code === 'ENOENT' ? 404 : 500);
    if (status === 500) console.error(error);
    if (!res.headersSent && !res.destroyed) json(res, { error: status === 500 ? 'serverError' : error.status ? error.code : 'missingPlace' }, status);
  }
});
server.requestTimeout = 30_000;
server.listen(Number(process.env.PORT || 3000), process.env.HOST || '0.0.0.0', () => {
  const address = server.address();
  console.log('AccessHub: ' + (typeof address === 'string' ? address : 'http://localhost:' + address.port));
});
