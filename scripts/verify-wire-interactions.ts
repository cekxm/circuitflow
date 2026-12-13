import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { COMPONENT_LIBRARY, GRID_SIZE } from '../constants';
import { CircuitComponent, Wire } from '../types';
import { analyzeWireVisuals } from '../services/wireVisuals';
import type { WireVisibleSegment } from '../services/wireVisuals';
import { updateWiresForComponentMovement } from '../services/wireMovement';
import { importSpiceNetlist } from '../services/spiceImport';

const component = (
  id: string,
  designator: string,
  x: number,
  y: number,
  rotation = 0
): CircuitComponent => ({
  id,
  designator,
  definitionType: 'resistor',
  x,
  y,
  rotation,
  properties: { resistance: '1k' }
});

const components = [
  component('r1', 'R1', 0, 0),
  component('r2', 'R2', 200, 0),
  component('r3', 'R3', 100, -100),
  component('r4', 'R4', 100, 100, 90)
];

const crossingWires: Wire[] = [
  {
    id: 'horizontal',
    sourceComponentId: 'r1',
    sourcePortId: '2',
    destComponentId: 'r2',
    destPortId: '1',
    points: []
  },
  {
    id: 'vertical',
    sourceComponentId: 'r3',
    sourcePortId: '2',
    destComponentId: 'r4',
    destPortId: '1',
    points: []
  }
];

const differentNetCrossing = analyzeWireVisuals(crossingWires, components, COMPONENT_LIBRARY);
assert.equal(differentNetCrossing.junctions.length, 0, 'Different-net crossings should stay continuous without a junction');

const connectedWires: Wire[] = [
  crossingWires[0],
  {
    id: 'same-net-branch',
    sourceComponentId: 'r1',
    sourcePortId: '2',
    destComponentId: 'r3',
    destPortId: '1',
    points: [{ x: 100, y: 0 }, { x: 100, y: -140 }]
  }
];
const sameNetCrossing = analyzeWireVisuals(connectedWires, components, COMPONENT_LIBRARY);
assert.equal(sameNetCrossing.junctions.length, 1, 'Same-net crossings should render a junction dot');

const sharedPin = analyzeWireVisuals([
  crossingWires[0],
  {
    id: 'shared-pin',
    sourceComponentId: 'r1',
    sourcePortId: '2',
    destComponentId: 'r4',
    destPortId: '2',
    points: [{ x: 40, y: 100 }, { x: 140, y: 100 }]
  }
], components, COMPONENT_LIBRARY);
assert.equal(sharedPin.junctions.length, 0, 'A shared component pin should not need a wire junction dot');

const overlappingComponents = [
  ...components,
  component('r5', 'R5', 0, 0),
  component('r6', 'R6', 200, 0)
];
const sameNetCollinear = analyzeWireVisuals([
  crossingWires[0],
  {
    ...crossingWires[0],
    id: 'duplicate-horizontal'
  }
], components, COMPONENT_LIBRARY);
const sameNetVisibleSegments = Array.from(sameNetCollinear.visibleSegmentsByWireId.values()).flat();
assert.equal(
  sameNetVisibleSegments.filter(segment => segment.from.y === 0 && segment.to.y === 0).length,
  1,
  'Same-net collinear wires should be painted only once'
);

const differentNetCollinear = analyzeWireVisuals([
  crossingWires[0],
  {
    id: 'parallel-different-net',
    sourceComponentId: 'r5',
    sourcePortId: '2',
    destComponentId: 'r6',
    destPortId: '1',
    points: []
  }
], overlappingComponents, COMPONENT_LIBRARY);
const differentNetVisibleSegments = Array.from(differentNetCollinear.visibleSegmentsByWireId.values()).flat();
const differentNetLineCoordinates = [...new Set(differentNetVisibleSegments
  .filter(segment => segment.from.y === segment.to.y)
  .map(segment => segment.from.y))].sort((a, b) => a - b);
assert.equal(
  differentNetLineCoordinates.length,
  2,
  'Different-net collinear wires should be separated visually'
);
assert(
  differentNetLineCoordinates[1] - differentNetLineCoordinates[0] >= 16,
  'Different-net lines should be far enough apart to distinguish at typical canvas zoom'
);

const imported = importSpiceNetlist(
  readFileSync('public/examples/active-lpf-3rd-order-100hz.cir', 'utf8'),
  'active-lpf-3rd-order-100hz.cir'
);
const importedVisuals = analyzeWireVisuals(imported.wires, imported.components, COMPONENT_LIBRARY);
const importedVisibleSegments = Array.from(importedVisuals.visibleSegmentsByWireId.values())
  .flat()
  .filter(segment => !segment.transition);
let importedVisibleOverlaps = 0;
const importedVisibleOverlapDetails: Array<{ first: WireVisibleSegment; second: WireVisibleSegment }> = [];
for (let firstIndex = 0; firstIndex < importedVisibleSegments.length; firstIndex += 1) {
  const first = importedVisibleSegments[firstIndex];
  for (let secondIndex = firstIndex + 1; secondIndex < importedVisibleSegments.length; secondIndex += 1) {
    const second = importedVisibleSegments[secondIndex];
    const horizontal = Math.abs(first.from.y - first.to.y) < 0.01 &&
      Math.abs(second.from.y - second.to.y) < 0.01 &&
      Math.abs(first.from.y - second.from.y) < 0.01;
    const vertical = Math.abs(first.from.x - first.to.x) < 0.01 &&
      Math.abs(second.from.x - second.to.x) < 0.01 &&
      Math.abs(first.from.x - second.from.x) < 0.01;
    if (!horizontal && !vertical) continue;
    const firstStart = horizontal ? Math.min(first.from.x, first.to.x) : Math.min(first.from.y, first.to.y);
    const firstEnd = horizontal ? Math.max(first.from.x, first.to.x) : Math.max(first.from.y, first.to.y);
    const secondStart = horizontal ? Math.min(second.from.x, second.to.x) : Math.min(second.from.y, second.to.y);
    const secondEnd = horizontal ? Math.max(second.from.x, second.to.x) : Math.max(second.from.y, second.to.y);
    if (Math.min(firstEnd, secondEnd) > Math.max(firstStart, secondStart) + 0.01) {
      importedVisibleOverlaps += 1;
      importedVisibleOverlapDetails.push({ first, second });
    }
  }
}
assert.equal(importedVisibleOverlaps, 0, 'Rendered wire segments should not cover each other');
if (process.env.DEBUG_WIRE_VISUALS) {
  console.log(JSON.stringify({
    junctions: importedVisuals.junctions,
    visibleOverlaps: importedVisibleOverlapDetails
  }, null, 2));
}
const previousComponents = imported.components;
const target = previousComponents.find(item => item.designator === 'R2');
assert(target);
const nextComponents = previousComponents.map(item =>
  item.id === target.id ? { ...item, x: item.x + GRID_SIZE * 2 } : item
);

const start = performance.now();
let updatedWires = imported.wires;
for (let iteration = 0; iteration < 20; iteration += 1) {
  updatedWires = updateWiresForComponentMovement({
    wires: imported.wires,
    previousComponents,
    nextComponents,
    definitions: COMPONENT_LIBRARY,
    gridSize: GRID_SIZE
  });
}
const averageMoveMs = (performance.now() - start) / 20;

const affectedWireCount = imported.wires.filter(wire =>
  wire.sourceComponentId === target.id || wire.destComponentId === target.id
).length;
assert(
  updatedWires.some((wire, index) => JSON.stringify(wire.points) !== JSON.stringify(imported.wires[index].points)),
  'Connected wire waypoints should update when a component moves'
);
assert(
  averageMoveMs < 100,
  `A single connected-wire update should stay interactive; got ${averageMoveMs.toFixed(2)} ms`
);

console.log(JSON.stringify({
  differentNetJunctions: differentNetCrossing.junctions.length,
  sameNetJunctions: sameNetCrossing.junctions.length,
  sharedPinJunctions: sharedPin.junctions.length,
  importedJunctions: importedVisuals.junctions.length,
  importedVisibleOverlaps,
  affectedWireCount,
  averageMoveMs: Number(averageMoveMs.toFixed(2))
}, null, 2));
