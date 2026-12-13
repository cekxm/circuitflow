import { XY } from '../types';

export const projectOrthogonalPoint = (from: XY, to: XY): XY => {
  if (from.x === to.x) return { x: from.x, y: to.y };
  if (from.y === to.y) return { x: to.x, y: from.y };
  return { x: to.x, y: from.y };
};
