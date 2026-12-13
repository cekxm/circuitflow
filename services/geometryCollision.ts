import { XY } from '../types';

export interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const orientation = (a: XY, b: XY, c: XY): number =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

const onSegment = (a: XY, b: XY, c: XY): boolean =>
  b.x <= Math.max(a.x, c.x) && b.x >= Math.min(a.x, c.x)
  && b.y <= Math.max(a.y, c.y) && b.y >= Math.min(a.y, c.y);

export const segmentsIntersect = (a: XY, b: XY, c: XY, d: XY): boolean => {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);
  if ((o1 > 0) !== (o2 > 0) && (o3 > 0) !== (o4 > 0)) return true;
  if (o1 === 0 && onSegment(a, c, b)) return true;
  if (o2 === 0 && onSegment(a, d, b)) return true;
  if (o3 === 0 && onSegment(c, a, d)) return true;
  if (o4 === 0 && onSegment(c, b, d)) return true;
  return false;
};

export const segmentIntersectsRect = (a: XY, b: XY, rect: Rect): boolean => {
  if (
    (a.x >= rect.left && a.x <= rect.right && a.y >= rect.top && a.y <= rect.bottom)
    || (b.x >= rect.left && b.x <= rect.right && b.y >= rect.top && b.y <= rect.bottom)
  ) return true;

  const topLeft = { x: rect.left, y: rect.top };
  const topRight = { x: rect.right, y: rect.top };
  const bottomLeft = { x: rect.left, y: rect.bottom };
  const bottomRight = { x: rect.right, y: rect.bottom };
  return segmentsIntersect(a, b, topLeft, topRight)
    || segmentsIntersect(a, b, topRight, bottomRight)
    || segmentsIntersect(a, b, bottomRight, bottomLeft)
    || segmentsIntersect(a, b, bottomLeft, topLeft);
};
