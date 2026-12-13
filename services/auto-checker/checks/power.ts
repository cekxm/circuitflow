import { DesignIssue, DesignRuleCheck } from '../types';
import { collectPowerNets, isPowerPortComponent } from '../../powerNets';

export const checkPowerPorts: DesignRuleCheck = (components, wires) => {
  const issues: DesignIssue[] = [];
  const powerComponents = components.filter(isPowerPortComponent);
  const connectedPorts = new Set<string>();

  wires.forEach(wire => {
    connectedPorts.add(`${wire.sourceComponentId}:${wire.sourcePortId}`);
    connectedPorts.add(`${wire.destComponentId}:${wire.destPortId}`);
  });

  collectPowerNets(components).issues.forEach((message, index) => {
    issues.push({
      id: `power-net-conflict-${index}`,
      rule: 'Power Net',
      severity: 'error',
      message
    });
  });

  powerComponents.forEach(component => {
    if (!connectedPorts.has(`${component.id}:1`)) {
      issues.push({
        id: `floating-power-${component.id}`,
        rule: 'Power Net',
        severity: 'warning',
        message: `${component.designator} (${String(component.properties.netName)}) is not connected to a component pin.`,
        componentId: component.id,
        location: { x: component.x, y: component.y }
      });
    }
  });

  return issues;
};
