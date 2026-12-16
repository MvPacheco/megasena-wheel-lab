/**
 * @fileoverview Exhaustive Financial & ROI Simulation Engine for Mega-Sena Wheels.
 *
 * Unlike Monte Carlo approximations, this module exhaustively simulates EVERY SINGLE ONE
 * of the C(v, 6) possible 6-number Mega-Sena winning draws that fall within the user's
 * selected pool V (up to C(20, 6) = 38,760 outcomes) in milliseconds.
 *
 * For each possible draw D ∈ C(V, 6), it counts exact simultaneous overlapping wins across
 * all generated tickets:
 *   - Quadras: |{ B ∈ W : |B ∩ D| = 4 }|
 *   - Quinas:  |{ B ∈ W : |B ∩ D| = 5 }|
 *   - Senas:   |{ B ∈ W : |B ∩ D| = 6 }|
 *
 * This yields exact Minimum Guaranteed Return (worst-case floor), Expected Value (both with
 * and without the Sena jackpot), Best-Case overlapping return, tier probabilities, and exact
 * net Profit/Loss & ROI%.
 */

import {
  TICKET_SIZE,
  binomial,
  popcount32,
  rank6FromMask,
  generateAllMasks,
  splitMaskBits,
  maskToNumbers,
  numbersToMask,
  computePoolCaptureOdds,
} from './combinatorics.js';

/**
 * @typedef {object} FinancialParams
 * @property {number} unitPrice Cost per simple 6-number ticket (default R$ 6.00)
 * @property {number} prizeQuadra Estimated Quadra (4 hits) payout
 * @property {number} prizeQuina Estimated Quina (5 hits) payout
 * @property {number} prizeSena Estimated Sena (6 hits) payout
 */

/**
 * Helper to create a tier accumulator object.
 */
function createTierStats() {
  return {
    drawCount: 0,
    sumQuadras: 0,
    sumQuinas: 0,
    sumSenas: 0,
    minQuadras: Infinity,
    maxQuadras: 0,
    minQuinas: Infinity,
    maxQuinas: 0,
    minGross: Infinity,
    maxGross: -Infinity,
    sumGross: 0,
  };
}

/**
 * Finalizes a tier accumulator into clean summary statistics.
 * @param {ReturnType<typeof createTierStats>} acc
 * @param {number} totalDraws
 * @param {number} totalCost
 */
function finalizeTierStats(acc, totalDraws, totalCost) {
  if (acc.drawCount === 0) {
    return {
      drawCount: 0,
      probability: 0,
      avgQuadras: 0,
      avgQuinas: 0,
      avgSenas: 0,
      minQuadras: 0,
      maxQuadras: 0,
      minQuinas: 0,
      maxQuinas: 0,
      minGross: 0,
      avgGross: 0,
      maxGross: 0,
      minNet: -totalCost,
      avgNet: -totalCost,
      maxNet: -totalCost,
    };
  }
  const avgGross = acc.sumGross / acc.drawCount;
  return {
    drawCount: acc.drawCount,
    probability: acc.drawCount / totalDraws,
    avgQuadras: acc.sumQuadras / acc.drawCount,
    avgQuinas: acc.sumQuinas / acc.drawCount,
    avgSenas: acc.sumSenas / acc.drawCount,
    minQuadras: acc.minQuadras,
    maxQuadras: acc.maxQuadras,
    minQuinas: acc.minQuinas,
    maxQuinas: acc.maxQuinas,
    minGross: acc.minGross,
    avgGross,
    maxGross: acc.maxGross,
    minNet: acc.minGross - totalCost,
    avgNet: avgGross - totalCost,
    maxNet: acc.maxGross - totalCost,
  };
}

/**
 * Converts a count Map into a sorted array of { count, draws, probability }.
 * @param {Map<number, number>} freqMap
 * @param {number} totalDraws
 */
function mapToHistogram(freqMap, totalDraws) {
  return Array.from(freqMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([hitsCount, draws]) => ({
      hitsCount,
      draws,
      probability: draws / totalDraws,
    }));
}

/**
 * Exhaustively simulates ALL C(v, 6) winning draws falling inside `sortedPool`
 * and calculates exact overlapping wins, Minimum Guaranteed Return, Expected Value,
 * Net Profit/Loss, ROI%, and tier distributions.
 *
 * Complexity: O(b * (1 + 6(v-6) + 15*C(v-6,2)) + C(v,6)) — runs in < 15ms even for v=20.
 *
 * @param {Uint32Array | number[]} ticketMasks Generated 6-number ticket bitmasks
 * @param {number[]} sortedPool Sorted array of v user-selected Mega-Sena numbers
 * @param {FinancialParams} financials
 */
export function simulateAllDrawsExhaustive(ticketMasks, sortedPool, financials) {
  const v = sortedPool.length;
  const ticketCount = ticketMasks.length;
  const totalDraws = binomial(v, TICKET_SIZE);

  const unitPrice = Math.max(0, Number(financials.unitPrice) || 0);
  const prizeQuadra = Math.max(0, Number(financials.prizeQuadra) || 0);
  const prizeQuina = Math.max(0, Number(financials.prizeQuina) || 0);
  const prizeSena = Math.max(0, Number(financials.prizeSena) || 0);

  const totalCost = ticketCount * unitPrice;
  const fullWheelCost = totalDraws * unitPrice;
  const costSaved = fullWheelCost - totalCost;
  const savingsPct = fullWheelCost > 0 ? (costSaved / fullWheelCost) * 100 : 0;

  // Exact per-draw hit counters across all C(v, 6) outcomes
  const quadrasPerDraw = new Uint16Array(totalDraws);
  const quinasPerDraw = new Uint16Array(totalDraws);
  const senasPerDraw = new Uint8Array(totalDraws);

  const inBits = new Int32Array(8);
  const outBits = new Int32Array(24);

  // Ticket-centric enumeration: touch ONLY draws sharing ≥ 4 numbers with each ticket
  for (let ti = 0; ti < ticketCount; ti++) {
    const mask = ticketMasks[ti];
    const { inCount, outCount } = splitMaskBits(mask, v, inBits, outBits);

    // 6 hits (Sena)
    senasPerDraw[rank6FromMask(mask)]++;

    // 5 hits (Quina): drop 1 inBit, add 1 outBit
    for (let i = 0; i < inCount; i++) {
      const base = mask ^ inBits[i];
      for (let p = 0; p < outCount; p++) {
        quinasPerDraw[rank6FromMask(base | outBits[p])]++;
      }
    }

    // 4 hits (Quadra): drop 2 inBits, add 2 outBits
    for (let i = 0; i < inCount - 1; i++) {
      const baseI = mask ^ inBits[i];
      for (let j = i + 1; j < inCount; j++) {
        const baseIJ = baseI ^ inBits[j];
        for (let p = 0; p < outCount - 1; p++) {
          const withP = baseIJ | outBits[p];
          for (let q = p + 1; q < outCount; q++) {
            quadrasPerDraw[rank6FromMask(withP | outBits[q])]++;
          }
        }
      }
    }
  }

  // Aggregate exact distribution metrics across all C(v, 6) draws
  let minGross = Infinity;
  let worstDrawRank = 0;
  let worstHits = { quadras: 0, quinas: 0, senas: 0 };

  let maxGross = -Infinity;
  let bestDrawRank = 0;
  let bestHits = { quadras: 0, quinas: 0, senas: 0 };

  let sampleQuinaRank = -1;
  let sampleQuinaBestGross = -1;

  let sumQuadras = 0;
  let sumQuinas = 0;
  let sumSenas = 0;
  let sumGross = 0;
  let sumGrossExclSena = 0;
  let profitableDraws = 0;
  let nonZeroWinDraws = 0;

  const tiers = {
    sena: createTierStats(),
    quina: createTierStats(),
    quadra: createTierStats(),
    none: createTierStats(),
  };

  /** @type {Map<number, number>} */
  const quadraHistMap = new Map();
  /** @type {Map<number, number>} */
  const quinaHistMap = new Map();

  for (let d = 0; d < totalDraws; d++) {
    const q4 = quadrasPerDraw[d];
    const q5 = quinasPerDraw[d];
    const q6 = senasPerDraw[d];

    const grossExclSena = q4 * prizeQuadra + q5 * prizeQuina;
    const gross = grossExclSena + q6 * prizeSena;

    sumQuadras += q4;
    sumQuinas += q5;
    sumSenas += q6;
    sumGross += gross;
    sumGrossExclSena += grossExclSena;

    if (gross >= totalCost) profitableDraws++;
    if (q4 + q5 + q6 > 0) nonZeroWinDraws++;

    quadraHistMap.set(q4, (quadraHistMap.get(q4) || 0) + 1);
    quinaHistMap.set(q5, (quinaHistMap.get(q5) || 0) + 1);

    // Worst-case draw (strict minimum gross return; tie-break by fewest total prize hits)
    if (
      gross < minGross ||
      (gross === minGross &&
        q6 * 10000 + q5 * 100 + q4 <
          worstHits.senas * 10000 + worstHits.quinas * 100 + worstHits.quadras)
    ) {
      minGross = gross;
      worstDrawRank = d;
      worstHits = { quadras: q4, quinas: q5, senas: q6 };
    }

    // Best-case draw
    if (gross > maxGross) {
      maxGross = gross;
      bestDrawRank = d;
      bestHits = { quadras: q4, quinas: q5, senas: q6 };
    }

    // Representative Quina-only draw (no Sena) for scenario inspection
    if (q6 === 0 && q5 > 0 && gross > sampleQuinaBestGross) {
      sampleQuinaBestGross = gross;
      sampleQuinaRank = d;
    }

    // Highest-tier bucket
    const bucket =
      q6 > 0 ? tiers.sena : q5 > 0 ? tiers.quina : q4 > 0 ? tiers.quadra : tiers.none;
    bucket.drawCount++;
    bucket.sumQuadras += q4;
    bucket.sumQuinas += q5;
    bucket.sumSenas += q6;
    if (q4 < bucket.minQuadras) bucket.minQuadras = q4;
    if (q4 > bucket.maxQuadras) bucket.maxQuadras = q4;
    if (q5 < bucket.minQuinas) bucket.minQuinas = q5;
    if (q5 > bucket.maxQuinas) bucket.maxQuinas = q5;
    if (gross < bucket.minGross) bucket.minGross = gross;
    if (gross > bucket.maxGross) bucket.maxGross = gross;
    bucket.sumGross += gross;
  }

  // Decode representative draw masks back to real Mega-Sena numbers
  const allDrawMasks = generateAllMasks(v, TICKET_SIZE);
  const worstDrawNumbers = maskToNumbers(allDrawMasks[worstDrawRank], sortedPool);
  const bestDrawNumbers = maskToNumbers(allDrawMasks[bestDrawRank], sortedPool);
  const sampleQuinaNumbers =
    sampleQuinaRank >= 0 ? maskToNumbers(allDrawMasks[sampleQuinaRank], sortedPool) : null;

  const expectedQuadras = sumQuadras / totalDraws;
  const expectedQuinas = sumQuinas / totalDraws;
  const expectedSenas = sumSenas / totalDraws;

  const expectedGross = sumGross / totalDraws;
  const expectedNet = expectedGross - totalCost;
  const expectedRoiPct = totalCost > 0 ? (expectedNet / totalCost) * 100 : 0;

  const expectedGrossExclSena = sumGrossExclSena / totalDraws;
  const expectedNetExclSena = expectedGrossExclSena - totalCost;
  const expectedRoiExclSenaPct = totalCost > 0 ? (expectedNetExclSena / totalCost) * 100 : 0;

  const minNet = minGross - totalCost;
  const minRoiPct = totalCost > 0 ? (minNet / totalCost) * 100 : 0;

  const maxNet = maxGross - totalCost;
  const maxRoiPct = totalCost > 0 ? (maxNet / totalCost) * 100 : 0;

  // Closed-form linearity-of-expectation identities (independent math consistency check)
  const analyticalExpectedQuadras =
    (ticketCount * binomial(6, 4) * binomial(v - 6, 2)) / totalDraws;
  const analyticalExpectedQuinas =
    (ticketCount * binomial(6, 5) * binomial(v - 6, 1)) / totalDraws;
  const analyticalExpectedSenas = ticketCount / totalDraws;

  return {
    totalDrawsSimulated: totalDraws,
    ticketCount,
    financials: { unitPrice, prizeQuadra, prizeQuina, prizeSena },
    costs: {
      totalCost,
      fullWheelCost,
      costSaved,
      savingsPct,
    },
    poolCaptureOdds: computePoolCaptureOdds(v),
    minimumGuaranteed: {
      grossReturn: minGross,
      netProfit: minNet,
      roiPct: minRoiPct,
      hits: worstHits,
      exampleDraw: worstDrawNumbers,
    },
    maximumScenario: {
      grossReturn: maxGross,
      netProfit: maxNet,
      roiPct: maxRoiPct,
      hits: bestHits,
      exampleDraw: bestDrawNumbers,
    },
    sampleQuinaDraw: sampleQuinaNumbers,
    expected: {
      quadras: expectedQuadras,
      quinas: expectedQuinas,
      senas: expectedSenas,
      grossReturn: expectedGross,
      netProfit: expectedNet,
      roiPct: expectedRoiPct,
      grossReturnExclSena: expectedGrossExclSena,
      netProfitExclSena: expectedNetExclSena,
      roiExclSenaPct: expectedRoiExclSenaPct,
      profitableProbability: profitableDraws / totalDraws,
      profitableDraws,
      anyWinProbability: nonZeroWinDraws / totalDraws,
    },
    analyticalCheck: {
      expectedQuadras: analyticalExpectedQuadras,
      expectedQuinas: analyticalExpectedQuinas,
      expectedSenas: analyticalExpectedSenas,
    },
    tiers: {
      sena: finalizeTierStats(tiers.sena, totalDraws, totalCost),
      quina: finalizeTierStats(tiers.quina, totalDraws, totalCost),
      quadra: finalizeTierStats(tiers.quadra, totalDraws, totalCost),
      none: finalizeTierStats(tiers.none, totalDraws, totalCost),
    },
    histograms: {
      quadras: mapToHistogram(quadraHistMap, totalDraws),
      quinas: mapToHistogram(quinaHistMap, totalDraws),
    },
  };
}

/**
 * Evaluates a single specific 6-number draw against all generated tickets.
 * Powers the interactive "Inspect Specific 6-Number Result" simulator in real time.
 *
 * @param {Uint32Array | number[]} ticketMasks
 * @param {number[][]} tickets Decoded tickets
 * @param {number[]} sortedPool
 * @param {number[]} drawnNumbers 6 numbers chosen from sortedPool
 * @param {FinancialParams} financials
 */
export function evaluateSingleDraw(ticketMasks, tickets, sortedPool, drawnNumbers, financials) {
  const sortedDraw = Array.from(new Set(drawnNumbers.map(Number))).sort((a, b) => a - b);
  if (sortedDraw.length !== TICKET_SIZE) {
    throw new RangeError('Simulated draw must contain exactly 6 distinct numbers from the pool.');
  }

  const drawMask = numbersToMask(sortedDraw, sortedPool);
  const unitPrice = Math.max(0, Number(financials.unitPrice) || 0);
  const prizeQuadra = Math.max(0, Number(financials.prizeQuadra) || 0);
  const prizeQuina = Math.max(0, Number(financials.prizeQuina) || 0);
  const prizeSena = Math.max(0, Number(financials.prizeSena) || 0);
  const totalCost = ticketMasks.length * unitPrice;

  let quadras = 0;
  let quinas = 0;
  let senas = 0;

  /** @type {Map<number, { hits: number, tier: 'sena' | 'quina' | 'quadra' }>} */
  const winningMap = new Map();

  for (let i = 0; i < ticketMasks.length; i++) {
    const hits = popcount32(ticketMasks[i] & drawMask);
    if (hits === 6) {
      senas++;
      winningMap.set(i, { hits: 6, tier: 'sena' });
    } else if (hits === 5) {
      quinas++;
      winningMap.set(i, { hits: 5, tier: 'quina' });
    } else if (hits === 4) {
      quadras++;
      winningMap.set(i, { hits: 4, tier: 'quadra' });
    }
  }

  const grossReturn = quadras * prizeQuadra + quinas * prizeQuina + senas * prizeSena;
  const netProfit = grossReturn - totalCost;
  const roiPct = totalCost > 0 ? (netProfit / totalCost) * 100 : 0;

  return {
    drawnNumbers: sortedDraw,
    drawMask,
    quadras,
    quinas,
    senas,
    totalWinningTickets: quadras + quinas + senas,
    totalCost,
    grossReturn,
    netProfit,
    roiPct,
    winningMap,
  };
}
