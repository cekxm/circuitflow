import { CircuitComponent } from '../types';

export const POWER_PORT_TYPES = new Set([
  'power_vcc',
  'power_vee',
  'power_vdd',
  'power_vss'
]);

export interface PowerNet {
  key: string;
  name: string;
  voltage: string;
  components: CircuitComponent[];
}

export interface PowerNetCollection {
  nets: PowerNet[];
  issues: string[];
}

export const isPowerPortComponent = (component: CircuitComponent): boolean =>
  POWER_PORT_TYPES.has(component.definitionType);

const isValidNetName = (name: string): boolean => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);

const parseRailVoltage = (value: string): number => Number.parseFloat(value.trim().replace(/v$/i, ''));

export const collectPowerNets = (components: CircuitComponent[]): PowerNetCollection => {
  const nets = new Map<string, PowerNet>();
  const issues: string[] = [];

  components.filter(isPowerPortComponent).forEach(component => {
    const name = String(component.properties.netName ?? '').trim();
    const voltage = String(component.properties.voltage ?? '').trim();

    if (!isValidNetName(name)) {
      issues.push(`${component.designator}: power net name "${name}" must start with a letter or underscore and contain only letters, numbers, and underscores.`);
      return;
    }
    const numericVoltage = parseRailVoltage(voltage);
    if (!voltage || Number.isNaN(numericVoltage)) {
      issues.push(`${component.designator}: power net ${name} needs a numeric voltage.`);
      return;
    }

    const key = name.toLowerCase();
    const existing = nets.get(key);
    if (!existing) {
      nets.set(key, { key, name, voltage, components: [component] });
      return;
    }

    if (Math.abs(parseRailVoltage(existing.voltage) - numericVoltage) > 1e-9) {
      issues.push(`Power net ${existing.name} has conflicting voltages: ${existing.voltage} V and ${voltage} V.`);
    }
    existing.components.push(component);
  });

  return { nets: [...nets.values()], issues };
};
