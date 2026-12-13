import { Wire } from '../../types';
import { routeWire } from '../auto-wiring';
import { analyzeRouteCrossings, normalizeRoutePath } from './crossings';
import {
  SchematicDiagnostic,
  SchematicRouteRequest,
  SchematicRouteResult,
  SchematicRouter
} from './types';

const DEFAULT_ROUTING_VERSION = '1.6.1';
const EPSILON = 0.01;

const isOrthogonal = (path: ReturnType<typeof normalizeRoutePath>): boolean =>
  path.every((point, index) => {
    if (index === 0) return true;
    const previous = path[index - 1];
    return Math.abs(point.x - previous.x) <= EPSILON || Math.abs(point.y - previous.y) <= EPSILON;
  });

const addDiagnostic = (
  diagnostics: SchematicDiagnostic[],
  diagnostic: SchematicDiagnostic
) => {
  if (diagnostics.some(existing => existing.code === diagnostic.code && existing.message === diagnostic.message)) return;
  diagnostics.push(diagnostic);
};

export class AStarSchematicRouter implements SchematicRouter {
  constructor(private readonly routingVersion: string = DEFAULT_ROUTING_VERSION) {}

  route(request: SchematicRouteRequest): SchematicRouteResult {
    const diagnostics: SchematicDiagnostic[] = [];
    const existingWires: Wire[] = request.existingWires.map(wire => ({
      id: wire.id,
      sourceComponentId: wire.netKey,
      sourcePortId: wire.netKey,
      destComponentId: wire.netKey,
      destPortId: wire.netKey,
      points: wire.points
    }));

    const obstacles = request.obstacles.map(obstacle => ({
      id: obstacle.componentId,
      type: obstacle.type,
      x: obstacle.x,
      y: obstacle.y,
      width: obstacle.width,
      height: obstacle.height
    }));
    const attemptRoute = (version: string, wires: Wire[]) => routeWire({
      start: request.start.position,
      end: request.end.position,
      startDirection: request.start.direction,
      endDirection: request.end.direction,
      startPortId: request.start.netKey,
      endPortId: request.end.netKey,
      existingWires: wires,
      obstacles,
      gridSize: request.gridSize
    }, version);

    let path: SchematicRouteResult['path'] = [];
    try {
      path = attemptRoute(this.routingVersion, existingWires);
      if (path.length === 0 && this.routingVersion !== '1.5.2') {
        path = attemptRoute('1.5.2', existingWires);
        if (path.length > 0) {
          addDiagnostic(diagnostics, {
            code: 'ROUTER_VERSION_FALLBACK',
            severity: 'warning',
            message: 'The primary router could not satisfy wire occupancy, so the compatibility router was used.'
          });
        }
      }
      if (path.length === 0 && existingWires.length > 0) {
        path = attemptRoute(this.routingVersion, []);
        if (path.length > 0) {
          addDiagnostic(diagnostics, {
            code: 'WIRE_AVOIDANCE_FALLBACK',
            severity: 'warning',
            message: 'The router fell back to a path that may overlap existing wires.'
          });
        }
      }
    } catch (error) {
      addDiagnostic(diagnostics, {
        code: 'ROUTER_EXCEPTION',
        severity: 'error',
        message: error instanceof Error ? error.message : 'The schematic router failed unexpectedly.'
      });
    }

    if (path.length === 0) {
      addDiagnostic(diagnostics, {
        code: 'ROUTE_NOT_FOUND',
        severity: 'error',
        message: 'No route was found between the selected ports.'
      });
      return {
        status: 'failed',
        path: [],
        crossings: [],
        diagnostics
      };
    }

    const normalizedPath = normalizeRoutePath(path, request.start.position, request.end.position);
    if (!isOrthogonal(normalizedPath)) {
      addDiagnostic(diagnostics, {
        code: 'NON_ORTHOGONAL_PATH',
        severity: 'warning',
        message: 'The router returned a path containing a non-orthogonal segment.'
      });
    }

    const crossings = analyzeRouteCrossings(normalizedPath, request);
    const differentNetCrossings = crossings.filter(crossing => crossing.relation === 'different-net');
    const differentNetOverlaps = differentNetCrossings.filter(crossing => crossing.kind === 'overlap');

    if (differentNetCrossings.length > 0) {
      addDiagnostic(diagnostics, {
        code: 'DIFFERENT_NET_CROSSING',
        severity: 'info',
        message: `The route crosses ${differentNetCrossings.length} different-net wire segment(s).`
      });
    }
    if (differentNetOverlaps.length > 0) {
      addDiagnostic(diagnostics, {
        code: 'DIFFERENT_NET_OVERLAP',
        severity: 'warning',
        message: `The route overlaps ${differentNetOverlaps.length} different-net wire segment(s).`
      });
    }

    return {
      status: 'routed',
      path,
      crossings,
      diagnostics
    };
  }
}
