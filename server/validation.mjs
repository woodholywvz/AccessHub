import { features, needs, kinds, validRampSlope } from '../public/routing.mjs';
import { maxPlanVertices, validRoomContour } from '../public/plan-geometry.mjs';

export function fail(code, status = 400) {
  throw Object.assign(new Error(code), { code, status });
}

export function plain(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function validEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 250 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('invalidEmail');
  return email;
}

export function preferences(value) {
  const width = Number(value?.width || 0);
  if (!Number.isInteger(width) || (width !== 0 && (width < 40 || width > 300))) fail('badWidth');
  const maxRampSlope = value?.maxRampSlope ?? null;
  if (maxRampSlope !== null && !validRampSlope(maxRampSlope)) fail('badRampSlope');
  return Object.fromEntries([['width', width], ['maxRampSlope', maxRampSlope], ...needs.map(key => [key, value?.[key] === true])]);
}

export function image(value, required = false) {
  if (!value && !required) return '';
  imageBytes(value);
  return value;
}

export function imageBytes(value) {
  if (typeof value !== 'string' || value.length > 2_800_000) fail('badImage');
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) fail('badImage');
  let bytes;
  try {
    const raw = atob(match[2]);
    bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  }
  catch { fail('badImage'); }
  const type = match[1];
  const matches = (signature, offset = 0) => signature.every((byte, index) => bytes[index + offset] === byte);
  const signature = type === 'png' ? matches([137, 80, 78, 71, 13, 10, 26, 10])
    : type === 'jpeg' ? matches([255, 216, 255])
    : matches([82, 73, 70, 70]) && matches([87, 69, 66, 80], 8);
  if (!signature || bytes.length < 24) fail('badImage');
  return { bytes, type: 'image/' + type };
}

function identifier(value) {
  if (typeof value !== 'string' || !/^[\w-]{1,64}$/.test(value)) fail('badPlan');
  return value;
}

function unique(items) {
  const ids = new Set(items.map(item => item.id));
  if (ids.size !== items.length) fail('badPlan');
  return ids;
}

function planPositions(value, minimum = 0) {
  if (!Array.isArray(value) || value.length < minimum || value.length > maxPlanVertices) fail('badPlan');
  return value.map(point => {
    const { x, y } = point || {};
    if (![x, y].every(coordinate => Number.isFinite(coordinate) && coordinate >= 0 && coordinate <= 100)) fail('badPlan');
    return { x, y };
  });
}

function roomGeometry(room) {
  if (room.contour !== undefined) {
    const contour = planPositions(room.contour, 3);
    if (!validRoomContour(contour)) fail('badPlan');
    return { contour };
  }
  const x = Number(room.x), y = Number(room.y), width = Number(room.width), height = Number(room.height);
  if (![x, y, width, height].every(Number.isInteger) || x < 0 || y < 0 || width < 2 || height < 2 ||
    x + width > 100 || y + height > 100) fail('badPlan');
  return { x, y, width, height };
}

export function publication(value) {
  const plan = value?.plan;
  if (!Array.isArray(plan?.floors) || !Array.isArray(plan?.nodes) || !Array.isArray(plan?.edges)
    || !plan.floors.length || plan.floors.length > 5 || plan.nodes.length > 150 || plan.edges.length > 300) fail('badPlan');
  const floors = plan.floors.map(floor => ({
    id: identifier(floor.id), label: plain(floor.label, 70), image: image(floor.image),
    ratio: Number.isFinite(floor.ratio) && floor.ratio >= .15 && floor.ratio <= 10 ? floor.ratio : 1.667
  }));
  if (floors.some(floor => !floor.label)) fail('badPlan');
  const floorIds = unique(floors);
  const roomData = plan.rooms ?? [];
  if (!Array.isArray(roomData) || roomData.length > 150) fail('badPlan');
  const rooms = roomData.map(room => ({
    id: identifier(room?.id), floor: identifier(room.floor), name: plain(room.name, 70),
    ...roomGeometry(room)
  }));
  unique(rooms);
  if (rooms.some(room => !room.name || !floorIds.has(room.floor))) fail('badPlan');
  const nodes = plan.nodes.map(node => ({
    id: identifier(node?.id), name: plain(node.name, 100), floor: identifier(node.floor), x: Number(node.x), y: Number(node.y),
    photo: image(node.photo)
  }));
  if (nodes.some(node => !node.name || !floorIds.has(node.floor)
    || [node.x, node.y].some(point => !Number.isFinite(point) || point < 0 || point > 100))) fail('badPlan');
  const nodeIds = unique(nodes);
  const nodeFloors = new Map(nodes.map(node => [node.id, node.floor]));
  const edges = plan.edges.map(edge => ({
    id: identifier(edge?.id), from: identifier(edge.from), to: identifier(edge.to),
    width: Number(edge.width), length: Number(edge.length), kind: edge.kind,
    handrails: edge.handrails === true, tactile: edge.tactile === true, photo: image(edge.photo),
    ...(edge.slope == null ? {} : { slope: edge.slope }),
    ...(edge.elevatorId === undefined ? {} : { elevatorId: identifier(edge.elevatorId), elevatorName: plain(edge.elevatorName, 70) }),
    ...(edge.waypoints === undefined ? {} : { waypoints: planPositions(edge.waypoints) })
  }));
  unique(edges);
  if (edges.some(edge => edge.from === edge.to || !nodeIds.has(edge.from) || !nodeIds.has(edge.to)
    || edge.slope !== undefined && (edge.kind !== 'ramp' || !validRampSlope(edge.slope))
    || edge.waypoints?.length && nodeFloors.get(edge.from) !== nodeFloors.get(edge.to)
    || !Number.isInteger(edge.width) || edge.width < 20 || edge.width > 1000
    || !Number.isFinite(edge.length) || edge.length < 1 || edge.length > 2000 || !kinds.includes(edge.kind))) fail('badPlan');
  const elevators = new Map();
  for (const edge of edges.filter(item => item.elevatorId)) {
    if (edge.kind !== 'elevator' || !edge.elevatorName || nodeFloors.get(edge.from) === nodeFloors.get(edge.to)) fail('badPlan');
    if (!elevators.has(edge.elevatorId)) elevators.set(edge.elevatorId, { edge, stops: new Map() });
    const lift = elevators.get(edge.elevatorId);
    if (['elevatorName', 'width', 'length', 'handrails', 'tactile'].some(key => lift.edge[key] !== edge[key])) fail('badPlan');
    for (const id of [edge.from, edge.to]) {
      const floor = nodeFloors.get(id);
      if (lift.stops.has(floor) && lift.stops.get(floor) !== id) fail('badPlan');
      lift.stops.set(floor, id);
    }
  }

  return {
    description: plain(value.description, 2000), features: Array.isArray(value.features) ? features.filter(key => value.features.includes(key)) : [],
    plan: { floors, nodes, edges, rooms }
  };
}
