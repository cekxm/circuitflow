import { XY } from '../../types';

export interface SchematicPort {
  componentId: string;
  portId: string;
  position: XY;
  direction: XY;
  netKey: string;
}

export interface SchematicObstacle {
  componentId: string;
  type: string;
  // Grid-cell bounds. The router converts paths back to pixel coordinates.
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SchematicWire {
  id: string;
  points: XY[];
  netKey: string;
}

export interface SchematicNetworkContext {
  sourceKey: string;
  targetKey: string;
}

export interface SchematicRouteRequest {
  start: SchematicPort;
  end: SchematicPort;
  obstacles: SchematicObstacle[];
  existingWires: SchematicWire[];
  currentNetwork: SchematicNetworkContext;
  gridSize: number;
}

export type SchematicCrossingKind = 'cross' | 'overlap' | 'touch';
export type SchematicCrossingRelation = 'same-net' | 'different-net' | 'unknown';

export interface SchematicCrossing {
  wireId: string;
  point: XY;
  kind: SchematicCrossingKind;
  relation: SchematicCrossingRelation;
  connected: boolean;
}

export type SchematicDiagnosticSeverity = 'info' | 'warning' | 'error';

export interface SchematicDiagnostic {
  code: string;
  severity: SchematicDiagnosticSeverity;
  message: string;
}

export interface SchematicRouteResult {
  status: 'routed' | 'failed';
  path: XY[];
  crossings: SchematicCrossing[];
  diagnostics: SchematicDiagnostic[];
}

export interface SchematicRouter {
  route(request: SchematicRouteRequest): SchematicRouteResult;
}
