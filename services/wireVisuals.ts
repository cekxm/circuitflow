import { CircuitComponent, ComponentDefinition, Wire, XY } from '../types';
import { calculatePortPosition } from './circuitUtils';
import { buildPortNetMap, portKey } from './portNetworks';

export interface WireJunction {
  x: number;
  y: number;
  wireIds: string[];
}

export interface WireVisibleSegment {
  from: XY;
  to: XY;
  transition?: boolean;
}

export interface WireVisualAnalysis {
  junctions: WireJunction[];
  visibleSegmentsByWireId: Map<string, WireVisibleSegment[]>;
}

interface ResolvedWire {
  wire: Wire;
  points: XY[];
  netRoot: string;
}

interface Intersection {
  point: XY;
}

const EPSILON = 0.01;
const DIFFERENT_NET_OFFSET = 16;

const pointKey = (point: XY) => `${Math.round(point.x * 10) / 10},${Math.round(point.y * 10) / 10}`;

const pointsEqual = (a: XY, b: XY) =>
  Math.abs(a.x - b.x) <= EPSILON && Math.abs(a.y - b.y) <= EPSILON;

const isEndpoint = (point: XY, points: XY[]) =>
  pointsEqual(point, points[0]) || pointsEqual(point, points[points.length - 1]);

const segmentIntersection = (a1: XY, a2: XY, b1: XY, b2: XY): Intersection | null => {
  const ax = a2.x - a1.x;
  const ay = a2.y - a1.y;
  const bx = b2.x - b1.x;
  const by = b2.y - b1.y;
  const denominator = ax * by - ay * bx;

  // Collinear overlaps are handled by routing and do not need junction markers.
  if (Math.abs(denominator) <= EPSILON) return null;

  const dx = b1.x - a1.x;
  const dy = b1.y - a1.y;
  const t = (dx * by - dy * bx) / denominator;
  const u = (dx * ay - dy * ax) / denominator;

  if (t < -EPSILON || t > 1 + EPSILON || u < -EPSILON || u > 1 + EPSILON) return null;

  return { point: { x: a1.x + t * ax, y: a1.y + t * ay } };
};

const resolveWires = (
  wires: Wire[],
  components: CircuitComponent[],
  definitions: ComponentDefinition[]
): ResolvedWire[] => {
  const componentById = new Map(components.map(component => [component.id, component]));
  const portNets = buildPortNetMap(components, wires);

  return wires.flatMap(wire => {
    const source = componentById.get(wire.sourceComponentId);
    const dest = componentById.get(wire.destComponentId);
    if (!source || !dest) return [];

    const start = calculatePortPosition(source, wire.sourcePortId, definitions);
    const end = calculatePortPosition(dest, wire.destPortId, definitions);
    if (!start || !end) return [];

    return [{
      wire,
      points: [start, ...(wire.points || []), end],
      netRoot: portNets.get(wire.sourceComponentId, wire.sourcePortId)
    }];
  });
};

interface CollinearSegment {
  wireId: string;
  order: number;
  netRoot: string;
  axis: 'horizontal' | 'vertical';
  coordinate: number;
  start: number;
  end: number;
}

interface VisibleInterval {
  axis: 'horizontal' | 'vertical';
  coordinate: number;
  start: number;
  end: number;
  offset: number;
}

const buildVisibleSegments = (resolved: ResolvedWire[]): Map<string, WireVisibleSegment[]> => {
  const groups = new Map<string, CollinearSegment[]>();
  const directSegments = new Map<string, WireVisibleSegment[]>();

  resolved.forEach((resolvedWire, order) => {
    for (let index = 0; index < resolvedWire.points.length - 1; index += 1) {
      const from = resolvedWire.points[index];
      const to = resolvedWire.points[index + 1];
      const horizontal = Math.abs(from.y - to.y) <= EPSILON;
      const vertical = Math.abs(from.x - to.x) <= EPSILON;
      if (!horizontal && !vertical) {
        const direct = directSegments.get(resolvedWire.wire.id) || [];
        direct.push({ from, to });
        directSegments.set(resolvedWire.wire.id, direct);
        continue;
      }

      const axis = horizontal ? 'horizontal' : 'vertical';
      const coordinate = horizontal ? from.y : from.x;
      const start = horizontal ? Math.min(from.x, to.x) : Math.min(from.y, to.y);
      const end = horizontal ? Math.max(from.x, to.x) : Math.max(from.y, to.y);
      const key = `${axis}:${Math.round(coordinate * 10) / 10}`;
      const group = groups.get(key) || [];
      group.push({
        wireId: resolvedWire.wire.id,
        order,
        netRoot: resolvedWire.netRoot,
        axis,
        coordinate,
        start,
        end
      });
      groups.set(key, group);
    }
  });

  const intervalsByWireId = new Map<string, VisibleInterval[]>();
  groups.forEach(group => {
    if (group.length < 2) {
      const segment = group[0];
      const intervals = intervalsByWireId.get(segment.wireId) || [];
      intervals.push({
        axis: segment.axis,
        coordinate: segment.coordinate,
        start: segment.start,
        end: segment.end,
        offset: 0
      });
      intervalsByWireId.set(segment.wireId, intervals);
      return;
    }

    const breakpoints = Array.from(new Set(group.flatMap(segment => [segment.start, segment.end])))
      .sort((a, b) => a - b);
    for (let index = 0; index < breakpoints.length - 1; index += 1) {
      const start = breakpoints[index];
      const end = breakpoints[index + 1];
      if (end - start <= EPSILON) continue;
      const midpoint = (start + end) / 2;
      const covering = group.filter(segment =>
        midpoint >= segment.start - EPSILON && midpoint <= segment.end + EPSILON
      );
      const byNet = new Map<string, CollinearSegment[]>();
      covering.forEach(segment => {
        const netSegments = byNet.get(segment.netRoot) || [];
        netSegments.push(segment);
        byNet.set(segment.netRoot, netSegments);
      });
      const nets = [...byNet.entries()].sort((a, b) =>
        Math.min(...a[1].map(segment => segment.order)) - Math.min(...b[1].map(segment => segment.order))
      );

      nets.forEach(([, netSegments], netIndex) => {
        const owner = [...netSegments].sort((a, b) => a.order - b.order)[0];
        if (!owner) return;
        const offset = netIndex * DIFFERENT_NET_OFFSET;
        const intervals = intervalsByWireId.get(owner.wireId) || [];
        intervals.push({
          axis: owner.axis,
          coordinate: owner.coordinate + offset,
          start,
          end,
          offset
        });
        intervalsByWireId.set(owner.wireId, intervals);
      });
    }
  });

  const visibleSegmentsByWireId = new Map<string, WireVisibleSegment[]>();
  resolved.forEach(resolvedWire => {
    const intervals = intervalsByWireId.get(resolvedWire.wire.id) || [];
    const grouped = new Map<string, VisibleInterval[]>();
    intervals.forEach(interval => {
      const key = `${interval.axis}:${Math.round(interval.coordinate * 10) / 10}`;
      const group = grouped.get(key) || [];
      group.push(interval);
      grouped.set(key, group);
    });

    const segments: WireVisibleSegment[] = [...(directSegments.get(resolvedWire.wire.id) || [])];
    grouped.forEach(group => {
      const sorted = [...group].sort((a, b) => a.start - b.start);
      sorted.forEach(interval => {
        const previous = segments[segments.length - 1];
        const isSameLine = previous && (
          (interval.axis === 'horizontal' &&
            Math.abs(previous.from.y - interval.coordinate) <= EPSILON &&
            Math.abs(previous.to.y - interval.coordinate) <= EPSILON) ||
          (interval.axis === 'vertical' &&
            Math.abs(previous.from.x - interval.coordinate) <= EPSILON &&
            Math.abs(previous.to.x - interval.coordinate) <= EPSILON)
        );
        if (previous && isSameLine) {
          const previousEnd = interval.axis === 'horizontal' ? previous.to.x : previous.to.y;
          if (interval.start <= previousEnd + EPSILON) {
            if (interval.axis === 'horizontal') previous.to = { x: Math.max(previousEnd, interval.end), y: previous.to.y };
            else previous.to = { x: previous.to.x, y: Math.max(previousEnd, interval.end) };
            return;
          }
        }
        segments.push({
          from: interval.axis === 'horizontal'
            ? { x: interval.start, y: interval.coordinate }
            : { x: interval.coordinate, y: interval.start },
          to: interval.axis === 'horizontal'
            ? { x: interval.end, y: interval.coordinate }
            : { x: interval.coordinate, y: interval.end }
        });
      });

      const shifted = sorted.find(interval => interval.offset !== 0);
      if (shifted) {
        const baseCoordinate = shifted.coordinate - shifted.offset;
        if (shifted.axis === 'horizontal') {
          segments.push(
            { from: { x: shifted.start, y: baseCoordinate }, to: { x: shifted.start, y: shifted.coordinate }, transition: true },
            { from: { x: shifted.end, y: shifted.coordinate }, to: { x: shifted.end, y: baseCoordinate }, transition: true }
          );
        } else {
          segments.push(
            { from: { x: baseCoordinate, y: shifted.start }, to: { x: shifted.coordinate, y: shifted.start }, transition: true },
            { from: { x: shifted.coordinate, y: shifted.end }, to: { x: baseCoordinate, y: shifted.end }, transition: true }
          );
        }
      }
    });
    visibleSegmentsByWireId.set(resolvedWire.wire.id, segments);
  });

  return visibleSegmentsByWireId;
};

export const analyzeWireVisuals = (
  wires: Wire[],
  components: CircuitComponent[],
  definitions: ComponentDefinition[]
): WireVisualAnalysis => {
  const resolved = resolveWires(wires, components, definitions);
  const junctions = new Map<string, WireJunction>();

  for (let firstIndex = 0; firstIndex < resolved.length; firstIndex += 1) {
    const first = resolved[firstIndex];
    for (let secondIndex = firstIndex + 1; secondIndex < resolved.length; secondIndex += 1) {
      const second = resolved[secondIndex];
      const sameNet = first.netRoot === second.netRoot;
      if (!sameNet) continue;

      for (let aIndex = 0; aIndex < first.points.length - 1; aIndex += 1) {
        for (let bIndex = 0; bIndex < second.points.length - 1; bIndex += 1) {
          const intersection = segmentIntersection(
            first.points[aIndex],
            first.points[aIndex + 1],
            second.points[bIndex],
            second.points[bIndex + 1]
          );
          if (!intersection) continue;
          if (isEndpoint(intersection.point, first.points) && isEndpoint(intersection.point, second.points)) {
            // Two wires meeting at the same component pin do not need a wire junction dot.
            continue;
          }

          const key = pointKey(intersection.point);
          const existing = junctions.get(key);
          const wireIds = new Set(existing?.wireIds || []);
          wireIds.add(first.wire.id);
          wireIds.add(second.wire.id);
          junctions.set(key, {
            x: intersection.point.x,
            y: intersection.point.y,
            wireIds: Array.from(wireIds)
          });
        }
      }
    }
  }

  return {
    junctions: Array.from(junctions.values()),
    visibleSegmentsByWireId: buildVisibleSegments(resolved)
  };
};
