import { features, needs, kinds } from '../public/routing.mjs';

export function fail(code, status = 400) {
  throw Object.assign(new Error(code), { code, status });
}

export function plain(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function preferences(value) {
  const width = Number(value?.width || 0);
  if (!Number.isInteger(width) || (width !== 0 && (width < 40 || width > 300))) fail('badWidth');
  return Object.fromEntries([['width', width], ...needs.map(key => [key, value?.[key] === true])]);
}

export function image(value, required = false) {
  if (!value && !required) return '';
  if (typeof value !== 'string' || value.length > 2_800_000) fail('badImage');
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) fail('badImage');
  const bytes = Buffer.from(match[2], 'base64');
  const type = match[1];
  const signature = type === 'png' ? bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    : type === 'jpeg' ? bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
    : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!signature || bytes.length < 24) fail('badImage');
  return value;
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
  const nodes = plan.nodes.map(node => ({
    id: identifier(node.id), name: plain(node.name, 100), floor: identifier(node.floor), x: Number(node.x), y: Number(node.y)
  }));
  if (nodes.some(node => !node.name || !floorIds.has(node.floor)
    || [node.x, node.y].some(point => !Number.isFinite(point) || point < 0 || point > 100))) fail('badPlan');
  const nodeIds = unique(nodes);
  const edges = plan.edges.map(edge => ({
    id: identifier(edge.id), from: identifier(edge.from), to: identifier(edge.to),
    width: Number(edge.width), length: Number(edge.length), kind: edge.kind,
    handrails: edge.handrails === true, tactile: edge.tactile === true
  }));
  unique(edges);
  if (edges.some(edge => edge.from === edge.to || !nodeIds.has(edge.from) || !nodeIds.has(edge.to)
    || !Number.isInteger(edge.width) || edge.width < 20 || edge.width > 1000
    || !Number.isFinite(edge.length) || edge.length < 1 || edge.length > 2000 || !kinds.includes(edge.kind))) fail('badPlan');

  return {
    description: plain(value.description, 2000), features: Array.isArray(value.features) ? features.filter(key => value.features.includes(key)) : [],
    plan: { floors, nodes, edges }
  };
}
