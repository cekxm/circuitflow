import React from 'react';
import { CircuitComponent, ComponentDefinition, ToolType } from '../../types';
import { COMPONENT_LIBRARY } from '../../constants';
import { useCircuit } from '../../context/CircuitContext';
import { useDelete } from '../../hooks/useDelete';
import { SymbolShape } from './SymbolShape';
import { getComponentDisplayOptions, getPrimaryComponentParameter } from '../../services/componentDisplay';
import { ComponentLabelSpec, getComponentLabelLayout } from '../../services/labelLayout';

interface Props {
  data: CircuitComponent;
  isSelected: boolean;
  onPortClick: (compId: string, portId: string, e: React.MouseEvent) => void;
  onMouseDown: (compId: string, e: React.MouseEvent) => void;
}

export const CircuitComponentNode: React.FC<Props> = ({ data, isSelected, onPortClick, onMouseDown }) => {
  const { updateComponent, activeTool, customDefinitions, components, wires } = useCircuit();
  const { isDeleteMode, deleteItem } = useDelete();

  const definition: ComponentDefinition | undefined =
    COMPONENT_LIBRARY.find(c => c.type === data.definitionType) ||
    customDefinitions.find(c => c.type === data.definitionType);

  if (!definition) return null;

  const isMoveMode = activeTool === ToolType.MOVE;
  const isPowerPort = definition.symbol === 'power_port';
  const displayOptions = getComponentDisplayOptions(data);
  const primaryParameter = getPrimaryComponentParameter(data, definition);
  const displayName = isPowerPort
    ? String(data.properties.netName || definition.label)
    : data.designator;

  const rotate = () => {
    updateComponent(data.id, { rotation: (data.rotation + 90) % 360 });
  };

  const handleClick = (e: React.MouseEvent) => {
    if (isDeleteMode) {
      e.stopPropagation();
      deleteItem('component', data.id);
    }
  };

  const handleRightClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    rotate();
  };

  const isVertical = data.rotation === 90 || data.rotation === 270;
  const nameX = isVertical ? -58 : 0;
  const nameY = isVertical ? -4 : -55;
  const nameAnchor = isVertical ? 'end' : 'middle';
  const secondaryX = isVertical ? 58 : 0;
  const secondaryY = isVertical ? -4 : 50;
  const secondaryAnchor = isVertical ? 'start' : 'middle';
  const typeY = isVertical ? 11 : 64;

  const labelSpecs: ComponentLabelSpec[] = [{
    kind: 'name',
    text: displayName,
    fontSize: 11
  }];
  if (displayOptions.showParameters && primaryParameter) {
    labelSpecs.push({ kind: 'parameter', text: primaryParameter.value, fontSize: 10 });
  }
  if (displayOptions.showType) {
    labelSpecs.push({ kind: 'type', text: definition.label, fontSize: 9 });
  }

  const collisionLayout = getComponentLabelLayout(
    data,
    definition,
    labelSpecs,
    components,
    wires,
    [...COMPONENT_LIBRARY, ...customDefinitions]
  );
  const namePosition = collisionLayout?.positions.find(position => position.kind === 'name');
  const parameterPosition = collisionLayout?.positions.find(position => position.kind === 'parameter');
  const typePosition = collisionLayout?.positions.find(position => position.kind === 'type');

  return (
    <g
      transform={`translate(${data.x}, ${data.y})`}
      className={`group transition-opacity outline-none ${isMoveMode ? 'cursor-move' : 'cursor-pointer'}`}
      onClick={handleClick}
      onMouseDown={(e) => {
        if (!isDeleteMode && isMoveMode) {
          e.stopPropagation();
          onMouseDown(data.id, e);
        }
      }}
      onContextMenu={handleRightClick}
      data-component-id={data.id}
    >
      <g transform={`rotate(${data.rotation})`}>
        <rect
          x="-50"
          y="-50"
          width="100"
          height="100"
          rx="8"
          className={`
              transition-all duration-200
              ${isSelected
                  ? 'stroke-blue-500 stroke-2 fill-blue-50/10 dark:fill-blue-500/20'
                  : (isDeleteMode
                      ? 'fill-transparent stroke-transparent group-hover:stroke-red-500 group-hover:fill-red-50/10 group-hover:stroke-2'
                      : (isMoveMode
                          ? 'fill-transparent stroke-transparent hover:fill-blue-500/10 hover:stroke-blue-400 hover:stroke-dashed'
                          : 'fill-transparent stroke-transparent hover:stroke-gray-300 dark:hover:stroke-gray-600 hover:stroke-dashed')
                    )
              }
          `}
          strokeDasharray={isSelected || isDeleteMode ? '' : '4 4'}
        />

        <g className={`pointer-events-none ${isDeleteMode ? 'text-red-700 dark:text-red-500' : 'text-gray-800 dark:text-gray-200'}`}>
          <SymbolShape symbol={definition.symbol} />
        </g>

        {definition.ports.map(port => (
          <circle
            key={port.id}
            cx={port.x}
            cy={port.y}
            r="6"
            fill="transparent"
            stroke="transparent"
            className={`${(isMoveMode || isDeleteMode) ? 'pointer-events-none' : 'cursor-crosshair hover:fill-red-400 hover:stroke-red-600'}`}
            strokeWidth="2"
            onClick={(e) => {
              e.stopPropagation();
              if (!isMoveMode && !isDeleteMode) onPortClick(data.id, port.id, e);
            }}
          />
        ))}

        {(activeTool === ToolType.WIRE || activeTool === ToolType.AUTO_WIRE) && definition.ports.map(port => (
          <circle
            key={`vis-${port.id}`}
            cx={port.x}
            cy={port.y}
            r="3"
            fill="currentColor"
            className="pointer-events-none text-blue-600 dark:text-blue-400"
          />
        ))}

        {definition.symbol === 'generic' && definition.ports.map(port => (
          <text
            key={`lbl-${port.id}`}
            x={port.x}
            y={port.y}
            dx={port.x < 0 ? -8 : 8}
            dy={3}
            textAnchor={port.x < 0 ? 'end' : 'start'}
            className="text-[8px] fill-gray-500 dark:fill-gray-400 pointer-events-none"
          >
            {port.id}
          </text>
        ))}
      </g>

      <text
          x={namePosition?.x ?? nameX}
          y={namePosition?.y ?? nameY}
          textAnchor={namePosition?.textAnchor ?? nameAnchor}
          className={`text-xs font-bold font-mono select-none pointer-events-none transition-colors ${isDeleteMode ? 'fill-red-600' : 'fill-blue-600 dark:fill-blue-400'}`}
          style={{ fontSize: '11px', textShadow: '0 1px 2px rgba(0,0,0,0.1)' }}
        >
          {displayName}
      </text>

      {(displayOptions.showParameters && primaryParameter) && (
        <text
          x={parameterPosition?.x ?? secondaryX}
          y={parameterPosition?.y ?? secondaryY}
          textAnchor={parameterPosition?.textAnchor ?? secondaryAnchor}
          className={`text-xs font-mono select-none pointer-events-none transition-colors ${isDeleteMode ? 'fill-red-600' : 'fill-gray-600 dark:fill-gray-300'}`}
          style={{ fontSize: '10px' }}
        >
          {primaryParameter.value}
        </text>
      )}

      {displayOptions.showType && (
        <text
          x={typePosition?.x ?? secondaryX}
          y={typePosition?.y ?? typeY}
          textAnchor={typePosition?.textAnchor ?? secondaryAnchor}
          className={`select-none pointer-events-none transition-colors ${isDeleteMode ? 'fill-red-500' : 'fill-gray-400 dark:fill-gray-500'}`}
          style={{ fontSize: '9px' }}
        >
          {definition.label}
        </text>
      )}
    </g>
  );
};
