import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { importSpiceNetlist } from '../services/spiceImport';
import { generateSpiceNetlist } from '../services/netlistGenerator';
import { getSimulationDirective } from '../simulation/control';
import { calculateCircuitFingerprint, createProjectFile, parseProjectFile } from '../services/projectFile';
import { parseSpiceOutput } from '../services/spiceParser';

const fixturePath = resolve('public/examples/rlc-zero-input-underdamped.cir');
const source = readFileSync(fixturePath, 'utf8');
const imported = importSpiceNetlist(source, 'rlc-zero-input-underdamped.cir');

assert.equal(imported.summary.componentCount, 4, 'RLC fixture should contain four non-ground elements');
assert.equal(imported.components.filter(component => component.definitionType === 'gnd').length, 1, 'All node-0 terminals should share one ground symbol');
assert.equal(imported.wires.length, 5, 'Three series links plus two ground links should be generated');
assert.equal(imported.simulationConfig.type, 'TRAN');
assert.equal(imported.simulationConfig.transient.stepTime, '1u');
assert.equal(imported.simulationConfig.transient.stopTime, '10ms');
assert.equal(imported.simulationConfig.transient.startTime, '0');
assert.equal(imported.simulationConfig.transient.maxStep, '1u');
assert.equal(imported.simulationConfig.transient.uic, true);

const capacitor = imported.components.find(component => component.designator === 'C1');
assert(capacitor, 'C1 should be imported');
assert.equal(capacitor.properties.ic, '1', 'C1 initial voltage should be preserved');

const directive = getSimulationDirective(imported.simulationConfig);
assert.equal(directive, '.TRAN 1u 10ms 0 1u UIC');
const netlist = generateSpiceNetlist(
  imported.components,
  imported.wires,
  'RLC Verification',
  directive,
  []
).netlist;

assert.match(netlist, /C1\s+\S+\s+0\s+1u\s+IC=1/);
assert.match(netlist, /\.TRAN 1u 10ms 0 1u UIC/);
writeFileSync('/tmp/circuitflow-rlc-generated.cir', netlist);

const project = createProjectFile({
  name: 'RLC Verification',
  components: imported.components,
  wires: imported.wires,
  grids: [],
  viewport: imported.viewport,
  customDefinitions: [],
  reports: [],
  probeAliases: { 'v(3)': 'vout' },
  simulationConfig: imported.simulationConfig,
  netlist,
  importedSpice: imported.importedSpice
});
const roundTrip = parseProjectFile(JSON.stringify(project));
assert.equal(roundTrip.project.simulation.config.transient.uic, true);
assert.equal(roundTrip.project.schematic.components.length, imported.components.length);
assert.equal(roundTrip.project.spice.source, 'imported');
assert.match(roundTrip.project.spice.netlist, /\.TRAN 1u 10ms 0 1u UIC/);
assert.equal(roundTrip.project.results, undefined, 'Results should be absent by default');
assert.equal(roundTrip.project.schematic.probeAliases?.['v(3)'], 'vout');

const fingerprint = calculateCircuitFingerprint(
  imported.components,
  imported.wires,
  imported.simulationConfig
);
const movedComponents = imported.components.map(component => ({ ...component, x: component.x + 80 }));
assert.equal(
  calculateCircuitFingerprint(movedComponents, imported.wires, imported.simulationConfig),
  fingerprint,
  'Layout-only moves must not invalidate simulation results'
);
const changedComponents = imported.components.map(component =>
  component.designator === 'R1' ? { ...component, properties: { ...component.properties, resistance: '20' } } : component
);
assert.notEqual(
  calculateCircuitFingerprint(changedComponents, imported.wires, imported.simulationConfig),
  fingerprint,
  'Electrical changes must invalidate simulation results'
);

const ngspiceLogPath = '/tmp/ngspice-generated.log';
let parsedRows = 0;
if (existsSync(ngspiceLogPath)) {
  const rawOutput = readFileSync(ngspiceLogPath, 'utf8');
  const parsed = parseSpiceOutput(rawOutput, rawOutput);
  assert(parsed, 'The generated NGSPICE table should be parsed');
  assert(parsed.data.length > 1000, 'The RLC waveform should contain a useful number of samples');
  assert(parsed.variables.some(variable => variable.toLowerCase() === 'v(3)'), 'Output node voltage should be parsed');
  parsedRows = parsed.data.length;

  const projectWithResults = createProjectFile({
    name: 'RLC With Results',
    components: imported.components,
    wires: imported.wires,
    grids: [],
    viewport: imported.viewport,
    customDefinitions: [],
    reports: [],
    simulationConfig: imported.simulationConfig,
    netlist,
    importedSpice: imported.importedSpice,
    results: parsed,
    resultsFingerprint: fingerprint
  });
  const resultsRoundTrip = parseProjectFile(JSON.stringify(projectWithResults));
  assert(resultsRoundTrip.project.results, 'Optional simulation results should round-trip');
  assert.equal(resultsRoundTrip.project.results.fingerprint, fingerprint);
}

console.log(JSON.stringify({
  components: imported.summary.componentCount,
  wires: imported.summary.wireCount,
  nodes: imported.summary.nodeCount,
  directive,
  warnings: imported.summary.warnings,
  parsedRows
}, null, 2));
