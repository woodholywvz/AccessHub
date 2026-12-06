import { demos } from './demo.mjs';
import { t } from './i18n.mjs';
import { needs } from './routing.mjs';
import { esc, tx, lx, icon, iconButton, placeLink, selected, notice } from './ui.mjs';

export const cities = {
  almaty: [76.946, 43.245], astana: [71.430, 51.142], shymkent: [69.596, 42.319]
};
const categories = { clinics: 'поликлиника', pharmacies: 'аптека', malls: 'торговый центр' };
export const hasPreferences = profile => !!profile && (!!profile.width || needs.some(key => profile[key]));

function matchesNeeds(place, profile) {
  if (!hasPreferences(profile)) return false;
  const features = place.features || [];
  return place.hasPlan && place.routeFit && needs.every(key => !profile[key] || features.includes(key));
}

export function discoveryPlaces(state) {
  const { items } = state.search;
  if (state.filter === 'plan') return items.filter(place => place.hasPlan);
  if (state.filter === 'facts') return items.filter(place => place.features?.length || place.accessFacts?.length);
  if (state.filter === 'fits') return items.filter(place => matchesNeeds(place, state.user?.needs));
  return items;
}

function placeStatus(place, lang) {
  const facts = [...new Set([...(place.features || []), ...(place.accessFacts || [])])];
  const status = place.activeCount
    ? '<span class="result-status obstacle">' + icon('alert', 14) + tx(lang, 'obstacles') + ' · ' + place.activeCount + '</span>'
    : place.hasPlan ? '<span class="result-status positive">' + icon('layers', 14) + tx(lang, 'hasPlan') + '</span>' : '';
  return status + (facts.length ? '<span class="result-facts">' + facts.slice(0, 2).map(fact => tx(lang, fact)).join(' · ') + '</span>' : '');
}

export function placeCard(place, lang, { saved = false, saveControl = false, quiet = false } = {}) {
  const title = lx(lang, place.title);
  const status = quiet ? '' : placeStatus(place, lang);
  return '<article class="result-item" data-result-id="' + esc(place.id) + '"><a class="place-card" href="' + placeLink(place.id) + '">' +
    '<span class="result-symbol">' + icon(place.type === 'building' ? 'building' : 'pin', 19) + '</span>' +
    '<span class="place-card-body"><strong>' + title + '</strong>' +
    (place.subtitle ? '<span class="place-meta">' + esc(place.subtitle) + '</span>' : '') +
    (place.address ? '<span class="address">' + lx(lang, place.address) + (place.addressNote ? ' · ' + esc(place.addressNote) : '') + '</span>' : '') +
    (status ? '<span class="result-labels">' + status + '</span>' : '') +
    '</span>' + (!saveControl ? '<span class="result-chevron">' + icon('right', 18) + '</span>' : '') + '</a>' +
    (saveControl ? iconButton('bookmark', 'bookmark', t(lang, saved ? 'removeSaved' : 'savePlace'),
      'data-id="' + esc(place.id) + '" aria-pressed="' + saved + '"') : '') + '</article>';
}

function selection(lang, place) {
  if (!place) return '';
  return '<div class="map-selection"><div><strong>' + lx(lang, place.title) + '</strong>' +
    (place.address ? '<span class="address">' + lx(lang, place.address) + '</span>' : '') +
    '</div><a class="button primary" href="' + placeLink(place.id) + '">' + tx(lang, 'openPlace') + '</a>' +
    iconButton('map-clear', 'close', t(lang, 'close')) + '</div>';
}

function mapCard(state, places) {
  const lang = state.lang;
  const controls = [
    iconButton('zoom-in', 'plus', t(lang, 'zoomIn')),
    iconButton('zoom-out', 'minus', t(lang, 'zoomOut')),
    iconButton('recenter', 'target', t(lang, 'recenter'))
  ].join('');
  return '<section class="map-card" aria-label="' + tx(lang, 'mapTitle') + '"><div class="map-stage" data-map-stage>' +
    '<div class="map-placeholder"><span class="map-placeholder-icon">' + icon('map', 26) + '</span><p class="map-status" role="status">' +
    tx(lang, 'mapLoading') + '</p><a class="map-external" href="https://2gis.kz/' + esc(state.city) +
    '" target="_blank" rel="noopener" hidden>' + tx(lang, 'open2GIS') + '</a></div><div class="map-slot" data-map-slot></div><div class="map-controls">' + controls +
    '</div>' + (state.filter === 'plan' ? '' : '<button type="button" class="button secondary map-search" data-action="search-area">' +
    icon('search', 17) + tx(lang, 'searchHere') + '</button>') +
    selection(lang, places.find(place => place.id === state.mapSelection)) + '</div></section>';
}

function searchTools(state) {
  const { lang, city, query, filter } = state;
  const cityOptions = Object.keys(cities).map(value => '<option value="' + value + '"' + selected(value === city) + '>' + tx(lang, value) + '</option>').join('');
  const labels = [['all', 'all'], ['plan', 'onlyPlans'], ['facts', 'hasAccessInfo'], ['fits', 'fits']];
  return '<form class="search-form catalog-search" data-form="search"><div class="search-input">' + icon('search', 20) +
    '<input id="catalog-query" name="q" type="search" aria-label="' + tx(lang, 'searchPlaceholder') + '" placeholder="' +
    tx(lang, 'searchPlaceholder') + '" value="' + esc(query) + '" maxlength="160" autocomplete="off">' +
    '<button type="submit" class="search-button" aria-label="' + tx(lang, 'search') + '">' + icon('arrow', 19) + '</button></div>' +
    '<label class="city-select">' + icon('pin', 17) + '<select name="city" aria-label="' + tx(lang, 'city') + '">' + cityOptions +
    '</select>' + icon('down', 15) + '</label></form><div class="filters catalog-filters">' + labels.map(([value, label]) =>
      '<button type="button" class="chip ' + (value === filter ? 'selected' : '') + '" data-action="filter" data-value="' + value +
      '" aria-pressed="' + (value === filter) + '">' + tx(lang, label) + '</button>').join('') + '</div>' +
    (filter === 'fits' && !hasPreferences(state.user?.needs)
      ? '<p class="filter-help">' + tx(lang, 'filterHint') + ' <a href="#/profile">' + tx(lang, 'profile') + '</a></p>' : '');
}

function quickSearch(state) {
  const { lang } = state;
  if (state.query || state.area) return '';
  return '<div class="categories">' + Object.entries(categories).map(([label, term]) =>
    '<button type="button" class="category-link" data-action="category" data-value="' + esc(term) + '">' + tx(lang, label) + '</button>').join('') +
    '</div>' + (state.recent.length ? '<details class="recent"><summary>' + tx(lang, 'recentSearches') + '</summary><div class="categories">' +
      state.recent.map(value => '<button type="button" class="category-link" data-action="category" data-value="' +
        esc(value) + '">' + esc(value) + '</button>').join('') + '</div></details>' : '');
}

function emptyResults(state) {
  const { lang, filter } = state;
  const filtered = filter !== 'all';
  return '<div class="catalog-empty"><strong>' + tx(lang, filter === 'plan' ? 'noCityPlans' : filtered ? 'noFiltered' : 'empty') + '</strong><p>' +
    tx(lang, filter === 'plan' ? state.query ? 'noMatchingPlans' : 'noCityPlansText' : filtered ? 'noFilteredText' : 'emptyText') + '</p>' +
    (filtered ? '<button class="text-button" data-action="filter" data-value="all">' + tx(lang, 'all') + '</button>' : '') + '</div>';
}

export function discover(state) {
  const { lang, query, search, pane, bookmarks } = state;
  const places = discoveryPlaces(state);
  const section = state.filter === 'plan' ? 'cityPlans' : query ? 'results' : state.area ? 'inThisArea' : 'aroundCity';
  const tabs = [['list', 'listView', 'layers'], ['map', 'map', 'map']];
  return '<section class="workspace" data-pane="' + pane + '"><div class="workspace-heading"><div><h1>' + tx(lang, 'nearby') +
    '</h1><p>' + tx(lang, 'nearbyText') + '</p></div><div class="workspace-switch" aria-label="' + tx(lang, 'viewMode') + '">' +
    tabs.map(([value, label, glyph]) => '<button type="button" class="chip ' + (pane === value ? 'selected' : '') +
      '" data-action="pane" data-value="' + value + '" aria-pressed="' + (pane === value) + '">' + icon(glyph, 17) + tx(lang, label) + '</button>').join('') +
    '</div></div><div class="workspace-grid"><div class="search-pane"><div class="search-tools">' + searchTools(state) + quickSearch(state) +
    '</div><section class="catalog-results" aria-label="' + tx(lang, section) + '"><div class="results-head"><h2>' + tx(lang, section) +
    '</h2><span role="status">' + (search.loading ? tx(lang, 'loading') : places.length) + '</span></div><div class="place-list" aria-busy="' +
    search.loading + '">' + (places.length ? places.map(place => placeCard(place, lang, {
      saveControl: true, saved: bookmarks.some(item => item.id === place.id)
    })).join('') : search.loading ? '<p class="catalog-progress">' + tx(lang, 'loadingPlaces') + '</p>' : search.error ? '' : emptyResults(state)) +
    (search.error ? notice(lang, search.error, 'warning') +
      '<button class="button secondary" data-action="retry-search">' + tx(lang, 'retry') + '</button>' : '') +
    '</div>' + (search.more && !search.error ? '<button data-action="more" class="button secondary more-button"' +
      (search.loading ? ' disabled' : '') + '>' + tx(lang, 'more') + '</button>' : '') + '</section><div class="workspace-utilities">' +
    '<a href="' + placeLink(demos[0].id) + '">' + icon('route', 18) + tx(lang, 'tryDemo') + '</a>' +
    '<button type="button" class="text-button" data-action="organization">' + tx(lang, 'orgAction') + '</button></div></div>' +
    mapCard(state, places) + '</div></section>';
}

export function savedPlaces({ lang, bookmarks }) {
  return '<section class="saved-page"><h1>' + tx(lang, 'savedPlaces') + '</h1>' +
    (bookmarks.length ? '<div class="place-list">' + bookmarks.map(place => placeCard(place, lang, { saved: true, saveControl: true, quiet: true })).join('') +
      '</div>' : '<div class="catalog-empty">' + icon('bookmark', 26) + '<h2>' + tx(lang, 'noSaved') + '</h2><p>' +
      tx(lang, 'savedHint') + '</p><a class="button primary" href="#/">' + tx(lang, 'search') + '</a></div>') + '</section>';
}
