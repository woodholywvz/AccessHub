import { demos } from './demo.mjs';
import { languages, local, t } from './i18n.mjs';
import { emptyNeeds, needs, nodeName, routeLegs, validRampSlope } from './routing.mjs';
import { discover, discoveryPlaces, savedPlaces, cities } from './discover.mjs';
import { CityMap } from './city-map.mjs';
import { edgeName, planPointPhotoMarker, routeFor, showPlace, showPublicPlan } from './place.mjs';
import { showEditor, draftFor, starter, newId, checkpoint, undoPlan, editorPhotoField, selectedPointPhoto, elevatorSegments, elevatorStops } from './editor.mjs';
import { contourBounds, maxPlanVertices, roomContour, svgPlanPoints, validRoomContour } from './plan-geometry.mjs';
import { checks, profilePage, modalBody, rampLimitField } from './account.mjs';
import { tx, esc, icon, iconButton, logo, api, errorSlot, fileData, planPhotoData, selected, notice, placeLink, planLink, setDemoRequestView } from './ui.mjs';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const notification = document.querySelector('#notification');
const cityMap = new CityMap();
const emptyList = () => ({ items: [], page: 0, more: false, q: '', loading: false, error: '', reload: false });
function stored(key, fallback) {
  try { return localStorage.getItem('accesshub-' + key) || fallback; }
  catch { return fallback; }
}
function remember(key, value) {
  try { localStorage.setItem('accesshub-' + key, value); } catch {}
}
function storedList(key) {
  try {
    const list = JSON.parse(stored(key, '[]'));
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
function readRequirements() {
  try {
    const saved = JSON.parse(stored('visit-requirements', '{}'));
    const width = Number.isInteger(saved?.width) && saved.width >= 40 && saved.width <= 300 ? saved.width : 0;
    const maxRampSlope = validRampSlope(saved?.maxRampSlope) ? saved.maxRampSlope : null;
    return Object.fromEntries([['width', width], ['maxRampSlope', maxRampSlope], ...needs.map(key => [key, saved?.[key] === true])]);
  } catch { return emptyNeeds; }
}
const savedLang = stored('lang', 'ru');
const savedCity = stored('city', 'almaty');
const isCatalog = view => view === 'home' || view === 'map';
const isPlaceView = view => view === 'place' || view === 'plan';
const state = {
  lang: languages.includes(savedLang) ? savedLang : 'ru',
  theme: stored('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  city: Object.hasOwn(cities, savedCity) ? savedCity : 'almaty',
  view: 'home', id: '', query: '', filter: 'all', search: emptyList(), inside: emptyList(),
  pane: 'list', area: '', mapSelection: '', catalogScroll: 0,
  bookmarks: storedList('bookmarks').filter(place => place?.id), recent: storedList('recent').filter(item => typeof item === 'string'),
  guestNeeds: readRequirements(),
  user: null, identity: null, methods: null, hosted: !!document.querySelector('meta[name="accesshub-identity"]'),
  mapKey: '', organizationCodes: false, demoMode: false, demoView: stored('demo-view', 'admin'),
  booted: false, place: null, detail: {}, draft: null, modal: null, error: '', planViews: new Map()
};
setDemoRequestView(state.demoView);
let toastTimer;
let modalOpener;
let afterLogin = '';
let placeRequest;
let reportRequest;
let lastHash;

function currentRequirements() {
  return state.detail.requirements || state.user?.needs || state.guestNeeds;
}

function alertUser(key, error = false) {
  clearTimeout(toastTimer);
  notification.hidden = false;
  notification.classList.toggle('is-error', error);
  notification.textContent = t(state.lang, key);
  toastTimer = setTimeout(() => { notification.hidden = true; }, 4800);
}
function formError(form, key) {
  const slot = form.querySelector('.form-error');
  if (!slot) {
    if (key) alertUser(key, true);
    return;
  }
  slot.hidden = !key;
  slot.textContent = key ? t(state.lang, key) : '';
}

function nav(link, label, symbol, current) {
  return '<a href="' + link + '" class="nav-link ' + (current ? 'current' : '') + '"' +
    (current ? ' aria-current="page"' : '') + '>' + icon(symbol, 18) + '<span>' + label + '</span></a>';
}

function header(lang) {
  const compact = state.view === 'plan';
  const navLinks = compact ? '' : nav('#/', tx(lang, 'places'), 'search', ['home', 'map', 'place', 'edit'].includes(state.view)) +
    nav('#/saved', tx(lang, 'savedPlaces'), 'bookmark', state.view === 'saved') +
    nav('#/profile', tx(lang, 'account'), 'user', state.view === 'profile');
  const options = [['ru', 'RU', 'Русский'], ['kk', 'ҚАЗ', 'Қазақша'], ['en', 'EN', 'English']].map(([code, short, name]) =>
    '<option value="' + code + '" title="' + name + '"' + selected(code === lang) + '>' + short + '</option>').join('');
  return '<a class="skip" href="#main" data-action="skip">' + tx(lang, 'skip') + '</a><header class="top' + (compact ? ' compact-top' : '') +
    '"><div class="top-inner"><a class="brand" href="#/">' + logo() + '</a>' +
    (navLinks ? '<nav class="top-nav" aria-label="AccessHub">' + navLinks + '</nav>' : '') + '<div class="top-actions"><label class="language-control">' +
    icon('globe', 18) + '<select id="language" aria-label="' + tx(lang, 'language') + '">' + options + '</select>' + icon('down', 13) + '</label>' +
    iconButton('theme', state.theme === 'dark' ? 'sun' : 'moon', t(lang, state.theme === 'dark' ? 'light' : 'dark')) +
    (compact ? '' : state.user ? '<a class="avatar" href="#/profile" aria-label="' + tx(lang, 'profile') + '">' + esc(state.user.name[0]?.toUpperCase()) +
      '</a>' : '<button class="button header-login" data-action="login" aria-label="' + tx(lang, 'signIn') + '">' + icon('user', 17) + '<span>' + tx(lang, 'signIn') +
      '</span></button>') + '</div></div></header>';
}

function footer(lang) {
  return '<footer class="footer"><span>' + tx(lang, 'directory') + '</span><button class="text-button" data-action="about">' +
    tx(lang, 'about') + '</button></footer><nav class="bottom-nav" aria-label="AccessHub">' +
    nav('#/', tx(lang, 'places'), 'search', ['home', 'map', 'place', 'edit'].includes(state.view)) +
    nav('#/saved', tx(lang, 'savedPlaces'), 'bookmark', state.view === 'saved') +
    nav('#/profile', tx(lang, 'profile'), 'user', state.view === 'profile') + '</nav>';
}

function page() {
  const { view, lang, place, error } = state;
  if (isCatalog(view)) return discover(state);
  if (view === 'saved') return savedPlaces(state);
  if (view === 'profile') return profilePage(state) + (state.user ? '' :
    '<section class="surface profile-guest"><h2>' + tx(lang, 'routeRequirements') + '</h2><p>' +
    tx(lang, 'guestRequirements') + '</p><button class="button secondary" data-action="route-requirements">' +
    tx(lang, 'changeRequirements') + '</button></section>');
  if (error) return '<a href="#/map" class="text-back">' + icon('back', 19) + tx(lang, 'back') + '</a>' + notice(lang, error, 'warning');
  if (!place) return '<p class="loading" role="status">' + tx(lang, 'loading') + '</p>';
  if (view === 'plan') return showPublicPlan({ ...state, requirements: currentRequirements() });
  return view === 'edit' ? showEditor(state) : showPlace({ ...state, requirements: currentRequirements() });
}

function restoreFocus(previous) {
  if (!previous || previous === document.body || previous.isConnected) return;
  const data = previous.dataset;
  const attr = Object.keys(data).includes('routeField') ? 'route-field' :
    Object.keys(data).includes('action') ? 'action' : '';
  const value = attr === 'route-field' ? data.routeField : data.action;
  const containers = ['.visit-panel', '.route-card', '.profile-guest'];
  const container = containers.find(selector => previous.closest(selector));
  const selector = previous.id ? '#' + CSS.escape(previous.id) :
    attr ? '[data-' + attr + '="' + CSS.escape(value) + '"]' +
      (data.value ? '[data-value="' + CSS.escape(data.value) + '"]' : '') +
      (data.id ? '[data-id="' + CSS.escape(data.id) + '"]' : '') : '';
  if (selector) {
    const next = container ? app.querySelector(container)?.querySelector(selector) : null;
    (next || app.querySelector(selector))?.focus({ preventScroll: true });
  }
}

function render({ refocus = true } = {}) {
  const previous = document.activeElement;
  const oldViewport = app.querySelector('[data-plan-view]');
  if (oldViewport) {
    const view = state.planViews.get(oldViewport.dataset.planView);
    if (view) Object.assign(view, { left: oldViewport.scrollLeft, top: oldViewport.scrollTop });
  }
  const scroll = app.querySelector('.catalog-results')?.scrollTop || 0;
  const typed = previous?.id === 'catalog-query' && previous.value !== previous.defaultValue ? previous.value : null;
  const lang = state.lang;
  const floorSettingsOpen = app.querySelector('.editor-settings')?.open;
  document.title = state.view === 'plan' && state.place ? local(lang, state.place.title) + ' · AccessHub' : 'AccessHub';
  document.documentElement.lang = lang;
  document.documentElement.dataset.theme = state.theme;
  document.querySelector('meta[name="theme-color"]').content = state.theme === 'dark' ? '#101a27' : '#f6f8f9';
  app.innerHTML = header(lang) + '<main class="shell page-' + state.view + '" id="main" tabindex="-1">' + page() +
    '</main>' + (state.view === 'plan' ? '' : '<div class="shell">' + footer(lang) + '</div>');
  const settings = app.querySelector('.editor-settings');
  if (settings && floorSettingsOpen) settings.open = true;
  const viewport = app.querySelector('[data-plan-view]');
  const view = viewport && state.planViews.get(viewport.dataset.planView);
  if (view) viewport.scrollTo(view.left || 0, view.top || 0);
  cityMap.connect({
    city: state.city, lang, key: state.mapKey, checked: state.booted, query: state.query, area: state.area, filter: state.filter,
    selection: state.mapSelection, places: discoveryPlaces(state), onSelection: selectOnMap
  });
  const results = app.querySelector('.catalog-results');
  if (results) results.scrollTop = scroll;
  const searchInput = app.querySelector('#catalog-query');
  if (searchInput && typed !== null) searchInput.value = typed;
  if (refocus && !dialog.open) restoreFocus(previous);
}

function zoomPlan(button) {
  const viewer = button.closest('.plan-view');
  const viewport = viewer.querySelector('[data-plan-view]');
  const key = viewport.dataset.planView;
  const current = state.planViews.get(key)?.zoom || 100;
  const zoom = button.dataset.value === 'reset' ? 100 : Math.max(100, Math.min(300, current + Number(button.dataset.value)));
  if (zoom === current) return;
  const centerX = viewport.scrollLeft + viewport.clientWidth / 2;
  const centerY = viewport.scrollTop + Math.min(viewport.clientHeight, viewport.scrollHeight) / 2;
  viewport.style.setProperty('--plan-zoom', zoom + '%');
  viewport.scrollTo(zoom === 100 ? 0 : centerX * zoom / current - viewport.clientWidth / 2,
    zoom === 100 ? 0 : centerY * zoom / current - viewport.clientHeight / 2);
  state.planViews.delete(key);
  state.planViews.set(key, { zoom, left: viewport.scrollLeft, top: viewport.scrollTop });
  if (state.planViews.size > 60) state.planViews.delete(state.planViews.keys().next().value);
  viewer.querySelector('#plan-zoom-value').textContent = zoom + '%';
  viewer.querySelector('[data-value="-50"]').disabled = zoom === 100;
  viewer.querySelector('[data-value="50"]').disabled = zoom === 300;
  if (button.disabled) viewer.querySelector('[data-value="reset"]').focus({ preventScroll: true });
}

function selectOnMap(id) {
  if (!discoveryPlaces(state).some(place => place.id === id)) { location.hash = placeLink(id); return; }
  state.mapSelection = id;
  render();
  document.querySelector('.map-selection a')?.focus({ preventScroll: true });
}

function bookmark(id) {
  const found = state.bookmarks.some(place => place.id === id);
  if (found) state.bookmarks = state.bookmarks.filter(place => place.id !== id);
  else {
    const place = state.place?.id === id ? state.place : state.search.items.find(entry => entry.id === id);
    if (!place) return;
    const { title, subtitle, address, addressNote, type } = place;
    state.bookmarks = [{ id, title, subtitle, address, addressNote, type }, ...state.bookmarks].slice(0, 100);
  }
  remember('bookmarks', JSON.stringify(state.bookmarks));
  render();
  alertUser(found ? 'placeUnsaved' : 'placeSaved');
}

function submitCatalog(q, { area = '', rememberQuery = true } = {}) {
  state.area = area;
  state.mapSelection = '';
  if (q && q.length < 2) { alertUser('shortQuery', true); return; }
  if (q && rememberQuery) {
    state.recent = [q, ...state.recent.filter(value => value.toLowerCase() !== q.toLowerCase())].slice(0, 5);
    remember('recent', JSON.stringify(state.recent));
  }
  return runSearch('search', q, false);
}

function openModal(type, options = {}) {
  if (!dialog.open) modalOpener = document.activeElement;
  state.modal = { type, ...options };
  dialog.toggleAttribute('data-plan-photo-modal', type === 'plan-photo');
  dialog.toggleAttribute('data-plan-qr-modal', type === 'plan-qr');
  dialog.innerHTML = type === 'route-requirements' ? requirementForm(state.lang) : modalBody(state);
  if (!dialog.open) dialog.showModal();
  if (type === 'about' || type === 'plan-qr') dialog.querySelector('button').focus();
  else dialog.querySelector('form input:not([type=radio]), form select')?.focus();
}

function requirementForm(lang) {
  const profile = currentRequirements();
  return '<button type="button" class="icon-button modal-close" data-action="modal-close" aria-label="' + tx(lang, 'close') +
    '">' + icon('close', 20) + '</button><h2 id="modal-title">' + tx(lang, 'routeRequirements') + '</h2><p>' +
    tx(lang, state.user ? 'visitOverride' : 'guestRequirements') + '</p><form data-form="route-requirements">' +
    '<label><span>' + tx(lang, 'minWidth') + '</span><input name="width" type="number" min="40" max="300" inputmode="numeric" value="' +
    esc(profile.width || '') + '" aria-describedby="visit-width-hint"><small id="visit-width-hint">' + tx(lang, 'widthHint') + '</small></label>' +
    rampLimitField(lang, profile, 'visit-ramp-hint') + checks(lang, profile, needs) + errorSlot() + '<button class="button primary">' + tx(lang, 'save') + '</button>' +
    (state.detail.requirements && state.user ? '<button class="text-button" type="button" data-action="route-use-profile">' +
    tx(lang, 'useProfileRequirements') + '</button>' : '') + '</form>';
}

function closeModal() {
  if (dialog.open) dialog.close();
  state.modal = null;
  if (modalOpener?.isConnected) modalOpener.focus();
}

function applyAuth(result) {
  state.user = result.user;
  state.identity = result.identity || null;
  state.methods = result.methods || null;
  if (typeof result.demoMode === 'boolean') state.demoMode = result.demoMode;
}

function syncDetail(place, previous = {}) {
  const nodes = place.plan?.nodes || [];
  const same = id => nodes.some(node => node.id === id);
  const from = same(previous.from) ? previous.from : place.demo ? nodes[0]?.id : undefined;
  const fallback = place.demo ? (from !== 'desk' ? 'desk' : nodes.find(node => node.id !== from)?.id) : undefined;
  const to = same(previous.to) && previous.to !== from ? previous.to : fallback;
  const floor = place.plan?.floors.some(floor => floor.id === previous.floor)
    ? previous.floor : nodes.find(node => node.id === from)?.floor || place.plan?.floors[0]?.id;
  const linkMissing = previous.linkMissing || !!previous.shared && (previous.from !== from || previous.to !== to);
  const guide = previous.to === to && same(previous.guide?.at) ? previous.guide : null;
  return { from, to, floor, closed: previous.closed ?? false, liftClosed: previous.liftClosed ?? false, guide, requirements: previous.requirements, linkMissing };
}

async function loadPlace({ reset = false } = {}) {
  const view = state.view, id = state.id, lang = state.lang;
  const request = placeRequest = {};
  const current = () => placeRequest === request && state.view === view && state.id === id && state.lang === lang;
  try {
    const { place } = await api('place/' + encodeURIComponent(id) + '?lang=' + lang + (view === 'edit' ? '&mode=edit' : ''));
    if (!current()) return;
    if (view === 'edit' && !place.canEdit) throw new Error('forbidden');
    const previous = state.detail;
    state.error = '';
    state.place = place;
    state.detail = syncDetail(place, previous);
    if (view === 'edit' && (reset || !state.draft)) state.draft = draftFor(place, lang);
    render();
    if (view === 'place' && place.type === 'building' && (reset || state.inside.page === 0 || previous.shared)) {
      runSearch('inside', state.inside.q, false);
    }
    if (previous.shared) focusSection('route-panel');
  } catch (error) {
    if (!current()) return;
    if (isPlaceView(view) && state.place?.demo) return;
    state.error = error.message;
    render();
  }
}

function focusSection(id) {
  const section = document.getElementById(id);
  section?.focus({ preventScroll: true });
  section?.scrollIntoView({ block: 'start' });
}

function readRoute() {
  if (lastHash === location.hash) return;
  lastHash = location.hash;
  const [path, query] = lastHash.split('?', 2);
  const [, view = '', id = ''] = /^#\/([^/]*)\/?([\w-]*)$/.exec(path) || [];
  const next = ['map', 'profile', 'saved'].includes(view) ? view : (isPlaceView(view) || view === 'edit') && id ? view : 'home';
  if (isCatalog(state.view) && !isCatalog(next)) state.catalogScroll = window.scrollY;
  if (next === 'map') state.pane = 'map';
  state.view = next;
  state.id = id;
  state.error = '';
  state.place = isPlaceView(next) ? demos.find(place => place.id === id) || null : null;
  const options = new URLSearchParams(query);
  const shared = isPlaceView(next) && options.has('from') && options.has('to');
  const detail = shared ? { from: options.get('from'), to: options.get('to'), shared } : {};
  state.detail = state.place ? syncDetail(state.place, detail) : detail;
  state.inside = emptyList();
  state.draft = null;
  if (dialog.open) closeModal();
  render({ refocus: false });
  window.scrollTo(0, isCatalog(next) ? state.catalogScroll : 0);
  document.querySelector('#main').focus({ preventScroll: true });
  if (state.place && shared) focusSection('route-panel');
  if (isPlaceView(next) || next === 'edit') loadPlace({ reset: true });
  if (next === 'profile' && state.booted && state.user) refreshAdminRole();
  if (isCatalog(next) && state.search.reload && !state.search.loading) runSearch('search', state.query, false);
}

async function refreshAdminRole() {
  const id = state.user.id;
  const view = state.demoView;
  try {
    const { user } = await api('bootstrap');
    if (user?.id !== id || state.user?.id !== id || view !== state.demoView || user.isAdmin === state.user.isAdmin) return;
    state.user.isAdmin = user.isAdmin;
    if (state.view === 'profile') render();
  } catch {}
}

async function changeDemoView(control) {
  if (!state.demoMode || !state.user) return;
  const previous = state.demoView;
  const actor = state.user.id;
  const view = control.value;
  if (!['admin', 'organization', 'visitor'].includes(view) || previous === view) return;
  control.disabled = true;
  state.demoView = view;
  setDemoRequestView(view);
  try {
    const result = await api('bootstrap');
    if (state.user?.id !== actor || state.demoView !== view) return;
    applyAuth(result);
    remember('demo-view', view);
    state.search.reload = true;
    render();
  } catch (error) {
    if (state.user?.id === actor && state.demoView === view) {
      state.demoView = previous;
      setDemoRequestView(previous);
      control.value = previous;
    }
    throw error;
  } finally { control.disabled = false; }
}

async function runSearch(type, q, append) {
  const list = type === 'inside' ? state.inside : state.search;
  if (append && list.loading) return;
  if (!append) Object.assign(list, emptyList());
  list.q = q;
  if (type === 'search') state.query = q;
  const page = append ? list.page + 1 : 1;
  const params = new URLSearchParams({ q, city: state.city, lang: state.lang, page });
  if (type === 'inside') params.set('building', state.id);
  if (type === 'search' && state.filter === 'plan') params.set('plans', '1');
  else if (type === 'search' && state.area) params.set('center', state.area);
  if (!append && type === 'search') app.querySelector('.catalog-results')?.scrollTo(0, 0);
  const request = list.request = {};
  list.loading = true;
  list.error = '';
  render();
  try {
    const result = await api('search?' + params);
    if (list.request !== request) return;
    const items = append ? [...list.items, ...result.items] : result.items;
    list.items = [...new Map(items.map(place => [place.id, place])).values()];
    list.page = page;
    list.more = result.more;
  } catch (error) {
    if (list.request !== request) return;
    list.error = error.message;
  } finally {
    if (list.request === request) {
      list.loading = false;
      render();
    }
  }
}

async function refreshReports() {
  if (!isPlaceView(state.view) || !state.place || dialog.open || document.hidden) return;
  const place = state.place;
  const request = reportRequest = {};
  const current = () => state.place === place && reportRequest === request;
  try {
    const { reports } = await api('place/' + encodeURIComponent(place.planScope || place.id) + '/reports');
    if (!current()) return;
    const guide = state.detail.guide;
    const wasStale = guide?.stale;
    if (guide) guide.stale = false;
    if (JSON.stringify(place.reports || []) !== JSON.stringify(reports)) {
      updateGuide(() => { place.reports = reports; });
      render();
    } else if (wasStale) render();
  } catch {
    const guide = state.detail.guide;
    if (!current() || place.demo || !guide || guide.stale) return;
    guide.stale = true;
    render();
  }
}

function activeRoute() {
  return routeFor(state.place, state.detail, currentRequirements()).route;
}

function updateGuide(update) {
  const guide = state.detail.guide;
  const signature = () => activeRoute()?.segments.map(segment => segment.id).join('|');
  const before = guide ? signature() : null;
  update();
  if (guide && before !== signature()) guide.updated = true;
}

async function sharePlace(hash, label) {
  const url = new URL(hash, location.origin + '/').href;
  if (navigator.share) {
    try { await navigator.share({ title: t(state.lang, label), url }); }
    catch (error) { if (error.name !== 'AbortError') throw error; }
  } else if (navigator.clipboard) {
    await navigator.clipboard.writeText(url);
    alertUser('linkCopied');
  } else window.prompt(t(state.lang, label), url);
}

function removeNodes(ids) {
  const plan = state.draft.plan;
  const removed = plan.edges.filter(edge => ids.has(edge.from) || ids.has(edge.to));
  const lifts = new Set(removed.map(edge => edge.elevatorId).filter(Boolean));
  const previous = plan.edges;
  plan.nodes = plan.nodes.filter(node => !ids.has(node.id));
  plan.edges = previous.filter(edge => !lifts.has(edge.elevatorId) && !ids.has(edge.from) && !ids.has(edge.to));
  for (const elevatorId of lifts) {
    const edges = previous.filter(edge => edge.elevatorId === elevatorId);
    const { elevatorName, width, length, kind, handrails, tactile } = edges[0];
    const stops = elevatorStops(plan, edges);
    const ordered = plan.floors.map(floor => stops.get(floor.id)).filter(Boolean);
    plan.edges.push(...elevatorSegments(ordered, edges, { elevatorId, elevatorName, width, length, kind, handrails, tactile }));
  }
}

function editorFocus(id) {
  const field = document.getElementById(id);
  field?.focus();
  if (field?.type === 'text') field.select();
}

function addEditorShape(type, geometry) {
  const draft = state.draft;
  const items = type === 'room' ? draft.plan.rooms : draft.plan.nodes;
  if (items.length >= 150) return;
  checkpoint(draft);
  const id = newId();
  items.push({ id, floor: draft.floor, name: t(state.lang, type === 'room' ? 'editorRoom' : 'editorPoint') + ' ' +
    (items.filter(item => item.floor === draft.floor).length + 1), ...geometry });
  draft.editor.focusId = id;
  draft.editor.geometry = null;
  render();
  editorFocus('editor-object-name');
}

function planPosition(event, canvas, inset = 0) {
  const rect = canvas.getBoundingClientRect();
  const position = percent => Math.max(inset, Math.min(100 - inset, Math.round(percent * 100)));
  return { x: position((event.clientX - rect.left) / rect.width), y: position((event.clientY - rect.top) / rect.height) };
}

function choosePlanEndpoint(editor, from, to, id) {
  if (!editor[from] || editor[to] || editor[from] === id) {
    editor[from] = id;
    editor[to] = '';
  } else editor[to] = id;
}

function editorAction(name, value) {
  const draft = state.draft;
  if (!draft) return;
  const { editor, plan } = draft;
  const floor = plan.floors.find(item => item.id === draft.floor);
  switch (name) {
    case 'editor-mode':
      Object.assign(editor, { mode: value, focusId: '', geometry: null });
      break;
    case 'editor-point':
      if (editor.mode === 'passages') {
        editor.focusId = '';
        choosePlanEndpoint(editor, 'from', 'to', value);
      } else if (editor.mode === 'check') choosePlanEndpoint(editor, 'testFrom', 'testTo', value);
      else editor.focusId = value;
      break;
    case 'editor-room':
    case 'editor-passage':
    case 'editor-elevator':
      editor.focusId = value;
      editor.geometry = null;
      break;
    case 'editor-new-passage':
    case 'editor-new-elevator':
      Object.assign(editor, { focusId: '', from: '', to: '', geometry: null });
      break;
    case 'editor-remove-elevator':
      checkpoint(draft);
      plan.edges = plan.edges.filter(edge => edge.elevatorId !== value);
      editor.focusId = '';
      break;
    case 'editor-add-point': {
      const offset = plan.nodes.filter(node => node.floor === floor.id).length % 5;
      addEditorShape('point', { x: 42 + 4 * offset, y: 50 });
      return;
    }
    case 'editor-trace-room':
      editor.geometry = { kind: 'room', id: value, points: [] };
      break;
    case 'editor-trace-passage': {
      const edge = plan.edges.find(item => item.id === value);
      if (!edge) return;
      editor.geometry = { kind: 'passage', id: value, points: [...(edge.waypoints || [])] };
      break;
    }
    case 'editor-geometry-pop':
      editor.geometry?.points.pop();
      break;
    case 'editor-geometry-clear':
      if (editor.geometry) editor.geometry.points = [];
      break;
    case 'editor-geometry-cancel':
      editor.geometry = null;
      break;
    case 'editor-geometry-finish': {
      const geometry = editor.geometry;
      if (!geometry) return;
      const { id, points } = geometry;
      if (geometry.kind === 'room') {
        if (!validRoomContour(points)) throw new Error('invalidRoomContour');
        if (!id) { addEditorShape('room', { contour: points }); return; }
        const room = plan.rooms.find(item => item.id === id);
        if (room) editPlanObject(draft, room, { contour: points });
      } else {
        const edge = plan.edges.find(item => item.id === id);
        if (edge) editPlanObject(draft, edge, { waypoints: points });
      }
      editor.geometry = null;
      break;
    }
    case 'editor-undo':
      undoPlan(draft);
      break;
    case 'editor-floor-add': {
      if (plan.floors.length >= 5) return;
      checkpoint(draft);
      const newFloor = starter(state.lang);
      newFloor.label = String(plan.floors.length + 1);
      plan.floors.push(newFloor);
      draft.floor = newFloor.id;
      Object.assign(editor, { focusId: '', geometry: null });
      render();
      app.querySelector('.editor-settings').open = true;
      editorFocus('editor-floor-label');
      return;
    }
    case 'editor-floor-remove':
      if (plan.floors.length <= 1) return;
      checkpoint(draft);
      removeNodes(new Set(plan.nodes.filter(node => node.floor === value).map(node => node.id)));
      plan.floors = plan.floors.filter(item => item.id !== value);
      plan.rooms = plan.rooms.filter(room => room.floor !== value);
      draft.pendingImages.delete(value);
      draft.floor = plan.floors[0].id;
      Object.assign(editor, { focusId: '', geometry: null });
      break;
    case 'editor-background-remove':
      checkpoint(draft);
      draft.pendingImages.delete(floor.id);
      floor.image = '';
      break;
    case 'editor-remove-point':
      checkpoint(draft);
      removeNodes(new Set([value]));
      editor.focusId = '';
      break;
    case 'editor-remove-room':
    case 'editor-remove-passage': {
      checkpoint(draft);
      const field = name === 'editor-remove-room' ? 'rooms' : 'edges';
      plan[field] = plan[field].filter(item => item.id !== value);
      editor.focusId = '';
      editor.geometry = null;
      break;
    }
  }
  for (const key of ['from', 'to', 'testFrom', 'testTo']) {
    if (editor[key] && !plan.nodes.some(node => node.id === editor[key])) editor[key] = '';
  }
  render();
}

function applyEditorProperties(form) {
  const draft = state.draft;
  const { editor, plan } = draft;
  const data = new FormData(form);
  const values = Object.fromEntries(data);
  const kind = form.dataset.form;
  if (kind === 'editor-elevator') {
    const stops = plan.floors.map(floor => values['stop-' + floor.id]).filter(Boolean);
    if (stops.length < 2) throw new Error('liftTwoStops');
    const elevatorName = values.name.trim();
    if (!elevatorName) throw new Error('badPlan');
    const elevatorId = editor.focusId || newId();
    const previous = plan.edges.filter(edge => edge.elevatorId === elevatorId);
    const segments = elevatorSegments(stops, previous, { elevatorId, elevatorName, width: Number(values.width), length: Number(values.length),
      kind: 'elevator', handrails: data.has('handrails'), tactile: data.has('tactile') });
    if (plan.edges.length - previous.length + segments.length > 300) throw new Error('badPlan');
    if (previous.length === segments.length && segments.every((edge, index) =>
      Object.entries(edge).every(([key, value]) => (previous[index][key] ?? '') === value))) return;
    checkpoint(draft);
    plan.edges = plan.edges.filter(edge => edge.elevatorId !== elevatorId).concat(segments);
    editor.focusId = elevatorId;
    return;
  }
  if (kind === 'editor-passage') {
    const edge = plan.edges.find(item => item.id === editor.focusId);
    const changes = { kind: values.kind, width: Number(values.width), length: Number(values.length),
      slope: values.kind === 'ramp' && values.slope ? Number(values.slope) : undefined,
      handrails: data.has('handrails'), tactile: data.has('tactile') };
    if (edge) {
      editPlanObject(draft, edge, changes);
      return;
    }
    const { from, to } = values;
    if (!from || !to || from === to || plan.edges.length >= 300) throw new Error('badPlan');
    checkpoint(draft);
    const id = newId();
    plan.edges.push({ id, from, to, ...changes });
    Object.assign(editor, { focusId: id, from: '', to: '' });
    return;
  }
  const room = kind === 'editor-room';
  const item = (room ? plan.rooms : plan.nodes).find(shape => shape.id === editor.focusId);
  const name = values.name.trim();
  if (!name || !item) throw new Error('badPlan');
  editPlanObject(draft, item, room ? { name } : { name, x: Number(values.x), y: Number(values.y) });
}

function editPlanObject(draft, item, values) {
  if (Object.entries(values).every(([key, value]) => item[key] === value)) return;
  checkpoint(draft);
  Object.assign(item, values);
}

function photoItem(plan, group, id) {
  return (group === 'nodes' || group === 'edges') ? plan?.[group]?.find(item => item.id === id) : null;
}

function refreshEditorPhoto(group, item) {
  const id = CSS.escape(item.id);
  const field = app.querySelector('[data-editor-photo-field][data-photo-group="' + group + '"][data-id="' + id + '"]');
  if (field) field.outerHTML = editorPhotoField(state.lang, group, item);
  if (group === 'nodes') {
    const toolbar = app.querySelector('[data-selected-point-photo][data-id="' + id + '"]');
    if (toolbar) {
      const focused = toolbar.contains(document.activeElement);
      toolbar.outerHTML = selectedPointPhoto(state.lang, item);
      if (focused) app.querySelector('[data-action="editor-pick-point-photo"][data-id="' + id + '"]')?.focus({ preventScroll: true });
    }
    const canvas = app.querySelector('[data-plan-position="points"]');
    const marker = canvas?.querySelector('.plan-node-camera[data-id="' + id + '"]');
    if (marker) marker.remove();
    if (item.photo) {
      const point = canvas?.querySelector('[data-action="editor-point"][data-value="' + id + '"]');
      point?.insertAdjacentHTML('afterend', planPointPhotoMarker(state.lang, item));
    }
  }
  const undo = app.querySelector('[data-action="editor-undo"]');
  if (undo) undo.disabled = false;
}

async function changeEditorPhoto(input) {
  const file = input.files[0];
  const draft = state.draft;
  if (!file || !draft) return;
  const { photoGroup: group, id } = input.dataset;
  const slot = group + '/' + id;
  const request = {};
  draft.pendingImages.set(slot, request);
  try {
    const photo = await planPhotoData(file);
    if (state.draft !== draft || draft.pendingImages.get(slot) !== request) return;
    const item = photoItem(draft.plan, group, id);
    if (!item) return;
    checkpoint(draft);
    item.photo = photo;
    refreshEditorPhoto(group, item);
    alertUser('planPhotoReady');
  } catch (error) {
    if (state.draft === draft && draft.pendingImages.get(slot) === request) {
      input.value = '';
      throw error;
    }
  } finally {
    if (draft.pendingImages.get(slot) === request) draft.pendingImages.delete(slot);
  }
}

async function action(name, button) {
  const data = button.dataset;
  if (name === 'editor-pick-point-photo') {
    app.querySelector('[data-editor-photo][data-photo-group="nodes"][data-id="' + CSS.escape(data.id) + '"]')?.click();
    return;
  }
  if (name === 'editor-remove-photo' && state.draft) {
    const { photoGroup: group, id } = data;
    const item = photoItem(state.draft.plan, group, id);
    if (!item?.photo) return;
    state.draft.pendingImages.delete(group + '/' + id);
    checkpoint(state.draft);
    delete item.photo;
    refreshEditorPhoto(group, item);
    app.querySelector('[data-editor-photo]')?.focus();
    return;
  }
  if (name.startsWith('editor-')) return editorAction(name, data.value);
  switch (name) {
    case 'theme':
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      remember('theme', state.theme);
      render();
      break;
    case 'skip':
      document.querySelector('#main').focus();
      break;
    case 'login':
    case 'register':
      openModal(name);
      break;
    case 'chatgpt-register':
      openModal(name, { role: data.value || stored('onboarding-role', 'visitor') });
      break;
    case 'account-password':
      if (state.user) openModal(name);
      break;
    case 'toggle-password': {
      const input = button.closest('.password-field').querySelector('input');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.textContent = t(state.lang, show ? 'hidePassword' : 'showPassword');
      break;
    }
    case 'link-chatgpt':
      applyAuth(await api('profile/link-chatgpt', 'POST'));
      render();
      alertUser('chatGPTLinked');
      break;
    case 'about': openModal('about'); break;
    case 'plan-qr': {
      const place = state.place;
      if (!place?.canEdit || !place.hasOwner || !place.plan) break;
      openModal(name, { place });
      const request = state.modal;
      try {
        const qr = await api('place/' + encodeURIComponent(place.id) + '/plan-qr');
        if (state.modal === request) openModal(name, { place, qr });
      } catch (error) {
        if (state.modal === request) openModal(name, { place, error: error.message });
      }
      break;
    }
    case 'print-plan-qr': window.print(); break;
    case 'copy-plan-link': {
      const input = dialog.querySelector('[data-plan-qr-link]');
      if (!input) break;
      const status = dialog.querySelector('[data-qr-status]');
      try {
        await navigator.clipboard.writeText(input.value);
        status.textContent = t(state.lang, 'linkCopied');
      } catch {
        input.focus();
        input.select();
        status.textContent = t(state.lang, 'planLinkSelected');
      }
      break;
    }
    case 'view-plan-photo': {
      const plan = state.view === 'edit' ? state.draft?.plan : state.place?.plan;
      const item = photoItem(plan, data.photoGroup, data.id);
      if (!item?.photo) break;
      const title = data.photoGroup === 'nodes' ? nodeName(item, state.lang) : edgeName({ plan }, item, state.lang);
      openModal('plan-photo', { photo: item.photo, title });
      break;
    }
    case 'issue-claim-code':
      if (state.user?.isAdmin && state.place?.canIssueClaim) openModal(name, { place: state.place });
      break;
    case 'copy-claim-code': {
      const input = dialog.querySelector('[data-issued-code]');
      if (!input?.value) break;
      const status = dialog.querySelector('[data-code-status]');
      try {
        if (navigator.clipboard) {
          await navigator.clipboard.writeText(input.value);
          status.textContent = t(state.lang, 'claimCodeCopied');
          break;
        }
      } catch {}
      input.focus();
      input.select();
      status.textContent = t(state.lang, 'claimCodeSelected');
      break;
    }
    case 'modal-close':
      afterLogin = '';
      closeModal();
      break;
    case 'organization':
      if (state.user) location.hash = '#/profile';
      else openModal('register', { role: 'organization' });
      break;
    case 'logout': {
      const result = await api('logout', 'POST');
      applyAuth(result);
      state.demoView = 'admin';
      setDemoRequestView('admin');
      remember('demo-view', 'admin');
      if (state.hosted && result.chatgptSignOut) {
        window.top.location.href = '/signout-with-chatgpt?return_to=%2F';
        break;
      }
      if (state.filter !== 'plan') state.filter = 'all';
      render();
      break;
    }
    case 'zoom-in':
    case 'zoom-out':
    case 'recenter': cityMap.control(name); break;
    case 'plan-zoom': zoomPlan(button); break;
    case 'pane':
      state.pane = data.value;
      render();
      break;
    case 'map-clear':
      state.mapSelection = '';
      render();
      break;
    case 'search-area': {
      const center = cityMap.center();
      if (!center) break;
      await submitCatalog(state.query, { area: center.map(value => value.toFixed(4)).join(','), rememberQuery: false });
      break;
    }
    case 'category': await submitCatalog(data.value); break;
    case 'retry-search':
      await runSearch('search', state.query, state.search.page > 0);
      break;
    case 'bookmark': bookmark(data.id); break;
    case 'jump-section': {
      focusSection(data.value);
      break;
    }
    case 'share-place': await sharePlace(placeLink(state.place.id), 'share'); break;
    case 'share-route': {
      const { from, to } = state.detail;
      if (!from || !to) break;
      const link = state.view === 'plan' ? planLink(state.place.id) : placeLink(state.place.id);
      await sharePlace(link + '?' + new URLSearchParams({ from, to }), 'shareRoute');
      break;
    }
    case 'route-requirements': openModal('route-requirements'); break;
    case 'ramp-preset': {
      const input = button.form.elements.maxRampSlope;
      input.value = data.value;
      input.focus({ preventScroll: true });
      break;
    }
    case 'route-use-profile':
      updateGuide(() => { delete state.detail.requirements; });
      closeModal();
      render();
      alertUser('saved');
      break;
    case 'guide-start': {
      const route = activeRoute();
      if (!route) break;
      state.detail.guide = { at: route.points[0].id };
      state.detail.floor = route.points[0].floor;
      render();
      focusSection('guide-step');
      await refreshReports();
      break;
    }
    case 'guide-next': {
      const next = state.detail.guide && routeLegs(activeRoute())[0]?.to;
      if (!next || next.id !== data.value) break;
      state.detail.guide.at = next.id;
      state.detail.guide.updated = false;
      state.detail.floor = next.floor;
      render();
      focusSection('guide-step');
      break;
    }
    case 'guide-stop':
      state.detail.guide = null;
      render();
      focusSection('route-panel');
      break;
    case 'filter': {
      const changesScope = (state.filter === 'plan') !== (data.value === 'plan');
      state.filter = data.value;
      if (changesScope) await submitCatalog(state.query, { rememberQuery: false });
      else render();
      break;
    }
    case 'more': await runSearch('search', state.query, true); break;
    case 'inside-more': await runSearch('inside', state.inside.q, true); break;
    case 'floor': state.detail.floor = data.value; render(); break;
    case 'plan-destination': {
      if (state.detail.guide) break;
      state.detail.to = data.value;
      state.detail.linkMissing = false;
      render();
      app.querySelector('[data-route-field="from"]')?.focus();
      break;
    }
    case 'toggle-passage':
      updateGuide(() => { state.detail.closed = !state.detail.closed; });
      render();
      break;
    case 'toggle-lift':
      updateGuide(() => { state.detail.liftClosed = !state.detail.liftClosed; });
      render();
      break;
    case 'report':
      if (state.user) openModal('report');
      else { afterLogin = 'report'; openModal('login'); }
      break;
    case 'moderate': {
      const place = state.place;
      const result = await api('place/' + (place.planScope || place.id) + '/reports/' + data.id, 'PATCH', { status: data.value });
      if (state.place === place) {
        reportRequest = null;
        updateGuide(() => { place.reports = result.reports; });
        render();
      }
      break;
    }
  }
}

document.addEventListener('click', event => {
  if (editorDragClick && event.target.closest('[data-plan-position]')) { editorDragClick = false; return; }
  const onboarding = event.target.closest('[data-onboarding-role]');
  if (onboarding) remember('onboarding-role', onboarding.dataset.onboardingRole);
  const button = event.target.closest('[data-action]');
  if (button) {
    event.preventDefault();
    action(button.dataset.action, button).catch(error => alertUser(error.message, true));
    return;
  }
  const target = event.target.closest('[data-plan-position]');
  if (!target || !state.draft) return;
  const editor = state.draft.editor;
  if (editor.geometry) {
    if (editor.geometry.kind === 'passage' && event.target.closest('.plan-node')) return;
    const points = editor.geometry.points;
    if (points.length >= maxPlanVertices) { alertUser('tooManyGeometryPoints', true); return; }
    const position = planPosition(event, target, 2);
    if (position.x === points.at(-1)?.x && position.y === points.at(-1)?.y) return;
    points.push(position);
    render();
  } else if (editor.mode === 'points') addEditorShape('point', planPosition(event, target, 3));
});

let editorDrag;
let editorDragClick = false;
app.addEventListener('pointerdown', event => {
  const element = event.target.closest('[data-action="editor-point"], [data-action="editor-room"]');
  const room = element?.dataset.action === 'editor-room';
  const canvas = element?.closest('[data-plan-position="' + (room ? 'rooms' : 'points') + '"]');
  const draft = state.draft;
  if (!canvas || !draft || event.button !== 0 || !event.isPrimary) return;
  const id = element.dataset.value;
  const escaped = CSS.escape(id);
  const shape = (room ? draft.plan.rooms : draft.plan.nodes).find(item => item.id === id);
  const contour = room ? roomContour(shape) : null;
  editorDrag = {
    element, canvas, draft, shape, room, pointerId: event.pointerId, origin: planPosition(event, canvas),
    x: event.clientX, y: event.clientY, moved: false,
    contour, bounds: room ? contourBounds(contour) : null,
    outline: room ? canvas.querySelector('[data-room-outline="' + escaped + '"]') : null,
    photo: !room ? canvas.querySelector('.plan-node-camera[data-id="' + escaped + '"]') : null,
    outgoing: canvas.querySelectorAll('[data-line-from="' + escaped + '"]'),
    incoming: canvas.querySelectorAll('[data-line-to="' + escaped + '"]')
  };
  element.setPointerCapture(event.pointerId);
});
function dragPosition(drag, event) {
  if (!drag.room) return planPosition(event, drag.canvas, 3);
  const { x, y } = planPosition(event, drag.canvas);
  return {
    x: Math.max(0, Math.min(100 - drag.bounds.width, drag.bounds.x + x - drag.origin.x)),
    y: Math.max(0, Math.min(100 - drag.bounds.height, drag.bounds.y + y - drag.origin.y))
  };
}

function shiftedContour(drag, { x, y }) {
  return drag.contour.map(point => ({ x: x + (point.x - drag.bounds.x), y: y + (point.y - drag.bounds.y) }));
}

function moveLineEnd(line, first, x, y) {
  const points = line.getAttribute('points').split(' ');
  points[first ? 0 : points.length - 1] = (x * 10) + ',' + (y * 6);
  line.setAttribute('points', points.join(' '));
}
app.addEventListener('pointermove', event => {
  const drag = editorDrag;
  if (!drag || event.pointerId !== drag.pointerId || state.draft !== drag.draft) return;
  if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
  drag.moved = true;
  const { x, y } = dragPosition(drag, event);
  drag.element.style.left = x + '%';
  drag.element.style.top = y + '%';
  if (drag.outline) drag.outline.setAttribute('points', svgPlanPoints(shiftedContour(drag, { x, y })));
  if (drag.photo) {
    drag.photo.style.left = x + '%';
    drag.photo.style.top = Math.max(7, Math.min(93, y)) + '%';
    drag.photo.classList.toggle('camera-left', x > 82);
  }
  for (const line of drag.outgoing) moveLineEnd(line, true, x, y);
  for (const line of drag.incoming) moveLineEnd(line, false, x, y);
});
function finishEditorDrag(event) {
  const drag = editorDrag;
  if (!drag || event.pointerId !== drag.pointerId) return;
  editorDrag = null;
  if (!drag.moved || state.draft !== drag.draft) return;
  if (event.type === 'pointerup') {
    const position = dragPosition(drag, event);
    checkpoint(drag.draft);
    Object.assign(drag.shape, drag.room ? { contour: shiftedContour(drag, position) } : position);
    drag.draft.editor.focusId = drag.shape.id;
    editorDragClick = true;
    setTimeout(() => { editorDragClick = false; }, 150);
  }
  render();
}
app.addEventListener('pointerup', finishEditorDrag);
app.addEventListener('pointercancel', finishEditorDrag);

async function change(event) {
  const target = event.target;
  if (target.id === 'demo-view') {
    await changeDemoView(target);
  } else if (target.id === 'language') {
    state.lang = target.value;
    remember('lang', state.lang);
    render();
    if (isCatalog(state.view)) runSearch('search', state.query, false);
    else state.search.reload = true;
    if (['edit', 'place'].includes(state.view)) await loadPlace();
  } else if (target.name === 'city') {
    state.city = target.value;
    remember('city', state.city);
    await submitCatalog(target.form?.elements.q.value.trim() || '', { rememberQuery: false });
  } else if (target.dataset.routeField) {
    const field = target.dataset.routeField;
    state.detail[field] = target.value || undefined;
    state.detail.linkMissing = false;
    if (field === 'from' || !state.detail.from) state.detail.floor = state.place.plan.nodes.find(node => node.id === target.value)?.floor;
    render();
  } else if (target.name === 'edgeId' && target.form?.dataset.form === 'report') {
    const label = dialog.querySelector('[data-report-location]');
    label.hidden = !!target.value;
    label.querySelector('input').required = !target.value;
  } else if (target.name === 'kind' && target.form?.dataset.form === 'editor-passage') {
    const ramp = target.value === 'ramp';
    target.form.querySelector('[data-editor-ramp]').hidden = !ramp;
    target.form.elements.slope.disabled = !ramp;
  } else if (target.id === 'editor-floor') {
    state.draft.floor = target.value;
    state.draft.editor.geometry = null;
    if (state.draft.editor.mode !== 'elevators') state.draft.editor.focusId = '';
    render();
  } else if (target.id === 'editor-floor-label') {
    target.value = app.querySelector('#editor-floor').selectedOptions[0].textContent;
    delete target.dataset.renaming;
  } else if (target.id === 'editor-testNeeds') {
    state.draft.editor.testNeeds = target.checked;
    render();
  } else if (['editor-from', 'editor-to', 'editor-testFrom', 'editor-testTo'].includes(target.id)) {
    state.draft.editor[target.name] = target.value;
    if (target.name === 'testFrom' && target.value) {
      state.draft.floor = state.draft.plan.nodes.find(node => node.id === target.value).floor;
    }
    render();
  } else if (target.hasAttribute('data-editor-photo')) {
    await changeEditorPhoto(target);
  } else if (target.id === 'editor-floor-file') {
    const draft = state.draft;
    const floorId = draft.floor;
    const request = {};
    if (!target.files[0]) return;
    draft.pendingImages.set(floorId, request);
    try {
      const data = await fileData(target.files[0]);
      const img = new Image();
      img.src = data;
      try { await img.decode(); } catch { throw new Error('badImage'); }
      const floor = draft.plan.floors.find(item => item.id === floorId);
      if (state.draft !== draft || !floor || draft.pendingImages.get(floorId) !== request) return;
      const ratio = img.naturalWidth / img.naturalHeight;
      if (ratio < .15 || ratio > 10) throw new Error('badImage');
      checkpoint(draft);
      floor.image = data;
      floor.ratio = ratio;
      render();
    } finally {
      if (draft.pendingImages.get(floorId) === request) draft.pendingImages.delete(floorId);
    }
  }
}
document.addEventListener('change', event => change(event).catch(error => alertUser(error.message, true)));
document.addEventListener('input', event => {
  const target = event.target;
  if (target.id === 'editor-floor-label' && target.value.trim()) {
    const draft = state.draft;
    const floor = draft.plan.floors.find(item => item.id === draft.floor);
    if (!target.dataset.renaming) {
      checkpoint(draft);
      target.dataset.renaming = 'true';
    }
    floor.label = target.value.trim();
    app.querySelector('#editor-floor').selectedOptions[0].textContent = floor.label;
    app.querySelector('[data-action="editor-undo"]').disabled = false;
  }
  if (target.name === 'email' && target.form?.dataset.form === 'issue-claim-code') {
    const result = target.form.querySelector('.claim-code-result');
    result.hidden = true;
    result.querySelector('[data-issued-code]').value = '';
  }
  if (target.hasAttribute('data-draft-description')) state.draft.description = target.value;
  if (target.name === 'claim' && target.form?.id === 'publication-form') state.draft.claim = target.value;
  if (target.name?.startsWith('feature-') && target.form?.id === 'publication-form') {
    state.draft.features = [...new FormData(target.form).keys()].filter(key => key.startsWith('feature-')).map(key => key.slice(8));
  }
});

function formRequirements(data) {
  const width = Number(data.get('width') || 0);
  const slope = data.get('maxRampSlope');
  const maxRampSlope = slope ? Number(slope) : null;
  if (!Number.isInteger(width) || (width !== 0 && (width < 40 || width > 300))) throw new Error('badWidth');
  if (maxRampSlope !== null && !validRampSlope(maxRampSlope)) throw new Error('badRampSlope');
  return Object.fromEntries([['width', width], ['maxRampSlope', maxRampSlope], ...needs.map(key => [key, data.has(key)])]);
}

async function submit(form) {
  const data = new FormData(form);
  const values = Object.fromEntries(data);
  const kind = form.dataset.form;
  if (kind === 'grant-admin') {
    const result = form.querySelector('.admin-result');
    result.hidden = true;
    const { granted } = await api('admin/grants', 'POST', { email: values.email });
    result.textContent = t(state.lang, granted ? 'adminGranted' : 'adminAlreadyGranted');
    result.hidden = false;
    if (granted) form.reset();
    return;
  }
  if (kind === 'issue-claim-code') {
    const { place } = state.modal;
    const { email } = values;
    const result = form.querySelector('.claim-code-result');
    result.hidden = true;
    const { code } = await api('admin/organization-codes?lang=' + state.lang, 'POST', { placeId: place.id, email });
    if (!form.isConnected || form.elements.email.value !== email) return;
    result.querySelector('[data-issued-code]').value = code;
    result.querySelector('[data-code-status]').textContent = '';
    result.hidden = false;
    result.querySelector('[data-action="copy-claim-code"]').focus();
    return;
  }
  if (kind === 'search') return submitCatalog(values.q.trim());
  if (kind === 'inside') return runSearch(kind, values.q.trim(), false);
  if (kind === 'route-requirements') {
    const profile = formRequirements(data);
    updateGuide(() => {
      if (state.user) state.detail.requirements = profile;
      else {
        state.guestNeeds = profile;
        remember('visit-requirements', JSON.stringify(profile));
      }
    });
    closeModal();
    render();
    alertUser('saved');
    return;
  }
  if (['editor-point', 'editor-room', 'editor-passage', 'editor-elevator'].includes(kind)) {
    applyEditorProperties(form);
    render();
    if (kind === 'editor-passage') app.querySelector('[data-form="editor-passage"] select')?.focus();
    else editorFocus(kind === 'editor-elevator' ? 'editor-lift-name' : 'editor-object-name');
    return;
  }
  if (kind === 'account-password') {
    applyAuth(await api('profile/password', 'POST', values));
    closeModal();
    render();
    alertUser('passwordAdded');
    return;
  }
  if (['login', 'register', 'chatgpt-register'].includes(kind)) {
    applyAuth(await api(kind === 'chatgpt-register' ? 'profile/chatgpt' : kind, 'POST', values));
    const continuation = afterLogin;
    afterLogin = '';
    closeModal();
    render();
    if (state.view === 'place') {
      await loadPlace();
      if (continuation === 'report' && state.view === 'place') openModal('report');
    } else {
      state.search.reload = true;
      if (state.view !== 'profile') location.hash = '#/profile';
    }
    return;
  }
  if (kind === 'profile') {
    const profile = formRequirements(data);
    state.user = (await api('profile', 'PUT', { name: values.name, needs: profile })).user;
    render();
    alertUser('saved');
    state.search.reload = true;
    return;
  }
  if (kind === 'report') {
    const place = state.place;
    const { reports } = await api('place/' + (place.planScope || place.id) + '/reports?lang=' + state.lang, 'POST', {
      edgeId: values.edgeId || '', location: values.location, description: values.description, photo: await fileData(values.photo)
    });
    if (state.place !== place) return;
    reportRequest = null;
    updateGuide(() => { place.reports = reports; });
    closeModal();
    render();
    document.querySelector('[data-action="report"]')?.focus({ preventScroll: true });
    alertUser('reportSent');
    return;
  }
  if (kind === 'publication') {
    const id = state.id;
    const draft = state.draft;
    if (draft.pendingImages.size) throw new Error('editorWaitImage');
    if (draft.editor.geometry) throw new Error('finishGeometryBeforePublish');
    const layout = app.querySelector('.editor-layout');
    const properties = layout.querySelector('form.editor-properties');
    if (properties && draft.editor.focusId) {
      if (!properties.checkValidity()) {
        const position = properties.querySelector('details');
        if (position) position.open = true;
        properties.reportValidity();
        return;
      }
      try { applyEditorProperties(properties); }
      catch (error) {
        formError(properties, error.message);
        properties.scrollIntoView({ block: 'nearest' });
        return;
      }
    }
    layout.inert = true;
    try {
      await api('place/' + id + '?lang=' + state.lang, 'PUT', {
        plan: draft.plan, revision: draft.revision, features: draft.features, claim: values.claim, description: values.description
      });
    } catch (error) {
      if (error.message === 'tooLarge') throw new Error('planPhotoBatchLimit');
      throw error;
    } finally { layout.inert = false; }
    if (state.draft !== draft) return;
    alertUser('published');
    location.hash = placeLink(id);
  }
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  if (form.dataset.busy) return;
  form.dataset.busy = 'true';
  formError(form, '');
  const button = event.submitter;
  if (button) button.disabled = true;
  try { await submit(form); }
  catch (error) {
    formError(form, error.message);
    if (form.dataset.form === 'publication') form.querySelector('.form-error')?.scrollIntoView({ block: 'nearest' });
  }
  finally {
    delete form.dataset.busy;
    if (button) button.disabled = false;
  }
});
dialog.addEventListener('close', () => {
  if (!state.modal) return;
  state.modal = null;
  afterLogin = '';
  if (modalOpener?.isConnected) modalOpener.focus();
});
window.addEventListener('hashchange', readRoute);
matchMedia('(max-width: 720px)').addEventListener('change', () => {
  if (isCatalog(state.view)) render();
});
setInterval(refreshReports, 25_000);
document.addEventListener('visibilitychange', refreshReports);
readRoute();
api('bootstrap').then(async result => {
  applyAuth(result);
  state.mapKey = result.mapKey;
  state.organizationCodes = result.organizationCodes;
  state.booted = true;
  render();
    if (isPlaceView(state.view) || state.view === 'edit') await loadPlace();
}).catch(() => { state.booted = true; }).finally(() => {
  if (isCatalog(state.view) && !state.search.loading) runSearch('search', state.query, false);
  else state.search.reload = true;
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
