import assert from 'node:assert/strict';
import { normalizeRedundantWires } from '../services/wireNormalization';
import { Wire } from '../types';

const wire = (
  id: string,
  sourceComponentId: string,
  sourcePortId: string,
  destComponentId: string,
  destPortId: string,
  points = [] as Wire['points']
): Wire => ({
  id,
  sourceComponentId,
  sourcePortId,
  destComponentId,
  destPortId,
  points
});

const duplicate = normalizeRedundantWires([
  wire('direct', 'a', '1', 'b', '1', [{ x: 10, y: 0 }]),
  wire('duplicate', 'a', '1', 'b', '1', [{ x: 0, y: 10 }, { x: 10, y: 10 }])
]);
assert.equal(duplicate.wires.length, 1, 'Parallel wires between the same ports should collapse to one');
assert.equal(duplicate.wires[0].id, 'direct');

const parallelBranch = normalizeRedundantWires([
  wire('ab', 'a', '1', 'b', '1', [{ x: 10, y: 0 }]),
  wire('bc', 'b', '1', 'c', '1', [{ x: 20, y: 0 }]),
  wire('ac', 'a', '1', 'c', '1', [{ x: 15, y: 20 }])
]);
assert.equal(parallelBranch.wires.length, 2, 'A redundant parallel branch without components should be removed');
assert.equal(parallelBranch.removedWireIds.length, 1, 'Exactly one cycle-closing wire should be removed');

const tree = normalizeRedundantWires([
  wire('ab', 'a', '1', 'b', '1'),
  wire('ac', 'a', '1', 'c', '1'),
  wire('ad', 'a', '1', 'd', '1')
]);
assert.equal(tree.wires.length, 3, 'Non-redundant branches must be preserved');

console.log(JSON.stringify({
  duplicateRemoved: duplicate.removedWireIds,
  parallelBranchRemoved: parallelBranch.removedWireIds,
  treeWireCount: tree.wires.length
}, null, 2));
