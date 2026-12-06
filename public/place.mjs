import { blockedByElevators, emptyNeeds, explainNoRoute, findRoute, hasNeeds, needs, nodeName, routeLegs, validRampSlope } from './routing.mjs';
import { t } from './i18n.mjs';
import { esc, tx, lx, icon, iconButton, selected, placeLink, editLink, featureTags, notice } from './ui.mjs';
import { placeCard } from './discover.mjs';
import { contourBounds, pathMidpoint, roomContour, svgPlanPoints } from './plan-geometry.mjs';

export function routeFor(place, detail, profile = emptyNeeds) {
  const blocked = new Set(place.reports?.filter(report => report.status === 'active' && report.edgeId).map(report => report.edgeId));
  if (detail.closed) blocked.add('main-hall');
  if (detail.liftClosed && place.demo) blocked.add('lift-main-12');
  const from = detail.guide?.at || detail.from;
  return { blocked: place.plan ? blockedByElevators(place.plan, blocked) : blocked,
    route: place.plan ? findRoute(place.plan, from, detail.to, profile, blocked) : null };
}

const shape = (x, y, w, h, kind = '') => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="12" class="room ' + kind + '"/>';
function demoLayout() {
  return '<rect x="55" y="50" width="891" height="500" rx="24" class="plan-hull"/>' +
    shape(75, 241, 260, 140, 'quiet') + shape(479, 302, 184, 90) +
    shape(75, 482, 260, 48) + shape(480, 482, 183, 48, 'quiet') + shape(809, 307, 118, 77, 'quiet') +
    '<path d="M81 454h243m135 0h200m135 0h119M370 247v177m109-177v32m195-32v183m120-182v44m-714-59h242" class="plan-detail"/>';
}

export function planPointPhotoMarker(lang, point) {
  if (!point.photo) return '';
  const label = t(lang, 'openPlanPhoto') + ' · ' + nodeName(point, lang);
  return '<button type="button" class="plan-node-camera' + (point.x > 82 ? ' camera-left' : '') +
    '" style="left:' + point.x + '%;top:' + Math.max(7, Math.min(93, point.y)) + '%" data-action="view-plan-photo" data-photo-group="nodes" data-id="' +
    esc(point.id) + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + icon('camera', 15) + '</button>';
}

export function planDiagram(lang, plan, floor, { demo = false, route = null, from, to, next, blocked = new Set(), editor, pickDestination = false } = {}) {
  const points = plan.nodes.filter(node => node.floor === floor.id);
  const nodes = new Map(points.map(point => [point.id, point]));
  const visible = plan.edges.filter(edge => nodes.has(edge.from) && nodes.has(edge.to));
  const elevators = new Map(points.map(point => [point.id, []]));
  for (const edge of plan.edges.filter(edge => edge.kind === 'elevator')) {
    elevators.get(edge.from)?.push(edge);
    elevators.get(edge.to)?.push(edge);
  }
  const geometry = editor?.geometry;
  const trace = edge => [nodes.get(edge.from), ...(geometry?.kind === 'passage' && geometry.id === edge.id ? geometry.points : edge.waypoints || []),
    nodes.get(edge.to)];
  const line = (edge, className) => {
    return '<polyline points="' + svgPlanPoints(trace(edge)) + '" class="' + className + '"' +
      (editor ? ' data-line-from="' + esc(edge.from) + '" data-line-to="' + esc(edge.to) + '"' : '') +
      (editor?.mode === 'passages' && !geometry ? ' data-action="editor-passage" data-value="' + esc(edge.id) + '"' : '') +
      ' vector-effect="non-scaling-stroke"/>';
  };
  const crosses = visible.filter(edge => blocked.has(edge.id)).map(edge => {
    const { x, y } = pathMidpoint(trace(edge), Number(floor.ratio) || 1.667);
    return '<span class="plan-block" style="left:' + x + '%;top:' + y + '%" title="' + tx(lang, 'blockage') + '">' + icon('close', 16) + '</span>';
  }).join('');
  const highlight = new Set(route?.segments.map(edge => edge.id));
  const floorRooms = (plan.rooms || []).filter(room => room.floor === floor.id);
  const roomSurfaces = floorRooms.map(room => '<polygon class="plan-room-surface" data-room-outline="' + esc(room.id) +
    '" points="' + svgPlanPoints(roomContour(room)) + '" vector-effect="non-scaling-stroke"/>').join('');
  const rooms = floorRooms.map(room => {
    const contour = roomContour(room);
    const { x, y, width, height } = contourBounds(contour);
    const mask = contour.map(point => ((point.x - x) / width * 100) + '% ' + ((point.y - y) / height * 100) + '%').join(',');
    const target = editor?.mode === 'rooms' && !geometry;
    const tag = target ? 'button' : 'span';
    return '<' + tag + ' class="plan-room' + (target && room.id === editor.focusId ? ' is-selected' : '') + '" style="left:' +
      x + '%;top:' + y + '%;width:' + width + '%;height:' + height + '%;clip-path:polygon(' + mask + ')"' +
      (target ? ' type="button" data-action="editor-room" data-value="' + esc(room.id) + '" aria-pressed="' + (room.id === editor.focusId) + '"' : '') +
    '><span>' + lx(lang, room.name) + '</span></' + tag + '>';
  }).join('');
  const contourDraft = geometry?.kind === 'room' && geometry.points.length
    ? '<polyline class="plan-outline-draft" points="' + svgPlanPoints(geometry.points) + '" vector-effect="non-scaling-stroke"/>' : '';
  const handles = (geometry?.points || []).map((point, index) => {
    const close = index === 0 && geometry.kind === 'room' && geometry.points.length >= 3;
    const tag = close ? 'button' : 'span';
    return '<' + tag + ' class="plan-corner" style="left:' + point.x + '%;top:' + point.y + '%"' +
      (close ? ' type="button" data-action="editor-geometry-finish" aria-label="' + tx(lang, 'closeRoomContour') + '"' : ' aria-hidden="true"') +
      '>' + (index + 1) + '</' + tag + '>';
  }).join('');
  return '<div class="plan-canvas ' + (demo ? 'demo-canvas' : '') + '" style="--plan-ratio:' + (Number(floor.ratio) || 1.667) +
    '"' + (editor ? ' data-plan-position="' + esc(editor.mode) + '"' : '') + (geometry ? ' data-plan-tracing' : '') +
    ' aria-label="' + tx(lang, 'floorPlan') + ' · ' + lx(lang, floor.label) + '">' +
    (floor.image ? '<img class="floor-image" alt="' + tx(lang, 'floorPlan') + '" draggable="false" src="' + esc(floor.image) + '">' : '') +
    '<svg class="plan-svg demo-layout" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">' +
    (demo && floor.id === plan.floors[0].id ? demoLayout() : '') + roomSurfaces + '</svg>' + rooms +
    '<svg class="plan-svg" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">' +
    visible.map(edge => line(edge, blocked.has(edge.id) ? 'plan-line blocked' : 'plan-line')).join('') +
    visible.filter(edge => highlight.has(edge.id) || (editor?.mode === 'passages' && editor.focusId === edge.id))
      .map(edge => line(edge, 'route-line')).join('') +
    (editor?.mode === 'passages' && !geometry ? visible.map(edge => line(edge, 'plan-edge-hit')).join('') : '') +
    contourDraft + '</svg>' + crosses + handles +
    points.map(point => {
      const endpoint = point.id === from || point.id === to;
      const lifts = elevators.get(point.id);
      const names = lifts.map(edge => nodeName({ name: edge.elevatorName }, lang) || t(lang, 'elevator'));
      const unavailable = lifts.length && lifts.every(edge => blocked.has(edge.id));
      const liftId = editor?.mode === 'elevators' && (lifts.find(edge => edge.elevatorId === editor.focusId) || lifts.find(edge => edge.elevatorId))?.elevatorId;
      const label = [...new Set([nodeName(point, lang), ...names, unavailable ? t(lang, 'liftUnavailable') : ''].filter(Boolean))].join(' · ');
      const labeled = endpoint || point.id === next || editor || lifts.length || (demo && ['restroom', 'exit'].includes(point.id));
      const action = editor ? (liftId ? 'editor-elevator' : ['points', 'passages', 'check'].includes(editor.mode) && !geometry ? 'editor-point' : '') :
        pickDestination && point.id !== from ? 'plan-destination' : '';
      const tag = action ? 'button' : 'span';
      const picked = editor?.mode === 'points' && point.id === editor.focusId;
      return '<' + tag + ' class="plan-node ' + (endpoint ? 'endpoint' : point.id === next ? 'next-point' : '') +
        (picked || liftId && liftId === editor.focusId ? ' is-selected' : '') + (lifts.length ? ' plan-lift' : '') + (unavailable ? ' lift-unavailable' : '') +
        '" style="left:' + point.x + '%;top:' + point.y + '%"' +
        (action ? ' type="button" data-action="' + action + '" data-value="' + esc(liftId || point.id) + '" aria-label="' + esc(label) + '"' +
          (editor?.mode === 'points' ? ' aria-pressed="' + picked + '"' : '') : '') + '>' +
        (point.id === to ? '<span>B</span>' : point.id === from ? '<span>A</span>' : lifts.length ? icon('elevator', 17) : '') +
        (labeled || action ? '<span class="plan-node-label' + (labeled ? '' : ' on-focus') + '">' + esc(label) + '</span>' : '') +
        '</' + tag + '>' + (!editor || editor.mode === 'points' ? planPointPhotoMarker(lang, point) : '');
    }).join('') + '</div>';
}

export function planViewer(lang, plan, floor, options, views, scope) {
  const key = scope + '/' + floor.id;
  const zoom = views?.get(key)?.zoom || 100;
  return '<div class="plan-view"><div class="plan-zoom" role="group" aria-label="' + tx(lang, 'planZoom') + '">' +
    '<small id="plan-zoom-hint" class="plan-zoom-hint">' + tx(lang, 'planZoomHint') + '</small>' +
    iconButton('plan-zoom', 'minus', t(lang, 'zoomOut'), 'data-value="-50"' + (zoom <= 100 ? ' disabled' : '')) +
    '<button type="button" class="chip plan-zoom-level" data-action="plan-zoom" data-value="reset" title="' + tx(lang, 'resetPlanZoom') +
    '" aria-label="' + tx(lang, 'resetPlanZoom') + '" aria-describedby="plan-zoom-value"><span id="plan-zoom-value" aria-live="polite">' + Math.round(zoom) + '%</span></button>' +
    iconButton('plan-zoom', 'plus', t(lang, 'zoomIn'), 'data-value="50"' + (zoom >= 300 ? ' disabled' : '')) +
    '</div><div class="plan-viewport" data-plan-view="' + esc(key) + '" tabindex="0" role="region" aria-describedby="plan-zoom-hint" aria-label="' + tx(lang, 'floorPlan') +
    ' · ' + lx(lang, floor.label) + '" style="--plan-zoom:' + zoom + '%">' + planDiagram(lang, plan, floor, options) + '</div></div>';
}

function floorSelect(lang, plan, current) {
  return '<div class="floor-select" aria-label="' + tx(lang, 'floor') + '">' + plan.floors.map(floor =>
    '<button class="chip ' + (floor.id === current ? 'selected' : '') + '" data-action="floor" data-value="' + esc(floor.id) +
    '" aria-pressed="' + (floor.id === current) + '">' + icon('layers', 16) + lx(lang, floor.label) + '</button>').join('') + '</div>';
}

function photoControl(lang, group, item, label, thumbnail = false) {
  if (!item?.photo) return '';
  return '<button type="button" class="' + (thumbnail ? 'plan-photo-thumb' : 'button secondary small plan-photo-link') +
    '" data-action="view-plan-photo" data-photo-group="' + group + '" data-id="' + esc(item.id) + '">' +
    (thumbnail ? '<img src="' + esc(item.photo) + '" alt="" loading="lazy" decoding="async">' : icon('camera', 16)) +
    '<span>' + esc(label) + '</span></button>';
}

function floorPhotos(lang, plan, floor) {
  const points = plan.nodes.filter(node => node.floor === floor.id);
  const ids = new Set(points.map(node => node.id));
  const photos = points.map(node => photoControl(lang, 'nodes', node, nodeName(node, lang), true)).concat(
    plan.edges.filter(edge => edge.photo && (ids.has(edge.from) || ids.has(edge.to))).map(edge =>
      photoControl(lang, 'edges', edge, edgeName({ plan }, edge, lang), true)
    )).filter(Boolean);
  if (!photos.length) return '';
  return '<section class="floor-photos"><h3>' + tx(lang, 'floorPhotos') + '</h3><div class="plan-photo-grid">' + photos.join('') + '</div></section>';
}

function routeGuide(lang, plan, detail, route) {
  const { at, updated, stale } = detail.guide;
  const current = plan.nodes.find(node => node.id === at);
  const leg = routeLegs(route)[0];
  const next = leg?.to;
  const segment = leg?.edge;
  const riding = segment?.kind === 'elevator' && current?.floor !== next.floor;
  const photos = photoControl(lang, 'nodes', current, t(lang, 'currentPointPhoto')) +
    photoControl(lang, 'edges', segment, t(lang, 'passagePhoto')) + photoControl(lang, 'nodes', next, t(lang, 'nextPointPhoto'));
  return '<div class="route-guide">' +
    '<p class="guide-update" role="status">' + (stale ? tx(lang, 'guideStale') : updated ? tx(lang, 'guideUpdated') : '') + '</p>' +
    '<div id="guide-step" tabindex="-1">' +
    (at === detail.to ? '<p>' + tx(lang, 'routeArrived') + '</p><h3>' + esc(nodeName(current, lang)) + '</h3>' :
      '<p>' + tx(lang, 'currentPoint') + ' · ' + esc(nodeName(current, lang)) + '</p>' +
      (next ? '<p class="guide-next">' + tx(lang, 'nextPoint') + '</p><h3>' +
        (riding ? icon('elevator', 20) + ' ' + legDescription(lang, plan, leg) : esc(nodeName(next, lang))) + '</h3>' +
        '<p>' + (riding ? esc(nodeName(next, lang)) : legDescription(lang, plan, leg)) + '</p>' : '')) + '</div>' +
    (photos ? '<div class="plan-photo-actions">' + photos + '</div>' : '') +
    '<div class="guide-actions">' + (next ? '<button class="button primary" data-action="guide-next" data-value="' + esc(next.id) + '">' +
    tx(lang, riding ? 'liftReached' : 'nextReached') + '</button>' : '') +
    '<button class="button secondary" data-action="guide-stop">' + tx(lang, 'finishGuide') + '</button></div></div>';
}

const formatDistance = (lang, length) => new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(length) + ' ' + tx(lang, 'meter');
const formatSlope = (lang, slope) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(slope) + '%';

function legDescription(lang, plan, { from, to, edge, length }) {
  const floor = id => lx(lang, plan.floors.find(item => item.id === id)?.label);
  if (edge.kind === 'elevator' && from.floor !== to.floor) {
    return esc(nodeName({ name: edge.elevatorName }, lang) || t(lang, 'elevator')) + ' · ' + floor(from.floor) + ' → ' + floor(to.floor);
  }
  const slope = edge.kind === 'ramp' ? validRampSlope(edge.slope) ? tx(lang, 'slopeLabel') + ' ' + formatSlope(lang, edge.slope) : tx(lang, 'slopeUnknown') : '';
  return [plan.floors.length > 1 ? floor(to.floor) : '', tx(lang, edge.kind), slope, formatDistance(lang, length)].filter(Boolean).join(' · ');
}

function planSection(lang, place, detail, profile, views) {
  const plan = place.plan;
  if (!plan?.floors?.length) return '<section class="surface no-plan"><span class="place-icon blue">' + icon('layers', 25) + '</span><div><h2>' +
    tx(lang, 'noPlan') + '</h2><p>' + tx(lang, 'noPlanText') + '</p></div></section>';
  const floor = plan.floors.find(item => item.id === detail.floor) || plan.floors[0];
  const { route, blocked } = routeFor(place, detail, profile);
  const options = (current, excluded) => '<option value="">' + tx(lang, 'chooseRoutePoint') + '</option>' + plan.nodes.map(node => '<option value="' + esc(node.id) + '"' + selected(current === node.id) +
    (excluded === node.id ? ' disabled' : '') + '>' + esc(nodeName(node, lang)) +
    (plan.floors.length > 1 ? ' · ' + lx(lang, plan.floors.find(item => item.id === node.floor)?.label) : '') + '</option>').join('');
  const prefs = hasNeeds(profile) ?
    '<div class="tags route-needs">' + (profile.width ? '<span class="tag">≥ ' + profile.width + ' ' + tx(lang, 'centimeters') + '</span>' : '') +
    (validRampSlope(profile.maxRampSlope) ? '<span class="tag">' + tx(lang, 'slopeLabel') + ' ≤ ' + formatSlope(lang, profile.maxRampSlope) + '</span>' : '') +
    featureTags(lang, needs.filter(key => profile[key])) + '</div>' : '';
  const guiding = !!detail.guide;
  const from = detail.guide?.at || detail.from;
  const ready = !!(from && detail.to);
  const legs = routeLegs(route);
  const ramps = route?.segments.filter(edge => edge.kind === 'ramp') || [];
  const measured = ramps.filter(edge => validRampSlope(edge.slope));
  const rampSummary = !ramps.length ? '' : measured.length === ramps.length
    ? tx(lang, 'steepestRamp') + ' · ' + formatSlope(lang, Math.max(...measured.map(edge => edge.slope))) : tx(lang, 'routeSlopeUnknown');
  const info = route ? '<div class="route-result"><span class="distance-label">' + tx(lang, guiding ? 'remainingDistance' : 'duration') +
    '</span><strong class="distance">' + formatDistance(lang, route.distance) +
    '</strong><p>' + tx(lang, 'narrowestPassage') + ' · ' + Math.min(...route.segments.map(segment => segment.width)) +
    ' ' + tx(lang, 'centimeters') + '</p>' + (rampSummary ? '<p>' + rampSummary + '</p>' : '') +
    '<details class="route-steps"><summary>' + tx(lang, 'routeSteps') + '</summary><ol class="steps">' + [{ to: route.points[0] }, ...legs].map(leg => {
      const node = leg.to;
      const description = leg.edge ? legDescription(lang, plan, leg) : plan.floors.length > 1 ? lx(lang, plan.floors.find(item => item.id === node.floor)?.label) : '';
      const photos = photoControl(lang, 'nodes', node, t(lang, 'pointPhoto')) + photoControl(lang, 'edges', leg.edge, t(lang, 'passagePhoto'));
      return '<li><span><strong>' + esc(nodeName(node, lang)) + '</strong>' +
        (description ? '<small>' + description + '</small>' : '') + '</span>' +
        (photos ? '<div class="plan-photo-actions">' + photos + '</div>' : '') + '</li>';
    }).join('') + '</ol></details></div>' :
    (!ready || (guiding && detail.guide.at === detail.to) ? '' : '<div class="route-result" role="status"><strong>' + tx(lang, 'noRoute') + '</strong><p>' +
      tx(lang, explainNoRoute(plan, from, detail.to, profile, blocked)) + '</p></div>');
  return '<div class="plan-layout' + (guiding ? ' guiding' : '') + '" id="route-panel" tabindex="-1"><section class="surface diagram-card"><div class="panel-heading"><div><h2>' +
    tx(lang, 'floorPlan') + '</h2></div>' + floorSelect(lang, plan, floor.id) + '</div>' +
    planViewer(lang, plan, floor, { demo: place.demo, route, from, to: detail.to, next: guiding ? legs[0]?.to.id : null,
      blocked, pickDestination: !guiding }, views, 'place/' + place.id) +
    floorPhotos(lang, plan, floor) +
    (place.demo ? '<div class="demo-control">' +
      '<p role="status">' + icon(detail.closed ? 'alert' : 'info', 18) + '<span>' +
      tx(lang, detail.closed ? route?.segments.some(edge => edge.id === 'side-turn') ? 'newRoute' : 'blockage' : 'demoHint') +
      '</span></p><div class="guide-actions"><button class="button secondary" data-action="toggle-passage">' +
      tx(lang, detail.closed ? 'demoOpen' : 'demoClose') + '</button>' +
      (place.id === 'demo-library' ? '<button class="button secondary" data-action="toggle-lift">' +
        tx(lang, detail.liftClosed ? 'demoLiftOpen' : 'demoLiftClose') + '</button>' : '') + '</div></div>' : '') + '</section>' +
    '<section class="surface route-card"><h2>' + icon('route', 22) + tx(lang, 'route') + '</h2>' +
    (guiding ? routeGuide(lang, plan, detail, route) + info :
      plan.nodes.length > 1 ? (detail.linkMissing ? notice(lang, 'linkedRouteMissing', 'warning') : '') +
      '<div class="route-choices"><label><span>' + tx(lang, 'from') + '</span><select data-route-field="from" aria-label="' + tx(lang, 'from') + '">' +
      options(detail.from, detail.to) + '</select></label><label><span>' + tx(lang, 'to') +
    '</span><select data-route-field="to" aria-label="' + tx(lang, 'to') + '">' + options(detail.to, detail.from) + '</select></label></div>' +
      prefs + '<button class="text-button route-requirements" data-action="route-requirements">' + tx(lang, 'routeRequirements') + '</button>' + info +
      (ready ? '<div class="guide-actions">' +
      (route ? '<button class="button primary" data-action="guide-start">' + icon('navigation', 18) + tx(lang, 'startGuide') + '</button>' : '') +
      '<button class="button secondary" data-action="share-route">' + icon('share', 17) + tx(lang, 'shareRoute') + '</button></div>' : '') :
      notice(lang, 'noGraph')) + '</section></div>';
}

function insideSection(lang, place, inside) {
  if (place.type !== 'building') return '';
  const loading = inside.loading ? '<p role="status">' + tx(lang, 'loading') + '</p>' : '';
  return '<section class="surface inner-section" id="inside-panel" tabindex="-1"><div class="panel-heading"><h2>' + tx(lang, 'inBuilding') +
    '</h2><span class="source-label">2GIS</span></div><form class="search-form inside-search" data-form="inside"><div class="search-input">' +
    icon('search', 20) + '<input name="q" value="' + esc(inside.q) + '" aria-label="' + tx(lang, 'orgSearch') + '" placeholder="' +
    tx(lang, 'orgSearch') + '" maxlength="160"><button class="search-button" aria-label="' + tx(lang, 'search') + '">' + icon('arrow', 18) +
    '</button></div></form><div class="inside-results">' + loading +
    (inside.error ? notice(lang, inside.error, 'warning') :
      inside.items.length ? inside.items.map(item => placeCard(item, lang)).join('') :
        !inside.loading ? '<p>' + tx(lang, 'empty') + '</p>' : '') +
    '</div>' + (inside.more ? '<button class="button secondary more-button" data-action="inside-more"' + (inside.loading ? ' disabled' : '') + '>' +
      tx(lang, 'more') + '</button>' : '') + '</section>';
}

export function edgeName(place, edge, lang) {
  const points = place.plan?.nodes || [];
  if (edge.kind === 'ramp') {
    const endpoints = [edge.from, edge.to].map(id => nodeName(points.find(node => node.id === id), lang)).filter(Boolean).join(' → ');
    const slope = validRampSlope(edge.slope) ? t(lang, 'slopeLabel') + ' ' + formatSlope(lang, edge.slope) : t(lang, 'slopeUnknown');
    return endpoints + ' · ' + slope;
  }
  const liftName = nodeName({ name: edge.elevatorName }, lang);
  if (liftName) {
    const floorName = id => {
      const node = points.find(item => item.id === id);
      return nodeName({ name: place.plan.floors.find(floor => floor.id === node?.floor)?.label }, lang);
    };
    return liftName + ' · ' + [floorName(edge.from), floorName(edge.to)].filter(Boolean).join(' → ');
  }
  return [edge.from, edge.to].map(id => nodeName(points.find(node => id === node.id), lang)).filter(Boolean).join(' → ');
}

function reportSection(lang, place) {
  const reports = place.reports || [];
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' });
  const card = report => {
    const edge = place.plan?.edges.find(item => item.id === report.edgeId);
    const name = edge ? edgeName(place, edge, lang) : report.location || t(lang, 'obstacles');
    const control = (status, key) => '<button class="button secondary small" type="button" data-action="moderate" data-id="' +
      esc(report.id) + '" data-value="' + status + '">' + tx(lang, key) + '</button>';
    return '<article class="report-card">' + (report.photo ? '<a href="' + esc(report.photo) + '" target="_blank" rel="noopener">' +
      '<img src="' + esc(report.photo) + '" alt="' + tx(lang, 'photo') + ' · ' + esc(name) + '" loading="lazy"></a>' : '') + '<div><span class="report-status ' + esc(report.status) +
      '">' + tx(lang, report.status) + '</span>' + (report.created ? '<time datetime="' + new Date(report.created).toISOString() + '">' +
      date.format(report.created) + '</time>' : '') + '<h3>' + esc(name) + '</h3><p>' + esc(report.description) + '</p>' +
      (place.canModerate ? '<div class="inline-actions">' +
        (report.status === 'pending' ? control('active', 'approve') + control('dismissed', 'dismiss') :
          report.status === 'active' ? control('resolved', 'resolve') : '') + '</div>' : '') + '</div></article>';
  };
  const ongoing = reports.filter(report => ['active','pending'].includes(report.status)).sort((a, b) => (a.status !== 'active') - (b.status !== 'active'));
  const past = reports.filter(report => ['resolved','dismissed'].includes(report.status));
  return '<section class="surface inner-section" id="obstacles-panel" tabindex="-1"><div class="panel-heading"><h2>' + icon('flag', 21) +
    tx(lang, 'obstacles') + '</h2><button class="button secondary" data-action="report">' + icon('plus', 18) + tx(lang, 'report') +
    '</button></div>' + (ongoing.length ? '<div class="report-list">' + ongoing.map(card).join('') + '</div>' :
      '<p class="muted">' + tx(lang, 'noObstacles') + '</p>') + (past.length ? '<details class="report-history"><summary>' + tx(lang, 'reportHistory') +
      ' · ' + past.length + '</summary><div class="report-list">' + past.map(card).join('') + '</div></details>' : '') + '</section>';
}

function hours(lang, schedule) {
  if (!schedule || !Object.keys(schedule).length) return '';
  const formatter = new Intl.DateTimeFormat(lang, { weekday: 'long', timeZone: 'UTC' });
  return '<details class="visit-hours"><summary>' + icon('clock', 17) + tx(lang, 'workingHours') + '</summary><dl>' +
    ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].filter(day => schedule[day]?.length).map(day =>
      '<dt>' + formatter.format(new Date(Date.UTC(2024, 0, 1 + ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(day)))) + '</dt><dd>' +
      schedule[day].map(esc).join(', ') + '</dd>').join('') + '</dl><small>' + tx(lang, 'directory') + '</small></details>';
}

function visitInfo(lang, place, profile) {
  if (place.demo) return '';
  const local = place.features?.length ? '<div><h3>' + tx(lang, 'organizationInfo') + '</h3><div class="tags">' +
    featureTags(lang, place.features) + '</div></div>' : '';
  const catalog = place.accessFacts?.length ? '<div><h3>' + tx(lang, 'directory') + '</h3><div class="tags">' + featureTags(lang, place.accessFacts) + '</div></div>' : '';
  const sources = [ [place.features || [], 'organizationInfo'], [place.accessFacts || [], 'directory'] ];
  const personal = hasNeeds(profile) ? '<div class="visit-check"><h3>' + tx(lang, 'visitCheck') + '</h3><dl>' +
    (profile.width ? '<dt>' + tx(lang, 'minWidth') + ' · ' + profile.width + ' ' + tx(lang, 'centimeters') + '</dt><dd>' +
      tx(lang, place.plan?.edges?.length ? 'visitCheckWidth' : 'visitUnknown') + '</dd>' : '') +
    (validRampSlope(profile.maxRampSlope) ? '<dt>' + tx(lang, 'slopeLabel') + ' ≤ ' + formatSlope(lang, profile.maxRampSlope) + '</dt><dd>' +
      tx(lang, place.plan?.edges?.length ? 'visitCheckSlope' : 'visitUnknown') + '</dd>' : '') +
    needs.filter(key => profile[key]).map(key => '<dt>' + tx(lang, key) + '</dt><dd>' +
      (sources.filter(([values]) => values.includes(key)).map(([, source]) => tx(lang, source)).join(' · ') || tx(lang, 'visitUnknown')) +
      '</dd>').join('') + '</dl></div>' : '';
  return '<section class="surface visit-panel"><div class="panel-heading"><h2>' + tx(lang, 'beforeVisit') + '</h2>' +
    '<button class="text-button" data-action="route-requirements">' + tx(lang, 'changeRequirements') + '</button></div>' + personal +
    (local || catalog ? '<div class="visit-facts">' + local + catalog + '</div>' : '<p class="muted">' + tx(lang, 'missingVisitInfo') + '</p>') +
    hours(lang, place.schedule) + '</section>';
}

export function showPublicPlan({ lang, place, detail, requirements = emptyNeeds, planViews }) {
  const heading = '<header class="public-plan-heading"><h1>' + lx(lang, place.title) + '</h1>' +
    (place.address ? '<p class="address">' + lx(lang, place.address) + '</p>' : '') + '</header>';
  return heading + planSection(lang, place, detail, requirements, planViews) +
    '<a href="' + placeLink(place.id) + '" class="button secondary public-plan-details">' + tx(lang, 'placeDetails') + '</a>';
}

export function showPlace(state) {
  const { lang, place, detail, inside, requirements = emptyNeeds, bookmarks } = state;
  const back = place.buildingId && place.buildingId !== place.id
    ? [placeLink(place.buildingId), 'backToBuilding'] : ['#/', 'back'];
  const saved = bookmarks.some(item => item.id === place.id);
  const count = place.reports?.filter(report => report.status === 'active').length || 0;
  const jump = (id, key, amount = 0) => '<button class="chip" data-action="jump-section" data-value="' + id + '">' + tx(lang, key) +
    (amount ? ' · ' + amount : '') + '</button>';
  const external = place.citySlug && !place.demo ? 'https://2gis.kz/' + place.citySlug + '/' + (place.type === 'branch' ? 'firm/' : 'geo/') + place.id : '';
  return '<div class="place-toolbar"><a class="text-back" href="' + back[0] + '">' + icon('back', 19) + tx(lang, back[1]) +
    '</a><div>' + iconButton('bookmark', 'bookmark', t(lang, saved ? 'removeSaved' : 'savePlace'), 'data-id="' + esc(place.id) + '" aria-pressed="' + saved + '"') +
    iconButton('share-place', 'share', t(lang, 'share')) + '</div></div>' +
    '<section class="surface place-heading place-summary"><div class="place-heading-copy"><div class="eyebrow">' +
    (place.subtitle ? esc(place.subtitle) : tx(lang, place.category)) + (place.demo ? '<span class="demo-label">' + tx(lang, 'demo') + '</span>' : '') +
    '</div><h1>' + lx(lang, place.title) + '</h1><div class="address">' + (place.address ? icon('pin', 16) + lx(lang, place.address) : '') +
    (place.addressNote ? ' · ' + esc(place.addressNote) : '') + '</div>' + (place.description ? '<p>' + lx(lang, place.description) + '</p>' : '') +
    '</div><div class="place-quick-actions">' + (external ? '<a class="button secondary" href="' + esc(external) + '" target="_blank" rel="noopener">' +
    icon('external', 17) + tx(lang, 'open2GIS') + '</a>' : '') + (place.canEdit ? '<a class="button primary" href="' + editLink(place.id) + '">' +
    icon('edit', 18) + tx(lang, place.hasOwner ? 'editPlan' : 'publishPlan') + '</a>' : '') +
    (place.canEdit && place.hasOwner && place.plan ? '<button type="button" class="button secondary" data-action="plan-qr">' +
      icon('qr', 18) + tx(lang, 'planQr') + '</button>' : '') +
    (place.canIssueClaim ? '<button class="button secondary" data-action="issue-claim-code">' + tx(lang, 'issueClaimCode') + '</button>' : '') +
    '</div></section>' +
    '<div class="place-jumps">' + (place.plan?.floors?.length ? jump('route-panel', 'route') : '') + jump('obstacles-panel', 'obstacles', count) +
    (place.type === 'building' ? jump('inside-panel', 'inBuilding') : '') + '</div>' + visitInfo(lang, place, requirements) +
    (place.demo ? notice(lang, 'demoPlaceHint') : place.planScope ? notice(lang, 'sharedBuildingPlan') : place.hasOwner ? notice(lang, 'providerOwner') : '') +
    planSection(lang, place, detail, requirements, state.planViews) + reportSection(lang, place) + insideSection(lang, place, inside);
}
