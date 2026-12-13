import { CircuitComponent, ComponentDefinition, Wire, XY } from '../types';
import { GRID_SIZE } from '../constants';
import { getComponentSymbolBounds } from './componentBounds';
import { calculatePortPosition } from './circuitUtils';
import { segmentIntersectsRect } from './geometryCollision';
import { createSchematicRouteRequest, schematicRouter } from './routing';
import { findWireOverlaps, WireOverlap } from './wireOverlap';

interface ResolveOverlapOptions {
  components: CircuitComponent[];
  definitions: ComponentDefinition[];
  wires: Wire[];
  gridSize?: number;
}

export interface WireOverlapResolution {
  wires: Wire[];
  resolved: WireOverlap[];
  unresolved: WireOverlap[];
}

const crossesOtherComponent = (
  wire: Wire,
  path: XY[],
  components: CircuitComponent[],
  definitions: ComponentDefinition[]
): boolean => {
  const source = components.find(component => component.id === wire.sourceComponentId);
  const dest = components.find(component => component.id === wire.destComponentId);
  if (!source || !dest) return true;
  const start = calculatePortPosition(source, wire.sourcePortId, definitions);
  const end = calculatePortPosition(dest, wire.destPortId, definitions);
  if (!start || !end) return true;
  const points = [start, ...path, end];

  return components.some(component => {
    if (component.id === wire.sourceComponentId || component.id === wire.destComponentId) return false;
    const bounds = getComponentSymbolBounds(component);
    const rect = {
      left: component.x - bounds.x,
      right: component.x + bounds.x,
      top: component.y - bounds.y,
      bottom: component.y + bounds.y
    };
    return points.some((point, index) =>
      index < points.length - 1 && segmentIntersectsRect(point, points[index + 1], rect)
    );
  });
};

const samePoint = (a: XY, b: XY) =>
  Math.abs(a.x - b.x) <= 0.01 && Math.abs(a.y - b.y) <= 0.01;

const dedupePoints = (points: XY[]): XY[] =>
  points.filter((point, index) => index === 0 || !samePoint(point, points[index - 1]));

const getFullWirePoints = (
  wire: Wire,
  components: CircuitComponent[],
  definitions: ComponentDefinition[]
): XY[] | null => {
  const source = components.find(component => component.id === wire.sourceComponentId);
  const dest = components.find(component => component.id === wire.destComponentId);
  if (!source || !dest) return null;
  const start = calculatePortPosition(source, wire.sourcePortId, definitions);
  const end = calculatePortPosition(dest, wire.destPortId, definitions);
  if (!start || !end) return null;
  return [start, ...(wire.points || []), end];
};

const buildLocalDetour = (
  wire: Wire,
  overlap: WireOverlap,
  offset: number,
  components: CircuitComponent[],
  definitions: ComponentDefinition[]
): XY[] | null => {
  const fullPoints = getFullWirePoints(wire, components, definitions);
  if (!fullPoints) return null;

  for (let index = 0; index < fullPoints.length - 1; index += 1) {
    const from = fullPoints[index];
    const to = fullPoints[index + 1];
    const horizontal = Math.abs(from.y - to.y) <= 0.01;
    const vertical = Math.abs(from.x - to.x) <= 0.01;
    if (overlap.axis === 'horizontal' && (!horizontal || Math.abs(from.y - overlap.coordinate) > 0.01)) continue;
    if (overlap.axis === 'vertical' && (!vertical || Math.abs(from.x - overlap.coordinate) > 0.01)) continue;

    const segmentStart = horizontal ? Math.min(from.x, to.x) : Math.min(from.y, to.y);
    const segmentEnd = horizontal ? Math.max(from.x, to.x) : Math.max(from.y, to.y);
    if (overlap.start < segmentStart - 0.01 || overlap.end > segmentEnd + 0.01) continue;

    const detourStart = overlap.axis === 'horizontal'
      ? { x: overlap.start, y: overlap.coordinate }
      : { x: overlap.coordinate, y: overlap.start };
    const detourEnd = overlap.axis === 'horizontal'
      ? { x: overlap.end, y: overlap.coordinate }
      : { x: overlap.coordinate, y: overlap.end };
    const shiftedStart = overlap.axis === 'horizontal'
      ? { x: detourStart.x, y: detourStart.y + offset }
      : { x: detourStart.x + offset, y: detourStart.y };
    const shiftedEnd = overlap.axis === 'horizontal'
      ? { x: detourEnd.x, y: detourEnd.y + offset }
      : { x: detourEnd.x + offset, y: detourEnd.y };

    const next: XY[] = [...fullPoints.slice(0, index + 1)];
    if (!samePoint(next[next.length - 1], detourStart)) next.push(detourStart);
    next.push(shiftedStart, shiftedEnd);
    const segmentEndPoint = fullPoints[index + 1];
    if (!samePoint(detourEnd, segmentEndPoint)) next.push(detourEnd);
    next.push(...fullPoints.slice(index + 1));
    return dedupePoints(next);
  }

  return null;
};

const overlapObstacle = (overlap: WireOverlap, gridSize: number) => {
  const minX = overlap.axis === 'horizontal' ? overlap.start : overlap.coordinate;
  const maxX = overlap.axis === 'horizontal' ? overlap.end : overlap.coordinate;
  const minY = overlap.axis === 'horizontal' ? overlap.coordinate : overlap.start;
  const maxY = overlap.axis === 'horizontal' ? overlap.coordinate : overlap.end;
  const x = Math.floor(minX / gridSize);
  const y = Math.floor(minY / gridSize);
  const endX = Math.ceil(maxX / gridSize);
  const endY = Math.ceil(maxY / gridSize);
  return {
    componentId: 'wire-overlap',
    type: 'wire-overlap',
    x,
    y,
    width: Math.max(1, endX - x + 1),
    height: Math.max(1, endY - y + 1)
  };
};

export const resolveDifferentNetWireOverlaps = ({
  components,
  definitions,
  wires,
  gridSize = GRID_SIZE
}: ResolveOverlapOptions): WireOverlapResolution => {
  let currentWires = wires;
  const resolved: WireOverlap[] = [];
  const maxAttempts = Math.max(4, wires.length * 2);

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const overlaps = findWireOverlaps(currentWires, components, definitions, { sameNet: false });
    if (overlaps.length === 0) return { wires: currentWires, resolved, unresolved: [] };

    const wireById = new Map(currentWires.map(wire => [wire.id, wire]));
    let accepted = false;

    for (const overlap of overlaps) {
      const beforeCount = overlaps.length;
      const candidates = [overlap.secondWireId, overlap.firstWireId]
        .map(id => wireById.get(id))
        .filter((wire): wire is Wire => Boolean(wire));

      for (const candidate of candidates) {
        const candidatePaths: XY[][] = [];
        for (const offset of [20, -20, 40, -40, 60, -60]) {
          const detour = buildLocalDetour(candidate, overlap, offset, components, definitions);
          if (detour) candidatePaths.push(detour);
        }

        try {
          const request = createSchematicRouteRequest({
            components,
            definitions,
            startComponentId: candidate.sourceComponentId,
            startPortId: candidate.sourcePortId,
            destComponentId: candidate.destComponentId,
            destPortId: candidate.destPortId,
            existingWires: currentWires.filter(wire => wire.id !== candidate.id),
            gridSize,
            extraObstacles: [overlapObstacle(overlap, gridSize)]
          });
          const result = schematicRouter.route(request);
          if (result.status === 'routed') candidatePaths.push(result.path);
        } catch {
          // Local detours can still resolve the overlap when A* cannot.
        }

        for (const candidatePath of candidatePaths) {
          if (crossesOtherComponent(candidate, candidatePath, components, definitions)) continue;
          const nextWires = currentWires.map(wire =>
            wire.id === candidate.id ? { ...wire, points: candidatePath } : wire
          );
          const afterCount = findWireOverlaps(nextWires, components, definitions, { sameNet: false }).length;
          if (afterCount >= beforeCount) continue;
          currentWires = nextWires;
          resolved.push(overlap);
          accepted = true;
          break;
        }
        if (accepted) break;
      }
      if (accepted) break;
    }

    if (!accepted) {
      return {
        wires: currentWires,
        resolved,
        unresolved: findWireOverlaps(currentWires, components, definitions, { sameNet: false })
      };
    }
  }

  return {
    wires: currentWires,
    resolved,
    unresolved: findWireOverlaps(currentWires, components, definitions, { sameNet: false })
  };
};
