import { Wire } from '../types';
import { portKey } from './portNetworks';

class WireUnionFind {
  private parent = new Map<string, string>();

  find(key: string): string {
    if (!this.parent.has(key)) {
      this.parent.set(key, key);
      return key;
    }

    let root = key;
    while (this.parent.get(root) !== root) {
      root = this.parent.get(root)!;
    }

    let current = key;
    while (current !== root) {
      const next = this.parent.get(current)!;
      this.parent.set(current, root);
      current = next;
    }
    return root;
  }

  union(a: string, b: string): boolean {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA === rootB) return false;
    this.parent.set(rootA, rootB);
    return true;
  }
}

const wireLength = (wire: Wire): number => {
  const points = wire.points || [];
  let length = 0;
  for (let index = 0; index < points.length - 1; index += 1) {
    length += Math.abs(points[index + 1].x - points[index].x) + Math.abs(points[index + 1].y - points[index].y);
  }
  return length;
};

export interface WireNormalizationResult {
  wires: Wire[];
  removedWireIds: string[];
}

export const normalizeRedundantWires = (wires: Wire[]): WireNormalizationResult => {
  const unionFind = new WireUnionFind();
  const kept = new Set<string>();
  const candidates = [...wires].sort((a, b) =>
    (a.points?.length || 0) - (b.points?.length || 0) ||
    wireLength(a) - wireLength(b) ||
    a.id.localeCompare(b.id)
  );

  candidates.forEach(wire => {
    const source = portKey(wire.sourceComponentId, wire.sourcePortId);
    const dest = portKey(wire.destComponentId, wire.destPortId);
    if (source === dest) return;
    if (unionFind.union(source, dest)) kept.add(wire.id);
  });

  return {
    wires: wires.filter(wire => kept.has(wire.id)),
    removedWireIds: wires.filter(wire => !kept.has(wire.id)).map(wire => wire.id)
  };
};
