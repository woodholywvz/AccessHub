import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoPlan } from '../public/demo.mjs';
import { explainNoRoute, findRoute } from '../public/routing.mjs';
import { routeFor } from '../public/place.mjs';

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

test('replans from the confirmed point and ignores unverified obstacles', () => {
  const place = {
    plan: demoPlan,
    reports: [
      { status: 'active', edgeId: 'main-hall' },
      { status: 'pending', edgeId: 'side-hall' },
      { status: 'resolved', edgeId: 'turn-desk' }
    ]
  };
  const { route } = routeFor(place, { from: 'entry', to: 'desk', guide: { at: 'hall' } }, { width: 120 });
  assert.equal(route.distance, 41);
  assert.deepEqual(route.points.map(node => node.id), ['hall', 'side', 'turn', 'desk']);
});

test('explains a missing route without relaxing the selected requirements', () => {
  const blocked = new Set(['main-hall', 'side-hall']);
  assert.equal(explainNoRoute(demoPlan, 'entry', 'desk', { width: 110 }, blocked), 'routeBlocked');
  assert.equal(explainNoRoute(demoPlan, 'entry', 'desk', { width: 125 }), 'routeTooNarrow');
  assert.equal(explainNoRoute(demoPlan, 'entry', 'exit', { stepFree: true }), 'routeConditions');
  assert.equal(explainNoRoute(demoPlan, 'entry', 'desk', { width: 125 }, blocked), 'routeBlocked');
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
