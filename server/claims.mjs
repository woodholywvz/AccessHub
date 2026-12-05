import { pathToFileURL } from 'node:url';
import { catalogId } from './catalog.mjs';
import { signOrganizationCode, verifyOrganizationCode } from './organization-claims.mjs';

export function invite(place, email) {
  return signOrganizationCode(process.env.ORG_PUBLISH_SECRET, place, email);
}

export function validInvite(place, email, value) {
  return verifyOrganizationCode(process.env.ORG_PUBLISH_SECRET, place, email, value);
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
