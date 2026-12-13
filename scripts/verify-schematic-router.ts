import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMPONENT_LIBRARY, GRID_SIZE } from '../constants';
import { AStarSchematicRouter, createSchematicRouteRequest, SchematicRouteRequest } from '../services/routing';
import { analyzeRouteCrossings } from '../services/routing/crossings';
import { importSpiceNetlist } from '../services/spiceImport';

const routeRequest = (
  existingWireNet?: string,
  currentSourceNet = 'source-net'
): SchematicRouteRequest => ({
  start: {
    componentId: 'source',
    portId: '1',
    position: { x: 0, y: 0 },
    direction: { x: 1, y: 0 },
    netKey: currentSourceNet
  },
  end: {
    componentId: 'target',
    portId: '1',
    position: { x: 100, y: 0 },
    direction: { x: -1, y: 0 },
    netKey: 'target-net'
  },
  obstacles: [],
  existingWires: existingWireNet
    ? [{
        id: 'vertical-wire',
        points: [{ x: 50, y: -50 }, { x: 50, y: 50 }],
        netKey: existingWireNet
      }]
    : [],
  currentNetwork: {
    sourceKey: currentSourceNet,
    targetKey: 'target-net'
  },
  gridSize: GRID_SIZE
});

const router = new AStarSchematicRouter();
const crossingResult = router.route(routeRequest('different-net'));
assert.equal(crossingResult.status, 'routed');
assert(crossingResult.path.length > 0, 'The default router should return a path');
assert(Array.isArray(crossingResult.crossings), 'The route result should expose crossing relationships');
assert(Array.isArray(crossingResult.diagnostics), 'The route result should expose diagnostics');

const differentNetCrossings = analyzeRouteCrossings(
  [{ x: 0, y: 0 }, { x: 100, y: 0 }],
  routeRequest('different-net')
);
assert(
  differentNetCrossings.some(crossing => crossing.relation === 'different-net' && crossing.kind === 'cross'),
  'The result should report different-net crossings'
);

const sameNetCrossings = analyzeRouteCrossings(
  [{ x: 0, y: 0 }, { x: 100, y: 0 }],
  routeRequest('source-net')
);
assert(
  sameNetCrossings.some(crossing => crossing.relation === 'same-net' && crossing.connected),
  'The result should mark crossings with the source network as connected'
);

const imported = importSpiceNetlist(
  readFileSync('public/examples/active-lpf-3rd-order-100hz.cir', 'utf8'),
  'active-lpf-3rd-order-100hz.cir'
);
const routeWire = imported.wires.find(wire => {
  const source = imported.components.find(component => component.id === wire.sourceComponentId);
  const dest = imported.components.find(component => component.id === wire.destComponentId);
  return source?.definitionType !== 'gnd' && dest?.definitionType !== 'gnd';
});
assert(routeWire, 'The active filter should contain a non-ground connection');

const request = createSchematicRouteRequest({
  components: imported.components,
  definitions: COMPONENT_LIBRARY,
  startComponentId: routeWire.sourceComponentId,
  startPortId: routeWire.sourcePortId,
  destComponentId: routeWire.destComponentId,
  destPortId: routeWire.destPortId,
  existingWires: []
});
assert(request.obstacles.length > 0, 'The request should contain component obstacles');
assert(request.start.direction.x !== 0 || request.start.direction.y !== 0, 'The start port should have a direction');
assert(request.currentNetwork.sourceKey.length > 0, 'The request should contain current network keys');

const importedResult = router.route(request);
assert.equal(importedResult.status, 'routed');
assert(importedResult.path.length > 0);

console.log(JSON.stringify({
  status: importedResult.status,
  obstacles: request.obstacles.length,
  importedPathPoints: importedResult.path.length,
  differentNetCrossings: differentNetCrossings.length,
  sameNetCrossings: sameNetCrossings.length,
  diagnostics: importedResult.diagnostics.map(diagnostic => diagnostic.code)
}, null, 2));
