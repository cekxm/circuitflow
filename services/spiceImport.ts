import {
  CircuitComponent,
  ImportedSpiceSource,
  SimulationConfig,
  ViewportTransform,
  Wire
} from '../types';
import { COMPONENT_LIBRARY, GRID_SIZE } from '../constants';
import { calculatePortPosition } from './circuitUtils';
import { createSchematicRouteRequest, schematicRouter } from './routing';
import { normalizeSimulationConfig } from '../simulation/defaults';
import { cleanCircuitWires } from './wireCleanup';

interface ParsedElement {
  name: string;
  definitionType: string;
  nodes: string[];
  portNodes?: Record<string, string>;
  properties: Record<string, string>;
  order: number;
}

interface Terminal {
  componentId: string;
  portId: string;
  node: string;
}

const SUPPORTED_OPAMPS: Record<string, string> = {
  LM741: 'lm741',
  LF356: 'lf356'
};

const POWER_RAIL_TYPES: Record<string, string> = {
  VCC: 'power_vcc',
  VEE: 'power_vee',
  VDD: 'power_vdd',
  VSS: 'power_vss'
};

export interface SpiceImportSummary {
  fileName: string;
  componentCount: number;
  wireCount: number;
  nodeCount: number;
  analysisType: string;
  usesUic: boolean;
  warnings: string[];
}

export interface SpiceImportResult {
  components: CircuitComponent[];
  wires: Wire[];
  simulationConfig: SimulationConfig;
  viewport: ViewportTransform;
  importedSpice: ImportedSpiceSource;
  summary: SpiceImportSummary;
}

const logicalLines = (text: string): string[] => {
  const result: string[] = [];
  let current = '';

  text.replace(/\r/g, '').split('\n').forEach(rawLine => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;
    if (trimmed.startsWith('+')) {
      if (current) current += ` ${trimmed.slice(1).trim()}`;
      return;
    }
    if (current) result.push(current);
    current = trimmed;
  });

  if (current) result.push(current);
  return result;
};

const parsePulse = (source: string): Record<string, string> | null => {
  const match = source.match(/PULSE\s*\(([^)]*)\)/i);
  if (!match) return null;
  const values = match[1].trim().split(/[\s,]+/).filter(Boolean);
  if (values.length < 7) return null;

  return {
    v1: values[0],
    v2: values[1],
    td: values[2],
    tr: values[3],
    tf: values[4],
    pw: values[5],
    per: values[6]
  };
};

const parseElement = (
  line: string,
  order: number,
  warnings: string[]
): ParsedElement | null => {
  const tokens = line.split(/\s+/).filter(Boolean);
  if (tokens.length < 3) return null;

  const name = tokens[0];
  const prefix = name.charAt(0).toUpperCase();
  const sourceText = tokens.slice(3).join(' ');

  if (prefix === 'R' || prefix === 'C' || prefix === 'L') {
    if (tokens.length < 4) {
      warnings.push(`${name}: missing component value; line ignored.`);
      return null;
    }
    const type = prefix === 'R' ? 'resistor' : prefix === 'C' ? 'capacitor' : 'inductor';
    const valueKey = prefix === 'R' ? 'resistance' : prefix === 'C' ? 'capacitance' : 'inductance';
    const properties: Record<string, string> = { [valueKey]: tokens[3] };
    const icMatch = sourceText.match(/\bIC\s*=\s*([^\s]+)/i);
    if (prefix === 'C' || prefix === 'L') properties.ic = icMatch?.[1] || '';

    return {
      name,
      definitionType: type,
      nodes: [tokens[1], tokens[2]],
      properties,
      order
    };
  }

  if (prefix === 'V') {
    const pulse = parsePulse(sourceText);
    if (pulse) {
      return {
        name,
        definitionType: 'source_pulse',
        nodes: [tokens[1], tokens[2]],
        properties: pulse,
        order
      };
    }
    if (/PULSE\s*\(/i.test(sourceText)) {
      warnings.push(`${name}: PULSE requires v1, v2, td, tr, tf, pw, and per; line ignored.`);
      return null;
    }

    const dcMatch = sourceText.match(/^DC\s+([^\s]+)/i);
    const acMatch = sourceText.match(/\bAC\s+([^\s]+)(?:\s+([^\s]+))?/i);
    const voltage = dcMatch?.[1] || (/^AC\b/i.test(sourceText) ? '0' : tokens[3]);
    if (!voltage) {
      warnings.push(`${name}: voltage source has no readable value; line ignored.`);
      return null;
    }
    if (/^(SIN|EXP|PWL)\s*\(/i.test(sourceText)) {
      warnings.push(`${name}: ${sourceText.split('(')[0].toUpperCase()} source is not editable in this version.`);
      return null;
    }

    return {
      name,
      definitionType: 'voltage_dc',
      nodes: [tokens[1], tokens[2]],
      properties: {
        voltage,
        ac_magnitude: acMatch?.[1] || '0',
        ac_phase: acMatch?.[2] || '0'
      },
      order
    };
  }

  if (prefix === 'X') {
    const modelName = tokens[tokens.length - 1].toUpperCase();
    const definitionType = SUPPORTED_OPAMPS[modelName];
    if (!definitionType) {
      warnings.push(`${name}: unsupported subcircuit instance (${modelName}); line ignored.`);
      return null;
    }
    if (tokens.length !== 7) {
      warnings.push(`${name}: ${modelName} requires five pins and a model name; line ignored.`);
      return null;
    }
    return {
      name,
      definitionType,
      nodes: tokens.slice(1, 6),
      portNodes: {
        non: tokens[1],
        inv: tokens[2],
        'v+': tokens[3],
        'v-': tokens[4],
        out: tokens[5]
      },
      properties: { model: modelName },
      order
    };
  }

  if (prefix === 'I') {
    const current = sourceText.replace(/^DC\s+/i, '').split(/\s+/)[0];
    if (!current) return null;
    return {
      name,
      definitionType: 'current_dc',
      nodes: [tokens[1], tokens[2]],
      properties: { current },
      order
    };
  }

  warnings.push(`${name}: unsupported SPICE component (${prefix}); line ignored.`);
  return null;
};

const parseTransientDirective = (
  line: string,
  warnings: string[]
): SimulationConfig | null => {
  const args = line.replace(/^\.TRAN\s+/i, '').trim().split(/\s+/).filter(Boolean);
  if (args.length < 2) {
    warnings.push('.TRAN directive has too few parameters; default transient settings were used.');
    return null;
  }

  let usesUic = false;
  const numericArgs: string[] = [];
  args.forEach(arg => {
    if (arg.toLowerCase() === 'uic') usesUic = true;
    else numericArgs.push(arg);
  });

  const [stepTime, stopTime, startTime = '0', maxStep = ''] = numericArgs;
  return normalizeSimulationConfig({
    type: 'TRAN',
    transient: { stepTime, stopTime, startTime, maxStep, uic: usesUic }
  });
};

const parseAcDirective = (
  line: string,
  warnings: string[]
): SimulationConfig | null => {
  const args = line.replace(/^\.AC\s+/i, '').trim().split(/\s+/).filter(Boolean);
  if (args.length < 4) {
    warnings.push('.AC directive has too few parameters; default AC settings were used.');
    return null;
  }
  const variation = args[0].toUpperCase();
  if (variation !== 'DEC' && variation !== 'OCT' && variation !== 'LIN') {
    warnings.push(`.AC sweep type ${args[0]} is unsupported; DEC was used.`);
  }
  return normalizeSimulationConfig({
    type: 'AC',
    ac: {
      variation: variation === 'OCT' || variation === 'LIN' ? variation : 'DEC',
      points: args[1],
      start: args[2],
      stop: args[3]
    }
  });
};

const buildOrthogonalPoints = (
  start: { x: number; y: number },
  end: { x: number; y: number }
): { x: number; y: number }[] => {
  if (start.x === end.x || start.y === end.y) return [];
  return [{ x: end.x, y: start.y }];
};

const getDefinition = (type: string) => COMPONENT_LIBRARY.find(definition => definition.type === type);

const applyInitialConditionDirectives = (
  directives: string[],
  components: CircuitComponent[],
  elementNodes: Map<string, string[]>,
  warnings: string[]
): void => {
  directives.forEach(line => {
    const voltageMatches = [...line.matchAll(/V\s*\(([^)]+)\)\s*=\s*([^\s]+)/gi)];
    voltageMatches.forEach(match => {
      const node = match[1].trim();
      const value = match[2].trim();
      const capacitor = components.find(component => {
        if (component.definitionType !== 'capacitor') return false;
        const nodes = elementNodes.get(component.designator);
        return nodes?.includes(node) && nodes.includes('0');
      });
      if (capacitor) capacitor.properties.ic = value;
      else warnings.push(`.ic V(${node})=${value}: no grounded capacitor matched this node.`);
    });

    const currentMatches = [...line.matchAll(/I\s*\(([^)]+)\)\s*=\s*([^\s]+)/gi)];
    currentMatches.forEach(match => {
      const name = match[1].trim();
      const value = match[2].trim();
      const inductor = components.find(component =>
        component.definitionType === 'inductor' && component.designator.toLowerCase() === name.toLowerCase()
      );
      if (inductor) inductor.properties.ic = value;
      else warnings.push(`.ic I(${name})=${value}: matching inductor not found.`);
    });
  });
};

const autoLayout = (
  components: CircuitComponent[],
  terminals: Terminal[],
  warnings: string[]
): { components: CircuitComponent[]; wires: Wire[]; viewport: ViewportTransform } => {
  const byId = new Map(components.map(component => [component.id, component]));
  const nonGroundNodes = new Map<string, Set<string>>();

  terminals.forEach(terminal => {
    if (terminal.node === '0') return;
    const members = nonGroundNodes.get(terminal.node) || new Set<string>();
    members.add(terminal.componentId);
    nonGroundNodes.set(terminal.node, members);
  });

  const adjacency = new Map<string, Set<string>>();
  components.forEach(component => adjacency.set(component.id, new Set()));
  nonGroundNodes.forEach(members => {
    const ids = [...members];
    ids.forEach(id => {
      const neighbors = adjacency.get(id);
      ids.forEach(otherId => {
        if (id !== otherId) neighbors?.add(otherId);
      });
    });
  });

  const source = components.find(component => component.definitionType === 'voltage_dc' || component.definitionType === 'source_pulse')
    || components[0];
  const ranks = new Map<string, number>();
  if (source) {
    const queue: Array<{ id: string; rank: number }> = [{ id: source.id, rank: 0 }];
    while (queue.length > 0) {
      const current = queue.shift()!;
      const previousRank = ranks.get(current.id);
      if (previousRank !== undefined && previousRank <= current.rank) continue;
      ranks.set(current.id, current.rank);
      adjacency.get(current.id)?.forEach(neighborId => {
        queue.push({ id: neighborId, rank: current.rank + 1 });
      });
    }
  }

  const maxReachedRank = ranks.size > 0 ? Math.max(...ranks.values()) : 0;
  components.forEach((component, index) => {
    if (!ranks.has(component.id)) ranks.set(component.id, maxReachedRank + 1 + index);
  });

  const rankGroups = new Map<number, CircuitComponent[]>();
  components.forEach(component => {
    const rank = ranks.get(component.id) || 0;
    const group = rankGroups.get(rank) || [];
    group.push(component);
    rankGroups.set(rank, group);
  });

  rankGroups.forEach((group, rank) => {
    group.sort((a, b) => components.indexOf(a) - components.indexOf(b));
    group.forEach((component, row) => {
      component.x = Math.round((260 + rank * 200) / GRID_SIZE) * GRID_SIZE;
      component.y = Math.round((280 + row * 160) / GRID_SIZE) * GRID_SIZE;
      component.rotation = 0;
    });
  });

  const definitions = COMPONENT_LIBRARY;
  const wires: Wire[] = [];
  const routeConnection = (
    sourceComponentId: string,
    sourcePortId: string,
    destComponentId: string,
    destPortId: string
  ): { x: number; y: number }[] => {
    const sourceComponent = byId.get(sourceComponentId);
    const destComponent = byId.get(destComponentId);
    if (!sourceComponent || !destComponent) return [];
    const start = calculatePortPosition(sourceComponent, sourcePortId, definitions);
    const end = calculatePortPosition(destComponent, destPortId, definitions);
    if (!start || !end) return [];

    try {
      const result = schematicRouter.route(createSchematicRouteRequest({
        components,
        definitions,
        startComponentId: sourceComponent.id,
        startPortId: sourcePortId,
        destComponentId: destComponent.id,
        destPortId,
        existingWires: []
      }));
      if (result.status === 'routed' && result.path.length > 0) return result.path;
      result.diagnostics
        .filter(diagnostic => diagnostic.severity === 'error')
        .forEach(diagnostic => warnings.push(diagnostic.message));
    } catch (error) {
      warnings.push(`Auto-routing failed for ${sourceComponentId}:${sourcePortId} to ${destComponentId}:${destPortId}.`);
    }
    return buildOrthogonalPoints(start, end);
  };
  const nodeGroups = new Map<string, Terminal[]>();
  terminals.forEach(terminal => {
    if (terminal.node === '0') return;
    const group = nodeGroups.get(terminal.node) || [];
    group.push(terminal);
    nodeGroups.set(terminal.node, group);
  });

  nodeGroups.forEach((group, node) => {
    if (group.length < 2) {
      warnings.push(`Node ${node} has only one connection and will be left floating.`);
      return;
    }
    const hub = group[0];
    const hubComponent = byId.get(hub.componentId);
    if (!hubComponent) return;

    group.slice(1).forEach(target => {
      const targetComponent = byId.get(target.componentId);
      if (!targetComponent) return;
      wires.push({
        id: crypto.randomUUID(),
        sourceComponentId: hub.componentId,
        sourcePortId: hub.portId,
        destComponentId: target.componentId,
        destPortId: target.portId,
        points: routeConnection(hub.componentId, hub.portId, target.componentId, target.portId)
      });
    });
  });

  const groundTerminals = terminals.filter(terminal => terminal.node === '0');
  if (groundTerminals.length > 0) {
    const minComponentX = Math.min(...components.map(component => component.x - 60));
    const maxComponentX = Math.max(...components.map(component => component.x + 60));
    const maxComponentY = Math.max(...components.map(component => component.y + 80));
    const groundX = Math.round(((minComponentX + maxComponentX) / 2) / GRID_SIZE) * GRID_SIZE;
    const groundBusY = Math.round((maxComponentY + 80) / GRID_SIZE) * GRID_SIZE;
    const groundId = crypto.randomUUID();
    const ground: CircuitComponent = {
      id: groundId,
      designator: 'GND1',
      definitionType: 'gnd',
      x: groundX,
      y: groundBusY + 20,
      rotation: 0,
      properties: {}
    };
    components.push(ground);
    byId.set(groundId, ground);

    groundTerminals.forEach(groundTerminal => {
      const component = byId.get(groundTerminal.componentId);
      if (!component) return;
      wires.push({
        id: crypto.randomUUID(),
        sourceComponentId: component.id,
        sourcePortId: groundTerminal.portId,
        destComponentId: groundId,
        destPortId: '1',
        points: routeConnection(component.id, groundTerminal.portId, groundId, '1')
      });
    });
  }

  const minX = Math.min(...components.map(component => component.x - 80));
  const maxX = Math.max(...components.map(component => component.x + 80));
  const minY = Math.min(...components.map(component => component.y - 80));
  const maxY = Math.max(...components.map(component => component.y + 100));
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const scale = Math.max(0.35, Math.min(1.1, Math.min(1100 / width, 620 / height)));

  return {
    components,
    wires,
    viewport: {
      x: 60 - minX * scale,
      y: 60 - minY * scale,
      k: scale
    }
  };
};

export const importSpiceNetlist = (text: string, fileName: string): SpiceImportResult => {
  if (!text.trim()) throw new Error('The selected SPICE file is empty.');

  const warnings: string[] = [];
  const lines = logicalLines(text);
  const elements: ParsedElement[] = [];
  const initialConditionDirectives: string[] = [];
  let simulationConfig: SimulationConfig | null = null;
  let activeSubcircuit: string | null = null;

  lines.forEach((line, index) => {
    if (line.startsWith('*')) return;

    if (activeSubcircuit) {
      if (line.toLowerCase().startsWith('.ends')) activeSubcircuit = null;
      return;
    }

    if (line.startsWith('.')) {
      const directive = line.split(/\s+/)[0].toLowerCase();
      if (directive === '.tran') {
        simulationConfig = parseTransientDirective(line, warnings) || simulationConfig;
      } else if (directive === '.ac') {
        simulationConfig = parseAcDirective(line, warnings) || simulationConfig;
      } else if (directive === '.subckt') {
        const tokens = line.split(/\s+/);
        const name = (tokens[1] || '').toUpperCase();
        activeSubcircuit = name || 'UNKNOWN';
        if (!SUPPORTED_OPAMPS[name]) {
          warnings.push(`${tokens[1] || '.SUBCKT'}: custom subcircuit is retained only in the source deck.`);
        }
      } else if (directive === '.ic') {
        initialConditionDirectives.push(line);
      } else if (directive === '.print' || directive === '.save' || directive === '.end') {
        return;
      } else if (directive === '.meas') {
        warnings.push('.MEAS is retained in the original deck but is not recreated by the editable circuit.');
      } else if (directive === '.options') {
        warnings.push('.OPTIONS is retained in the original deck but is not recreated by the editable circuit.');
      } else {
        warnings.push(`${line.split(/\s+/)[0]}: directive is not editable in this version and was retained only in the source deck.`);
      }
      return;
    }

    const element = parseElement(line, index, warnings);
    if (element) elements.push(element);
  });

  if (elements.length === 0) throw new Error('No supported R, C, L, V, or I elements were found in the SPICE file.');

  const opampSupplyNodes = new Set<string>();
  elements.forEach(element => {
    if (!SUPPORTED_OPAMPS[element.properties.model?.toUpperCase?.() || '']) return;
    if (element.portNodes?.['v+']) opampSupplyNodes.add(element.portNodes['v+'].toLowerCase());
    if (element.portNodes?.['v-']) opampSupplyNodes.add(element.portNodes['v-'].toLowerCase());
  });

  const foldedRails = new Map<string, { name: string; definitionType: string; voltage: string; node: string }>();
  const retainedElements = elements.filter(element => {
    if (element.definitionType !== 'voltage_dc') return true;
    if (String(element.properties.ac_magnitude || '0') !== '0') return true;

    const positiveNode = element.nodes[0];
    const negativeNode = element.nodes[1];
    let railNode = '';
    let railName = '';
    let voltage = String(element.properties.voltage || '');

    if (negativeNode === '0' && POWER_RAIL_TYPES[positiveNode.toUpperCase()]) {
      railNode = positiveNode;
      railName = positiveNode.toUpperCase();
    } else if (positiveNode === '0' && POWER_RAIL_TYPES[negativeNode.toUpperCase()]) {
      railNode = negativeNode;
      railName = negativeNode.toUpperCase();
      const numericVoltage = Number.parseFloat(voltage);
      if (!Number.isNaN(numericVoltage)) voltage = String(-numericVoltage);
    }

    if (!railNode || !opampSupplyNodes.has(railNode.toLowerCase())) return true;
    const key = railName.toLowerCase();
    if (!foldedRails.has(key)) {
      foldedRails.set(key, {
        name: railName,
        definitionType: POWER_RAIL_TYPES[railName],
        voltage,
        node: railNode
      });
    }
    return false;
  });
  elements.splice(0, elements.length, ...retainedElements);

  if (!simulationConfig) {
    warnings.push('No supported .TRAN or .AC directive was found; default transient settings were used.');
    simulationConfig = normalizeSimulationConfig(null);
  }

  const nameCounts = new Map<string, number>();
  elements.forEach(element => nameCounts.set(element.name.toLowerCase(), (nameCounts.get(element.name.toLowerCase()) || 0) + 1));
  nameCounts.forEach((count, name) => {
    if (count > 1) warnings.push(`${name}: duplicate designator; later mapping may be ambiguous.`);
  });

  const components: CircuitComponent[] = [];
  const terminals: Terminal[] = [];
  const elementNodes = new Map<string, string[]>();

  elements.forEach(element => {
    const definition = getDefinition(element.definitionType);
    if (!definition) {
      warnings.push(`${element.name}: no symbol definition for ${element.definitionType}.`);
      return;
    }
    const componentId = crypto.randomUUID();
    const properties = { ...definition.defaultProperties, ...element.properties };
    const component: CircuitComponent = {
      id: componentId,
      designator: element.name,
      definitionType: element.definitionType,
      x: 0,
      y: 0,
      rotation: 0,
      properties
    };
    components.push(component);
    elementNodes.set(element.name, element.nodes);

    if (element.portNodes) {
      Object.entries(element.portNodes).forEach(([portId, node]) => {
        terminals.push({ componentId, portId, node });
      });
    } else {
      const portIds = definition.ports.map(port => port.id);
      element.nodes.forEach((node, index) => {
        if (!portIds[index]) {
          warnings.push(`${element.name}: more SPICE nodes than symbol pins; extra node ${node} ignored.`);
          return;
        }
        terminals.push({ componentId, portId: portIds[index], node });
      });
    }
  });

  foldedRails.forEach((rail, index) => {
    if (!terminals.some(terminal => terminal.node.toLowerCase() === rail.node.toLowerCase())) return;
    const definition = getDefinition(rail.definitionType);
    if (!definition) return;
    const componentId = crypto.randomUUID();
    components.push({
      id: componentId,
      designator: `PWR${index + 1}`,
      definitionType: rail.definitionType,
      x: 0,
      y: 0,
      rotation: 0,
      properties: {
        ...definition.defaultProperties,
        netName: rail.name,
        voltage: rail.voltage
      }
    });
    terminals.push({ componentId, portId: '1', node: rail.node });
  });

  applyInitialConditionDirectives(initialConditionDirectives, components, elementNodes, warnings);
  const layout = autoLayout(components, terminals, warnings);
  const nodeSet = new Set(terminals.map(terminal => terminal.node));
  const importedSpice: ImportedSpiceSource = {
    fileName,
    text,
    importedAt: new Date().toISOString(),
    warnings
  };
  const finalConfig = simulationConfig;
  const cleanedWires = cleanCircuitWires({
    components: layout.components,
    definitions: COMPONENT_LIBRARY,
    wires: layout.wires
  });
  if (cleanedWires.unresolvedOverlaps.length > 0) {
    warnings.push(`${cleanedWires.unresolvedOverlaps.length} different-net wire overlap(s) could not be resolved automatically.`);
  }

  return {
    components: layout.components,
    wires: cleanedWires.wires,
    simulationConfig: finalConfig,
    viewport: layout.viewport,
    importedSpice,
    summary: {
      fileName,
      componentCount: layout.components.filter(component => component.definitionType !== 'gnd').length,
      wireCount: cleanedWires.wires.length,
      nodeCount: nodeSet.size,
      analysisType: finalConfig.type,
      usesUic: finalConfig.transient.uic === true,
      warnings
    }
  };
};
