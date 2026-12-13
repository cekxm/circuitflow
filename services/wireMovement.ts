import { CircuitComponent, ComponentDefinition, Wire, XY } from '../types';
import { calculatePortPosition, getPortDirection } from './circuitUtils';
import { createSchematicRouteRequest, schematicRouter } from './routing';

interface WireMovementOptions {
  wires: Wire[];
  previousComponents: CircuitComponent[];
  nextComponents: CircuitComponent[];
  definitions: ComponentDefinition[];
  gridSize: number;
}

const positionsEqual = (a: CircuitComponent, b: CircuitComponent) => a.x === b.x && a.y === b.y;

const buildOrthogonalFallback = (
  start: XY,
  end: XY,
  startDirection: XY,
  endDirection: XY,
  gridSize: number
): XY[] => {
  const startDistance = Math.abs(startDirection.x) + Math.abs(startDirection.y) > 0 ? gridSize : 0;
  const endDistance = Math.abs(endDirection.x) + Math.abs(endDirection.y) > 0 ? gridSize : 0;
  const startStub = {
    x: start.x + startDirection.x * startDistance,
    y: start.y + startDirection.y * startDistance
  };
  const endStub = {
    x: end.x + endDirection.x * endDistance,
    y: end.y + endDirection.y * endDistance
  };

  if (startStub.x === endStub.x || startStub.y === endStub.y) {
    return [startStub, endStub];
  }

  return [
    startStub,
    { x: endStub.x, y: startStub.y },
    endStub
  ];
};

export const updateWiresForComponentMovement = ({
  wires,
  previousComponents,
  nextComponents,
  definitions,
  gridSize
}: WireMovementOptions): Wire[] => {
  const previousById = new Map(previousComponents.map(component => [component.id, component]));
  const nextById = new Map(nextComponents.map(component => [component.id, component]));

  return wires.map(wire => {
    const previousSource = previousById.get(wire.sourceComponentId);
    const previousDest = previousById.get(wire.destComponentId);
    const nextSource = nextById.get(wire.sourceComponentId);
    const nextDest = nextById.get(wire.destComponentId);
    if (!previousSource || !previousDest || !nextSource || !nextDest) return wire;

    const sourceMoved = !positionsEqual(previousSource, nextSource);
    const destMoved = !positionsEqual(previousDest, nextDest);
    if (!sourceMoved && !destMoved) return wire;

    const sourceDelta = { x: nextSource.x - previousSource.x, y: nextSource.y - previousSource.y };
    const destDelta = { x: nextDest.x - previousDest.x, y: nextDest.y - previousDest.y };

    if (sourceMoved && destMoved && sourceDelta.x === destDelta.x && sourceDelta.y === destDelta.y) {
      return {
        ...wire,
        points: (wire.points || []).map(point => ({
          x: point.x + sourceDelta.x,
          y: point.y + sourceDelta.y
        }))
      };
    }

    const start = calculatePortPosition(nextSource, wire.sourcePortId, definitions);
    const end = calculatePortPosition(nextDest, wire.destPortId, definitions);
    if (!start || !end) return wire;

    const routed = schematicRouter.route(createSchematicRouteRequest({
      components: nextComponents,
      definitions,
      startComponentId: nextSource.id,
      startPortId: wire.sourcePortId,
      destComponentId: nextDest.id,
      destPortId: wire.destPortId,
      existingWires: [],
      gridSize
    })).path;

    return {
      ...wire,
      points: routed.length > 0
        ? routed
        : buildOrthogonalFallback(
            start,
            end,
            getPortDirection(nextSource, wire.sourcePortId, definitions),
            getPortDirection(nextDest, wire.destPortId, definitions),
            gridSize
          )
    };
  });
};
