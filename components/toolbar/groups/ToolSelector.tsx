
import React, { useEffect, useRef, useState } from 'react';
import { 
  MousePointer2, 
  Hand, 
  Zap, 
  Wand2,
  Trash2, 
  Activity,
  Plus,
  Microscope
} from 'lucide-react';
import { useCircuit } from '../../../context/CircuitContext';
import { ToolType } from '../../../types';

export const ToolSelector: React.FC = () => {
  const {
    activeTool,
    setActiveTool,
    selectedComponentIds,
    removeSelection,
    setIsQuickAddOpen,
    simulationResults,
    activePaneId,
    startProbing
  } = useCircuit();
  const [isProbeMenuOpen, setIsProbeMenuOpen] = useState(false);
  const probeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const closeMenu = (event: MouseEvent) => {
      if (probeMenuRef.current && !probeMenuRef.current.contains(event.target as Node)) {
        setIsProbeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', closeMenu);
    return () => document.removeEventListener('mousedown', closeMenu);
  }, []);

  const beginProbe = (mode: 'VOLTAGE' | 'CURRENT' | 'COMPONENT_DETAILS') => {
    startProbing(activePaneId, mode);
    setActiveTool(ToolType.PROBE);
    setIsProbeMenuOpen(false);
  };

  const tools = [
    { id: ToolType.MOVE, icon: MousePointer2, label: 'Move / Select (V, M)' },
    { id: ToolType.PAN, icon: Hand, label: 'Pan (H)' },
    { id: ToolType.WIRE, icon: Zap, label: 'Wire (W)' },
    { id: ToolType.AUTO_WIRE, icon: Wand2, label: 'Auto Wire' },
    { id: ToolType.PROBE, icon: Activity, label: 'Probe' },
    { 
      id: ToolType.DELETE, 
      icon: Trash2, 
      label: 'Delete (X)', 
      action: () => {
        if (selectedComponentIds.length > 0) {
          removeSelection();
        } else {
          setActiveTool(ToolType.DELETE);
        }
      } 
    },
  ];

  return (
    <div ref={probeMenuRef} className="flex bg-gray-100 dark:bg-gray-800 rounded-lg p-1 space-x-1 transition-colors relative">
        <button
            onClick={() => setIsQuickAddOpen(true)}
            className="p-2 rounded-md transition-all text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-gray-200 dark:hover:bg-gray-600 font-bold"
            title="Add Component (Shift+A)"
        >
            <Plus className="w-5 h-5" />
        </button>
        
        <div className="w-px h-6 bg-gray-300 dark:bg-gray-600 self-center mx-1"></div>

        {tools.map(tool => (
        <button
            key={tool.id}
            onClick={() => {
                if (tool.id === ToolType.PROBE) {
                    if (!simulationResults) return;
                    setIsProbeMenuOpen(open => !open);
                    return;
                }
                setIsProbeMenuOpen(false);
                if (tool.action) tool.action();
                else setActiveTool(tool.id);
            }}
            disabled={tool.id === ToolType.PROBE && !simulationResults}
            className={`p-2 rounded-md transition-all ${
            activeTool === tool.id 
                ? 'bg-white dark:bg-gray-700 shadow text-blue-600 dark:text-blue-400' 
              : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-200 dark:hover:bg-gray-600 disabled:opacity-35 disabled:cursor-not-allowed'
            }`}
            title={tool.id === ToolType.PROBE && !simulationResults ? 'Run a simulation before probing' : tool.label}
        >
            <tool.icon className="w-5 h-5" />
        </button>
        ))}

        {isProbeMenuOpen && (
          <div className="absolute top-full left-14 mt-2 z-50 w-52 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl p-1">
            <button onClick={() => beginProbe('VOLTAGE')} className="w-full flex items-center gap-2 px-3 py-2 rounded text-left text-sm text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20">
              <Activity className="w-4 h-4" />
              Voltage Probe
            </button>
            <button onClick={() => beginProbe('CURRENT')} className="w-full flex items-center gap-2 px-3 py-2 rounded text-left text-sm text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/20">
              <Zap className="w-4 h-4" />
              Current Probe
            </button>
            <button onClick={() => beginProbe('COMPONENT_DETAILS')} className="w-full flex items-center gap-2 px-3 py-2 rounded text-left text-sm text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-900/20">
              <Microscope className="w-4 h-4" />
              Component Details
            </button>
          </div>
        )}
    </div>
  );
};
