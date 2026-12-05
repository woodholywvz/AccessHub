export const maxPlanVertices = 32;

export function roomContour(room) {
  if (Array.isArray(room.contour)) return room.contour;
  const { x, y, width, height } = room;
  return [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
}

export function contourBounds(points) {
  const xs = points.map(point => point.x);
  const ys = points.map(point => point.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

function turn(a, b, c) {
  const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  return Math.abs(cross) < 1e-8 ? 0 : Math.sign(cross);
}

function onSegment(a, b, p) {
  return p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) &&
    p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
}

function intersects(a, b, c, d) {
  const [abC, abD, cdA, cdB] = [turn(a, b, c), turn(a, b, d), turn(c, d, a), turn(c, d, b)];
  return abC * abD < 0 && cdA * cdB < 0 || abC === 0 && onSegment(a, b, c) || abD === 0 && onSegment(a, b, d) ||
    cdA === 0 && onSegment(c, d, a) || cdB === 0 && onSegment(c, d, b);
}

export function validRoomContour(points) {
  if (points.length < 3 || new Set(points.map(({ x, y }) => x + ',' + y)).size !== points.length) return false;
  const area = points.reduce((sum, point, i) => {
    const next = points[(i + 1) % points.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0);
  if (Math.abs(area) < 1e-8) return false;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      if (intersects(points[i], points[i + 1], points[j], points[(j + 1) % points.length])) return false;
    }
  }
  return true;
}

export const svgPlanPoints = points => points.map(point => (point.x * 10) + ',' + (point.y * 6)).join(' ');

export function pathMidpoint(points, ratio) {
  const lengths = points.slice(1).map((point, i) => Math.hypot((point.x - points[i].x) * ratio, point.y - points[i].y));
  let remaining = lengths.reduce((sum, length) => sum + length, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i];
    if (length > 0 && remaining <= length) {
      const [a, b] = [points[i], points[i + 1]];
      const t = remaining / length;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    remaining -= length;
  }
  return points[0];
}
