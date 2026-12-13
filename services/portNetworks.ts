import { CircuitComponent, Wire } from '../types';
import { collectPowerNets } from './powerNets';

export const portKey = (componentId: string, portId: string) => `${componentId}:${portId}`;

class PortUnionFind {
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

  union(a: string, b: string) {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA !== rootB) this.parent.set(rootA, rootB);
  }
}

export interface PortNetMap {
  get(componentId: string, portId: string): string;
}

export const buildPortNetMap = (components: CircuitComponent[], wires: Wire[]): PortNetMap => {
  const unionFind = new PortUnionFind();

  wires.forEach(wire => {
    unionFind.union(
      portKey(wire.sourceComponentId, wire.sourcePortId),
      portKey(wire.destComponentId, wire.destPortId)
    );
  });

  const groundKeys = components
    .filter(component => component.definitionType === 'gnd')
    .map(component => portKey(component.id, '1'));
  groundKeys.slice(1).forEach(key => unionFind.union(groundKeys[0], key));

  collectPowerNets(components).nets.forEach(net => {
    const keys = net.components.map(component => portKey(component.id, '1'));
    keys.slice(1).forEach(key => unionFind.union(keys[0], key));
  });

  return {
    get: (componentId, portId) => unionFind.find(portKey(componentId, portId))
  };
};
