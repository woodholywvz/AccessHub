import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publication } from '../server/validation.mjs';
import { checkpoint, draftFor, roomFromCorners, selectedPointPhoto, undoPlan } from '../public/editor.mjs';
import { planPointPhotoMarker } from '../public/place.mjs';

const legacy = { floors: [{ id: 'floor', label: 'Floor one' }], nodes: [], edges: [] };

test('keeps floor plans saved before rooms were added editable', () => {
  assert.deepEqual(publication({ plan: legacy }).plan.rooms, []);
  const draft = draftFor({ plan: legacy }, 'en');
  assert.deepEqual(draft.plan.rooms, []);
  assert.equal(draft.floor, 'floor');
});

test('publishes the room geometry and restores the previous plan on undo', () => {
  const draft = draftFor({ plan: legacy }, 'en');
  const room = { id: 'hall', floor: 'floor', name: 'Hall', ...roomFromCorners({ x: 55, y: 44 }, { x: 11, y: 12 }) };
  checkpoint(draft);
  draft.plan.rooms.push(room);
  assert.deepEqual(publication(draft).plan.rooms, [{ id: 'hall', floor: 'floor', name: 'Hall', x: 11, y: 12, width: 44, height: 32 }]);
  assert.throws(() => publication({ plan: { ...legacy, rooms: [{ ...room, x: 95 }] } }), { code: 'badPlan' });
  undoPlan(draft);
  assert.deepEqual(draft.plan.rooms, []);
});

test('validates optional photos for individual points and passages', () => {
  const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j7Z8AAAAASUVORK5CYII=';
  const plan = { ...legacy, nodes: [
    { id: 'start', floor: 'floor', name: 'Entrance', x: 5, y: 5, photo },
    { id: 'end', floor: 'floor', name: 'Lobby', x: 15, y: 15 }
  ], edges: [{ id: 'hall', from: 'start', to: 'end', width: 110, length: 8, kind: 'corridor', photo }] };
  const result = publication({ plan }).plan;
  assert.equal(result.nodes[0].photo, photo);
  assert.equal(result.nodes[1].photo, '');
  assert.equal(result.edges[0].photo, photo);
  assert.throws(() => publication({ plan: { ...plan, edges: [{ ...plan.edges[0], photo: 'https://example.test/photo.png' }] } }), { code: 'badImage' });
});

test('targets the selected point for upload and only marks points with photos', () => {
  const point = { id: 'outside-entrance', x: 15, y: 25, name: 'Main entrance' };
  assert.match(selectedPointPhoto('en', point), /data-action="editor-pick-point-photo" data-id="outside-entrance"/);
  assert.equal(planPointPhotoMarker('en', point), '');
  const pictured = { ...point, photo: '/api/place/1234/nodes/outside-entrance/photo' };
  assert.match(planPointPhotoMarker('en', pictured), /data-action="view-plan-photo" data-photo-group="nodes" data-id="outside-entrance"/);
  assert.match(selectedPointPhoto('en', pictured), /Replace photo/);
});
