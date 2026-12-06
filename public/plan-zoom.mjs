const viewSelector = '[data-plan-view]';
const minZoom = 100;
const maxZoom = 300;

const clampZoom = value => Math.round(Math.max(minZoom, Math.min(maxZoom, value)) * 100) / 100;
const zoomOf = (viewport, views) => views.get(viewport.dataset.planView)?.zoom || minZoom;

function planPoint(viewport, { x, y }) {
  const rect = viewport.firstElementChild.getBoundingClientRect();
  return { x: (x - rect.left) / rect.width, y: (y - rect.top) / rect.height };
}

function setZoom(viewport, views, zoom, anchor, position) {
  viewport.style.setProperty('--plan-zoom', zoom + '%');
  if (anchor) {
    const rect = viewport.firstElementChild.getBoundingClientRect();
    viewport.scrollLeft += rect.left + rect.width * anchor.x - position.x;
    viewport.scrollTop += rect.top + rect.height * anchor.y - position.y;
  } else viewport.scrollTo(0, 0);

  const key = viewport.dataset.planView;
  views.delete(key);
  views.set(key, { zoom, left: viewport.scrollLeft, top: viewport.scrollTop });
  if (views.size > 60) views.delete(views.keys().next().value);

  const viewer = viewport.closest('.plan-view');
  const label = viewer.querySelector('#plan-zoom-value');
  const value = Math.round(zoom) + '%';
  if (label.textContent !== value) label.textContent = value;
  viewer.querySelector('[data-value="-50"]').disabled = zoom === minZoom;
  viewer.querySelector('[data-value="50"]').disabled = zoom === maxZoom;
}

export function zoomPlanButton(button, views) {
  const viewer = button.closest('.plan-view');
  const viewport = viewer.querySelector(viewSelector);
  if (button.dataset.value === 'reset') {
    setZoom(viewport, views, minZoom);
    return;
  }
  const box = viewport.getBoundingClientRect();
  const center = { x: box.left + viewport.clientLeft + viewport.clientWidth / 2,
    y: box.top + viewport.clientTop + viewport.clientHeight / 2 };
  const zoom = clampZoom(zoomOf(viewport, views) + Number(button.dataset.value));
  setZoom(viewport, views, zoom, planPoint(viewport, center), center);
  if (button.disabled) viewer.querySelector('[data-value="reset"]').focus({ preventScroll: true });
}

const midpoint = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
const distance = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
const insideTouches = (event, viewport) => Array.from(event.touches).filter(touch => viewport.contains(touch.target));

export function bindPlanGestures(viewport, views, cancelDrag) {
  let pinch;
  let lastPinch;

  viewport.addEventListener('wheel', event => {
    if (!event.cancelable || event.ctrlKey || event.metaKey || event.shiftKey || event.buttons) return;
    const mode = event.deltaMode;
    if (!event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const unit = mode === 1 ? 16 : mode === 2 ? viewport.clientHeight : 1;
    const current = zoomOf(viewport, views);
    const zoom = clampZoom(current * Math.exp(-event.deltaY * unit * .0018));
    if (zoom === current) return;
    event.preventDefault();
    const position = { x: event.clientX, y: event.clientY };
    setZoom(viewport, views, zoom, planPoint(viewport, position), position);
  }, { passive: false });

  viewport.addEventListener('touchstart', event => {
    const touches = insideTouches(event, viewport);
    if (!pinch && touches.length === 1) lastPinch = null;
    if (pinch || touches.length < 2 || !event.cancelable) return;
    const [a, b] = touches;
    event.preventDefault();
    cancelDrag(viewport);
    pinch = { first: a.identifier, second: b.identifier, startZoom: zoomOf(viewport, views),
      startDistance: Math.max(1, distance(a, b)), anchor: planPoint(viewport, midpoint(a, b)) };
  }, { passive: false });

  viewport.addEventListener('touchmove', event => {
    if (!pinch) return;
    if (event.cancelable) event.preventDefault();
    const { first, second, startDistance, startZoom, anchor } = pinch;
    const touches = Array.from(event.touches);
    const a = touches.find(touch => touch.identifier === first);
    const b = touches.find(touch => touch.identifier === second);
    if (a && b) setZoom(viewport, views, clampZoom(startZoom * distance(a, b) / startDistance), anchor, midpoint(a, b));
  }, { passive: false });

  function finishPinch(event) {
    if (!pinch) return;
    if (event.cancelable) event.preventDefault();
    if (insideTouches(event, viewport).length) return;
    lastPinch = performance.now();
    pinch = null;
  }

  viewport.addEventListener('touchend', finishPinch, { passive: false });
  viewport.addEventListener('touchcancel', finishPinch, { passive: false });
  viewport.addEventListener('click', event => {
    if (event.detail === 0 || event.pointerType && event.pointerType !== 'touch') return;
    if (!pinch && (lastPinch == null || performance.now() - lastPinch >= 350)) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}
