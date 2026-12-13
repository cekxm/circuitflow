import { CircuitComponent, ComponentDefinition, Wire, XY } from '../types';
import { calculatePortPosition } from './circuitUtils';
import { Rect, segmentIntersectsRect } from './geometryCollision';

export interface ComponentLabelSpec {
  kind: 'name' | 'parameter' | 'type';
  text: string;
  fontSize: number;
}

export interface ComponentLabelPosition extends ComponentLabelSpec {
  x: number;
  y: number;
  textAnchor: 'start' | 'middle' | 'end';
}

const textWidth = (text: string, fontSize: number): number => Math.max(12, text.length * fontSize * 0.62) + 6;

const toRect = (
  component: CircuitComponent,
  label: { x: number; y: number; textAnchor: ComponentLabelPosition['textAnchor']; text: string; fontSize: number }
): Rect => {
  const width = textWidth(label.text, label.fontSize);
  const centerX = component.x + label.x;
  const centerY = component.y + label.y;
  const left = label.textAnchor === 'middle'
    ? centerX - width / 2
    : label.textAnchor === 'end'
      ? centerX - width
      : centerX;
  return {
    left,
    right: left + width,
    top: centerY - label.fontSize,
    bottom: centerY + 3
  };
};

const rectsOverlap = (a: Rect, b: Rect): boolean =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

const buildVerticalPositions = (
  definition: ComponentDefinition,
  labels: ComponentLabelSpec[]
): Array<Omit<ComponentLabelPosition, 'kind' | 'text' | 'fontSize'>> => {
  const isGround = definition.symbol === 'gnd';
  const isPowerPort = definition.symbol === 'power_port';
  const centers = isGround
    ? [34, 47, 60]
    : isPowerPort
      ? [-24, -37, -50]
      : [-40, 42, 54];
  return labels.map((_, index) => ({
    x: 0,
    y: centers[Math.min(index, centers.length - 1)],
    textAnchor: 'middle' as const
  }));
};

const buildHorizontalPositions = (
  definition: ComponentDefinition,
  labels: ComponentLabelSpec[]
): Array<Omit<ComponentLabelPosition, 'kind' | 'text' | 'fontSize'>> => {
  const isGround = definition.symbol === 'gnd';
  const isPowerPort = definition.symbol === 'power_port';
  const leftX = isGround ? -28 : -50;
  const rightX = isGround ? 28 : 50;
  return labels.map((label, index) => index === 0
    ? { x: leftX, y: isGround || isPowerPort ? 2 : -4, textAnchor: 'end' as const }
    : { x: rightX, y: (isGround || isPowerPort ? 2 : -4) + (index - 1) * 14, textAnchor: 'start' as const }
  );
};

const scoreLayout = (
  component: CircuitComponent,
  definition: ComponentDefinition,
  labels: ComponentLabelSpec[],
  positions: Array<Omit<ComponentLabelPosition, 'kind' | 'text' | 'fontSize'>>,
  components: CircuitComponent[],
  wires: Wire[],
  definitions: ComponentDefinition[]
): number => {
  const rects = labels.map((label, index) => toRect(component, { ...label, ...positions[index] }));
  const segments: Array<{ a: XY; b: XY }> = [];

  wires.forEach(wire => {
    const source = components.find(item => item.id === wire.sourceComponentId);
    const dest = components.find(item => item.id === wire.destComponentId);
    if (!source || !dest) return;
    const start = calculatePortPosition(source, wire.sourcePortId, definitions);
    const end = calculatePortPosition(dest, wire.destPortId, definitions);
    if (!start || !end) return;
    const points = [start, ...(wire.points || []), end];
    for (let index = 0; index < points.length - 1; index += 1) {
      segments.push({ a: points[index], b: points[index + 1] });
    }
  });

  let score = 0;
  rects.forEach(rect => {
    segments.forEach(segment => {
      if (segmentIntersectsRect(segment.a, segment.b, rect)) score += 4;
    });
    components.forEach(other => {
      if (other.id === component.id) return;
      const otherRect = { left: other.x - 50, right: other.x + 50, top: other.y - 50, bottom: other.y + 50 };
      if (rectsOverlap(rect, otherRect)) score += 2;
    });
  });
  return score;
};

export const getComponentLabelLayout = (
  component: CircuitComponent,
  definition: ComponentDefinition,
  labels: ComponentLabelSpec[],
  components: CircuitComponent[],
  wires: Wire[],
  definitions: ComponentDefinition[]
): { arrangement: 'vertical' | 'horizontal'; positions: ComponentLabelPosition[] } => {
  const vertical = buildVerticalPositions(definition, labels);
  const horizontal = buildHorizontalPositions(definition, labels);
  const verticalScore = scoreLayout(component, definition, labels, vertical, components, wires, definitions);
  const horizontalScore = scoreLayout(component, definition, labels, horizontal, components, wires, definitions);
  const arrangement = horizontalScore < verticalScore ? 'horizontal' : 'vertical';
  const positions = (arrangement === 'horizontal' ? horizontal : vertical).map((position, index) => ({
    ...labels[index],
    ...position
  }));
  return { arrangement, positions };
};
