export const features = ['stepFree', 'ramp', 'handrails', 'tactile', 'elevator', 'restroom'];
export const needs = features.filter(feature => feature !== 'restroom');
export const kinds = ['corridor', 'ramp', 'stairs', 'elevator'];
export const emptyNeeds = Object.freeze({ width: 0 });
export const validRampSlope = value => Number.isFinite(value) && value >= 0 && value <= 100;
export const hasNeeds = (profile = emptyNeeds) => !!profile.width || validRampSlope(profile.maxRampSlope) || needs.some(key => profile[key]);

export function nodeName(node, lang) {
  return typeof node?.name === 'object' ? node.name[lang] || node.name.ru : node?.name;
}

export function blockedByElevators(plan, blocked) {
  if (!blocked.size) return blocked;
  const elevators = new Set(plan.edges.filter(edge => edge.elevatorId && blocked.has(edge.id)).map(edge => edge.elevatorId));
  if (!elevators.size) return blocked;
  return new Set([...blocked, ...plan.edges.filter(edge => elevators.has(edge.elevatorId)).map(edge => edge.id)]);
}

export function routeLegs(route) {
  const legs = [];
  for (const [i, edge] of (route?.segments || []).entries()) {
    const last = legs.at(-1);
    const to = route.points[i + 1];
    if (edge.elevatorId && last?.edge.elevatorId === edge.elevatorId) {
      last.to = to;
      last.length += edge.length;
    } else legs.push({ from: route.points[i], to, edge, length: edge.length });
  }
  return legs;
}

function usable(edge, from, to, profile, blocked) {
  const limit = profile.maxRampSlope;
  const checkRamp = validRampSlope(limit);
  return !blocked.has(edge.id)
    && (!profile.width || edge.width >= profile.width)
    && (!(profile.stepFree || profile.ramp || checkRamp) || edge.kind !== 'stairs')
    && (!checkRamp || edge.kind !== 'ramp' || validRampSlope(edge.slope) && edge.slope <= limit)
    && (!profile.elevator || from.floor === to.floor || edge.kind === 'elevator')
    && (!profile.handrails || edge.handrails)
    && (!profile.tactile || edge.tactile);
}

export function findRoute(plan, start, finish, profile = emptyNeeds, blocked = new Set()) {
  const nodes = new Map(plan.nodes.map(node => [node.id, node]));
  if (!nodes.has(start) || !nodes.has(finish) || start === finish) return null;
  const unavailable = blockedByElevators(plan, blocked);
  const adjacent = new Map(plan.nodes.map(node => [node.id, []]));
  for (const edge of plan.edges) {
    const from = nodes.get(edge.from);
    const to = nodes.get(edge.to);
    if (!from || !to || !usable(edge, from, to, profile, unavailable)) continue;
    adjacent.get(from.id).push([to.id, edge]);
    adjacent.get(to.id).push([from.id, edge]);
  }

  const remaining = new Set(nodes.keys());
  const distance = new Map([[start, 0]]);
  const previous = new Map();
  while (remaining.size) {
    let current;
    for (const id of remaining) {
      if (distance.has(id) && (current === undefined || distance.get(id) < distance.get(current))) current = id;
    }
    if (current === undefined) return null;
    if (current === finish) break;
    remaining.delete(current);
    for (const [next, edge] of adjacent.get(current)) {
      const cost = distance.get(current) + edge.length;
      if (remaining.has(next) && cost < (distance.get(next) ?? Infinity)) {
        distance.set(next, cost);
        previous.set(next, { current, edge });
      }
    }
  }
  const points = [nodes.get(finish)];
  const segments = [];
  for (let current = finish; current !== start;) {
    const step = previous.get(current);
    segments.unshift(step.edge);
    points.unshift(nodes.get(step.current));
    current = step.current;
  }
  return { points, segments, distance: distance.get(finish) };
}

export function explainNoRoute(plan, from, to, profile = emptyNeeds, blocked = new Set()) {
  if (!findRoute(plan, from, to)) return 'routeNotConnected';
  if (blocked.size && findRoute(plan, from, to, profile)) return 'routeBlocked';
  if (blocked.size && !findRoute(plan, from, to, emptyNeeds, blocked)) return 'routeBlocked';
  if (profile.width && findRoute(plan, from, to, { ...profile, width: 0 }, blocked)) return 'routeTooNarrow';
  if (validRampSlope(profile.maxRampSlope) && findRoute(plan, from, to, { ...profile, stepFree: true, maxRampSlope: null }, blocked)) return 'routeSlopeLimit';
  return 'routeConditions';
}
