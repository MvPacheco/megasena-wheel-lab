/**
 * @fileoverview Dedicated Web Worker for non-blocking combinatorial Set Cover & ROI Simulation.
 *
 * Isolates heavy combinatorial computation (Incremental Set Cover, Tabu Local Search,
 * Exhaustive Coverage Verification, and Exhaustive C(v, 6) Financial Simulation) off the
 * main browser UI thread so animations, progress telemetry, and cancellation remain instant.
 */

import { generateCombinatorialWheel } from './setCoverEngine.js';
import { simulateAllDrawsExhaustive } from './roiSimulator.js';

self.onmessage = (event) => {
  const { id, type, payload } = event.data;

  try {
    if (type === 'SOLVE_AND_SIMULATE') {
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
            // Transfer typed array cleanly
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
