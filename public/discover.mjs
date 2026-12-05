import { demos } from './demo.mjs';
import { local, t } from './i18n.mjs';
import { findRoute, needs } from './routing.mjs';
import { esc, tx, lx, icon, iconButton, placeLink, featureTags, notice, selected } from './ui.mjs';

export const cities = {
  almaty: [76.946, 43.245], astana: [71.430, 51.142], shymkent: [69.596, 42.319]
};

export function suitable(place, profile) {
  if (!profile || (!profile.width && !needs.some(key => profile[key]))) return true;
  if (!needs.every(key => !profile[key] || place.features.includes(key))) return false;
  if (!profile.width) return true;
  if (!place.plan) return false;
  const { plan } = place;
  return plan.nodes.some(node => node.id !== plan.nodes[0]?.id && findRoute(plan, plan.nodes[0].id, node.id, profile));
}

export function placeCard(place, lang) {
  const title = lx(lang, place.title);
  return '<a class="place-card" href="' + placeLink(place.id) + '"><span class="place-icon ' + esc(place.color) + '">' + icon(place.icon, 24) +
    '</span><span class="place-card-body"><span class="place-meta">' + tx(lang, place.category) +
    (place.demo ? '<span class="demo-label">' + tx(lang, 'demo') + '</span>' : place.hasPlan ? '<span class="demo-label">' + tx(lang, 'hasPlan') + '</span>' : '') +
    '</span><strong>' + title + '</strong><span class="address">' + (place.address ? icon('pin', 15) + lx(lang, place.address) : '') +
    '</span><span class="tags">' + featureTags(lang, place.features, 3) + '</span></span><span class="place-arrow">' + icon('right', 19) + '</span></a>';
}

function hero(lang) {
  return '<section class="hero"><div class="hero-inner"><span class="hero-kicker">' + icon('wheelchair', 18) + tx(lang, 'heroTag') +
    '</span><h1>' + tx(lang, 'heroFirst') + '<br><span>' + tx(lang, 'heroSecond') + '</span></h1><p>' + tx(lang, 'heroText') +
    '</p><div class="hero-actions"><a class="button hero-primary" href="#/map">' + icon('map', 19) + tx(lang, 'explore') +
    '</a><a class="button hero-secondary" href="' + placeLink(demos[0].id) + '">' + tx(lang, 'tryDemo') + icon('arrow', 18) +
    '</a></div></div></section>';
}

function mapCard(lang, city, places) {
  const controls = [
    iconButton('zoom-in', 'plus', t(lang, 'zoomIn')),
    iconButton('zoom-out', 'minus', t(lang, 'zoomOut')),
    iconButton('recenter', 'target', t(lang, 'recenter'))
  ].join('');
  return '<aside class="map-card" aria-label="' + tx(lang, 'mapTitle') + '"><div class="map-header"><span class="map-icon">' + icon('map', 21) +
    '</span><div><h2>' + tx(lang, 'mapTitle') + '</h2><span>' + tx(lang, city) + '</span></div><span class="map-source"><i></i> 2GIS</span></div>' +
    '<div class="map-stage" data-map-stage><div class="map-placeholder" data-map-fallback>' + schematic(places, lang) +
    '<span class="schematic-badge">' + tx(lang, 'mapPreview') + '</span></div><div class="map-slot" data-map-slot></div><div class="map-controls">' +
    controls + '</div></div><p class="map-status" role="status" hidden></p></aside>';
}

function schematic(places, lang) {
  return '<div class="schematic-map"><svg viewBox="0 0 620 490" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
    '<defs><pattern id="blocks" width="65" height="49" patternUnits="userSpaceOnUse" patternTransform="rotate(-14)"><rect x="8" y="7" width="45" height="28" rx="4" class="map-block"/><path d="M0 0h65M0 0v49" class="map-road-small"/></pattern></defs>' +
    '<rect width="620" height="490" class="map-ground"/><path class="map-park" d="M30 290 125 260l38 63-39 116H14zM470 24l130 15 26 83-70 62-94-42zM425 390l124-40 90 34v105H420z"/>' +
    '<rect width="620" height="490" fill="url(#blocks)" opacity=".65"/><path class="map-water" d="M523-20c-28 61-36 122-21 164s-11 66-34 98-12 70-25 100-43 66-52 153"/>' +
    '<path class="map-road-halo" d="M-30 176 258 93 650 16M-10 313 284 240l360-107M-10 408 660 220M134-40l147 554M283-20l145 520M-24 90l680 348"/>' +
    '<path class="map-road" d="M-30 176 258 93 650 16M-10 313 284 240l360-107M-10 408 660 220M134-40l147 554M283-20l145 520M-24 90l680 348"/>' +
    '<path class="map-road-minor" d="M45-15l113 510M388-15l131 510M-5 236l625-167M-20 473l660-192M-13 365l662-183M0 122l385-113M252 515L617 384M588 0l53 166"/>' +
    '</svg>' + places.filter(place => place.schematic).map(place =>
      '<a class="schematic-marker ' + esc(place.color) + '" style="--x:' + place.schematic[0] + '%;--y:' + place.schematic[1] +
      '%" href="' + placeLink(place.id) + '" title="' + lx(lang, place.title) + '" aria-label="' + lx(lang, place.title) + '">' + icon(place.icon, 17) + '</a>'
    ).join('') + '</div>';
}

export function discover(state, mapOnly) {
  const { lang, city, query, search, filter, user } = state;
  const places = (query ? search.items : city === 'almaty' ? demos : []).filter(place => filter !== 'fits' || suitable(place, user?.needs));
  const cityOptions = Object.keys(cities).map(value => '<option value="' + value + '"' + selected(value === city) + '>' + tx(lang, value) + '</option>').join('');
  const filters = [['all', query ? 'allResults' : 'all', 'layers'], ['fits', 'fits', 'wheelchair']]
    .map(([value, label, symbol]) => '<button class="chip ' + (value === filter ? 'selected' : '') + '" data-action="filter" data-value="' + value +
      '" aria-pressed="' + (value === filter) + '">' + icon(symbol, 16) + tx(lang, label) + '</button>').join('');
  const prompt = filter === 'fits' && !user?.needs?.width && !needs.some(key => user?.needs?.[key])
    ? '<p class="filter-help">' + tx(lang, 'filterHint') + ' <a href="#/profile">' + tx(lang, 'profile') + '</a></p>' : '';
  return (mapOnly ? '' : hero(lang)) + '<section class="discover" id="discovery"><div class="discover-copy"><div class="section-head"><div>' +
    (mapOnly ? '<h1>' + tx(lang, 'nearby') + '</h1>' : '<h2>' + tx(lang, 'nearby') + '</h2>') +
    '<p>' + tx(lang, 'nearbyText') + '</p></div></div><form class="search-form" data-form="search"><div class="search-input">' + icon('search', 21) +
    '<input name="q" type="search" aria-label="' + tx(lang, 'searchPlaceholder') + '" placeholder="' + tx(lang, 'searchPlaceholder') + '" value="' +
    esc(query) + '" maxlength="160"><button type="submit" class="search-button" aria-label="' + tx(lang, 'search') + '">' + icon('arrow', 19) +
    '</button></div><label class="city-select">' + icon('pin', 17) + '<select name="city" aria-label="' + tx(lang, 'city') + '">' + cityOptions +
    '</select>' + icon('down', 15) + '</label></form><div class="filters">' + filters + '</div>' + prompt +
    '<div class="results-head"><h3>' + tx(lang, query ? 'results' : 'demoPlaces') + '</h3><span aria-live="polite">' +
    (search.loading ? tx(lang, 'loading') : places.length || '') + '</span></div><div class="place-list">' +
    (search.error ? notice(lang, search.error, 'warning') :
      places.length ? places.map(place => placeCard(place, lang)).join('') :
        search.loading ? '<p>' + tx(lang, 'loading') + '</p>' :
          '<div class="empty"><span class="place-icon mint">' + icon('search', 23) + '</span><div><strong>' + tx(lang, 'empty') + '</strong><p>' +
          tx(lang, !query && city !== 'almaty' ? 'emptyCity' : 'emptyText') + '</p></div></div>') +
    '</div>' + (query && search.more ? '<button data-action="more" class="button secondary more-button"' + (search.loading ? ' disabled' : '') + '>' +
      tx(lang, 'more') + '</button>' : '') + '</div>' + mapCard(lang, city, places) + '</section>' +
    (mapOnly ? '' : '<section class="org-callout"><span class="place-icon mint">' + icon('building', 24) + '</span><div><h2>' + tx(lang, 'orgHeadline') +
      '</h2><p>' + tx(lang, 'orgText') + '</p></div><button class="button secondary" data-action="organization">' + tx(lang, 'orgAction') + icon('arrow', 18) +
      '</button></section>');
}

export function markerTitle(lang, place) {
  return local(lang, place.title);
}
