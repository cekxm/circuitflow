import { XY } from '../../types';
import { SchematicCrossing, SchematicRouteRequest } from './types';

const EPSILON = 0.01;

const pointsEqual = (a: XY, b: XY) =>
  Math.abs(a.x - b.x) <= EPSILON && Math.abs(a.y - b.y) <= EPSILON;

const pointKey = (point: XY) => `${Math.round(point.x * 10) / 10},${Math.round(point.y * 10) / 10}`;

const segmentCrossing = (a1: XY, a2: XY, b1: XY, b2: XY): { point: XY; kind: 'cross' | 'overlap' } | null => {
  const ax = a2.x - a1.x;
  const ay = a2.y - a1.y;
  const bx = b2.x - b1.x;
  const by = b2.y - b1.y;
  const denominator = ax * by - ay * bx;

  if (Math.abs(denominator) <= EPSILON) {
    const sameHorizontal = Math.abs(a1.y - a2.y) <= EPSILON && Math.abs(b1.y - b2.y) <= EPSILON && Math.abs(a1.y - b1.y) <= EPSILON;
    const sameVertical = Math.abs(a1.x - a2.x) <= EPSILON && Math.abs(b1.x - b2.x) <= EPSILON && Math.abs(a1.x - b1.x) <= EPSILON;
    if (!sameHorizontal && !sameVertical) return null;

    const aStart = sameHorizontal ? Math.min(a1.x, a2.x) : Math.min(a1.y, a2.y);
    const aEnd = sameHorizontal ? Math.max(a1.x, a2.x) : Math.max(a1.y, a2.y);
    const bStart = sameHorizontal ? Math.min(b1.x, b2.x) : Math.min(b1.y, b2.y);
    const bEnd = sameHorizontal ? Math.max(b1.x, b2.x) : Math.max(b1.y, b2.y);
    const overlapStart = Math.max(aStart, bStart);
    const overlapEnd = Math.min(aEnd, bEnd);
    if (overlapEnd < overlapStart - EPSILON) return null;

    const midpoint = (overlapStart + overlapEnd) / 2;
    return {
      point: sameHorizontal ? { x: midpoint, y: a1.y } : { x: a1.x, y: midpoint },
      kind: 'overlap'
    };
  }

  const dx = b1.x - a1.x;
  const dy = b1.y - a1.y;
  const t = (dx * by - dy * bx) / denominator;
  const u = (dx * ay - dy * ax) / denominator;
  if (t < -EPSILON || t > 1 + EPSILON || u < -EPSILON || u > 1 + EPSILON) return null;

  return {
    point: { x: a1.x + t * ax, y: a1.y + t * ay },
    kind: 'cross'
  };
};

export const analyzeRouteCrossings = (
  path: XY[],
  request: SchematicRouteRequest
): SchematicCrossing[] => {
  const crossings = new Map<string, SchematicCrossing>();
  const sourceKey = request.currentNetwork.sourceKey;
  const targetKey = request.currentNetwork.targetKey;

  for (let pathIndex = 0; pathIndex < path.length - 1; pathIndex += 1) {
    for (const wire of request.existingWires) {
      for (let wireIndex = 0; wireIndex < wire.points.length - 1; wireIndex += 1) {
        const intersection = segmentCrossing(
          path[pathIndex],
          path[pathIndex + 1],
          wire.points[wireIndex],
          wire.points[wireIndex + 1]
        );
        if (!intersection) continue;

        const connected = wire.netKey === sourceKey || wire.netKey === targetKey;
        const relation = connected
          ? 'same-net'
          : wire.netKey
            ? 'different-net'
            : 'unknown';
        const key = `${wire.id}:${intersection.kind}:${pointKey(intersection.point)}`;
        crossings.set(key, {
          wireId: wire.id,
          point: intersection.point,
          kind: intersection.kind,
          relation,
          connected
        });
      }
    }
  }

  return Array.from(crossings.values());
};

export const normalizeRoutePath = (path: XY[], start: XY, end: XY): XY[] => {
  const points = [start, ...path, end].filter(point =>
    Number.isFinite(point.x) && Number.isFinite(point.y)
  );
  return points.filter((point, index) => index === 0 || !pointsEqual(point, points[index - 1]));
};
