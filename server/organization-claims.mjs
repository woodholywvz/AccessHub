import { createHmac, timingSafeEqual } from 'node:crypto';
import { catalogId } from './catalog.mjs';
import { fail, validEmail } from './validation.mjs';

export function signOrganizationCode(secret, placeId, email) {
  return createHmac('sha256', secret).update(placeId + '\n' + email.trim().toLowerCase()).digest('base64url');
}

export function verifyOrganizationCode(secret, placeId, email, value) {
  if (!secret) return true;
  const code = typeof value === 'string' ? value.trim() : '';
  if (!/^[\w-]{43}$/.test(code)) return false;
  const encoder = new TextEncoder();
  return timingSafeEqual(encoder.encode(signOrganizationCode(secret, placeId, email)), encoder.encode(code));
}

export async function issueOrganizationCode({ placeId, email }, secret, findPlace, findPublication) {
  if (!secret) fail('claimCodesUnavailable', 409);
  if (!catalogId(placeId)) fail('missingPlace', 404);
  const recipient = validEmail(email);
  if (!await findPlace(placeId)) fail('missingPlace', 404);
  if (await findPublication(placeId)) fail('claimAlreadyOwned', 409);
  return { code: signOrganizationCode(secret, placeId, recipient) };
}
