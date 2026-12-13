import {
  CircuitComponent,
  CircuitFlowProjectV1,
  CircuitReport,
  ComponentDefinition,
  SavedSimulationResult,
  SimulationConfig,
  SimulationData,
  ViewportTransform,
  VirtualGrid,
  Wire
} from '../types';
import { normalizeSimulationConfig } from '../simulation/defaults';

const PROJECT_FORMAT = 'circuitflow-project';
const PROJECT_SCHEMA_VERSION = 1;

interface CreateProjectOptions {
  name: string;
  components: CircuitComponent[];
  wires: Wire[];
  grids: VirtualGrid[];
  viewport: ViewportTransform;
  customDefinitions: ComponentDefinition[];
  reports: CircuitReport[];
  probeAliases?: Record<string, string>;
  simulationConfig: SimulationConfig;
  netlist: string;
  importedSpice?: { fileName: string; text: string } | null;
  results?: SimulationData | null;
  resultsFingerprint?: string | null;
  createdAt?: string;
}

export interface ProjectLoadResult {
  project: CircuitFlowProjectV1;
  warnings: string[];
  legacy: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const stableValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!isRecord(value)) return value;

  return Object.keys(value)
    .sort()
    .reduce<Record<string, unknown>>((result, key) => {
      result[key] = stableValue(value[key]);
      return result;
    }, {});
};

const hashString = (value: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
};

export const calculateCircuitFingerprint = (
  components: CircuitComponent[],
  wires: Wire[],
  simulationConfig: SimulationConfig,
  customDefinitions: ComponentDefinition[] = []
): string => {
  const canonical = {
    components: components.map(component => ({
      id: component.id,
      designator: component.designator,
      definitionType: component.definitionType,
      properties: stableValue(component.properties)
    })),
    wires: wires
      .map(wire => {
        const endpoints = [
          { componentId: wire.sourceComponentId, portId: wire.sourcePortId },
          { componentId: wire.destComponentId, portId: wire.destPortId }
        ].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
        return { endpoints };
      })
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    simulation: normalizeSimulationConfig(simulationConfig),
    customDefinitions: customDefinitions.map(definition => ({
      type: definition.type,
      defaultProperties: stableValue(definition.defaultProperties),
      ports: definition.ports
    }))
  };

  return hashString(JSON.stringify(stableValue(canonical)));
};

export const createProjectFile = (options: CreateProjectOptions): CircuitFlowProjectV1 => {
  const now = new Date().toISOString();
  const config = normalizeSimulationConfig(options.simulationConfig);
  const fingerprint = calculateCircuitFingerprint(
    options.components,
    options.wires,
    config,
    options.customDefinitions
  );

  const results: SavedSimulationResult | undefined = options.results
    ? {
        savedAt: now,
        fingerprint: options.resultsFingerprint || fingerprint,
        data: options.results
      }
    : undefined;

  return {
    format: PROJECT_FORMAT,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    meta: {
      name: options.name.trim() || 'Untitled Circuit',
      createdAt: options.createdAt || now,
      updatedAt: now
    },
    schematic: {
      components: options.components,
      wires: options.wires,
      grids: options.grids,
      viewport: options.viewport,
      customDefinitions: options.customDefinitions,
      reports: options.reports,
      probeAliases: options.probeAliases || {}
    },
    simulation: {
      engine: 'ngspice',
      config
    },
    spice: {
      source: options.importedSpice ? 'imported' : 'generated',
      sourceFileName: options.importedSpice?.fileName,
      text: options.importedSpice?.text || options.netlist,
      netlist: options.netlist,
      fingerprint
    },
    results
  };
};

const validateProjectShape = (value: Record<string, unknown>): value is Record<string, any> => {
  const schematic = value.schematic;
  const simulation = value.simulation;
  const spice = value.spice;

  return isRecord(schematic)
    && Array.isArray(schematic.components)
    && Array.isArray(schematic.wires)
    && isRecord(simulation)
    && isRecord(simulation.config)
    && isRecord(spice)
    && typeof spice.text === 'string';
};

const validateSavedResults = (value: unknown): SavedSimulationResult | undefined => {
  if (!isRecord(value) || !isRecord(value.data)) return undefined;
  const data = value.data;
  if (!Array.isArray(data.variables) || !Array.isArray(data.data)) return undefined;
  if (typeof value.fingerprint !== 'string' || typeof value.savedAt !== 'string') return undefined;

  return value as unknown as SavedSimulationResult;
};

const normalizeProject = (raw: Record<string, any>, warnings: string[]): CircuitFlowProjectV1 => {
  const schematic = raw.schematic;
  const simulation = raw.simulation;
  const spice = raw.spice;
  const results = validateSavedResults(raw.results);
  if (raw.results && !results) warnings.push('Saved simulation results were ignored because their structure is invalid.');

  return {
    format: PROJECT_FORMAT,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : undefined,
    meta: {
      name: typeof raw.meta?.name === 'string' ? raw.meta.name : 'Untitled Circuit',
      description: typeof raw.meta?.description === 'string' ? raw.meta.description : undefined,
      createdAt: typeof raw.meta?.createdAt === 'string' ? raw.meta.createdAt : new Date().toISOString(),
      updatedAt: typeof raw.meta?.updatedAt === 'string' ? raw.meta.updatedAt : new Date().toISOString()
    },
    schematic: {
      components: schematic.components as CircuitComponent[],
      wires: schematic.wires as Wire[],
      grids: Array.isArray(schematic.grids) ? schematic.grids as VirtualGrid[] : [],
      viewport: isRecord(schematic.viewport)
        ? schematic.viewport as unknown as ViewportTransform
        : { x: 0, y: 0, k: 1 },
      customDefinitions: Array.isArray(schematic.customDefinitions)
        ? schematic.customDefinitions as ComponentDefinition[]
        : [],
      reports: Array.isArray(schematic.reports) ? schematic.reports as CircuitReport[] : [],
      probeAliases: isRecord(schematic.probeAliases)
        ? Object.fromEntries(
            Object.entries(schematic.probeAliases).filter(([, value]) => typeof value === 'string')
          ) as Record<string, string>
        : {}
    },
    simulation: {
      engine: 'ngspice',
      config: normalizeSimulationConfig(simulation.config as Partial<SimulationConfig>)
    },
    spice: {
      source: spice.source === 'imported' ? 'imported' : 'generated',
      sourceFileName: typeof spice.sourceFileName === 'string' ? spice.sourceFileName : undefined,
      text: typeof spice.text === 'string' ? spice.text : spice.netlist,
      netlist: typeof spice.netlist === 'string' ? spice.netlist : spice.text,
      fingerprint: typeof spice.fingerprint === 'string' ? spice.fingerprint : ''
    },
    results
  };
};

const convertLegacyCircuit = (raw: Record<string, any>, warnings: string[]): CircuitFlowProjectV1 => {
  if (!Array.isArray(raw.components) || !Array.isArray(raw.wires)) {
    throw new Error('Invalid circuit file: components and wires are required.');
  }

  warnings.push('Legacy project loaded. Simulation settings and SPICE source were not present.');
  const now = new Date().toISOString();
  return {
    format: PROJECT_FORMAT,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    meta: {
      name: typeof raw.name === 'string' ? raw.name : 'Imported Circuit',
      createdAt: typeof raw.lastModified === 'number' ? new Date(raw.lastModified).toISOString() : now,
      updatedAt: now
    },
    schematic: {
      components: raw.components,
      wires: raw.wires,
      grids: Array.isArray(raw.grids) ? raw.grids : [],
      viewport: { x: 0, y: 0, k: 1 },
      customDefinitions: Array.isArray(raw.customDefinitions) ? raw.customDefinitions : [],
      reports: Array.isArray(raw.reports) ? raw.reports : [],
      probeAliases: {}
    },
    simulation: {
      engine: 'ngspice',
      config: normalizeSimulationConfig(null)
    },
    spice: {
      source: 'generated',
      text: '',
      netlist: '',
      fingerprint: ''
    }
  };
};

export const parseProjectFile = (text: string): ProjectLoadResult => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  if (!isRecord(parsed)) throw new Error('Invalid project file.');

  if (parsed.format === PROJECT_FORMAT) {
    if (parsed.schemaVersion !== PROJECT_SCHEMA_VERSION) {
      throw new Error(`Unsupported project schema version: ${String(parsed.schemaVersion)}.`);
    }
    if (!validateProjectShape(parsed)) throw new Error('Invalid CircuitFlow project structure.');
    const warnings: string[] = [];
    return { project: normalizeProject(parsed, warnings), warnings, legacy: false };
  }

  if (typeof parsed.schemaVersion === 'number' && parsed.schemaVersion > PROJECT_SCHEMA_VERSION) {
    throw new Error(`Unsupported project schema version: ${parsed.schemaVersion}.`);
  }

  const warnings: string[] = [];
  return { project: convertLegacyCircuit(parsed, warnings), warnings, legacy: true };
};

export const serializeProjectFile = (project: CircuitFlowProjectV1): string =>
  JSON.stringify(project, null, 2);
