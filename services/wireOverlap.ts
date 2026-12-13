import { CircuitComponent, ComponentDefinition, Wire, XY } from '../types';
import { calculatePortPosition } from './circuitUtils';
import { buildPortNetMap } from './portNetworks';

export interface WireOverlap {
  firstWireId: string;
  secondWireId: string;
  firstNetKey: string;
  secondNetKey: string;
  sameNet: boolean;
  axis: 'horizontal' | 'vertical';
  coordinate: number;
  start: number;
  end: number;
  length: number;
  from: XY;
  to: XY;
}

interface ResolvedWireSegment {
  wireId: string;
  netKey: string;
  axis: 'horizontal' | 'vertical';
  coordinate: number;
  start: number;
  end: number;
}

const EPSILON = 0.01;

const resolveSegments = (
  wires: Wire[],
  components: CircuitComponent[],
  definitions: ComponentDefinition[]
): ResolvedWireSegment[] => {
  const componentById = new Map(components.map(component => [component.id, component]));
  const nets = buildPortNetMap(components, wires);

  return wires.flatMap(wire => {
    const source = componentById.get(wire.sourceComponentId);
    const dest = componentById.get(wire.destComponentId);
    if (!source || !dest) return [];
    const start = calculatePortPosition(source, wire.sourcePortId, definitions);
    const end = calculatePortPosition(dest, wire.destPortId, definitions);
    if (!start || !end) return [];

    const points = [start, ...(wire.points || []), end];
    return points.slice(0, -1).flatMap((from, index): ResolvedWireSegment[] => {
      const to = points[index + 1];
      const horizontal = Math.abs(from.y - to.y) <= EPSILON;
      const vertical = Math.abs(from.x - to.x) <= EPSILON;
      if (!horizontal && !vertical) return [];
      return [{
        wireId: wire.id,
        netKey: nets.get(wire.sourceComponentId, wire.sourcePortId),
        axis: horizontal ? 'horizontal' : 'vertical',
        coordinate: horizontal ? from.y : from.x,
        start: horizontal ? Math.min(from.x, to.x) : Math.min(from.y, to.y),
        end: horizontal ? Math.max(from.x, to.x) : Math.max(from.y, to.y)
      }];
    });
  });
};

export const findWireOverlaps = (
  wires: Wire[],
  components: CircuitComponent[],
  definitions: ComponentDefinition[],
  options: { sameNet?: boolean } = {}
): WireOverlap[] => {
  const segments = resolveSegments(wires, components, definitions);
  const overlaps = new Map<string, WireOverlap>();

  for (let firstIndex = 0; firstIndex < segments.length; firstIndex += 1) {
    const first = segments[firstIndex];
    for (let secondIndex = firstIndex + 1; secondIndex < segments.length; secondIndex += 1) {
      const second = segments[secondIndex];
      if (first.wireId === second.wireId) continue;
      if (first.axis !== second.axis) continue;
      if (Math.abs(first.coordinate - second.coordinate) > EPSILON) continue;
      const sameNet = first.netKey === second.netKey;
      if (options.sameNet !== undefined && options.sameNet !== sameNet) continue;

      const start = Math.max(first.start, second.start);
      const end = Math.min(first.end, second.end);
      if (end - start <= EPSILON) continue;
      const coordinate = (first.coordinate + second.coordinate) / 2;
      const from = first.axis === 'horizontal' ? { x: start, y: coordinate } : { x: coordinate, y: start };
      const to = first.axis === 'horizontal' ? { x: end, y: coordinate } : { x: coordinate, y: end };
      const key = `${first.wireId}:${second.wireId}:${first.axis}:${coordinate}:${start}:${end}`;
      overlaps.set(key, {
        firstWireId: first.wireId,
        secondWireId: second.wireId,
        firstNetKey: first.netKey,
        secondNetKey: second.netKey,
        sameNet,
        axis: first.axis,
        coordinate,
        start,
        end,
        length: end - start,
        from,
        to
      });
    }
  }

  return Array.from(overlaps.values());
};
