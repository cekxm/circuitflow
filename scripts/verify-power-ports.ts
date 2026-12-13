import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { CircuitComponent, ComponentDefinition, SimulationConfig, Wire } from '../types';
import { COMPONENT_LIBRARY } from '../constants';
import { generateSpiceNetlist } from '../services/netlistGenerator';
import { getSimulationDirective } from '../simulation/control';
import { runAutoCheck } from '../services/auto-checker';

const definition = (type: string): ComponentDefinition => {
  const found = COMPONENT_LIBRARY.find(item => item.type === type);
  assert(found, `Missing definition ${type}`);
  return found;
};

const component = (
  id: string,
  designator: string,
  type: string,
  properties: Record<string, string | number> = {}
): CircuitComponent => ({
  id,
  designator,
  definitionType: type,
  x: 0,
  y: 0,
  rotation: 0,
  properties: { ...definition(type).defaultProperties, ...properties }
});

const wire = (
  id: string,
  sourceComponentId: string,
  sourcePortId: string,
  destComponentId: string,
  destPortId: string
): Wire => ({ id, sourceComponentId, sourcePortId, destComponentId, destPortId });

const config: SimulationConfig = {
  type: 'AC',
  transient: { stopTime: '10ms', stepTime: '10us', startTime: '0', uic: false },
  ac: { variation: 'DEC', points: '20', start: '10', stop: '1k' },
  dc: { source: 'V1', start: '0', stop: '5', increment: '0.1' }
};

const buildCircuit = (includeExplicitVcc = false): CircuitComponent[] => {
  const components = [
    component('v1', 'V1', 'voltage_dc', { voltage: '0', ac_magnitude: '1' }),
    component('u1', 'U1', 'lm741', { model: 'LM741' }),
    component('r1', 'R1', 'resistor', { resistance: '10k' }),
    component('vcc', 'PWR1', 'power_vcc', { netName: 'VCC', voltage: '12' }),
    component('vee', 'PWR2', 'power_vee', { netName: 'VEE', voltage: '-12' }),
    component('gnd', 'GND1', 'gnd')
  ];
  if (includeExplicitVcc) components.push(component('vcc-source', 'V2', 'voltage_dc', { voltage: '12' }));
  return components;
};

const wires: Wire[] = [
  wire('w1', 'v1', 'plus', 'u1', 'non'),
  wire('w2', 'v1', 'minus', 'gnd', '1'),
  wire('w3', 'u1', 'out', 'u1', 'inv'),
  wire('w4', 'u1', 'out', 'r1', '1'),
  wire('w5', 'r1', '2', 'gnd', '1'),
  wire('w6', 'u1', 'v+', 'vcc', '1'),
  wire('w7', 'u1', 'v-', 'vee', '1')
];

const directive = getSimulationDirective(config);
const implicit = generateSpiceNetlist(buildCircuit(), wires, 'Power Port Follower', directive, []);
assert.match(implicit.netlist, /V__RAIL_VCC VCC 0 DC 12/);
assert.match(implicit.netlist, /V__RAIL_VEE VEE 0 DC -12/);
assert.match(implicit.netlist, /X1 1 2 VCC VEE 2 LM741/);
writeFileSync('/tmp/power-port-follower.cir', implicit.netlist);

const explicitComponents = buildCircuit(true);
const explicitWires = [
  ...wires,
  wire('w8', 'vcc-source', 'plus', 'u1', 'v+'),
  wire('w9', 'vcc-source', 'minus', 'gnd', '1')
];
const explicit = generateSpiceNetlist(explicitComponents, explicitWires, 'Explicit Rail', directive, []);
assert.doesNotMatch(explicit.netlist, /V__RAIL_VCC/, 'Explicit VCC source should suppress the implicit rail source');

const conflictingComponents = [
  ...buildCircuit(),
  component('vee-conflict', 'PWR3', 'power_vee', { netName: 'VEE', voltage: '-10' })
];
assert.throws(
  () => generateSpiceNetlist(conflictingComponents, wires, 'Conflicting Rails', directive, []),
  /conflicting voltages/
);
const checkIssues = runAutoCheck(conflictingComponents, wires, COMPONENT_LIBRARY);
assert(checkIssues.some(issue => issue.rule === 'Power Net' && issue.severity === 'error' && issue.message.includes('conflicting')));

console.log(JSON.stringify({
  implicitVcc: true,
  implicitVee: true,
  explicitSourceSuppression: true,
  conflictDetection: true
}, null, 2));
