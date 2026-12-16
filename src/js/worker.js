/**
 * @fileoverview Dedicated Web Worker for non-blocking combinatorial Set Cover & ROI Simulation.
 *
 * Supports BOTH:
 *   1. Full 60-Number Mega-Sena Unconditional Quadra Closure L(60, 6, 4, 6)
 *   2. Custom Pool (6-20 numbers) Exact Set Cover L(v, 6, t, m) + Exhaustive C(v, 6) ROI Simulation
 */

import { generateCombinatorialWheel } from './setCoverEngine.js';
import { simulateAllDrawsExhaustive } from './roiSimulator.js';
import { generateFull60QuadraWheel } from './full60Engine.js';

self.onmessage = (event) => {
  const { id, type, payload } = event.data;

  try {
    if (type === 'SOLVE_FULL_60') {
      const { financials } = payload;
      const result = generateFull60QuadraWheel({
        financials,
        onProgress: (progress) => {
          self.postMessage({ id, type: 'PROGRESS', payload: progress });
        },
      });

      const lowBuffer = result.lowMasks.buffer;
      const highBuffer = result.highMasks.buffer;
      self.postMessage(
        {
          id,
          type: 'FULL_60_RESULT',
          payload: {
            ...result,
            lowMasks: result.lowMasks,
            highMasks: result.highMasks,
          },
        },
        [lowBuffer, highBuffer]
      );
    } else if (type === 'SOLVE_AND_SIMULATE') {
      const { pool, targetHits, conditionHits, optimizationDepth, financials } = payload;

      const wheel = generateCombinatorialWheel({
        pool,
        targetHits,
        conditionHits,
        optimizationDepth,
        onProgress: (progress) => {
          self.postMessage({ id, type: 'PROGRESS', payload: progress });
        },
      });

      self.postMessage({
        id,
        type: 'PROGRESS',
        payload: {
          stage: 'simulating',
          percent: 98,
          detail: `Simulating ROI across all ${wheel.fullWheelCount.toLocaleString()} possible 6-number draws…`,
        },
      });

      const simulation = simulateAllDrawsExhaustive(
        wheel.ticketMasks,
        wheel.sortedPool,
        financials
      );

      self.postMessage({
        id,
        type: 'RESULT',
        payload: {
          wheel: {
            ...wheel,
            ticketMasks: Array.from(wheel.ticketMasks),
          },
          simulation,
        },
      });
    } else if (type === 'SIMULATE_ONLY') {
      const { ticketMasks, sortedPool, financials } = payload;
      const simulation = simulateAllDrawsExhaustive(
        Uint32Array.from(ticketMasks),
        sortedPool,
        financials
      );
      self.postMessage({
        id,
        type: 'SIMULATION_RESULT',
        payload: { simulation },
      });
    }
  } catch (err) {
    self.postMessage({
      id,
      type: 'ERROR',
      payload: {
        message: err instanceof Error ? err.message : String(err),
      },
    });
  }
};
