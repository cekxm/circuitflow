import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, ChevronRight, GripVertical, X } from 'lucide-react';
import { useCircuit } from '../../context/CircuitContext';
import { buildProbeSignalGroups } from '../../services/probeList';
import { resolveProbePreview } from '../../services/probePreview';
import { normalizeVar } from '../../services/VariableManager/Normalizers';

interface ProbeListModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type DropTarget = 'available' | 'selected' | null;
interface DragState {
  offsetX: number;
  offsetY: number;
}

const INITIAL_TOP = 76;

export const ProbeListModal: React.FC<ProbeListModalProps> = ({ isOpen, onClose }) => {
  const {
    activePaneId,
    graphPanes,
    updateGraphPaneVariables,
    simulationResults,
    lastNetlistResult,
    components,
    setProbePreview,
    probeAliases,
    setProbeAliases
  } = useCircuit();
  const pane = graphPanes[activePaneId];
  const panelRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x: 24, y: INITIAL_TOP });
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [selectedAvailable, setSelectedAvailable] = useState<Set<string>>(new Set());
  const [selectedCurrent, setSelectedCurrent] = useState<Set<string>>(new Set());
  const [dropTarget, setDropTarget] = useState<DropTarget>(null);
  const [pinnedSignal, setPinnedSignal] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [showPower, setShowPower] = useState(false);
  const [showFlux, setShowFlux] = useState(false);
  const [aliasDraft, setAliasDraft] = useState('');
  const [aliasError, setAliasError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedAvailable(new Set());
    setSelectedCurrent(new Set());
    setDropTarget(null);
    setPinnedSignal(null);
    setPreviewError(null);
    setShowPower(false);
    setShowFlux(false);
    setAliasDraft('');
    setAliasError(null);
    setProbePreview(null);
    setPosition(prev => ({
      x: Math.max(16, window.innerWidth - 900),
      y: prev.y || INITIAL_TOP
    }));
  }, [isOpen, activePaneId]);

  useEffect(() => {
    if (!dragState) return;
    const handleMove = (event: PointerEvent) => {
      const rect = panelRef.current?.getBoundingClientRect();
      if (!rect) return;
      const maxX = Math.max(8, window.innerWidth - rect.width - 8);
      const maxY = Math.max(8, window.innerHeight - rect.height - 8);
      setPosition({
        x: Math.min(maxX, Math.max(8, event.clientX - dragState.offsetX)),
        y: Math.min(maxY, Math.max(8, event.clientY - dragState.offsetY))
      });
    };
    const handleUp = () => setDragState(null);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp, { once: true });
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [dragState]);

  useEffect(() => {
    if (!isOpen) setProbePreview(null);
  }, [isOpen, setProbePreview]);

  useEffect(() => {
    setAliasDraft(pinnedSignal ? probeAliases[pinnedSignal] || '' : '');
    setAliasError(null);
  }, [pinnedSignal, probeAliases]);

  const currentVariables = pane?.variables || [];
  const currentSet = useMemo(
    () => new Set(currentVariables.map(normalizeVar)),
    [currentVariables]
  );
  const xAxisVariable = pane?.xAxis || simulationResults?.variables[0];
  const groups = useMemo(
    () => simulationResults
      ? buildProbeSignalGroups(
          simulationResults.variables,
          components,
          lastNetlistResult,
          xAxisVariable,
          { showPower, showFlux }
        )
      : [],
    [simulationResults, components, lastNetlistResult, xAxisVariable, showPower, showFlux]
  );

  const getSignalLabel = (variable: string): string => probeAliases[variable]?.trim() || variable;

  const previewSignal = (variable: string) => {
    const preview = resolveProbePreview(variable, components, lastNetlistResult);
    setProbePreview(preview);
    setPreviewError(preview ? null : 'This signal cannot be mapped back to the current canvas.');
  };

  const handleHoverStart = (variable: string) => previewSignal(variable);
  const handleHoverEnd = () => {
    if (pinnedSignal) previewSignal(pinnedSignal);
    else {
      setProbePreview(null);
      setPreviewError(null);
    }
  };

  const handleSignalClick = (variable: string) => {
    setPinnedSignal(variable);
    previewSignal(variable);
  };

  const closePanel = () => {
    setPinnedSignal(null);
    setProbePreview(null);
    onClose();
  };

  const commitAlias = () => {
    if (!pinnedSignal) return;
    const nextAlias = aliasDraft.trim();
    if (!nextAlias) {
      setProbeAliases(prev => {
        const next = { ...prev };
        delete next[pinnedSignal];
        return next;
      });
      setAliasError(null);
      return;
    }
    if (nextAlias.length > 40) {
      setAliasError('Signal name must be 40 characters or fewer.');
      return;
    }
    const duplicate = Object.entries(probeAliases).some(([variable, alias]) =>
      variable !== pinnedSignal && alias.trim().toLowerCase() === nextAlias.toLowerCase()
    );
    if (duplicate) {
      setAliasError('That signal name is already in use.');
      return;
    }
    setProbeAliases(prev => ({ ...prev, [pinnedSignal]: nextAlias }));
    setAliasError(null);
  };

  const addVariables = (variables: string[]) => {
    if (!pane) return;
    const next = [...currentVariables];
    variables.forEach(variable => {
      if (!next.some(item => normalizeVar(item) === normalizeVar(variable))) next.push(variable);
    });
    updateGraphPaneVariables(activePaneId, next);
    setSelectedAvailable(new Set());
  };

  const removeVariables = (variables: string[]) => {
    if (!pane) return;
    const removed = new Set(variables.map(normalizeVar));
    updateGraphPaneVariables(activePaneId, currentVariables.filter(variable => !removed.has(normalizeVar(variable))));
    setSelectedCurrent(new Set());
  };

  const toggleSelection = (
    variable: string,
    selection: Set<string>,
    setSelection: React.Dispatch<React.SetStateAction<Set<string>>>
  ) => {
    const next = new Set(selection);
    if (next.has(variable)) next.delete(variable);
    else next.add(variable);
    setSelection(next);
  };

  const availableToMove = [...selectedAvailable].filter(variable => !currentSet.has(normalizeVar(variable)));
  const handleDrop = (side: Exclude<DropTarget, null>, event: React.DragEvent) => {
    event.preventDefault();
    setDropTarget(null);
    const variable = event.dataTransfer.getData('text/plain');
    if (!variable) return;
    handleSignalClick(variable);
    if (side === 'selected') addVariables([variable]);
    else removeVariables([variable]);
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      ref={panelRef}
      className="fixed z-[70] h-[min(68vh,620px)] min-h-[360px] flex flex-col rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-2xl"
      style={{ left: position.x, top: position.y, width: 'min(880px, calc(100vw - 32px))' }}
    >
      <header
        className="h-12 shrink-0 px-4 flex items-center justify-between gap-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 cursor-move touch-none rounded-t-lg"
        onPointerDown={(event) => {
          if ((event.target as Element).closest('button')) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const rect = panelRef.current?.getBoundingClientRect();
          if (!rect) return;
          setDragState({ offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top });
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripVertical className="w-4 h-4 text-gray-400 shrink-0" />
          <span className="text-base font-semibold text-gray-800 dark:text-gray-100 truncate">Manage Probes</span>
          {pinnedSignal && (
            <span className={`ml-2 rounded px-2 py-0.5 text-[10px] font-mono truncate ${previewError ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-300' : 'bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-300'}`} title={previewError || pinnedSignal}>
              {previewError ? 'Preview unavailable' : `Preview: ${getSignalLabel(pinnedSignal)}`}
            </span>
          )}
        </div>
        <button type="button" onClick={closePanel} className="p-1.5 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500" title="Close Probe Manager">
          <X className="w-4 h-4" />
        </button>
      </header>

      <div className="flex-1 min-h-0 p-3 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">Choose which simulation signals are shown in the active graph pane.</p>
          <span className="text-xs font-mono text-gray-400 shrink-0">{currentVariables.length} selected</span>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_52px_minmax(0,1fr)] flex-1 min-h-0 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
          <section
            className={`min-w-0 flex flex-col bg-gray-50 dark:bg-gray-900/50 ${dropTarget === 'available' ? 'ring-2 ring-inset ring-blue-500' : ''}`}
            onDragOver={(event) => { event.preventDefault(); setDropTarget('available'); }}
            onDragLeave={() => setDropTarget(null)}
            onDrop={(event) => handleDrop('available', event)}
          >
            <header className="h-10 px-3 flex items-center justify-between border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shrink-0">
              <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">All Signals</span>
              <span className="text-xs text-gray-400">{groups.reduce((sum, group) => sum + group.signals.length, 0)}</span>
            </header>
            <div className="h-9 px-3 flex items-center gap-4 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shrink-0">
              <label className="flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-gray-400 cursor-pointer">
                <input type="checkbox" checked={showPower} onChange={(event) => setShowPower(event.target.checked)} className="h-3.5 w-3.5 accent-blue-600" />
                Power [p]
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-gray-400 cursor-pointer">
                <input type="checkbox" checked={showFlux} onChange={(event) => setShowFlux(event.target.checked)} className="h-3.5 w-3.5 accent-blue-600" />
                Flux [flux]
              </label>
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              {groups.length === 0 ? (
                <div className="h-full flex items-center justify-center text-sm text-gray-400">Run a simulation to create signals.</div>
              ) : groups.map(group => (
                <div key={group.id} className="mb-3">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-gray-400">{group.label}</div>
                  <div className="space-y-0.5">
                    {group.signals.map(signal => {
                      const isCurrent = currentSet.has(normalizeVar(signal));
                      const isSelected = selectedAvailable.has(signal);
                      return (
                        <button
                          key={signal}
                          type="button"
                          draggable={!isCurrent}
                          title={signal}
                          onMouseEnter={() => handleHoverStart(signal)}
                          onMouseLeave={handleHoverEnd}
                          onDragStart={(event) => {
                            event.dataTransfer.setData('text/plain', signal);
                            event.dataTransfer.effectAllowed = 'copy';
                            handleSignalClick(signal);
                          }}
                          onClick={() => { toggleSelection(signal, selectedAvailable, setSelectedAvailable); handleSignalClick(signal); }}
                          onDoubleClick={() => { if (!isCurrent) addVariables([signal]); }}
                          className={`w-full min-h-8 px-2 py-1.5 rounded text-left font-mono text-xs flex items-center gap-2 border transition-colors ${
                            isSelected
                              ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                              : 'border-transparent text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
                          } ${isCurrent ? 'opacity-45 cursor-default' : 'cursor-pointer'}`}
                        >
                          {isCurrent ? <Check className="w-3.5 h-3.5 shrink-0" /> : <GripVertical className="w-3.5 h-3.5 shrink-0 text-gray-300" />}
                          <span className="min-w-0 flex-1 flex flex-col">
                            <span className="truncate">{getSignalLabel(signal)}</span>
                            {getSignalLabel(signal) !== signal && <span className="truncate text-[9px] text-gray-400">{signal}</span>}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="flex flex-col items-center justify-center gap-2 border-x border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
            <button type="button" onClick={() => addVariables(availableToMove)} disabled={availableToMove.length === 0} className="p-2 rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-30 disabled:cursor-not-allowed" title="Add selected signals to probes"><ChevronRight className="w-4 h-4" /></button>
            <button type="button" onClick={() => removeVariables([...selectedCurrent])} disabled={selectedCurrent.size === 0} className="p-2 rounded-md bg-gray-700 text-white hover:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed" title="Remove selected probes"><ChevronLeft className="w-4 h-4" /></button>
          </div>

          <section
            className={`min-w-0 flex flex-col bg-white dark:bg-gray-900 ${dropTarget === 'selected' ? 'ring-2 ring-inset ring-blue-500' : ''}`}
            onDragOver={(event) => { event.preventDefault(); setDropTarget('selected'); }}
            onDragLeave={() => setDropTarget(null)}
            onDrop={(event) => handleDrop('selected', event)}
          >
            <header className="h-10 px-3 flex items-center justify-between border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 shrink-0">
              <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">Current Probes</span>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400">{currentVariables.length}</span>
                {currentVariables.length > 0 && (
                  <button type="button" onClick={() => { updateGraphPaneVariables(activePaneId, []); setSelectedCurrent(new Set()); }} className="p-1 rounded text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20" title="Clear all probes">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </header>
            <div className="flex-1 overflow-y-auto p-2">
              {currentVariables.length === 0 ? (
                <div className="h-full flex items-center justify-center text-center text-sm text-gray-400 px-6">No probes selected.<br />Add signals from the left column.</div>
              ) : (
                <div className="space-y-0.5">
                  {currentVariables.map(signal => (
                    <button
                      key={signal}
                      type="button"
                      draggable
                      title={signal}
                      onMouseEnter={() => handleHoverStart(signal)}
                      onMouseLeave={handleHoverEnd}
                      onDragStart={(event) => {
                        event.dataTransfer.setData('text/plain', signal);
                        event.dataTransfer.effectAllowed = 'move';
                        handleSignalClick(signal);
                      }}
                      onClick={() => { toggleSelection(signal, selectedCurrent, setSelectedCurrent); handleSignalClick(signal); }}
                      onDoubleClick={() => removeVariables([signal])}
                      className={`w-full min-h-8 px-2 py-1.5 rounded text-left font-mono text-xs flex items-center gap-2 border transition-colors ${
                        selectedCurrent.has(signal)
                          ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-300'
                          : 'border-transparent text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                      }`}
                    >
                      <GripVertical className="w-3.5 h-3.5 shrink-0 text-gray-300" />
                      <span className="min-w-0 flex-1 flex flex-col">
                        <span className="truncate">{getSignalLabel(signal)}</span>
                        {getSignalLabel(signal) !== signal && <span className="truncate text-[9px] text-gray-400">{signal}</span>}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="flex-1 min-w-0">
            {pinnedSignal ? (
              <div className="flex items-center gap-2">
                <label className="text-xs text-gray-500 dark:text-gray-400 shrink-0">Signal name</label>
                <input
                  type="text"
                  value={aliasDraft}
                  onChange={(event) => { setAliasDraft(event.target.value); setAliasError(null); }}
                  onBlur={commitAlias}
                  onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                  placeholder={pinnedSignal}
                  className={`w-48 px-2 py-1.5 rounded border bg-white dark:bg-gray-800 text-xs font-mono text-gray-700 dark:text-gray-200 ${aliasError ? 'border-red-400' : 'border-gray-200 dark:border-gray-700'}`}
                />
                {probeAliases[pinnedSignal] && (
                  <button type="button" onClick={() => setProbeAliases(prev => { const next = { ...prev }; delete next[pinnedSignal]; return next; })} className="text-xs text-gray-400 hover:text-red-500">Clear name</button>
                )}
              </div>
            ) : (
              <p className={`text-xs ${previewError ? 'text-red-500' : 'text-gray-400'}`}>
                {previewError || 'Hover a signal to preview it on the canvas. Double-click or drag to move it.'}
              </p>
            )}
            {aliasError && <p className="text-[10px] text-red-500 mt-1">{aliasError}</p>}
          </div>
          <button type="button" onClick={closePanel} className="px-4 py-2 rounded-md bg-gray-900 dark:bg-gray-700 text-white text-sm font-semibold shrink-0">Done</button>
        </div>
      </div>
    </div>,
    document.body
  );
};
