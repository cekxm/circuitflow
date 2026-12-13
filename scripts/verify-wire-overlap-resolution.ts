import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMPONENT_LIBRARY } from '../constants';
import { findWireOverlaps } from '../services/wireOverlap';
import { resolveDifferentNetWireOverlaps } from '../services/wireOverlapResolver';
import { importSpiceNetlist } from '../services/spiceImport';
import { CircuitComponent, Wire } from '../types';

const resistor = (id: string, designator: string, x: number): CircuitComponent => ({
  id,
  designator,
  definitionType: 'resistor',
  x,
  y: 0,
  rotation: 0,
  properties: { resistance: '1k' }
});
const partialComponents = [
  resistor('r1', 'R1', 0),
  resistor('r2', 'R2', 200),
  resistor('r3', 'R3', 50),
  resistor('r4', 'R4', 250)
];
const partialWires: Wire[] = [
  {
    id: 'long',
    sourceComponentId: 'r1',
    sourcePortId: '2',
    destComponentId: 'r2',
    destPortId: '1',
    points: []
  },
  {
    id: 'partial',
    sourceComponentId: 'r3',
    sourcePortId: '2',
    destComponentId: 'r4',
    destPortId: '1',
    points: []
  }
];
const partialOverlaps = findWireOverlaps(partialWires, partialComponents, COMPONENT_LIBRARY, { sameNet: false });
assert.equal(partialOverlaps.length, 1, 'Partial collinear overlap should be detected');
assert.equal(partialOverlaps[0].start, 90);
assert.equal(partialOverlaps[0].end, 160);

const imported = importSpiceNetlist(
  readFileSync('public/examples/active-lpf-3rd-order-100hz.cir', 'utf8'),
  'active-lpf-3rd-order-100hz.cir'
);
const before = findWireOverlaps(imported.wires, imported.components, COMPONENT_LIBRARY);
const resolution = resolveDifferentNetWireOverlaps({
  components: imported.components,
  definitions: COMPONENT_LIBRARY,
  wires: imported.wires
});
const after = findWireOverlaps(resolution.wires, imported.components, COMPONENT_LIBRARY, { sameNet: false });
assert.equal(before.filter(overlap => !overlap.sameNet).length, 0, 'CIR import should resolve different-net overlaps');
assert.equal(resolution.unresolved.length, 0);
assert.equal(after.length, 0, 'All different-net partial overlaps should be rerouted');
const wireLabel = (id: string) => {
  const wire = imported.wires.find(item => item.id === id);
  if (!wire) return id;
  const source = imported.components.find(component => component.id === wire.sourceComponentId);
  const dest = imported.components.find(component => component.id === wire.destComponentId);
  return `${source?.designator}:${wire.sourcePortId}-${dest?.designator}:${wire.destPortId}`;
};

console.log(JSON.stringify({
  beforeSameNet: before.filter(overlap => overlap.sameNet).length,
  beforeDifferentNet: before.filter(overlap => !overlap.sameNet).length,
  resolved: resolution.resolved.length,
  unresolved: resolution.unresolved.length,
  afterDifferentNet: after.length,
  overlaps: after.map(overlap => ({
    first: wireLabel(overlap.firstWireId),
    second: wireLabel(overlap.secondWireId),
    axis: overlap.axis,
    length: overlap.length
  }))
}, null, 2));
