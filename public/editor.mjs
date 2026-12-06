import { emptyNeeds, features, kinds, nodeName } from './routing.mjs';
import { t } from './i18n.mjs';
import { esc, tx, lx, icon, checked, errorSlot, placeLink, selected } from './ui.mjs';
import { checks } from './account.mjs';
import { edgeName, planViewer, routeFor } from './place.mjs';

export const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(3)), value => value.toString(36)).join('-');
export const starter = lang => ({ id: newId(), label: t(lang, 'floorOne'), image: '' });

export function draftFor(place, lang) {
  const plan = place.plan ? structuredClone(place.plan) : { floors: [starter(lang)], nodes: [], edges: [] };
  plan.rooms ||= [];
  return {
    description: place.description || '', features: [...(place.features || [])], plan, floor: plan.floors[0].id,
    revision: place.revision || 0, history: [], pendingImages: new Map(), editor: {
      mode: 'points', focusId: '', from: '', to: '', geometry: null, testFrom: '', testTo: '', testNeeds: false
    }
  };
}

export function checkpoint(draft) {
  const snapshot = { ...draft.plan };
  for (const key of ['floors', 'nodes', 'edges', 'rooms']) snapshot[key] = draft.plan[key].map(item => ({ ...item }));
  draft.history.push({ plan: snapshot, floor: draft.floor });
  if (draft.history.length > 20) draft.history.shift();
}

export function undoPlan(draft) {
  const previous = draft.history.pop();
  if (!previous) return;
  Object.assign(draft, previous);
  draft.pendingImages.clear();
  Object.assign(draft.editor, { focusId: '', from: '', to: '', geometry: null });
}

export function editorPhotoField(lang, group, item) {
  const attrs = ' data-photo-group="' + group + '" data-id="' + esc(item.id) + '"';
  const label = tx(lang, group === 'nodes' ? 'pointPhoto' : 'passagePhoto');
  return '<div class="editor-photo-field" data-editor-photo-field' + attrs + '>' +
    (item.photo ? '<button type="button" class="plan-photo-preview" data-action="view-plan-photo"' + attrs + ' aria-label="' +
      tx(lang, 'openPlanPhoto') + '"><img src="' + esc(item.photo) + '" alt=""></button>' : '') +
    '<label><span>' + label + '</span><input type="file" data-editor-photo' + attrs +
    ' accept="image/jpeg,image/png,image/webp,image/heic,image/heif"><small>' + tx(lang, 'planPhotoFormats') + '</small></label>' +
    (item.photo ? '<button type="button" class="button secondary" data-action="editor-remove-photo"' + attrs + '>' +
      tx(lang, 'removePlanPhoto') + '</button>' : '') + '</div>';
}

export function selectedPointPhoto(lang, point) {
  if (!point) return '';
  const id = esc(point.id);
  return '<div class="selected-point-photo" data-selected-point-photo data-id="' + id + '">' +
    '<strong>' + esc(nodeName(point, lang)) + '</strong><div class="plan-photo-actions">' +
    '<button type="button" class="button secondary" data-action="editor-pick-point-photo" data-id="' + id + '">' +
    icon('camera', 17) + tx(lang, point.photo ? 'replacePointPhoto' : 'attachPointPhoto') + '</button>' +
    (point.photo ? '<button type="button" class="button secondary" data-action="view-plan-photo" data-photo-group="nodes" data-id="' +
      id + '">' + tx(lang, 'openPlanPhoto') + '</button>' : '') + '</div></div>';
}

function editorButton(lang, action, label, value = '', options = {}) {
  return '<button type="button" class="button secondary ' + (options.className || '') + '" data-action="' + action + '" data-value="' + esc(value) + '"' +
    (options.disabled ? ' disabled' : '') + (options.pressed === undefined ? '' : ' aria-pressed="' + options.pressed + '"') + '>' +
    tx(lang, label) + '</button>';
}

function geometryToolbar(lang, geometry) {
  if (!geometry) return '';
  const room = geometry.kind === 'room';
  return '<div class="geometry-toolbar"><p role="status">' + tx(lang, room ? 'traceRoomHint' : 'tracePassageHint') + '</p><div class="guide-actions">' +
    editorButton(lang, 'editor-geometry-finish', room ? 'closeRoomContour' : 'savePassageLine', '', { disabled: room && geometry.points.length < 3 }) +
    editorButton(lang, 'editor-geometry-pop', 'undoGeometryPoint', '', { disabled: !geometry.points.length }) +
    (!room ? editorButton(lang, 'editor-geometry-clear', 'clearPassageBends', '', { disabled: !geometry.points.length }) : '') +
    editorButton(lang, 'editor-geometry-cancel', 'cancel') + '</div></div>';
}

function itemList(items, label, action, current, lang) {
  if (!items.length) return '';
  return '<ul class="editor-items">' + items.map(item => '<li><button type="button" data-action="' + action + '" data-value="' +
    esc(item.id) + '" aria-pressed="' + (item.id === current) + '">' + label(item, lang) + '</button></li>').join('') + '</ul>';
}

function nodeSelect(lang, plan, field, label, value, excluded = '') {
  return '<label><span>' + tx(lang, label) + '</span><select id="editor-' + field + '" name="' + field + '" required><option value="">' +
    tx(lang, 'chooseRoutePoint') + '</option>' + plan.nodes.map(node => '<option value="' + esc(node.id) + '"' + selected(value === node.id) +
      (excluded === node.id ? ' disabled' : '') + '>' + esc(nodeName(node, lang)) +
      (plan.floors.length > 1 ? ' · ' + lx(lang, plan.floors.find(floor => floor.id === node.floor)?.label) : '') + '</option>').join('') + '</select></label>';
}

function numberField(lang, name, label, value, min, max, step = '1') {
  return '<label><span>' + tx(lang, label) + '</span><input name="' + name + '" type="number" inputmode="decimal" min="' + min +
    '" max="' + max + '" step="' + step + '" value="' + esc(value) + '" required></label>';
}

function shapeEditor(lang, draft, room) {
  const { plan, floor, editor } = draft;
  const items = (room ? plan.rooms : plan.nodes).filter(item => item.floor === floor);
  const item = items.find(candidate => candidate.id === editor.focusId);
  const type = room ? 'room' : 'point';
  const hint = room ? 'editorRoomsHint' : 'editorPointsHint';
  const caption = room ? 'roomName' : 'pointName';
  return '<h2>' + tx(lang, room ? 'editorRooms' : 'points') + '</h2><p>' + tx(lang, hint) + '</p>' +
    editorButton(lang, room ? 'editor-trace-room' : 'editor-add-point', room ? 'traceRoom' : 'addPoint', '',
      { disabled: !!editor.geometry || (room ? plan.rooms : plan.nodes).length >= 150 }) +
    (room && item ? editorButton(lang, 'editor-trace-room', 'redrawRoom', item.id, { disabled: !!editor.geometry }) : '') +
    (item ? '<form class="editor-properties" data-form="editor-' + type + '"><label><span>' + tx(lang, caption) +
      '</span><input id="editor-object-name" name="name" value="' + esc(nodeName(item, lang)) + '" maxlength="' + (room ? 70 : 100) +
      '" required></label>' + (room ? '' : '<details><summary>' + tx(lang, 'editorPosition') + '</summary><div class="field-grid">' +
        numberField(lang, 'x', 'coordinateX', item.x, 0, 100, 'any') + numberField(lang, 'y', 'coordinateY', item.y, 0, 100, 'any') +
        '</div></details>' + editorPhotoField(lang, 'nodes', item)) + errorSlot() +
      '<div class="guide-actions"><button class="button primary">' + tx(lang, 'applyEditorEdit') + '</button>' +
      editorButton(lang, 'editor-remove-' + type, 'delete', item.id) + '</div></form>' : '') +
    itemList(items, (entry, language) => esc(nodeName(entry, language)), 'editor-' + type, editor.focusId, lang);
}

function passageEditor(lang, draft) {
  const { plan, floor, editor } = draft;
  const ids = new Set(plan.nodes.filter(node => node.floor === floor).map(node => node.id));
  const edges = plan.edges.filter(edge => !edge.elevatorId && (ids.has(edge.from) || ids.has(edge.to)));
  const current = edges.find(edge => edge.id === editor.focusId);
  const canTrace = current && ids.has(current.from) && ids.has(current.to);
  const ramp = current?.kind === 'ramp';
  const typeOptions = kinds.map(kind => '<option value="' + kind + '"' + selected(current?.kind === kind) + '>' + tx(lang, kind) + '</option>').join('');
  const form = '<form class="editor-properties" data-form="editor-passage">' + (current ?
    '<p><strong>' + esc(edgeName({ plan }, current, lang)) + '</strong></p>' :
    '<div class="field-grid">' + nodeSelect(lang, plan, 'from', 'from', editor.from, editor.to) +
    nodeSelect(lang, plan, 'to', 'to', editor.to, editor.from) + '</div>') +
    '<label><span>' + tx(lang, 'kind') + '</span><select name="kind" aria-label="' + tx(lang, 'kind') + '">' + typeOptions + '</select></label><div class="field-grid">' +
    numberField(lang, 'width', 'width', current?.width, 20, 1000) + numberField(lang, 'length', 'length', current?.length, 1, 2000, 'any') +
    '</div><label data-editor-ramp' + (ramp ? '' : ' hidden') + '><span>' + tx(lang, 'rampSlope') +
    '</span><input type="number" name="slope" min="0" max="100" step="any" inputmode="decimal" value="' + esc(current?.slope ?? '') +
    '" aria-describedby="editor-ramp-hint"' + (ramp ? '' : ' disabled') + '><small id="editor-ramp-hint">' + tx(lang, 'rampMeasureHint') + '</small></label>' +
    checks(lang, current || {}, ['handrails', 'tactile']) + (current ? editorPhotoField(lang, 'edges', current) : '') +
    errorSlot() + '<div class="guide-actions">' +
    '<button class="button primary"' + (!current && plan.edges.length >= 300 ? ' disabled' : '') + '>' +
    tx(lang, current ? 'applyEditorEdit' : 'addPassage') + '</button>' +
    (current ? editorButton(lang, 'editor-remove-passage', 'delete', current.id) : '') + '</div></form>';
  return '<h2>' + tx(lang, 'passages') + '</h2><p>' + tx(lang, plan.nodes.length > 1 ? 'editorPassagesHint' : 'editorNeedPoints') + '</p>' +
    (current ? editorButton(lang, 'editor-new-passage', 'editorNewPassage') : '') +
    (canTrace ? editorButton(lang, 'editor-trace-passage', 'tracePassage', current.id, { disabled: !!editor.geometry }) : '') +
    (plan.nodes.length > 1 ? form : '') + itemList(edges, edge => esc(edgeName({ plan }, edge, lang)), 'editor-passage', editor.focusId, lang);
}

export function elevatorStops(plan, edges) {
  const ids = new Set(edges.flatMap(edge => [edge.from, edge.to]));
  return new Map(plan.nodes.filter(node => ids.has(node.id)).map(node => [node.floor, node.id]));
}

export function elevatorSegments(stops, previous, settings) {
  return stops.slice(1).map((to, i) => {
    const from = stops[i];
    const edge = previous.find(item => item.from === from && item.to === to || item.from === to && item.to === from);
    return { id: edge?.id || newId(), from, to, photo: edge?.photo || '', ...settings };
  });
}

function elevatorEditor(lang, { plan, editor }) {
  const groups = new Map(plan.edges.filter(edge => edge.elevatorId).map(edge => [edge.elevatorId,
    { id: edge.elevatorId, name: edge.elevatorName }]));
  const edges = plan.edges.filter(edge => edge.elevatorId === editor.focusId);
  const current = edges[0];
  const stops = elevatorStops(plan, edges);
  const available = new Set(plan.nodes.map(node => node.floor)).size;
  return '<h2>' + tx(lang, 'elevators') + '</h2><p>' + tx(lang, available < 2 ? 'liftNeedPoints' : 'liftEditorHint') + '</p>' +
    itemList([...groups.values()], lift => lx(lang, lift.name), 'editor-elevator', editor.focusId, lang) +
    (current ? editorButton(lang, 'editor-new-elevator', 'addElevator') : '') +
    (available < 2 ? '' : '<form class="editor-properties" data-form="editor-elevator"><label><span>' + tx(lang, 'liftName') +
    '</span><input id="editor-lift-name" name="name" maxlength="70" required value="' + lx(lang, current?.elevatorName) + '"></label>' +
    '<fieldset class="lift-stops"><legend>' + tx(lang, 'liftStops') + '</legend>' + plan.floors.map(floor => {
      const nodes = plan.nodes.filter(node => node.floor === floor.id);
      return '<label><span>' + lx(lang, floor.label) + '</span><select name="stop-' + esc(floor.id) + '"' + (nodes.length ? '' : ' disabled') +
        '><option value="">' + tx(lang, nodes.length ? 'liftNoStop' : 'liftNoFloorPoints') + '</option>' + nodes.map(node => '<option value="' + esc(node.id) +
        '"' + selected(stops.get(floor.id) === node.id) + '>' + esc(nodeName(node, lang)) + '</option>').join('') + '</select></label>';
    }).join('') + '</fieldset><div class="field-grid">' + numberField(lang, 'width', 'liftDoorWidth', current?.width, 20, 1000) +
    numberField(lang, 'length', 'liftStopDistance', current?.length ?? 4, 1, 2000, 'any') + '</div>' +
    checks(lang, current || {}, ['handrails', 'tactile']) + errorSlot() + '<div class="guide-actions"><button class="button primary">' +
    tx(lang, current ? 'applyEditorEdit' : 'addElevator') + '</button>' +
    (current ? editorButton(lang, 'editor-remove-elevator', 'delete', editor.focusId) : '') + '</div></form>');
}

function checkEditor(lang, draft, outcome, from, to, profile) {
  const { plan, editor } = draft;
  const route = outcome.route;
  const loose = plan.nodes.filter(node => !plan.edges.some(edge => edge.from === node.id || edge.to === node.id));
  return '<h2>' + tx(lang, 'editorCheckRoute') + '</h2><p>' + tx(lang, 'editorCheckHint') + '</p>' +
    (plan.nodes.length > 1 ? '<div class="editor-properties"><div class="field-grid">' +
      nodeSelect(lang, plan, 'testFrom', 'from', from, to) + nodeSelect(lang, plan, 'testTo', 'to', to, from) + '</div>' +
      (profile ? '<label class="feature-check"><input id="editor-testNeeds" type="checkbox"' + checked(editor.testNeeds) +
        '>' + tx(lang, 'editorUseNeeds') + '</label>' : '') +
      (from && to ? '<div class="editor-test-result" role="status">' + (route ?
        '<strong>' + tx(lang, 'duration') + ' · ' + new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(route.distance) + ' ' + tx(lang, 'meter') +
        '</strong><ol class="steps">' + route.points.map(node => '<li>' + esc(nodeName(node, lang)) +
        (plan.floors.length > 1 ? '<small>' + lx(lang, plan.floors.find(floor => floor.id === node.floor)?.label) + '</small>' : '') + '</li>').join('') + '</ol>' :
        '<p>' + tx(lang, 'noRoute') + '</p>') + '</div>' : '') + '</div>' : '<p>' + tx(lang, 'editorNeedPoints') + '</p>') +
    (loose.length ? '<p class="editor-loose">' + tx(lang, 'editorLoosePoints') + ' · ' + loose.length + '</p>' : '');
}

export function showEditor({ lang, place, draft, user, planViews }) {
  const { plan, editor } = draft;
  const floor = plan.floors.find(item => item.id === draft.floor);
  const checking = editor.mode === 'check';
  const traced = editor.geometry?.kind === 'passage' && plan.edges.find(edge => edge.id === editor.geometry.id);
  const from = checking ? editor.testFrom : editor.mode === 'passages' ? traced?.from || editor.from : '';
  const to = checking ? editor.testTo : editor.mode === 'passages' ? traced?.to || editor.to : '';
  const outcome = checking ? routeFor({ ...place, plan }, { from, to }, editor.testNeeds ? user?.needs || emptyNeeds : emptyNeeds) : {};
  const inspector = checking ? checkEditor(lang, draft, outcome, from, to, user?.needs) :
    editor.mode === 'passages' ? passageEditor(lang, draft) : editor.mode === 'elevators' ? elevatorEditor(lang, draft) :
      shapeEditor(lang, draft, editor.mode === 'rooms');
  const selectedPoint = editor.mode === 'points' && plan.nodes.find(node => node.id === editor.focusId && node.floor === floor.id);
  return '<a class="text-back" href="' + placeLink(place.id) + '">' + icon('back', 19) + lx(lang, place.title) +
    '</a><div class="editor-title"><h1>' + tx(lang, 'draft') + '</h1><button class="button primary" form="publication-form">' +
    icon('check', 18) + tx(lang, 'publish') + '</button></div><div class="editor-layout"><section class="surface editor-panel editor-workspace">' +
    '<div class="editor-tools" aria-label="' + tx(lang, 'editorTools') + '">' +
    [['points','points'], ['passages','passages'], ['elevators','elevators'], ['rooms','editorRooms'], ['check','editorCheckRoute']].map(([mode, label]) =>
      editorButton(lang, 'editor-mode', label, mode, { pressed: editor.mode === mode, className: editor.mode === mode ? 'selected' : '' })).join('') +
    '</div><div class="editor-floor-bar"><label><span>' + tx(lang, 'floor') + '</span><select id="editor-floor">' +
    plan.floors.map(item => '<option value="' + esc(item.id) + '"' + selected(item.id === floor.id) + '>' + lx(lang, item.label) + '</option>').join('') +
    '</select></label>' + editorButton(lang, 'editor-floor-add', 'addFloor', '', { disabled: plan.floors.length >= 5 }) +
    editorButton(lang, 'editor-undo', 'editorUndo', '', { disabled: !draft.history.length }) + '</div>' +
    planViewer(lang, plan, floor, { editor, from, to, ...outcome }, planViews, 'edit/' + place.id) +
    geometryToolbar(lang, editor.geometry) +
    selectedPointPhoto(lang, selectedPoint) +
    '<details class="editor-settings">' + '<summary>' + tx(lang, 'editorFloorSettings') + '</summary>' +
    '<label><span>' + tx(lang, 'floorName') + '</span><input id="editor-floor-label" value="' + lx(lang, floor.label) + '" maxlength="70"></label>' +
    '<label><span>' + tx(lang, 'floorImage') + '</span><input id="editor-floor-file" type="file" accept="image/png,image/jpeg,image/webp">' +
    '<small>' + tx(lang, 'fileFormats') + '</small></label><div class="guide-actions">' +
    (floor.image ? editorButton(lang, 'editor-background-remove', 'editorRemoveImage') : '') +
    (plan.floors.length > 1 ? editorButton(lang, 'editor-floor-remove', 'editorRemoveFloor', floor.id) : '') +
    '</div></details></section><section class="surface editor-panel editor-inspector" aria-label="' + tx(lang, 'editorDetails') + '">' +
    inspector + '</section>' +
    '<section class="surface editor-panel editor-publication"><form id="publication-form" data-form="publication"><h2>' + tx(lang, 'accessibility') +
    '</h2><label><span>' + tx(lang, 'description') + '</span><textarea name="description" rows="3" maxlength="2000" data-draft-description>' +
    esc(draft.description) + '</textarea></label>' + checks(lang, draft.features, features, 'feature-') +
    (place.claimRequired ? '<label><span>' + tx(lang, 'claimCode') + '</span><input name="claim" value="' + esc(draft.claim || '') +
      '" maxlength="43" autocomplete="off" required><small>' + tx(lang, 'claimHint') + '</small></label>' : '') +
    errorSlot() + '</form></section></div>';
}
