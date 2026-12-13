import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CircuitComponent } from '../types';
import { COMPONENT_LIBRARY } from '../constants';
import {
  getComponentDisplayOptions,
  getPrimaryComponentParameter,
  validateComponentDesignator
} from '../services/componentDisplay';
import { projectOrthogonalPoint } from '../services/wireRouting';
import { hitTestWire } from '../services/wire-manipulation/hitTest';
import { buildProbeSignalGroups } from '../services/probeList';
import { getVoltagePreviewPorts, resolveProbePreview } from '../services/probePreview';
import { buildProbeMarkerLayout } from '../services/probeMarker';
import { getComponentLabelLayout } from '../services/labelLayout';
import { parseProjectFile } from '../services/projectFile';

const resistorDefinition = COMPONENT_LIBRARY.find(definition => definition.type === 'resistor');
assert(resistorDefinition);

const resistor: CircuitComponent = {
  id: 'r1',
  designator: 'R1',
  definitionType: 'resistor',
  x: 0,
  y: 0,
  rotation: 0,
  properties: { ...resistorDefinition.defaultProperties, resistance: '2.2k' }
};
const secondResistor: CircuitComponent = {
  ...resistor,
  id: 'r2',
  designator: 'R2'
};

assert.deepEqual(getComponentDisplayOptions(resistor), { showParameters: true, showType: false });
assert.deepEqual(
  getComponentDisplayOptions({ ...resistor, displayOptions: { showParameters: false, showType: true } }),
  { showParameters: false, showType: true }
);
assert.deepEqual(getPrimaryComponentParameter(resistor, resistorDefinition), { key: 'resistance', value: '2.2k' });
assert.equal(validateComponentDesignator('R10', resistor.id, [resistor, secondResistor]), null);
assert.match(validateComponentDesignator('R2', resistor.id, [resistor, secondResistor]) || '', /already in use/);
assert.match(validateComponentDesignator('1R', resistor.id, [resistor, secondResistor]) || '', /letter/);

assert.deepEqual(projectOrthogonalPoint({ x: 0, y: 0 }, { x: 80, y: 40 }), { x: 80, y: 0 });
assert.deepEqual(projectOrthogonalPoint({ x: 0, y: 0 }, { x: 0, y: 40 }), { x: 0, y: 40 });
assert.deepEqual(projectOrthogonalPoint({ x: 0, y: 0 }, { x: 80, y: 0 }), { x: 80, y: 0 });

const probeWire = {
  id: 'wire-1',
  sourceComponentId: 'r1',
  sourcePortId: '2',
  destComponentId: 'r2',
  destPortId: '1'
};
const wireHit = hitTestWire(
  [probeWire],
  40,
  0,
  () => ({ start: { x: 0, y: 0 }, end: { x: 80, y: 0 } })
);
assert.equal(wireHit?.wireId, 'wire-1');

const source: CircuitComponent = {
  id: 'v1',
  designator: 'V1',
  definitionType: 'voltage_dc',
  x: 0,
  y: 0,
  rotation: 0,
  properties: { voltage: '5', ac_magnitude: '0', ac_phase: '0' }
};
const inductor: CircuitComponent = {
  id: 'l1',
  designator: 'L1',
  definitionType: 'inductor',
  x: 0,
  y: 0,
  rotation: 0,
  properties: { inductance: '10m', i_max: '0.5', ic: '' }
};
const probeGroups = buildProbeSignalGroups(
  ['time', 'v(1)', 'i(V1)', '@R1[i]', '@R1[p]', '@L1[flux]', 'v(2)', 'v(3)', 'frequency'],
  [source, resistor, secondResistor, inductor],
  {
    netlist: '',
    componentMap: new Map([['v1', 'V1'], ['r1', 'R1'], ['r2', 'R2'], ['l1', 'L1']]),
    nodeMap: new Map([
      ['v1:plus', '1'], ['v1:minus', '0'],
      ['r1:1', '1'], ['r1:2', '2'],
      ['r2:1', '3'], ['r2:2', '4']
    ])
  },
  'time'
);
assert.deepEqual(probeGroups.map(group => group.label), ['R1 · resistor', 'R2 · resistor', 'V1 · voltage_dc']);
assert(probeGroups.every(group => !group.signals.includes('time') && !group.signals.includes('frequency')));
assert(probeGroups.every(group => !group.signals.some(signal => /\[(p|flux)\]/i.test(signal))));
const allProbeGroups = buildProbeSignalGroups(
  ['v(1)', '@R1[p]', '@L1[flux]'],
  [source, resistor, inductor],
  {
    netlist: '',
    componentMap: new Map([['v1', 'V1'], ['r1', 'R1'], ['l1', 'L1']]),
    nodeMap: new Map([['v1:plus', '1'], ['v1:minus', '0'], ['r1:1', '1'], ['r1:2', '2'], ['l1:1', '2'], ['l1:2', '0']])
  },
  'time',
  { showPower: true, showFlux: true }
);
assert(allProbeGroups.some(group => group.signals.includes('@R1[p]')));
assert(allProbeGroups.some(group => group.signals.includes('@L1[flux]')));

const previewNetlist = {
  netlist: '',
  componentMap: new Map([['v1', 'V1'], ['r1', 'R1'], ['r2', 'R2']]),
  nodeMap: new Map([
    ['v1:plus', '1'], ['v1:minus', '0'],
    ['r1:1', '1'], ['r1:2', '2'],
    ['r2:1', '3'], ['r2:2', '4']
  ])
};
assert.deepEqual(
  resolveProbePreview('v(1)', [source, resistor, secondResistor], previewNetlist),
  { kind: 'voltage', variable: 'v(1)', nodes: ['1'] }
);
assert.deepEqual(
  resolveProbePreview('i(V1)', [source, resistor, secondResistor], previewNetlist),
  { kind: 'current', variable: 'i(V1)', componentId: 'v1' }
);
assert.equal(resolveProbePreview('v(99)', [source, resistor, secondResistor], previewNetlist), null);
assert.equal(getVoltagePreviewPorts(['1'], [source, resistor], COMPONENT_LIBRARY, previewNetlist).length, 2);

const voltagePreview = resolveProbePreview('v(1)', [source, resistor], previewNetlist);
assert(voltagePreview);
const markerLayout = buildProbeMarkerLayout(
  voltagePreview,
  [{ ...source }, { ...resistor, x: 100 }],
  COMPONENT_LIBRARY,
  [{ id: 'marker-wire', sourceComponentId: 'v1', sourcePortId: 'plus', destComponentId: 'r1', destPortId: '1' }],
  previewNetlist
);
assert(markerLayout);
assert.equal(markerLayout.kind, 'voltage');
assert.deepEqual(markerLayout.anchor, { x: 30, y: -20 });

const powerDefinition = COMPONENT_LIBRARY.find(definition => definition.type === 'power_vcc');
assert(powerDefinition);
const powerPort: CircuitComponent = {
  id: 'power-vcc',
  designator: 'PWR1',
  definitionType: 'power_vcc',
  x: 0,
  y: 0,
  rotation: 0,
  properties: { netName: 'VCC', voltage: '12' }
};
const collisionTarget: CircuitComponent = {
  ...resistor,
  id: 'collision-r1',
  x: 120,
  y: 0
};
const labelLayout = getComponentLabelLayout(
  powerPort,
  powerDefinition,
  [
    { kind: 'name', text: 'VCC', fontSize: 11 },
    { kind: 'parameter', text: '12', fontSize: 10 }
  ],
  [powerPort, collisionTarget],
  [{
    id: 'collision-wire',
    sourceComponentId: 'power-vcc',
    sourcePortId: '1',
    destComponentId: 'collision-r1',
    destPortId: '1',
    points: [{ x: -40, y: 20 }, { x: -40, y: -30 }, { x: 80, y: -30 }]
  }],
  COMPONENT_LIBRARY
);
assert.equal(labelLayout.arrangement, 'horizontal');

const voltageSourceDefinition = COMPONENT_LIBRARY.find(definition => definition.type === 'voltage_dc');
const groundDefinition = COMPONENT_LIBRARY.find(definition => definition.type === 'gnd');
assert(voltageSourceDefinition && groundDefinition);
const v2: CircuitComponent = {
  id: 'v2',
  designator: 'V2',
  definitionType: 'voltage_dc',
  x: 260,
  y: 420,
  rotation: 0,
  properties: { voltage: '1V', ac_magnitude: '0', ac_phase: '0' }
};
const r1AtExamplePosition: CircuitComponent = { ...resistor, id: 'r1-example', x: 460, y: 280 };
const groundAtExamplePosition: CircuitComponent = { ...resistor, id: 'gnd-example', definitionType: 'gnd', x: 260, y: 560, properties: {} };
const v2LabelLayout = getComponentLabelLayout(
  v2,
  voltageSourceDefinition,
  [
    { kind: 'name', text: 'V2', fontSize: 11 },
    { kind: 'parameter', text: '1V', fontSize: 10 }
  ],
  [v2, r1AtExamplePosition, groundAtExamplePosition],
  [
    {
      id: 'v2-plus',
      sourceComponentId: 'v2',
      sourcePortId: 'plus',
      destComponentId: 'r1-example',
      destPortId: '1',
      points: [{ x: 260, y: 280 }]
    },
    {
      id: 'v2-minus',
      sourceComponentId: 'v2',
      sourcePortId: 'minus',
      destComponentId: 'gnd-example',
      destPortId: '1'
    }
  ],
  COMPONENT_LIBRARY
);
assert.equal(v2LabelLayout.arrangement, 'horizontal');

const importedRlcProject = parseProjectFile(readFileSync(
  'public/examples/rlc-zero-input-underdamped_2026-12-12.circuitflow.json',
  'utf8'
)).project;
const importedV2 = importedRlcProject.schematic.components.find(component => component.designator === 'V2');
assert(importedV2);
const importedV2Definition = COMPONENT_LIBRARY.find(definition => definition.type === importedV2.definitionType);
assert(importedV2Definition);
const importedV2Layout = getComponentLabelLayout(
  importedV2,
  importedV2Definition,
  [
    { kind: 'name', text: importedV2.designator, fontSize: 11 },
    { kind: 'parameter', text: String(importedV2.properties.voltage), fontSize: 10 }
  ],
  importedRlcProject.schematic.components,
  importedRlcProject.schematic.wires,
  COMPONENT_LIBRARY
);
assert.equal(importedV2Layout.arrangement, 'horizontal');

console.log(JSON.stringify({
  defaultDisplay: 'parameter-only',
  showTypeToggle: true,
  designatorValidation: true,
  horizontalFirstRouting: true,
  wireProbeHitTesting: true,
  groupedProbeList: true,
  probePreviewResolution: true,
  powerAndFluxFilters: true,
  probeMarkerLayout: true,
  collisionAwareLabelLayout: true,
  importedVoltageSourceLabelLayout: true
}, null, 2));
