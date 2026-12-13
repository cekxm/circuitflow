import React from 'react';
import { ProbePreview } from '../../../types';
import { useCircuit } from '../../../context/CircuitContext';
import { COMPONENT_LIBRARY } from '../../../constants';
import { calculatePortPosition } from '../../../services/circuitUtils';
import { getVoltagePreviewPorts } from '../../../services/probePreview';
import { buildProbeMarkerLayout } from '../../../services/probeMarker';
import { ProbeMarker } from './ProbeMarker';

interface ProbePreviewLayerProps {
  preview: ProbePreview | null;
}

export const ProbePreviewLayer: React.FC<ProbePreviewLayerProps> = ({ preview }) => {
  const { components, customDefinitions, wires, lastNetlistResult, probeAliases } = useCircuit();
  if (!preview) return null;

  const definitions = [...COMPONENT_LIBRARY, ...customDefinitions];
  if (preview.kind === 'current') {
    const component = components.find(item => item.id === preview.componentId);
    if (!component) return null;
    const markerLayout = buildProbeMarkerLayout(preview, components, definitions, wires, lastNetlistResult);
    if (!markerLayout) return null;
    return (
      <g pointerEvents="none">
        <rect
          x={component.x - 50}
          y={component.y - 50}
          width="100"
          height="100"
          rx="8"
          fill="#d97706"
          fillOpacity="0.08"
          stroke="#d97706"
          strokeWidth="2.5"
          strokeDasharray="6 3"
          vectorEffect="non-scaling-stroke"
        />
        <ProbeMarker layout={markerLayout} label={probeAliases[preview.variable] || preview.variable} />
      </g>
    );
  }

  const ports = getVoltagePreviewPorts(preview.nodes, components, definitions, lastNetlistResult);
  const nodeColors = new Map<string, string>();
  preview.nodes.forEach((node, index) => nodeColors.set(node.toLowerCase(), index === 0 ? '#38bdf8' : '#22d3ee'));

  const highlightedWires: Array<{ id: string; points: string; color: string }> = [];
  wires.forEach(wire => {
    const sourceNode = lastNetlistResult?.nodeMap.get(`${wire.sourceComponentId}:${wire.sourcePortId}`);
    const destNode = lastNetlistResult?.nodeMap.get(`${wire.destComponentId}:${wire.destPortId}`);
    if (!sourceNode || !destNode) return;
    const matchingNode = preview.nodes.find(node => {
      const normalized = node.toLowerCase();
      return sourceNode.toLowerCase() === normalized || destNode.toLowerCase() === normalized;
    });
    if (!matchingNode) return;
    const source = components.find(item => item.id === wire.sourceComponentId);
    const dest = components.find(item => item.id === wire.destComponentId);
    if (!source || !dest) return;
    const start = calculatePortPosition(source, wire.sourcePortId, definitions);
    const end = calculatePortPosition(dest, wire.destPortId, definitions);
    if (!start || !end) return;
    const points = [start, ...(wire.points || []), end].map(point => `${point.x},${point.y}`).join(' ');
    highlightedWires.push({ id: wire.id, points, color: nodeColors.get(matchingNode.toLowerCase()) || '#38bdf8' });
  });

  const portPoints = ports.map(port => ({
    ...port,
    point: calculatePortPosition(port.component, port.portId, definitions)
  })).filter(entry => entry.point !== null);
  const markerLayout = buildProbeMarkerLayout(preview, components, definitions, wires, lastNetlistResult);

  return (
    <g pointerEvents="none">
      {highlightedWires.map(wire => (
        <polyline
          key={wire.id}
          points={wire.points}
          fill="none"
          stroke={wire.color}
          strokeWidth="5"
          strokeOpacity="0.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {portPoints.map((entry, index) => entry.point && (
        <circle
          key={`${entry.component.id}:${entry.portId}:${index}`}
          cx={entry.point.x}
          cy={entry.point.y}
          r="7"
          fill={nodeColors.get(entry.node.toLowerCase()) || '#38bdf8'}
          fillOpacity="0.25"
          stroke={nodeColors.get(entry.node.toLowerCase()) || '#38bdf8'}
          strokeWidth="2.5"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {markerLayout && <ProbeMarker layout={markerLayout} label={probeAliases[preview.variable] || preview.variable} />}
    </g>
  );
};
