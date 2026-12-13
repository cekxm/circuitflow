import React, { useRef, useState } from 'react';
import { Download, FileCode2, FolderOpen, HardDrive, History, Save } from 'lucide-react';
import { useCircuit } from '../../../context/CircuitContext';
import { Modal } from '../../ui/Modal';

interface FileControlsProps {
    saveName: string;
    setSaveName: (name: string) => void;
}

interface ImportFeedback {
    title: string;
    summary: string[];
    warnings: string[];
}

export const FileControls: React.FC<FileControlsProps> = ({ saveName, setSaveName }) => {
  const {
    saveCircuit,
    loadCircuit,
    downloadCircuit,
    uploadCircuit,
    importSpiceFile,
    simulationResults
  } = useCircuit();
  const projectInputRef = useRef<HTMLInputElement>(null);
  const spiceInputRef = useRef<HTMLInputElement>(null);
  const [isSaveOpen, setIsSaveOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [includeResults, setIncludeResults] = useState(false);
  const [feedback, setFeedback] = useState<ImportFeedback | null>(null);

  const openSaveDialog = () => {
    setIncludeResults(false);
    setIsSaveOpen(true);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const result = await downloadCircuit(saveName, { includeResults });
      if (result.cancelled) return;
      setIsSaveOpen(false);
      if (result.warning || result.usedFallback) {
        setFeedback({
          title: 'Project Saved',
          summary: [result.usedFallback
            ? 'The browser saved the project through its standard download flow.'
            : 'The project was saved to the selected location.'],
          warnings: result.warning ? [result.warning] : []
        });
      }
    } catch (error) {
      setFeedback({
        title: 'Project Could Not Be Saved',
        summary: [],
        warnings: [error instanceof Error ? error.message : 'Unknown save error.']
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleProjectFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const result = await uploadCircuit(file);
      setSaveName(result.name);
      setFeedback({
        title: 'Project Opened',
        summary: [
          `Path: ${file.name}`,
          `Saved results restored: ${result.restoredResults ? 'yes' : 'no'}`,
          result.legacy ? 'Legacy circuit JSON converted to the current project structure.' : 'Project format: circuitflow-project v1'
        ],
        warnings: result.warnings
      });
    } catch (error) {
      setFeedback({
        title: 'Project Could Not Be Opened',
        summary: [],
        warnings: [error instanceof Error ? error.message : 'Unknown project file error.']
      });
    }
  };

  const handleSpiceFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const summary = await importSpiceFile(file);
      setSaveName(file.name.replace(/\.(cir|sp|net|txt)$/i, ''));
      setFeedback({
        title: 'SPICE Netlist Imported',
        summary: [
          `File: ${summary.fileName}`,
          `Components: ${summary.componentCount}`,
          `Nets: ${summary.nodeCount}`,
          `Wires generated: ${summary.wireCount}`,
          `Analysis: ${summary.analysisType}`,
          `UIC: ${summary.usesUic ? 'enabled' : 'disabled'}`
        ],
        warnings: summary.warnings
      });
    } catch (error) {
      setFeedback({
        title: 'SPICE Import Failed',
        summary: [],
        warnings: [error instanceof Error ? error.message : 'Unknown SPICE import error.']
      });
    }
  };

  return (
    <>
      <div className="flex items-center space-x-2 border border-gray-200 dark:border-gray-700 rounded-md p-1 bg-gray-50 dark:bg-gray-800">
        <input
            type="text"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            className="text-sm px-3 py-1 outline-none text-left w-32 lg:w-40 bg-transparent text-gray-700 dark:text-gray-300 placeholder-gray-400 font-medium"
            placeholder="Circuit Name"
        />
        <div className="w-px h-4 bg-gray-300 dark:bg-gray-600 mx-1"></div>

        <button onClick={openSaveDialog} className="p-2 hover:bg-white dark:hover:bg-gray-700 rounded text-gray-600 dark:text-gray-400" title="Save CircuitFlow Project">
            <Save className="w-4 h-4" />
        </button>
        <button onClick={() => projectInputRef.current?.click()} className="p-2 hover:bg-white dark:hover:bg-gray-700 rounded text-gray-600 dark:text-gray-400" title="Open CircuitFlow Project">
            <FolderOpen className="w-4 h-4" />
        </button>
        <button onClick={() => spiceInputRef.current?.click()} className="p-2 hover:bg-white dark:hover:bg-gray-700 rounded text-blue-600 dark:text-blue-400" title="Import SPICE Netlist">
            <FileCode2 className="w-4 h-4" />
        </button>

        <div className="w-px h-4 bg-gray-300 dark:bg-gray-600 mx-1"></div>

        <button onClick={() => saveCircuit(saveName)} className="p-2 hover:bg-white dark:hover:bg-gray-700 rounded text-gray-500 dark:text-gray-500 hover:text-blue-500" title="Quick Save to Browser Storage">
            <HardDrive className="w-4 h-4" />
        </button>
        <button onClick={() => loadCircuit(saveName)} className="p-2 hover:bg-white dark:hover:bg-gray-700 rounded text-gray-500 dark:text-gray-500 hover:text-blue-500" title="Quick Load from Browser Storage">
            <History className="w-4 h-4" />
        </button>

        <input
          type="file"
          ref={projectInputRef}
          className="hidden"
          accept=".json,.circuitflow.json,application/json"
          onChange={handleProjectFile}
        />
        <input
          type="file"
          ref={spiceInputRef}
          className="hidden"
          accept=".cir,.sp,.net,.txt,text/plain"
          onChange={handleSpiceFile}
        />
      </div>

      <Modal isOpen={isSaveOpen} onClose={() => setIsSaveOpen(false)} title="Save CircuitFlow Project">
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Saves the schematic, simulation settings, generated netlist, and original SPICE source when available.
          </p>
          <label className={`flex items-start gap-3 rounded-md border p-3 ${simulationResults ? 'border-gray-200 dark:border-gray-700 cursor-pointer' : 'border-gray-200 dark:border-gray-700 opacity-50 cursor-not-allowed'}`}>
            <input
              type="checkbox"
              checked={includeResults}
              disabled={!simulationResults}
              onChange={(event) => setIncludeResults(event.target.checked)}
              className="mt-0.5 h-4 w-4 accent-blue-600"
            />
            <span>
              <span className="block text-sm font-medium text-gray-700 dark:text-gray-200">Include simulation results</span>
              <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Off by default. Results are included only when they match the current circuit.
              </span>
            </span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setIsSaveOpen(false)} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md">
              Cancel
            </button>
            <button onClick={handleSave} disabled={isSaving} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-wait text-white rounded-md text-sm font-semibold">
              <Download className="w-4 h-4" />
              {isSaving ? 'Saving...' : 'Save Project'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={feedback !== null} onClose={() => setFeedback(null)} title={feedback?.title || 'File Import'}>
        <div className="space-y-4">
          {feedback?.summary.map(line => (
            <div key={line} className="text-sm text-gray-700 dark:text-gray-300 font-mono">{line}</div>
          ))}
          {feedback && feedback.warnings.length > 0 && (
            <div className="rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300 mb-2">Import Notes</div>
              <ul className="space-y-1 text-sm text-amber-800 dark:text-amber-200">
                {feedback.warnings.map((warning, index) => <li key={`${warning}-${index}`}>{warning}</li>)}
              </ul>
            </div>
          )}
          <div className="flex justify-end">
            <button onClick={() => setFeedback(null)} className="px-4 py-2 bg-gray-900 dark:bg-gray-700 text-white rounded-md text-sm font-semibold">
              Close
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
};
