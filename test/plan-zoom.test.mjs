import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bindPlanGestures } from '../public/plan-zoom.mjs';

function viewer() {
  const callbacks = new Map();
  const controls = new Map([['#plan-zoom-value', {}], ['[data-value="-50"]', {}], ['[data-value="50"]', {}]]);
  const views = new Map();
  let scale = 1;
  let cancelledDrags = 0;
  const viewport = {
    clientHeight: 180, scrollLeft: 0, scrollTop: 0, dataset: { planView: 'test/floor' },
    addEventListener: (type, callback) => callbacks.set(type, callback),
    closest: () => ({ querySelector: selector => controls.get(selector) }),
    contains: target => target === viewport,
    style: { setProperty: (_, value) => { scale = parseFloat(value) / 100; } },
    firstElementChild: { getBoundingClientRect: () => ({ left: 20 - viewport.scrollLeft, top: 40 - viewport.scrollTop,
      width: 300 * scale, height: 180 * scale }) }
  };
  bindPlanGestures(viewport, views, () => { cancelledDrags++; });
  function dispatch(type, fields = {}) {
    const event = { cancelable: true, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...fields };
    callbacks.get(type)(event);
    return event;
  }
  const touch = (identifier, clientX, clientY) => ({ identifier, clientX, clientY, target: viewport });
  return { viewport, dispatch, touch, zoom: () => views.get('test/floor')?.zoom, cancelledDrags: () => cancelledDrags };
}

test('wheel zoom keeps the cursor over the same plan point and releases scrolling at the zoom limits', () => {
  const { viewport, dispatch, zoom } = viewer();
  const mouse = { clientX: 245, clientY: 130, deltaMode: 0, deltaX: 0 };
  assert.equal(dispatch('wheel', { ...mouse, deltaY: 100 }).defaultPrevented, undefined);
  assert.equal(dispatch('wheel', { ...mouse, deltaY: -160 }).defaultPrevented, true);
  const rect = viewport.firstElementChild.getBoundingClientRect();
  assert.equal(rect.left + rect.width * .75, mouse.clientX);
  assert.equal(rect.top + rect.height * .5, mouse.clientY);
  dispatch('wheel', { ...mouse, deltaY: -1000 });
  assert.equal(zoom(), 300);
  assert.equal(dispatch('wheel', { ...mouse, deltaY: -100 }).defaultPrevented, undefined);
  assert.equal(dispatch('wheel', { ...mouse, deltaY: 100, ctrlKey: true }).defaultPrevented, undefined);
});

test('pinch follows the two-finger midpoint and blocks a stray tap without consuming the next touch', () => {
  const { viewport, dispatch, touch, zoom, cancelledDrags } = viewer();
  const first = touch(1, 110, 130);
  const second = touch(2, 210, 130);
  assert.equal(dispatch('touchstart', { touches: [first] }).defaultPrevented, undefined);
  assert.equal(dispatch('touchstart', { touches: [first, second] }).defaultPrevented, true);
  assert.equal(cancelledDrags(), 1);
  dispatch('touchmove', { touches: [touch(1, 80, 120), touch(2, 280, 120)] });
  assert.equal(zoom(), 200);
  const rect = viewport.firstElementChild.getBoundingClientRect();
  assert.equal(rect.left + rect.width * (140 / 300), 180);
  assert.equal(rect.top + rect.height * .5, 120);
  assert.equal(dispatch('touchend', { touches: [first] }).defaultPrevented, true);
  assert.equal(dispatch('touchend', { touches: [] }).defaultPrevented, true);
  assert.equal(dispatch('click', { detail: 1, pointerType: 'touch' }).defaultPrevented, true);
  assert.equal(dispatch('touchstart', { touches: [first] }).defaultPrevented, undefined);
  assert.equal(dispatch('click', { detail: 1, pointerType: 'touch' }).defaultPrevented, undefined);
});
