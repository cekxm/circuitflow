import { SimulationConfig } from '../types';

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  type: 'TRAN',
  transient: {
    stopTime: '10ms',
    stepTime: '10us',
    startTime: '0',
    maxStep: '',
    uic: false
  },
  ac: {
    variation: 'DEC',
    points: '50',
    start: '10',
    stop: '10k'
  },
  dc: {
    source: 'V1',
    start: '0',
    stop: '5',
    increment: '0.1'
  }
};

export const normalizeSimulationConfig = (
  config: Partial<SimulationConfig> | null | undefined
): SimulationConfig => {
  const type = config?.type === 'DC' || config?.type === 'OP' || config?.type === 'AC' ? config.type : 'TRAN';
  const transient = config?.transient;
  const ac = config?.ac;
  const dc = config?.dc;

  return {
    type,
    transient: {
      stopTime: transient?.stopTime || DEFAULT_SIMULATION_CONFIG.transient.stopTime,
      stepTime: transient?.stepTime || DEFAULT_SIMULATION_CONFIG.transient.stepTime,
      startTime: transient?.startTime || DEFAULT_SIMULATION_CONFIG.transient.startTime,
      maxStep: transient?.maxStep || '',
      uic: transient?.uic === true
    },
    ac: {
      variation: ac?.variation === 'OCT' || ac?.variation === 'LIN' ? ac.variation : 'DEC',
      points: ac?.points || DEFAULT_SIMULATION_CONFIG.ac.points,
      start: ac?.start || DEFAULT_SIMULATION_CONFIG.ac.start,
      stop: ac?.stop || DEFAULT_SIMULATION_CONFIG.ac.stop
    },
    dc: {
      source: dc?.source || DEFAULT_SIMULATION_CONFIG.dc.source,
      start: dc?.start || DEFAULT_SIMULATION_CONFIG.dc.start,
      stop: dc?.stop || DEFAULT_SIMULATION_CONFIG.dc.stop,
      increment: dc?.increment || DEFAULT_SIMULATION_CONFIG.dc.increment
    }
  };
};
