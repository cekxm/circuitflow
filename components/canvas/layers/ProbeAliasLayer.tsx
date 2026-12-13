import React from 'react';
import { useCircuit } from '../../../context/CircuitContext';
import { COMPONENT_LIBRARY } from '../../../constants';
import { resolveProbePreview } from '../../../services/probePreview';
import { buildProbeMarkerLayout } from '../../../services/probeMarker';
import { ProbeMarker } from './ProbeMarker';

export const ProbeAliasLayer: React.FC = () => {
  const {
    components,
    customDefinitions,
    wires,
    lastNetlistResult,
    probeAliases,
    probePreview
  } = useCircuit();
  if (!lastNetlistResult) return null;

  const definitions = [...COMPONENT_LIBRARY, ...customDefinitions];
  const occupiedPositions = new Map<string, number>();
  const markers: React.ReactNode[] = [];

  Object.entries(probeAliases).forEach(([variable, alias]) => {
    const label = alias.trim();
    if (!label || probePreview?.variable === variable) return;
    const preview = resolveProbePreview(variable, components, lastNetlistResult);
    if (!preview) return;
    const layout = buildProbeMarkerLayout(preview, components, definitions, wires, lastNetlistResult);
    if (!layout) return;
    const key = `${Math.round(layout.anchor.x)}:${Math.round(layout.anchor.y)}`;
    const offset = occupiedPositions.get(key) || 0;
    occupiedPositions.set(key, offset + 24);
    markers.push(
      <ProbeMarker
        key={`${preview.kind}-${variable}`}
        layout={{ ...layout, badge: { ...layout.badge, y: layout.badge.y - offset } }}
        label={label}
      />
    );
  });

  return <g pointerEvents="none">{markers}</g>;
};
