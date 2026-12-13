import { CircuitComponent, ComponentDefinition } from '../types';

export interface ComponentDisplayOptions {
  showParameters: boolean;
  showType: boolean;
}

const getOptions = (component: CircuitComponent): ComponentDisplayOptions => ({
  showParameters: component.displayOptions?.showParameters !== false,
  showType: component.displayOptions?.showType === true
});

export const getComponentDisplayOptions = getOptions;

export const getPrimaryComponentParameter = (
  component: CircuitComponent,
  definition: ComponentDefinition
): { key: string; value: string } | null => {
  const keys = Object.keys(definition.defaultProperties);
  const orderedKeys = definition.symbol === 'power_port'
    ? [...keys.filter(key => key === 'voltage'), ...keys.filter(key => key !== 'voltage')]
    : keys;

  for (const key of orderedKeys) {
    const value = component.properties[key] ?? definition.defaultProperties[key];
    if (value !== undefined && String(value).trim() !== '') {
      return { key, value: String(value) };
    }
  }

  return null;
};

export const COMPONENT_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

export const validateComponentDesignator = (
  candidate: string,
  componentId: string,
  components: CircuitComponent[]
): string | null => {
  const next = candidate.trim();
  if (!COMPONENT_NAME_PATTERN.test(next)) {
    return 'Use a letter first, then letters, numbers, or underscores.';
  }
  if (components.some(component =>
    component.id !== componentId && component.designator.toLowerCase() === next.toLowerCase()
  )) {
    return 'That component name is already in use.';
  }
  return null;
};
