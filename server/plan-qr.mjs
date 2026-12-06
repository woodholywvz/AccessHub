import { renderSVG } from 'uqr';
import { planLink } from '../public/ui.mjs';

export function planQr(origin, id) {
  const url = new URL(planLink(id), origin).href;
  const svg = renderSVG(url, { border: 4, ecc: 'Q' });
  return { url, svg };
}

export const planQrDownloadHeaders = id => ({
  'Content-Type': 'image/svg+xml; charset=utf-8',
  'Content-Disposition': 'attachment; filename="AccessHub-' + id + '.svg"',
  'Cache-Control': 'private, no-store'
});
