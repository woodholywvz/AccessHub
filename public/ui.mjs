import { t, local } from './i18n.mjs';

const paths = {
  logo: '<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M5 16v-4a3 3 0 0 1 3-3h5a3 3 0 0 0 3-3h1M10 18h4a5 5 0 0 0 5-5V8"/>',
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M4.5 21v-1a4.5 4.5 0 0 1 4.5-4.5h6a4.5 4.5 0 0 1 4.5 4.5v1"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon: '<path d="M20.9 13.1A9 9 0 0 1 10.9 3 9 9 0 1 0 21 13.1z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18m-9-9a12 12 0 0 1 0 18 12 12 0 0 1 0-18z"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  pin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0z"/><circle cx="12" cy="10" r="2.5"/>',
  navigation: '<path d="m3 11 18-8-8 18-2-8-8-2z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  bookmark: '<path d="M6 4h12v16l-6-4-6 4z"/>',
  share: '<path d="M12 15V3m-4 4 4-4 4 4M6 10H4v10h16V10h-2"/>',
  qr: '<path d="M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h3v3h-3zm7 0v3m-7 4h3m4 0v-1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  external: '<path d="M13 4h7v7m0-7-9 9m7 0v7H4V6h7"/>',
  book: '<path d="M12 6a5 5 0 0 0-4-2H3v15h5a5 5 0 0 1 4 2 5 5 0 0 1 4-2h5V4h-5a5 5 0 0 0-4 2zm0 0v15"/>',
  health: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  museum: '<path d="m3 9 9-6 9 6zM4 21h16M6 18v-6m4 6v-6m4 6v-6m4 6v-6"/>',
  building: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1M11 21v-3h2v3"/>',
  wheelchair: '<circle cx="12.2" cy="4" r="2"/><path d="m11 7 1.3 6H17l3 6 2-1M12 10h5M9 11a5 5 0 1 0 6 7"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  filter: '<path d="M4 7h16M7 12h10m-7 5h4"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  elevator: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 4v16m-6-9 2-2 2 2m-2-2v6m6-2 2 2 2-2m-2 2V9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  target: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 3v2m0 14v2m7-9h2M3 12h2"/>',
  alert: '<path d="m10.3 4.8-7 12.2A2 2 0 0 0 5 20h14a2 2 0 0 0 1.7-3l-7-12.2a2 2 0 0 0-3.4 0zM12 9v4m0 3h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  edit: '<path d="m15 5 4 4M4 20l4-.9 12-12a2.8 2.8 0 0 0-4-4l-12 12z"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  route: '<circle cx="6" cy="17" r="2.5"/><circle cx="18" cy="7" r="2.5"/><path d="M9 17h7a3 3 0 0 0 0-6H8a2 2 0 1 1 0-4h7"/>',
  flag: '<path d="M5 21V4m0 1c6-4 8 4 14 0v10c-6 4-8-4-14 0"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="3"/>'
};
export function icon(name, size = 20) {
  return '<svg class="icon" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || paths.building) + '</svg>';
}
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export const tx = (lang, key) => esc(t(lang, key));
export const lx = (lang, value) => esc(local(lang, value));
export const checked = value => value ? ' checked' : '';
export const selected = value => value ? ' selected' : '';
export const placeLink = id => '#/place/' + encodeURIComponent(id);
export const planLink = id => '#/plan/' + encodeURIComponent(id);
export const editLink = id => '#/edit/' + encodeURIComponent(id);
export const logo = () => '<span class="brand-symbol">' + icon('logo', 23) + '</span><span>Access<span class="accent">Hub</span></span>';
export const iconButton = (action, name, label, extra = '') => '<button type="button" class="icon-button" data-action="' + action + '" aria-label="' + esc(label) + '" title="' + esc(label) + '" ' + extra + '>' + icon(name, 19) + '</button>';
export const featureTags = (lang, features, limit = 6) => features.slice(0, limit)
  .map(key => '<span class="tag">' + icon('check', 13) + tx(lang, key) + '</span>').join('');
export const ceiling = 2_000_000;

export async function fileData(file) {
  if (!file?.size) return '';
  if (file.size > ceiling || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('badImage');
  const encoded = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('badImage'));
    reader.readAsDataURL(file);
  });
  return encoded;
}

export async function planPhotoData(file) {
  const formats = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
  if (!file?.size || file.size > 20_000_000 || (file.type && !formats.includes(file.type))) throw new Error('badPlanPhoto');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1440 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const photo = canvas.toDataURL('image/jpeg', .82);
    if (!photo.startsWith('data:image/jpeg;') || photo.length > Math.ceil(ceiling / 3) * 4 + 23) throw new Error();
    return photo;
  } catch {
    throw new Error('badPlanPhoto');
  } finally { URL.revokeObjectURL(url); }
}

let demoView = 'admin';
export function setDemoRequestView(value) {
  demoView = ['visitor', 'organization'].includes(value) ? value : 'admin';
}

export async function api(path, method = 'GET', data) {
  let response;
  const headers = {};
  if (demoView !== 'admin') headers['X-AccessHub-View'] = demoView;
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  try {
    response = await fetch('/api/' + path, {
      method, headers, ...(data === undefined ? {} : { body: JSON.stringify(data) })
    });
  } catch {
    throw new Error('offline');
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'serverError');
  return body;
}

export const notice = (lang, key, type = '') => '<p class="notice ' + type + '">' + icon(type === 'warning' ? 'alert' : 'info', 19) + '<span>' + tx(lang, key) + '</span></p>';
export const errorSlot = () => '<p class="form-error" role="alert" hidden></p>';
