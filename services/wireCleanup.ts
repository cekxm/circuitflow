import { CircuitComponent, ComponentDefinition, Wire } from '../types';
import { GRID_SIZE } from '../constants';
import { normalizeRedundantWires } from './wireNormalization';
import { resolveDifferentNetWireOverlaps } from './wireOverlapResolver';
import { WireOverlap } from './wireOverlap';

interface CleanCircuitWiresOptions {
  components: CircuitComponent[];
  definitions: ComponentDefinition[];
  wires: Wire[];
  gridSize?: number;
}

export interface CleanCircuitWiresResult {
  wires: Wire[];
  removedWireIds: string[];
  resolvedOverlaps: WireOverlap[];
  unresolvedOverlaps: WireOverlap[];
}

export const cleanCircuitWires = ({
  components,
  definitions,
  wires,
  gridSize = GRID_SIZE
}: CleanCircuitWiresOptions): CleanCircuitWiresResult => {
  const overlapResolution = resolveDifferentNetWireOverlaps({
    components,
    definitions,
    wires,
    gridSize
  });
  const normalization = normalizeRedundantWires(overlapResolution.wires);
  return {
    wires: normalization.wires,
    removedWireIds: normalization.removedWireIds,
    resolvedOverlaps: overlapResolution.resolved,
    unresolvedOverlaps: overlapResolution.unresolved
  };
};
