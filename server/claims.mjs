import { createHmac, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { catalogId } from './catalog.mjs';

export function invite(place, email) {
  return createHmac('sha256', process.env.ORG_PUBLISH_SECRET)
    .update(place + '\n' + email.trim().toLowerCase()).digest('base64url');
}

export function validInvite(place, email, value) {
  if (!process.env.ORG_PUBLISH_SECRET) return true;
  if (typeof value !== 'string' || !/^[\w-]{43}$/.test(value)) return false;
  return timingSafeEqual(Buffer.from(invite(place, email)), Buffer.from(value));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [, , id, email] = process.argv;
  if (!process.env.ORG_PUBLISH_SECRET || !catalogId(id) || !email?.includes('@')) {
    console.error('Set ORG_PUBLISH_SECRET and run npm run invite -- <2GIS place ID> <organization email>');
    process.exitCode = 1;
  } else {
    console.log(invite(id, email));
  }
}
