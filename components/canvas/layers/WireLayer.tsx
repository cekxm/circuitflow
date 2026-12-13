
import React, { useMemo } from 'react';
import { Wire as WireType, CircuitComponent } from '../../../types';
import { Wire } from '../Wire';
import { useCircuit } from '../../../context/CircuitContext';
import { COMPONENT_LIBRARY } from '../../../constants';
import { analyzeWireVisuals } from '../../../services/wireVisuals';

interface WireLayerProps {
  wires: WireType[];
  components: CircuitComponent[];
}

export const WireLayer: React.FC<WireLayerProps> = ({ wires, components }) => {
  const { selectedWireId, customDefinitions } = useCircuit();
  const definitions = useMemo(
    () => [...COMPONENT_LIBRARY, ...customDefinitions],
    [customDefinitions]
  );
  const visualAnalysis = useMemo(
    () => analyzeWireVisuals(wires, components, definitions),
    [wires, components, definitions]
  );

  return (
    <>
      {wires.map(wire => (
          <Wire 
            key={wire.id} 
            wire={wire} 
            components={components} 
            isSelected={selectedWireId === wire.id}
            visibleSegments={visualAnalysis.visibleSegmentsByWireId.get(wire.id)}
          />
      ))}
      <g pointerEvents="none">
        {visualAnalysis.junctions.map((junction, index) => (
          <circle
            key={`${junction.x}-${junction.y}-${index}`}
            cx={junction.x}
            cy={junction.y}
            r="4.5"
            fill="#2563eb"
            stroke="#ffffff"
            strokeWidth="1.5"
          />
        ))}
      </g>
    </>
  );
};
