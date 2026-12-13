import { CircuitComponent } from '../types';

export interface ComponentSymbolBounds {
  x: number;
  y: number;
}

export const getComponentSymbolBounds = (component: CircuitComponent): ComponentSymbolBounds => {
  const vertical = component.rotation === 90 || component.rotation === 270;
  if (component.definitionType === 'resistor' || component.definitionType === 'inductor') {
    return vertical ? { x: 15, y: 40 } : { x: 40, y: 15 };
  }
  if (component.definitionType === 'capacitor') {
    return vertical ? { x: 15, y: 20 } : { x: 20, y: 15 };
  }
  if (component.definitionType === 'lm741' || component.definitionType === 'lf356') {
    return { x: 40, y: 40 };
  }
  if (component.definitionType === 'gnd') return { x: 15, y: 20 };
  if (component.definitionType.startsWith('power_')) return { x: 15, y: 20 };
  return { x: 25, y: 40 };
};
