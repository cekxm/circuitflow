import { CircuitComponent, ComponentDefinition, NetlistResult, ProbePreview } from '../types';

const normalize = (value: string): string => value.toLowerCase().replace(/\s/g, '');

const getSpiceName = (component: CircuitComponent, netlist: NetlistResult | null): string | null =>
  netlist?.componentMap.get(component.id) || null;

export const resolveProbePreview = (
  variable: string,
  components: CircuitComponent[],
  netlist: NetlistResult | null
): ProbePreview | null => {
  const voltageMatch = variable.match(/^v(?:db|p)?\(([^)]+)\)$/i);
  if (voltageMatch) {
    const nodes = voltageMatch[1]
      .split(',')
      .map(node => node.trim())
      .filter(Boolean);
    if (nodes.length === 0 || nodes.some(node => ['time', 'frequency'].includes(normalize(node)))) return null;
    if (!netlist) return null;
    const availableNodes = new Set([...netlist.nodeMap.values()].map(normalize));
    if (nodes.some(node => !availableNodes.has(normalize(node)))) return null;
    return { kind: 'voltage', variable, nodes };
  }

  const sourceCurrent = variable.match(/^i\(([^)]+)\)$/i);
  const deviceVariable = variable.match(/^@([^\[]+)\[/i);
  const spiceName = (sourceCurrent?.[1] || deviceVariable?.[1] || '').trim();
  if (!spiceName || !netlist) return null;

  const componentId = [...netlist.componentMap.entries()]
    .find(([, name]) => normalize(name) === normalize(spiceName))?.[0];
  if (!componentId) return null;
  const component = components.find(item => item.id === componentId);
  if (!component) return null;

  return { kind: 'current', variable, componentId };
};

export const getVoltagePreviewPorts = (
  nodes: string[],
  components: CircuitComponent[],
  definitions: ComponentDefinition[],
  netlist: NetlistResult | null
): Array<{ component: CircuitComponent; portId: string; node: string }> => {
  if (!netlist) return [];
  const nodeSet = new Set(nodes.map(normalize));
  return [...netlist.nodeMap.entries()].flatMap(([portKey, node]) => {
    if (!nodeSet.has(normalize(node))) return [];
    const [componentId, portId] = portKey.split(':');
    const component = components.find(item => item.id === componentId);
    if (!component) return [];
    const definition = definitions.find(item => item.type === component.definitionType);
    if (!definition?.ports.some(port => port.id === portId)) return [];
    return [{ component, portId, node }];
  });
};

export const getSpiceNameForComponent = getSpiceName;
