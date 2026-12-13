import { CircuitComponent, ComponentDefinition, NetlistResult, ProbePreview, Wire, XY } from '../types';
import { calculatePortPosition } from './circuitUtils';
import { getVoltagePreviewPorts } from './probePreview';

export interface ProbeMarkerLayout {
  kind: 'voltage' | 'current';
  variable: string;
  anchor: XY;
  badge: XY;
  orientation: 'horizontal' | 'vertical';
}

const midpoint = (a: XY, b: XY): XY => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

const findVoltageMarker = (
  nodes: string[],
  components: CircuitComponent[],
  definitions: ComponentDefinition[],
  wires: Wire[],
  netlist: NetlistResult | null
): { anchor: XY; orientation: 'horizontal' | 'vertical' } | null => {
  if (!netlist || nodes.length === 0) return null;
  const targetNode = nodes[0].toLowerCase();
  let bestSegment: { start: XY; end: XY; length: number; orientation: 'horizontal' | 'vertical' } | null = null;

  wires.forEach(wire => {
    const sourceNode = netlist.nodeMap.get(`${wire.sourceComponentId}:${wire.sourcePortId}`);
    const destNode = netlist.nodeMap.get(`${wire.destComponentId}:${wire.destPortId}`);
    if (sourceNode?.toLowerCase() !== targetNode && destNode?.toLowerCase() !== targetNode) return;
    const source = components.find(item => item.id === wire.sourceComponentId);
    const dest = components.find(item => item.id === wire.destComponentId);
    if (!source || !dest) return;
    const start = calculatePortPosition(source, wire.sourcePortId, definitions);
    const end = calculatePortPosition(dest, wire.destPortId, definitions);
    if (!start || !end) return;
    const fullPoints = [start, ...(wire.points || []), end];
    for (let index = 0; index < fullPoints.length - 1; index += 1) {
      const a = fullPoints[index];
      const b = fullPoints[index + 1];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length < 20 || (bestSegment && bestSegment.length >= length)) continue;
      bestSegment = {
        start: a,
        end: b,
        length,
        orientation: Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? 'horizontal' : 'vertical'
      };
    }
  });

  if (bestSegment) {
    return { anchor: midpoint(bestSegment.start, bestSegment.end), orientation: bestSegment.orientation };
  }

  const ports = getVoltagePreviewPorts(nodes, components, definitions, netlist);
  const fallback = ports
    .map(port => calculatePortPosition(port.component, port.portId, definitions))
    .find((point): point is XY => point !== null);
  return fallback ? { anchor: fallback, orientation: 'horizontal' } : null;
};

export const buildProbeMarkerLayout = (
  preview: ProbePreview,
  components: CircuitComponent[],
  definitions: ComponentDefinition[],
  wires: Wire[],
  netlist: NetlistResult | null
): ProbeMarkerLayout | null => {
  if (preview.kind === 'current') {
    const component = components.find(item => item.id === preview.componentId);
    if (!component) return null;
    return {
      kind: 'current',
      variable: preview.variable,
      anchor: { x: component.x + 34, y: component.y - 18 },
      badge: { x: component.x + 62, y: component.y - 48 },
      orientation: 'horizontal'
    };
  }

  const position = findVoltageMarker(preview.nodes, components, definitions, wires, netlist);
  if (!position) return null;
  return {
    kind: 'voltage',
    variable: preview.variable,
    anchor: position.anchor,
    badge: position.orientation === 'horizontal'
      ? { x: position.anchor.x, y: position.anchor.y - 34 }
      : { x: position.anchor.x + 36, y: position.anchor.y },
    orientation: position.orientation
  };
};
