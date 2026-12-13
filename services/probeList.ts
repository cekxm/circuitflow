import { CircuitComponent, NetlistResult } from '../types';
import { normalizeVar } from './VariableManager/Normalizers';

export interface ProbeSignalGroup {
  id: string;
  label: string;
  signals: string[];
}

export interface ProbeSignalFilter {
  showPower?: boolean;
  showFlux?: boolean;
}

const naturalCompare = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

const getNodeFromVoltageVariable = (variable: string): string | null => {
  const match = variable.match(/^v(?:db|p)?\(([^)]+)\)$/i);
  return match?.[1]?.split(',')[0]?.trim() || null;
};

const getSpiceNameFromVariable = (variable: string): string | null => {
  const sourceCurrent = variable.match(/^i\(([^)]+)\)$/i);
  if (sourceCurrent) return sourceCurrent[1].trim();
  const deviceVariable = variable.match(/^@([^\[]+)\[/i);
  return deviceVariable?.[1]?.trim() || null;
};

export const buildProbeSignalGroups = (
  variables: string[],
  components: CircuitComponent[],
  netlist: NetlistResult | null,
  xAxisVariable?: string,
  filter: ProbeSignalFilter = {}
): ProbeSignalGroup[] => {
  const excluded = new Set(['time', 'frequency']);
  if (xAxisVariable) excluded.add(normalizeVar(xAxisVariable));

  const sortedComponents = [...components].sort((a, b) => naturalCompare(a.designator, b.designator));
  const groups = new Map<string, ProbeSignalGroup>();
  const spiceNameToComponent = new Map<string, CircuitComponent>();

  if (netlist) {
    netlist.componentMap.forEach((spiceName, componentId) => {
      const component = components.find(item => item.id === componentId);
      if (component) spiceNameToComponent.set(spiceName.toLowerCase(), component);
    });
  }

  const nodeToComponent = new Map<string, CircuitComponent>();
  if (netlist) {
    sortedComponents.forEach(component => {
      netlist.nodeMap.forEach((node, portKey) => {
        if (!portKey.startsWith(`${component.id}:`)) return;
        const key = node.toLowerCase();
        if (!nodeToComponent.has(key)) nodeToComponent.set(key, component);
      });
    });
  }

  const addSignal = (group: ProbeSignalGroup, variable: string) => {
    if (!group.signals.some(item => normalizeVar(item) === normalizeVar(variable))) {
      group.signals.push(variable);
    }
  };

  variables.forEach(variable => {
    if (excluded.has(normalizeVar(variable))) return;
    if (!filter.showPower && /\[p\]/i.test(variable)) return;
    if (!filter.showFlux && /\[flux\]/i.test(variable)) return;

    const spiceName = getSpiceNameFromVariable(variable);
    const node = getNodeFromVoltageVariable(variable);
    const component = spiceName
      ? spiceNameToComponent.get(spiceName.toLowerCase())
      : node
        ? nodeToComponent.get(node.toLowerCase())
        : undefined;

    const id = component?.id || 'other';
    const label = component ? `${component.designator} · ${component.definitionType}` : 'Nets / Other';
    const group = groups.get(id) || { id, label, signals: [] };
    addSignal(group, variable);
    groups.set(id, group);
  });

  const ordered: ProbeSignalGroup[] = [];
  sortedComponents.forEach(component => {
    const group = groups.get(component.id);
    if (!group || group.signals.length === 0) return;
    group.signals.sort(naturalCompare);
    ordered.push(group);
  });

  const other = groups.get('other');
  if (other?.signals.length) {
    other.signals.sort(naturalCompare);
    ordered.push(other);
  }

  return ordered;
};
