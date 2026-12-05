import { features, kinds, nodeName } from './routing.mjs';
import { t } from './i18n.mjs';
import { esc, tx, lx, icon, checked, errorSlot, placeLink, selected } from './ui.mjs';
import { checks } from './account.mjs';
import { edgeName, planDiagram } from './place.mjs';

export const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(3)), value => value.toString(36)).join('-');
export const starter = lang => ({ id: newId(), label: t(lang, 'floorOne'), image: '' });

const remove = (lang, action, id) => '<button class="icon-button" data-action="' + action + '" data-value="' + esc(id) + '" aria-label="' +
  tx(lang, 'delete') + '" title="' + tx(lang, 'delete') + '">' + icon('close', 17) + '</button>';

export function draftFor(place, lang) {
  const plan = place.plan ? structuredClone(place.plan) : { floors: [starter(lang)], nodes: [], edges: [] };
  return { description: place.description || '', features: [...place.features], plan, floor: plan.floors[0].id, revision: place.revision || 0 };
}

export function showEditor({ lang, place, draft }) {
  const plan = draft.plan;
  const floor = plan.floors.find(item => item.id === draft.floor);
  const current = plan.nodes.filter(node => node.floor === floor.id);
  const options = plan.nodes.map(node => '<option value="' + esc(node.id) + '">' + esc(nodeName(node, lang)) +
    (plan.floors.length > 1 ? ' · ' + lx(lang, plan.floors.find(item => item.id === node.floor)?.label) : '') + '</option>').join('');
  const kindOptions = kinds.map(kind => '<option value="' + kind + '">' + tx(lang, kind) + '</option>').join('');
  return '<a class="text-back" href="' + placeLink(place.id) + '">' + icon('back', 19) + lx(lang, place.title) +
    '</a><div class="editor-title"><h1>' + tx(lang, 'draft') + '</h1><button class="button primary" form="publication-form">' +
    icon('check', 18) + tx(lang, 'publish') + '</button></div><div class="editor-layout"><div><section class="surface editor-panel">' +
    '<form id="publication-form" data-form="publication"><h2>' + tx(lang, 'accessibility') + '</h2><label><span>' + tx(lang, 'description') +
    '</span><textarea name="description" rows="3" maxlength="2000" data-draft-description>' + esc(draft.description) + '</textarea></label>' +
    checks(lang, draft.features, features, 'feature-') + (place.claimRequired ? '<label><span>' + tx(lang, 'claimCode') +
      '</span><input name="claim" value="' + esc(draft.claim || '') + '" maxlength="43" autocomplete="off" required><small>' + tx(lang, 'claimHint') +
      '</small></label>' : '') + errorSlot() + '</form></section><section class="surface editor-panel"><div class="panel-heading"><h2>' +
    tx(lang, 'floors') + '</h2><button class="button secondary small" data-action="editor-floor-add"' + (plan.floors.length >= 5 ? ' disabled' : '') + '>' +
    icon('plus', 16) + tx(lang, 'addFloor') + '</button></div><div class="floor-editor-controls"><label><span>' + tx(lang, 'floor') +
    '</span><select data-editor-floor>' + plan.floors.map(item => '<option value="' + esc(item.id) + '"' + selected(item.id === floor.id) +
    '>' + lx(lang, item.label) + '</option>').join('') + '</select></label>' + (plan.floors.length > 1 ? remove(lang, 'editor-floor-remove', floor.id) : '') +
    '</div><label><span>' + tx(lang, 'floorName') + '</span><input value="' + esc(floor.label) + '" maxlength="70" data-floor-label></label>' +
    '<label><span>' + tx(lang, 'floorImage') + '</span><input type="file" accept="image/png,image/jpeg,image/webp" data-floor-file><small>' +
    tx(lang, 'fileFormats') + '</small></label>' + planDiagram(lang, plan, floor, { editor: true }) + '</section></div><div>' +
    '<section class="surface editor-panel"><h2>' + tx(lang, 'points') + '</h2><p>' + tx(lang, 'pointHint') +
    '</p><form data-form="point"><label><span>' + tx(lang, 'pointName') + '</span><input name="name" maxlength="100" required></label>' +
    '<div class="field-grid"><label><span>' + tx(lang, 'coordinateX') + '</span><input name="x" type="number" min="0" max="100" value="50" required></label>' +
    '<label><span>' + tx(lang, 'coordinateY') + '</span><input name="y" type="number" min="0" max="100" value="50" required></label></div>' +
    errorSlot() + '<button class="button secondary small"' + (plan.nodes.length >= 150 ? ' disabled' : '') + '>' +
    icon('plus', 17) + tx(lang, 'addPoint') + '</button></form>' + (current.length ? '<ul class="editor-items">' + current.map(node =>
      '<li><span>' + esc(node.name) + '</span>' + remove(lang, 'editor-point-remove', node.id) + '</li>').join('') + '</ul>' : '') +
    '</section><section class="surface editor-panel"><h2>' + tx(lang, 'passages') + '</h2>' + (plan.nodes.length > 1 ?
      '<form data-form="passage"><div class="field-grid"><label><span>' + tx(lang, 'from') + '</span><select name="from" aria-label="' + tx(lang, 'from') + '">' + options +
      '</select></label><label><span>' + tx(lang, 'to') + '</span><select name="to" aria-label="' + tx(lang, 'to') + '">' + options +
      '</select></label></div><label><span>' + tx(lang, 'kind') + '</span><select name="kind" aria-label="' + tx(lang, 'kind') + '">' + kindOptions +
      '</select></label><div class="field-grid"><label><span>' + tx(lang, 'width') + '</span><input name="width" type="number" min="20" max="1000" required></label>' +
      '<label><span>' + tx(lang, 'length') + '</span><input name="length" type="number" min="1" max="2000" step="0.1" required></label></div>' +
      checks(lang, [], ['handrails', 'tactile']) + errorSlot() + '<button class="button secondary small"' + (plan.edges.length >= 300 ? ' disabled' : '') + '>' +
      icon('plus', 17) + tx(lang, 'addPassage') + '</button></form>' : '') +
    (plan.edges.length ? '<ul class="editor-items">' + plan.edges.map(edge => '<li><span>' + esc(edgeName({ plan }, edge, lang)) +
      '<small>' + tx(lang, edge.kind) + ' · ' + edge.width + ' ' + tx(lang, 'centimeters') + '</small></span>' +
      remove(lang, 'editor-passage-remove', edge.id) + '</li>').join('') + '</ul>' : '') + '</section></div></div>';
}
