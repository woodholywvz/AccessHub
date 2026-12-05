import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { fail, plain } from '../server/validation.mjs';

const cookieName = '__Host-accesshub-session';
const lifetime = 30 * 24 * 60 * 60;
const interval = 10 * 60 * 1000;
const emailUserPrefix = 'email:';
const kdf = { N: 2 ** 15, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
const sha256 = value => createHash('sha256').update(value).digest('hex');
const query = (env, statement, ...arguments_) => env.DB.prepare(statement).bind(...arguments_);
const first = (env, statement, ...arguments_) => query(env, statement, ...arguments_).first();
const run = (env, statement, ...arguments_) => query(env, statement, ...arguments_).run();

function siteIdentity(request) {
  const id = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email');
  if (!id || !email) return null;
  let name = '';
  if (request.headers.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8') {
    try { name = decodeURIComponent(request.headers.get('oai-authenticated-user-full-name') || ''); } catch {}
  }
  return { id, email, name: name || email.split('@')[0] };
}

function userRecord(row) {
  return row && { id: row.id, name: row.name, email: row.email, role: row.role, isAdmin: !!row.is_admin, needs: JSON.parse(row.needs) };
}

export async function authenticate(request, env) {
  const identity = siteIdentity(request);
  const rawCookie = /(?:^|;\s*)__Host-accesshub-session=([a-f0-9]{64})(?:;|$)/.exec(request.headers.get('cookie') || '')?.[1];
  const token = rawCookie ? sha256(rawCookie) : '';
  if (token) {
    const user = userRecord(await first(env, `
      SELECT u.* FROM account_sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expiry > ?
    `, token, Date.now()));
    if (user) return { user, identity, token, method: 'email' };
  }
  const user = identity ? userRecord(await first(env, `
    SELECT * FROM users WHERE id = COALESCE((SELECT user_id FROM account_chatgpt_links WHERE subject = ?), ?)
  `, identity.id, identity.id)) : null;
  return { user, identity, token, method: user ? 'chatgpt' : null };
}

export async function authInfo(env, auth) {
  const { user, identity, method } = auth;
  const status = user ? await first(env, `
    SELECT EXISTS(SELECT 1 FROM account_passwords WHERE user_id = ?) AS password,
           EXISTS(SELECT 1 FROM account_chatgpt_links WHERE user_id = ?) AS linked
  `, user.id, user.id) : null;
  return {
    user,
    identity: identity ? { email: identity.email, name: identity.name } : null,
    authMethod: method,
    methods: status ? { password: !!status.password, chatgpt: !!status.linked || !user.id.startsWith(emailUserPrefix) } : null
  };
}

function validEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 250 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('invalidEmail');
  return email;
}

function validPassword(value, creating) {
  if (typeof value !== 'string' || value.length > 128 || value.length < (creating ? 12 : 1)) {
    fail(creating ? 'passwordLength' : 'wrongCredentials', creating ? 400 : 401);
  }
  return value;
}

function validProfile(data) {
  const name = plain(data.name, 90);
  if (!name || !['visitor', 'organization'].includes(data.role)) fail('badAccount');
  return { name, role: data.role };
}

function derive(password, salt) {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, kdf, (error, result) => error ? reject(error) : resolve(result));
  });
}

async function passwordRecord(password) {
  const salt = randomBytes(16).toString('hex');
  const digest = (await derive(password, salt)).toString('hex');
  return { salt, digest };
}

function newSession() {
  const value = randomBytes(32).toString('hex');
  return { value, token: sha256(value), expiry: Date.now() + lifetime * 1000 };
}

function cookie(value = '', seconds = 0) {
  return cookieName + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=' + seconds;
}

function loginResponse(data, session, status = 200) {
  return Response.json(data, { status, headers: {
    'Cache-Control': 'no-store',
    'Set-Cookie': session ? cookie(session.value, lifetime) : cookie()
  } });
}

async function takeAttempt(env, scope, limit) {
  const now = Date.now();
  const result = await first(env, `
    INSERT INTO auth_limits (scope, attempts, reset_at) VALUES (?, 1, ?)
    ON CONFLICT(scope) DO UPDATE SET
      attempts = CASE WHEN auth_limits.reset_at <= ? THEN 1 ELSE auth_limits.attempts + 1 END,
      reset_at = CASE WHEN auth_limits.reset_at <= ? THEN excluded.reset_at ELSE auth_limits.reset_at END
    WHERE auth_limits.reset_at <= ? OR auth_limits.attempts < ?
    RETURNING attempts
  `, scope, now + interval, now, now, now, limit);
  if (!result) fail('tooMany', 429);
}

async function throttle(request, env, context, email, action) {
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) await takeAttempt(env, 'ip:' + sha256(ip), 60);
  if (Math.random() < 0.02) {
    context.waitUntil(env.DB.batch([
      query(env, 'DELETE FROM auth_limits WHERE reset_at <= ?', Date.now()),
      query(env, 'DELETE FROM account_sessions WHERE expiry <= ?', Date.now())
    ]).catch(() => {}));
  }
  const scope = action + ':' + sha256(email);
  await takeAttempt(env, scope, action === 'login' ? 12 : 6);
  return scope;
}

export async function passwordAccount(request, env, context, data, auth, register) {
  const email = validEmail(data.email);
  const password = validPassword(data.password, register);
  const scope = await throttle(request, env, context, email, register ? 'register' : 'login');
  const session = newSession();
  const removePrevious = auth.token ? [query(env, 'DELETE FROM account_sessions WHERE token = ?', auth.token)] : [];
  let id;
  if (register) {
    const { name, role } = validProfile(data);
    if (await first(env, 'SELECT 1 AS found FROM users WHERE email = ? COLLATE NOCASE', email)) fail('emailExistsHosted', 409);
    id = emailUserPrefix + crypto.randomUUID();
    const { salt, digest } = await passwordRecord(password);
    const [insert] = await env.DB.batch([
      query(env, `INSERT INTO users (id, email, name, role)
        SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = ? COLLATE NOCASE)
      `, id, email, name, role, email),
      query(env, 'INSERT INTO account_passwords (email, user_id, salt, digest) SELECT ?, id, ?, ? FROM users WHERE id = ?',
        email, salt, digest, id),
      query(env, 'INSERT INTO account_sessions (token, user_id, expiry) SELECT ?, id, ? FROM users WHERE id = ?',
        session.token, session.expiry, id),
      ...(auth.token ? [query(env, 'DELETE FROM account_sessions WHERE token = ? AND EXISTS (SELECT 1 FROM users WHERE id = ?)', auth.token, id)] : [])
    ]);
    if (!insert.meta.changes) fail('emailExistsHosted', 409);
  } else {
    const credentials = await first(env, 'SELECT user_id, salt, digest FROM account_passwords WHERE email = ?', email);
    const computed = await derive(password, credentials?.salt ?? '0'.repeat(32));
    const expected = Uint8Array.from((credentials?.digest ?? '0'.repeat(64)).match(/../g), byte => parseInt(byte, 16));
    if (!timingSafeEqual(computed, expected) || !credentials) fail('wrongCredentials', 401);
    id = credentials.user_id;
    await env.DB.batch([
      ...removePrevious,
      query(env, 'INSERT INTO account_sessions (token, user_id, expiry) VALUES (?, ?, ?)', session.token, id, session.expiry),
      query(env, 'DELETE FROM auth_limits WHERE scope = ?', scope)
    ]);
  }
  const user = userRecord(await first(env, 'SELECT * FROM users WHERE id = ?', id));
  return loginResponse(await authInfo(env, { ...auth, user, method: 'email' }), session, register ? 201 : 200);
}

export async function registerChatGPT(env, auth, data) {
  const { identity, user } = auth;
  if (!identity) fail('loginRequired', 401);
  if (auth.method === 'email') fail('forbidden', 403);
  if (user) return authInfo(env, auth);
  const { name, role } = validProfile(data);
  const email = validEmail(identity.email);
  await run(env, `
    INSERT INTO users (id, email, name, role)
    SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = ? COLLATE NOCASE)
    ON CONFLICT(id) DO NOTHING
  `, identity.id, email, name, role, email);
  const created = userRecord(await first(env, 'SELECT * FROM users WHERE id = ?', identity.id));
  if (!created) fail('linkEmailFirst', 409);
  return authInfo(env, { ...auth, user: created, method: 'chatgpt' });
}

export async function addAccountPassword(request, env, context, auth, data) {
  if (auth.method !== 'chatgpt' || !auth.identity || !auth.user) fail('forbidden', 403);
  const email = validEmail(auth.identity.email);
  if (email !== validEmail(auth.user.email)) fail('accountEmailMismatch', 409);
  const password = validPassword(data.password, true);
  await throttle(request, env, context, email, 'password');
  const { salt, digest } = await passwordRecord(password);
  const result = await run(env, `
    INSERT INTO account_passwords (email, user_id, salt, digest) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING
  `, email, auth.user.id, salt, digest);
  if (!result.meta.changes) fail('emailExistsHosted', 409);
  return authInfo(env, auth);
}

export async function linkChatGPT(env, auth) {
  if (auth.method !== 'email' || !auth.identity || !auth.user) fail('loginRequired', 401);
  const { identity, user } = auth;
  if (validEmail(identity.email) !== validEmail(user.email)) fail('accountEmailMismatch', 409);
  if (!user.id.startsWith(emailUserPrefix)) {
    if (user.id !== identity.id) fail('accountAlreadyLinked', 409);
    return authInfo(env, auth);
  }
  await run(env, `
    INSERT INTO account_chatgpt_links (subject, user_id)
    SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM users WHERE id = ?)
    ON CONFLICT DO NOTHING
  `, identity.id, user.id, identity.id);
  const link = await first(env, 'SELECT user_id FROM account_chatgpt_links WHERE subject = ?', identity.id);
  if (link?.user_id !== user.id) fail('accountAlreadyLinked', 409);
  return authInfo(env, auth);
}

export async function logOut(env, auth) {
  if (auth.token) await run(env, 'DELETE FROM account_sessions WHERE token = ?', auth.token);
  return loginResponse({ user: null, chatgptSignOut: !!auth.identity }, null);
}
