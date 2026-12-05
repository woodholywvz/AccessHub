import { demos } from './demo.mjs';
import { languages, t } from './i18n.mjs';
import { emptyNeeds, needs } from './routing.mjs';
import { discover, discoveryPlaces, savedPlaces, cities } from './discover.mjs';
import { CityMap } from './city-map.mjs';
import { routeFor, showPlace } from './place.mjs';
import { showEditor, draftFor, starter, newId } from './editor.mjs';
import { checks, profilePage, modalBody } from './account.mjs';
import { tx, esc, icon, iconButton, logo, api, errorSlot, fileData, selected, notice, placeLink } from './ui.mjs';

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
    return Object.fromEntries([['width', width], ...needs.map(key => [key, saved?.[key] === true])]);
  } catch { return emptyNeeds; }
}
const savedLang = stored('lang', 'ru');
const savedCity = stored('city', 'almaty');
const isCatalog = view => view === 'home' || view === 'map';
const state = {
  lang: languages.includes(savedLang) ? savedLang : 'ru',
  theme: stored('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  city: Object.hasOwn(cities, savedCity) ? savedCity : 'almaty',
  view: 'home', id: '', query: '', filter: 'all', search: emptyList(), inside: emptyList(),
  pane: 'list', area: '', mapSelection: '', catalogScroll: 0,
  bookmarks: storedList('bookmarks').filter(place => place?.id), recent: storedList('recent').filter(item => typeof item === 'string'),
  guestNeeds: readRequirements(),
  user: null, identity: null, methods: null, hosted: !!document.querySelector('meta[name="accesshub-identity"]'),
  mapKey: '', organizationCodes: false, booted: false, place: null, detail: {}, draft: null, modal: null, error: ''
};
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
  const navLinks = nav('#/', tx(lang, 'places'), 'search', ['home', 'map', 'place', 'edit'].includes(state.view)) +
    nav('#/saved', tx(lang, 'savedPlaces'), 'bookmark', state.view === 'saved') +
    nav('#/profile', tx(lang, 'account'), 'user', state.view === 'profile');
  const options = [['ru', 'RU', 'Русский'], ['kk', 'ҚАЗ', 'Қазақша'], ['en', 'EN', 'English']].map(([code, short, name]) =>
    '<option value="' + code + '" title="' + name + '"' + selected(code === lang) + '>' + short + '</option>').join('');
  return '<a class="skip" href="#main" data-action="skip">' + tx(lang, 'skip') + '</a><header class="top"><div class="top-inner"><a class="brand" href="#/">' +
    logo() + '</a><nav class="top-nav" aria-label="AccessHub">' + navLinks + '</nav><div class="top-actions"><label class="language-control">' +
    icon('globe', 18) + '<select id="language" aria-label="' + tx(lang, 'language') + '">' + options + '</select>' + icon('down', 13) + '</label>' +
    iconButton('theme', state.theme === 'dark' ? 'sun' : 'moon', t(lang, state.theme === 'dark' ? 'light' : 'dark')) +
    (state.user ? '<a class="avatar" href="#/profile" aria-label="' + tx(lang, 'profile') + '">' + esc(state.user.name[0]?.toUpperCase()) +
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
  const scroll = app.querySelector('.catalog-results')?.scrollTop || 0;
  const typed = previous?.id === 'catalog-query' && previous.value !== previous.defaultValue ? previous.value : null;
  const lang = state.lang;
  document.documentElement.lang = lang;
  document.documentElement.dataset.theme = state.theme;
  document.querySelector('meta[name="theme-color"]').content = state.theme === 'dark' ? '#101a27' : '#f6f8f9';
  app.innerHTML = header(lang) + '<main class="shell page-' + state.view + '" id="main" tabindex="-1">' + page() +
    '</main><div class="shell">' + footer(lang) + '</div>';
  cityMap.connect({
    city: state.city, lang, key: state.mapKey, checked: state.booted, query: state.query, area: state.area,
    selection: state.mapSelection, places: discoveryPlaces(state), onSelection: selectOnMap
  });
  const results = app.querySelector('.catalog-results');
  if (results) results.scrollTop = scroll;
  const searchInput = app.querySelector('#catalog-query');
  if (searchInput && typed !== null) searchInput.value = typed;
  if (refocus && !dialog.open) restoreFocus(previous);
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
  dialog.innerHTML = type === 'route-requirements' ? requirementForm(state.lang) : modalBody(state);
  if (!dialog.open) dialog.showModal();
  if (type === 'about') dialog.querySelector('button').focus();
  else dialog.querySelector('form input:not([type=radio]), form select')?.focus();
}

function requirementForm(lang) {
  const profile = currentRequirements();
  return '<button type="button" class="icon-button modal-close" data-action="modal-close" aria-label="' + tx(lang, 'close') +
    '">' + icon('close', 20) + '</button><h2 id="modal-title">' + tx(lang, 'routeRequirements') + '</h2><p>' +
    tx(lang, state.user ? 'visitOverride' : 'guestRequirements') + '</p><form data-form="route-requirements">' +
    '<label><span>' + tx(lang, 'minWidth') + '</span><input name="width" type="number" min="40" max="300" inputmode="numeric" value="' +
    esc(profile.width || '') + '" aria-describedby="visit-width-hint"><small id="visit-width-hint">' + tx(lang, 'widthHint') + '</small></label>' +
    checks(lang, profile, needs) + errorSlot() + '<button class="button primary">' + tx(lang, 'save') + '</button>' +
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
  return { from, to, floor, closed: previous.closed ?? false, guide, requirements: previous.requirements, linkMissing };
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
    if (view === 'place' && state.place?.demo) return;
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
  const next = ['map', 'profile', 'saved'].includes(view) ? view : ['place', 'edit'].includes(view) && id ? view : 'home';
  if (isCatalog(state.view) && !isCatalog(next)) state.catalogScroll = window.scrollY;
  if (next === 'map') state.pane = 'map';
  state.view = next;
  state.id = id;
  state.error = '';
  state.place = next === 'place' ? demos.find(place => place.id === id) || null : null;
  const options = new URLSearchParams(query);
  const shared = next === 'place' && options.has('from') && options.has('to');
  const detail = shared ? { from: options.get('from'), to: options.get('to'), shared } : {};
  state.detail = state.place ? syncDetail(state.place, detail) : detail;
  state.inside = emptyList();
  state.draft = null;
  if (dialog.open) closeModal();
  render({ refocus: false });
  window.scrollTo(0, isCatalog(next) ? state.catalogScroll : 0);
  document.querySelector('#main').focus({ preventScroll: true });
  if (state.place && shared) focusSection('route-panel');
  if (['place', 'edit'].includes(next)) loadPlace({ reset: true });
  if (next === 'profile' && state.booted && state.user) refreshAdminRole();
  if (isCatalog(next) && state.search.reload && !state.search.loading) runSearch('search', state.query, false);
}

async function refreshAdminRole() {
  const id = state.user.id;
  try {
    const { user } = await api('bootstrap');
    if (user?.id !== id || state.user?.id !== id || user.isAdmin === state.user.isAdmin) return;
    state.user.isAdmin = user.isAdmin;
    if (state.view === 'profile') render();
  } catch {}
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
  if (type === 'search' && state.area) params.set('center', state.area);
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
  if (state.view !== 'place' || !state.place || dialog.open || document.hidden) return;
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
  plan.nodes = plan.nodes.filter(node => !ids.has(node.id));
  plan.edges = plan.edges.filter(edge => !ids.has(edge.from) && !ids.has(edge.to));
}

async function action(name, button) {
  const data = button.dataset;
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
      if (state.hosted && result.chatgptSignOut) {
        window.top.location.href = '/signout-with-chatgpt?return_to=%2F';
        break;
      }
      state.filter = 'all';
      render();
      break;
    }
    case 'zoom-in':
    case 'zoom-out':
    case 'recenter': cityMap.control(name); break;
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
      await sharePlace(placeLink(state.place.id) + '?' + new URLSearchParams({ from, to }), 'shareRoute');
      break;
    }
    case 'route-requirements': openModal('route-requirements'); break;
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
      const next = state.detail.guide && activeRoute()?.points[1];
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
    case 'filter':
      state.filter = data.value;
      render();
      break;
    case 'more': await runSearch('search', state.query, true); break;
    case 'inside-more': await runSearch('inside', state.inside.q, true); break;
    case 'floor': state.detail.floor = data.value; render(); break;
    case 'toggle-passage':
      updateGuide(() => { state.detail.closed = !state.detail.closed; });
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
    case 'editor-floor-add': {
      const floor = starter(state.lang);
      floor.label = String(state.draft.plan.floors.length + 1);
      state.draft.plan.floors.push(floor);
      state.draft.floor = floor.id;
      render();
      app.querySelector('[data-floor-label]').focus();
      break;
    }
    case 'editor-floor-remove': {
      const plan = state.draft.plan;
      removeNodes(new Set(plan.nodes.filter(node => node.floor === data.value).map(node => node.id)));
      plan.floors = plan.floors.filter(floor => floor.id !== data.value);
      state.draft.floor = plan.floors[0].id;
      render();
      app.querySelector('[data-editor-floor]').focus();
      break;
    }
    case 'editor-point-remove':
      removeNodes(new Set([data.value]));
      render();
      app.querySelector('[data-form="point"] input').focus();
      break;
    case 'editor-passage-remove':
      state.draft.plan.edges = state.draft.plan.edges.filter(edge => edge.id !== data.value);
      render();
      app.querySelector('[data-form="passage"] select')?.focus();
      break;
  }
}

document.addEventListener('click', event => {
  const onboarding = event.target.closest('[data-onboarding-role]');
  if (onboarding) remember('onboarding-role', onboarding.dataset.onboardingRole);
  const button = event.target.closest('[data-action]');
  if (button) {
    event.preventDefault();
    action(button.dataset.action, button).catch(error => alertUser(error.message, true));
    return;
  }
  const target = event.target.closest('[data-plan-position]');
  if (!target) return;
  const rect = target.getBoundingClientRect();
  const form = app.querySelector('[data-form="point"]');
  form.elements.x.value = Math.round((event.clientX - rect.left) / rect.width * 100);
  form.elements.y.value = Math.round((event.clientY - rect.top) / rect.height * 100);
  form.elements.name.focus({ preventScroll: true });
});

async function change(event) {
  const target = event.target;
  if (target.id === 'language') {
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
  } else if (target.hasAttribute('data-editor-floor')) {
    state.draft.floor = target.value;
    render();
  } else if (target.hasAttribute('data-floor-label')) {
    const floor = state.draft.plan.floors.find(floor => floor.id === state.draft.floor);
    floor.label = target.value.trim();
    app.querySelector('[data-editor-floor]').selectedOptions[0].textContent = target.value;
  } else if (target.hasAttribute('data-floor-file')) {
    const draft = state.draft;
    const floor = draft.plan.floors.find(floor => floor.id === draft.floor);
    const data = await fileData(target.files[0]);
    if (!data) return;
    const img = new Image();
    img.src = data;
    try { await img.decode(); } catch { throw new Error('badImage'); }
    if (state.draft !== draft) return;
    floor.image = data;
    floor.ratio = img.naturalWidth / img.naturalHeight;
    render();
  }
}
document.addEventListener('change', event => change(event).catch(error => alertUser(error.message, true)));
document.addEventListener('input', event => {
  const target = event.target;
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
    const profile = Object.fromEntries([['width', Number(values.width || 0)], ...needs.map(key => [key, data.has(key)])]);
    if (!Number.isInteger(profile.width) || (profile.width !== 0 && (profile.width < 40 || profile.width > 300))) throw new Error('badWidth');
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
  if (kind === 'point') {
    if (!values.name.trim()) throw new Error('badPlan');
    state.draft.plan.nodes.push({
      id: newId(), name: values.name.trim(), floor: state.draft.floor, x: Number(values.x), y: Number(values.y)
    });
    render();
    app.querySelector('[data-form="point"] input').focus();
    return;
  }
  if (kind === 'passage') {
    if (values.from === values.to) throw new Error('badPlan');
    state.draft.plan.edges.push({
      id: newId(), from: values.from, to: values.to, kind: values.kind, width: Number(values.width), length: Number(values.length),
      handrails: data.has('handrails'), tactile: data.has('tactile')
    });
    render();
    app.querySelector('[data-form="passage"] select').focus();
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
    const profile = Object.fromEntries([['width', Number(values.width || 0)], ...needs.map(key => [key, data.has(key)])]);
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
    await api('place/' + id + '?lang=' + state.lang, 'PUT', { ...draft, claim: values.claim, description: values.description });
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
  catch (error) { formError(form, error.message); }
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
  if (['place', 'edit'].includes(state.view)) await loadPlace();
}).catch(() => { state.booted = true; }).finally(() => {
  if (isCatalog(state.view) && !state.search.loading) runSearch('search', state.query, false);
  else state.search.reload = true;
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
