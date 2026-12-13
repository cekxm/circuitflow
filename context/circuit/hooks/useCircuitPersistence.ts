import React, { useCallback } from 'react';
import {
  CircuitComponent,
  Wire,
  ComponentDefinition,
  CircuitReport,
  ImportedSpiceSource,
  NetlistResult,
  ProjectOpenResult,
  SaveProjectOptions,
  SaveProjectResult,
  SimulationConfig,
  SimulationData,
  ViewportTransform,
  VirtualGrid
} from '../../../types';
import { storage } from '../../../services/storageAdapter';
import { generateSpiceNetlist } from '../../../services/netlistGenerator';
import { getSimulationDirective } from '../../../simulation/control';
import { normalizeSimulationConfig } from '../../../simulation/defaults';
import {
  calculateCircuitFingerprint,
  createProjectFile,
  parseProjectFile,
  serializeProjectFile
} from '../../../services/projectFile';
import { importSpiceNetlist, SpiceImportSummary } from '../../../services/spiceImport';
import { saveTextFile } from '../../../services/fileSave';
import { COMPONENT_LIBRARY } from '../../../constants';
import { cleanCircuitWires } from '../../../services/wireCleanup';

interface PersistenceDeps {
    components: CircuitComponent[];
    setComponents: React.Dispatch<React.SetStateAction<CircuitComponent[]>>;
    wires: Wire[];
    setWires: React.Dispatch<React.SetStateAction<Wire[]>>;
    grids: VirtualGrid[];
    setGrids: React.Dispatch<React.SetStateAction<VirtualGrid[]>>;
    viewport: ViewportTransform;
    setViewport: React.Dispatch<React.SetStateAction<ViewportTransform>>;
    customDefinitions: ComponentDefinition[];
    setCustomDefinitions: React.Dispatch<React.SetStateAction<ComponentDefinition[]>>;
    reports: CircuitReport[];
    setReports: React.Dispatch<React.SetStateAction<CircuitReport[]>>;
    importedSpice: ImportedSpiceSource | null;
    setImportedSpice: React.Dispatch<React.SetStateAction<ImportedSpiceSource | null>>;
    probeAliases: Record<string, string>;
    setProbeAliases: React.Dispatch<React.SetStateAction<Record<string, string>>>;
    simulationConfig: SimulationConfig | null;
    updateSimulationConfig: (config: SimulationConfig) => void;
    simulationResults: SimulationData | null;
    simulationResultsFingerprint: string | null;
    setSimulationResults: (data: SimulationData | null, netlistRes?: NetlistResult, fingerprint?: string) => void;
    setIsSimOverlayOpen: (open: boolean) => void;
    setIsLoading: (loading: boolean) => void;
    clearHistory: () => void;
}

const sanitizeFileName = (name: string): string =>
    name.trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_') || 'circuit';

export const useCircuitPersistence = ({
    components,
    setComponents,
    wires,
    setWires,
    grids,
    setGrids,
    viewport,
    setViewport,
    customDefinitions,
    setCustomDefinitions,
    reports,
    setReports,
    importedSpice,
    setImportedSpice,
    probeAliases,
    setProbeAliases,
    simulationConfig,
    updateSimulationConfig,
    simulationResults,
    simulationResultsFingerprint,
    setSimulationResults,
    setIsSimOverlayOpen,
    setIsLoading,
    clearHistory
}: PersistenceDeps) => {

    const saveCircuit = useCallback(async (name: string) => {
        setIsLoading(true);
        const cleanedWires = cleanCircuitWires({
            components,
            definitions: [...COMPONENT_LIBRARY, ...customDefinitions],
            wires
        }).wires;
        await storage.save(name, { components, wires: cleanedWires, customDefinitions, reports, probeAliases, name, lastModified: Date.now() });
        setTimeout(() => setIsLoading(false), 500);
    }, [components, wires, customDefinitions, reports, probeAliases, setIsLoading]);

    const loadCircuit = useCallback(async (name: string) => {
        setIsLoading(true);
        const state = await storage.load(name);
        if (state) {
            const loadedDefinitions = state.customDefinitions || customDefinitions;
            const cleanedWires = cleanCircuitWires({
                components: state.components,
                definitions: [...COMPONENT_LIBRARY, ...loadedDefinitions],
                wires: state.wires
            }).wires;
            clearHistory();
            setComponents(state.components);
            setWires(cleanedWires);
            if (state.customDefinitions) setCustomDefinitions(state.customDefinitions);
            if (state.reports) setReports(state.reports);
            setProbeAliases(state.probeAliases || {});
            setImportedSpice(null);
            setSimulationResults(null);
            setIsSimOverlayOpen(false);
        }
        setTimeout(() => setIsLoading(false), 500);
    }, [clearHistory, setComponents, setWires, setCustomDefinitions, setReports, setProbeAliases, setImportedSpice, setSimulationResults, setIsSimOverlayOpen, setIsLoading]);

    const downloadCircuit = useCallback(async (
        name: string = 'circuit',
        options: SaveProjectOptions = {}
    ): Promise<SaveProjectResult> => {
        const config = normalizeSimulationConfig(simulationConfig);
        const directive = getSimulationDirective(config);
        const cleanedWires = cleanCircuitWires({
            components,
            definitions: [...COMPONENT_LIBRARY, ...customDefinitions],
            wires
        }).wires;
        const netlistResult = generateSpiceNetlist(
            components,
            cleanedWires,
            name,
            directive,
            customDefinitions,
            new Map(),
            true
        );
        const fingerprint = calculateCircuitFingerprint(components, cleanedWires, config, customDefinitions);
        let includedResults = false;
        let warning: string | undefined;
        let resultsToSave: SimulationData | null = null;

        if (options.includeResults) {
            if (simulationResults && simulationResultsFingerprint === fingerprint) {
                includedResults = true;
                resultsToSave = simulationResults;
            } else {
                warning = 'Simulation results were not saved because the circuit changed after the last run.';
            }
        }

        const project = createProjectFile({
            name,
            components,
            wires: cleanedWires,
            grids,
            viewport,
            customDefinitions,
            reports,
            probeAliases,
            simulationConfig: config,
            netlist: netlistResult.netlist,
            importedSpice,
            results: resultsToSave,
            resultsFingerprint: includedResults ? simulationResultsFingerprint : null
        });

        const saveMode = await saveTextFile(
            serializeProjectFile(project),
            `${sanitizeFileName(name)}_${new Date().toISOString().slice(0, 10)}.circuitflow.json`,
            'application/json',
            'CircuitFlow project',
            '.json'
        );
        return {
            includedResults,
            warning,
            cancelled: saveMode === 'cancelled',
            usedFallback: saveMode === 'download'
        };
    }, [
        components,
        wires,
        grids,
        viewport,
        customDefinitions,
        reports,
        simulationConfig,
        simulationResults,
        simulationResultsFingerprint,
        importedSpice,
        probeAliases
    ]);

    const uploadCircuit = useCallback(async (file: File): Promise<ProjectOpenResult> => {
        setIsLoading(true);
        try {
            const loaded = parseProjectFile(await file.text());
            const { project } = loaded;
            const warnings = [...loaded.warnings];
            const config = normalizeSimulationConfig(project.simulation.config);
            const loadedDefinitions = project.schematic.customDefinitions || [];
            const cleanedWires = cleanCircuitWires({
                components: project.schematic.components,
                definitions: [...COMPONENT_LIBRARY, ...loadedDefinitions],
                wires: project.schematic.wires
            }).wires;
            const currentFingerprint = calculateCircuitFingerprint(
                project.schematic.components,
                cleanedWires,
                config,
                project.schematic.customDefinitions
            );

            clearHistory();
            setComponents(project.schematic.components);
            setWires(cleanedWires);
            setGrids(project.schematic.grids || []);
            setViewport(project.schematic.viewport || { x: 0, y: 0, k: 1 });
            setCustomDefinitions(project.schematic.customDefinitions || []);
            setReports(project.schematic.reports || []);
            setProbeAliases(project.schematic.probeAliases || {});
            updateSimulationConfig(config);
            setImportedSpice(
                project.spice.source === 'imported'
                    ? {
                        fileName: project.spice.sourceFileName || file.name,
                        text: project.spice.text,
                        importedAt: new Date().toISOString(),
                        warnings: []
                    }
                    : null
            );

            const directive = getSimulationDirective(config);
            const netlistResult = generateSpiceNetlist(
                project.schematic.components,
                cleanedWires,
                project.meta.name,
                directive,
                project.schematic.customDefinitions,
                new Map(),
                true
            );

            const restoredResults = Boolean(
                project.results && project.results.fingerprint === currentFingerprint
            );
            if (project.results && !restoredResults) {
                warnings.push('Saved simulation results were discarded because the circuit or settings have changed.');
            }

            setSimulationResults(
                restoredResults ? project.results!.data : null,
                restoredResults ? netlistResult : undefined,
                restoredResults ? currentFingerprint : undefined
            );
            setIsSimOverlayOpen(restoredResults);

            return {
                name: project.meta.name,
                warnings,
                restoredResults,
                legacy: loaded.legacy
            };
        } finally {
            setIsLoading(false);
        }
    }, [
        clearHistory,
        setComponents,
        setWires,
        setGrids,
        setViewport,
        setCustomDefinitions,
        setReports,
        setProbeAliases,
        updateSimulationConfig,
        setImportedSpice,
        setSimulationResults,
        setIsSimOverlayOpen,
        setIsLoading
    ]);

    const importSpiceFile = useCallback(async (file: File): Promise<SpiceImportSummary> => {
        setIsLoading(true);
        try {
            const imported = importSpiceNetlist(await file.text(), file.name);
            clearHistory();
            setComponents(imported.components);
            setWires(imported.wires);
            setGrids([]);
            setViewport(imported.viewport);
            setReports([]);
            setProbeAliases({});
            updateSimulationConfig(imported.simulationConfig);
            setImportedSpice(imported.importedSpice);
            setSimulationResults(null);
            setIsSimOverlayOpen(false);
            return imported.summary;
        } finally {
            setIsLoading(false);
        }
    }, [
        clearHistory,
        setComponents,
        setWires,
        setGrids,
        setViewport,
        setReports,
        setProbeAliases,
        updateSimulationConfig,
        setImportedSpice,
        setSimulationResults,
        setIsSimOverlayOpen,
        setIsLoading
    ]);

    return {
        saveCircuit,
        loadCircuit,
        downloadCircuit,
        uploadCircuit,
        importSpiceFile
    };
};
