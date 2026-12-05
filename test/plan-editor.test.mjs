import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publication } from '../server/validation.mjs';
import { checkpoint, draftFor, roomFromCorners, undoPlan } from '../public/editor.mjs';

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
