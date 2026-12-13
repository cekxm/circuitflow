import { AStarSchematicRouter } from './astarSchematicRouter';
import { SchematicRouter } from './types';

export const schematicRouter: SchematicRouter = new AStarSchematicRouter();

export { AStarSchematicRouter } from './astarSchematicRouter';
export { createSchematicRouteRequest } from './buildRouteRequest';
export type { BuildSchematicRouteRequestInput } from './buildRouteRequest';
export type {
  SchematicCrossing,
  SchematicCrossingKind,
  SchematicCrossingRelation,
  SchematicDiagnostic,
  SchematicDiagnosticSeverity,
  SchematicNetworkContext,
  SchematicObstacle,
  SchematicPort,
  SchematicRouteRequest,
  SchematicRouteResult,
  SchematicRouter,
  SchematicWire
} from './types';
