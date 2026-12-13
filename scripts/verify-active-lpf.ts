import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { importSpiceNetlist } from '../services/spiceImport';
import { generateSpiceNetlist } from '../services/netlistGenerator';
import { parseSpiceOutput } from '../services/spiceParser';
import { getSimulationDirective } from '../simulation/control';
import { calculatePortPosition } from '../services/circuitUtils';
import { segmentIntersectsRect } from '../services/geometryCollision';
import { COMPONENT_LIBRARY } from '../constants';

const source = readFileSync('public/examples/active-lpf-3rd-order-100hz.cir', 'utf8');
const imported = importSpiceNetlist(source, 'active-lpf-3rd-order-100hz.cir');
if (process.env.DEBUG_LAYOUT) {
  console.log('LAYOUT', JSON.stringify({
    components: imported.components.map(component => ({
      designator: component.designator,
      type: component.definitionType,
      x: component.x,
      y: component.y
    })),
    wires: imported.wires.map(wire => ({
      id: wire.id,
      from: `${wire.sourceComponentId}:${wire.sourcePortId}`,
      to: `${wire.destComponentId}:${wire.destPortId}`,
      points: wire.points
    }))
  }, null, 2));
}
assert.equal(imported.simulationConfig.type, 'AC');
assert.equal(imported.simulationConfig.ac?.variation, 'DEC');
assert.equal(imported.simulationConfig.ac?.points, '100');
assert.equal(imported.summary.componentCount, 13);
assert.equal(imported.components.filter(component => component.definitionType === 'lm741').length, 2);
assert.equal(imported.components.filter(component => component.definitionType === 'power_vcc').length, 1);
assert.equal(imported.components.filter(component => component.definitionType === 'power_vee').length, 1);
assert.equal(
  imported.components.filter(component => component.definitionType === 'gnd').length,
  1,
  'All node-0 terminals should share one imported ground symbol'
);
assert.deepEqual(imported.summary.warnings, [], 'The supported active filter deck should import without warnings');

const u2 = imported.components.find(component => component.designator === 'XU2');
assert(u2, 'XU2 should be imported as an LM741 instance');
const directive = getSimulationDirective(imported.simulationConfig);
assert.equal(directive, '.AC DEC 100 1 10k');
const generated = generateSpiceNetlist(
  imported.components,
  imported.wires,
  'Active LPF Verification',
  directive,
  []
);
assert.match(generated.netlist, /V__RAIL_VCC VCC 0 DC 12/);
assert.match(generated.netlist, /V__RAIL_VEE VEE 0 DC -12/);

const crossings: string[] = [];
const crossingDetails: Array<{ wireId: string; component: string; points: Array<{ x: number; y: number }> }> = [];
const symbolBounds = (component: typeof imported.components[number]) => {
  const vertical = component.rotation === 90 || component.rotation === 270;
  if (component.definitionType === 'resistor' || component.definitionType === 'inductor') {
    return vertical ? { x: 15, y: 40 } : { x: 40, y: 15 };
  }
  if (component.definitionType === 'capacitor') {
    return vertical ? { x: 15, y: 20 } : { x: 20, y: 15 };
  }
  if (component.definitionType === 'lm741' || component.definitionType === 'lf356') {
    return { x: 40, y: 40 };
  }
  if (component.definitionType === 'gnd') return { x: 15, y: 20 };
  if (component.definitionType.startsWith('power_')) return { x: 15, y: 20 };
  return { x: 25, y: 40 };
};
imported.wires.forEach(wire => {
  const source = imported.components.find(component => component.id === wire.sourceComponentId);
  const dest = imported.components.find(component => component.id === wire.destComponentId);
  if (!source || !dest) return;
  const start = calculatePortPosition(source, wire.sourcePortId, COMPONENT_LIBRARY);
  const end = calculatePortPosition(dest, wire.destPortId, COMPONENT_LIBRARY);
  if (!start || !end) return;
  const points = [start, ...(wire.points || []), end];
  imported.components.forEach(component => {
    if (component.id === source.id || component.id === dest.id) return;
    const bounds = symbolBounds(component);
    const rect = {
      left: component.x - bounds.x,
      right: component.x + bounds.x,
      top: component.y - bounds.y,
      bottom: component.y + bounds.y
    };
    for (let index = 0; index < points.length - 1; index += 1) {
      if (segmentIntersectsRect(points[index], points[index + 1], rect)) {
        crossings.push(`${wire.id}->${component.designator}`);
        crossingDetails.push({ wireId: wire.id, component: component.designator, points });
      }
    }
  });
});
if (process.env.DEBUG_LAYOUT) console.log('CROSSINGS', JSON.stringify(crossingDetails, null, 2));
assert.deepEqual(crossings, [], `Imported wires should not cross component symbols: ${crossings.join(', ')}`);
const outputNode = generated.nodeMap.get(`${u2.id}:out`);
assert(outputNode, 'The final op-amp output node should be mapped');
writeFileSync('/tmp/active-lpf-generated.cir', generated.netlist);

const log = readFileSync('/tmp/active-lpf-100hz.log', 'utf8');
const data = parseSpiceOutput(log, log);
assert(data, 'The active filter AC output should be parseable');

const frequencyIndex = data.variables.findIndex(variable => variable.toLowerCase() === 'frequency');
const outputIndex = data.variables.findIndex(variable => variable.toLowerCase() === `vdb(${outputNode})`.toLowerCase());
assert(frequencyIndex >= 0, 'frequency column is required');
assert(outputIndex >= 0, 'vdb(out) column is required');

const rowAt = (frequency: number): number[] => {
  const row = data.data.reduce((best, current) =>
    Math.abs(current[frequencyIndex] - frequency) < Math.abs(best[frequencyIndex] - frequency) ? current : best
  );
  return row;
};

const passbandDb = rowAt(10)[outputIndex];
const cutoffDb = rowAt(100)[outputIndex];
const stopbandDb = rowAt(1000)[outputIndex];

assert(Math.abs(passbandDb - 6.02) < 0.05, `Expected 6.02 dB passband gain, received ${passbandDb}`);
assert(Math.abs((passbandDb - cutoffDb) - 3.01) < 0.1, `Expected -3 dB at 100 Hz, received ${cutoffDb}`);
assert(stopbandDb < -50, `Expected strong attenuation at 1 kHz, received ${stopbandDb}`);

console.log(JSON.stringify({
  components: imported.summary.componentCount,
  wires: imported.summary.wireCount,
  nodes: imported.summary.nodeCount,
  rows: data.data.length,
  passbandDbAt10Hz: passbandDb,
  cutoffDbAt100Hz: cutoffDb,
  stopbandDbAt1kHz: stopbandDb
}, null, 2));
