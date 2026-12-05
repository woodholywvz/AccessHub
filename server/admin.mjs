import { fail } from './validation.mjs';

export async function grantAdmin(query, address) {
  const email = typeof address === 'string' ? address.trim().toLowerCase() : '';
  if (email.length > 250 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('invalidEmail');
  const accounts = await query('SELECT id, is_admin FROM users WHERE email = ? COLLATE NOCASE LIMIT 2', email);
  if (!accounts.length) fail('adminAccountMissing', 404);
  if (accounts.length > 1) fail('adminAccountAmbiguous', 409);
  const [account] = accounts;
  if (account.is_admin) return { granted: false };
  const updated = await query('UPDATE users SET is_admin = 1 WHERE id = ? AND is_admin = 0 RETURNING id', account.id);
  return { granted: updated.length > 0 };
}
