import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoPlan } from '../public/demo.mjs';
import { findRoute } from '../public/routing.mjs';

test('reroutes around a confirmed obstruction and restores the shortest path when it clears', () => {
  const profile = { width: 110, stepFree: true, handrails: true, tactile: true };
  assert.equal(findRoute(demoPlan, 'entry', 'desk', profile).distance, 42);
  const closed = new Set(['main-hall']);
  const alternative = findRoute(demoPlan, 'entry', 'desk', profile, closed);
  assert.equal(alternative.distance, 53);
  assert.ok(alternative.points.some(node => node.id === 'side'));
  assert.ok(!alternative.segments.some(edge => closed.has(edge.id)));
  closed.clear();
  assert.equal(findRoute(demoPlan, 'entry', 'desk', profile, closed).distance, 42);
});

test('returns no path when every route is blocked, too narrow or has stairs', () => {
  assert.equal(findRoute(demoPlan, 'entry', 'desk', { width: 125 }), null);
  assert.equal(findRoute(demoPlan, 'entry', 'desk', {}, new Set(['main-hall', 'side-hall'])), null);
  assert.equal(findRoute(demoPlan, 'entry', 'exit', { stepFree: true }), null);
});

test('can require a lift between floors without excluding ordinary corridors on the same floor', () => {
  const nodes = [
    { id: 'start', floor: 'one' }, { id: 'hall', floor: 'one' }, { id: 'finish', floor: 'two' }
  ];
  const edges = [
    { id: 'hallway', from: 'start', to: 'hall', kind: 'corridor', length: 12, width: 120 },
    { id: 'steps', from: 'hall', to: 'finish', kind: 'stairs', length: 10, width: 130 },
    { id: 'lift', from: 'hall', to: 'finish', kind: 'elevator', length: 14, width: 120 }
  ];
  const plan = { nodes, edges };
  assert.equal(findRoute(plan, 'start', 'finish').distance, 22);
  assert.equal(findRoute(plan, 'start', 'finish', { elevator: true }).distance, 26);
  assert.equal(findRoute(plan, 'start', 'finish', { elevator: true }, new Set(['lift'])), null);
});
