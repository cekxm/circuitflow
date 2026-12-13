import { CircuitComponent, ComponentDefinition, Wire } from '../../types';
import { GRID_SIZE } from '../../constants';
import { buildRoutingObstacles } from '../auto-wiring';
import { calculatePortPosition, getPortDirection } from '../circuitUtils';
import { buildPortNetMap } from '../portNetworks';
import { SchematicObstacle, SchematicRouteRequest, SchematicWire } from './types';

export interface BuildSchematicRouteRequestInput {
  components: CircuitComponent[];
  definitions: ComponentDefinition[];
  startComponentId: string;
  startPortId: string;
  destComponentId: string;
  destPortId: string;
  existingWires: Wire[];
  gridSize?: number;
  extraObstacles?: SchematicObstacle[];
}

export const createSchematicRouteRequest = ({
  components,
  definitions,
  startComponentId,
  startPortId,
  destComponentId,
  destPortId,
  existingWires,
  gridSize = GRID_SIZE,
  extraObstacles = []
}: BuildSchematicRouteRequestInput): SchematicRouteRequest => {
  const componentById = new Map(components.map(component => [component.id, component]));
  const source = componentById.get(startComponentId);
  const dest = componentById.get(destComponentId);
  if (!source || !dest) {
    throw new Error('Cannot create a route request for missing components.');
  }

  const startPosition = calculatePortPosition(source, startPortId, definitions);
  const endPosition = calculatePortPosition(dest, destPortId, definitions);
  if (!startPosition || !endPosition) {
    throw new Error('Cannot create a route request for missing component ports.');
  }

  const portNets = buildPortNetMap(components, existingWires);
  const resolvedWires: SchematicWire[] = existingWires.flatMap(wire => {
    const wireSource = componentById.get(wire.sourceComponentId);
    const wireDest = componentById.get(wire.destComponentId);
    if (!wireSource || !wireDest) return [];

    const wireStart = calculatePortPosition(wireSource, wire.sourcePortId, definitions);
    const wireEnd = calculatePortPosition(wireDest, wire.destPortId, definitions);
    if (!wireStart || !wireEnd) return [];

    return [{
      id: wire.id,
      points: [wireStart, ...(wire.points || []), wireEnd],
      netKey: portNets.get(wire.sourceComponentId, wire.sourcePortId)
    }];
  });

  const obstacles = [...buildRoutingObstacles(components, definitions, gridSize).map(obstacle => ({
    componentId: obstacle.id,
    type: obstacle.type,
    x: obstacle.x,
    y: obstacle.y,
    width: obstacle.width,
    height: obstacle.height
  })), ...extraObstacles];

  return {
    start: {
      componentId: source.id,
      portId: startPortId,
      position: startPosition,
      direction: getPortDirection(source, startPortId, definitions),
      netKey: portNets.get(source.id, startPortId)
    },
    end: {
      componentId: dest.id,
      portId: destPortId,
      position: endPosition,
      direction: getPortDirection(dest, destPortId, definitions),
      netKey: portNets.get(dest.id, destPortId)
    },
    obstacles,
    existingWires: resolvedWires,
    currentNetwork: {
      sourceKey: portNets.get(source.id, startPortId),
      targetKey: portNets.get(dest.id, destPortId)
    },
    gridSize
  };
};
