import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preferences, publication } from '../server/validation.mjs';
import { checkpoint, draftFor, elevatorSegments, elevatorStops, selectedPointPhoto, undoPlan } from '../public/editor.mjs';
import { planDiagram, planPointPhotoMarker } from '../public/place.mjs';
import { demoAccess } from '../server/demo-access.mjs';

const legacy = { floors: [{ id: 'floor', label: 'Floor one' }], nodes: [], edges: [] };

test('validates published and personal ramp slopes while accepting unmeasured legacy ramps', () => {
  const plan = { ...legacy, nodes: ['a', 'b'].map(id => ({ id, floor: 'floor', name: id, x: 25, y: 30 })), edges: [] };
  const ramp = { id: 'ramp', from: 'a', to: 'b', kind: 'ramp', width: 100, length: 10 };
  const save = edge => publication({ plan: { ...plan, edges: [edge] } }).plan.edges[0];
  assert.equal(save(ramp).slope, undefined);
  assert.equal(save({ ...ramp, slope: 7.5 }).slope, 7.5);
  assert.throws(() => save({ ...ramp, slope: -1 }), /badPlan/);
  assert.throws(() => save({ ...ramp, kind: 'corridor', slope: 5 }), /badPlan/);
  assert.equal(preferences({}).maxRampSlope, null);
  assert.equal(preferences({ maxRampSlope: 0 }).maxRampSlope, 0);
  assert.throws(() => preferences({ maxRampSlope: 101 }), /badRampSlope/);
});

test('publishes named lift stops and keeps their link IDs when settings change', () => {
  const floors = ['one', 'two', 'three'].map(id => ({ id, label: id }));
  const nodes = floors.map(floor => ({ id: 'lift-' + floor.id, floor: floor.id, name: 'Lift doors', x: 50, y: 50 }));
  const settings = { kind: 'elevator', elevatorId: 'east-lift', elevatorName: 'East lift', width: 110, length: 4 };
  const stops = nodes.map(node => node.id);
  const edges = elevatorSegments(stops, [], settings);
  const saved = publication({ plan: { floors, nodes, edges } }).plan;
  assert.deepEqual([...elevatorStops(saved, saved.edges).values()], stops);
  const edited = elevatorSegments(stops, saved.edges, { ...settings, width: 115 });
  assert.deepEqual(edited.map(edge => edge.id), saved.edges.map(edge => edge.id));
  assert.throws(() => publication({ plan: { floors, nodes, edges: [edges[0], { ...edges[1], width: 105 }] } }), /badPlan/);
});

test('keeps floor plans saved before rooms were added editable', () => {
  assert.deepEqual(publication({ plan: legacy }).plan.rooms, []);
  const draft = draftFor({ plan: legacy }, 'en');
  assert.deepEqual(draft.plan.rooms, []);
  assert.equal(draft.floor, 'floor');
});

test('publishes the room geometry and restores the previous plan on undo', () => {
  const draft = draftFor({ plan: legacy }, 'en');
  const room = { id: 'hall', floor: 'floor', name: 'Hall', x: 11, y: 12, width: 44, height: 32 };
  checkpoint(draft);
  draft.plan.rooms.push(room);
  assert.deepEqual(publication(draft).plan.rooms, [{ id: 'hall', floor: 'floor', name: 'Hall', x: 11, y: 12, width: 44, height: 32 }]);
  assert.throws(() => publication({ plan: { ...legacy, rooms: [{ ...room, x: 95 }] } }), { code: 'badPlan' });
  undoPlan(draft);
  assert.deepEqual(draft.plan.rooms, []);
});

test('publishes a concave room and a passage with bends and rejects a crossed outline', () => {
  const points = [{ x: 5, y: 5 }, { x: 70, y: 5 }, { x: 70, y: 30 }, { x: 35, y: 30 }, { x: 35, y: 75 }, { x: 5, y: 75 }];
  const room = { id: 'l-room', floor: 'floor', name: 'Reading area', contour: points };
  const nodes = [{ id: 'a', floor: 'floor', name: 'A', x: 10, y: 10 }, { id: 'b', floor: 'floor', name: 'B', x: 40, y: 40 }];
  const edge = { id: 'passage', from: 'a', to: 'b', kind: 'corridor', width: 120, length: 20, waypoints: [{ x: 10, y: 40 }] };
  const result = publication({ plan: { ...legacy, nodes, rooms: [room], edges: [edge] } }).plan;
  assert.deepEqual(result.rooms[0], room);
  assert.deepEqual(result.edges[0].waypoints, edge.waypoints);
  assert.match(planDiagram('en', result, result.floors[0]), /<polyline points="100,60 100,240 400,240"/);
  assert.throws(() => publication({ plan: { ...legacy, rooms: [{ ...room, contour: [points[0], points[2], points[1], points[4]] }] } }), { code: 'badPlan' });
});

test('demo rights and role previews do not alter the persisted account', () => {
  const user = { id: 'new', role: 'visitor', isAdmin: false };
  assert.equal(demoAccess(user, true, null).isAdmin, true);
  assert.deepEqual(demoAccess(user, true, 'organization'), { ...user, role: 'organization', demoView: 'organization' });
  assert.strictEqual(demoAccess(user, false, 'organization'), user);
  assert.equal(user.isAdmin, false);
  assert.equal(demoAccess(null, true, null), null);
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
