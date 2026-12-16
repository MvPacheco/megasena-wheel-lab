/**
 * @fileoverview Optimized Combinatorial Set Cover & Wheel Reduction Engine for Mega-Sena.
 *
 * Solves the Lotto Covering Design optimization problem L(v, k=6, t, m):
 *   Find the smallest set of 6-number tickets W ⊂ C(V, 6) such that every target subset
 *   D ∈ C(V, m) intersects at least one ticket B ∈ W in at least t numbers (|B ∩ D| ≥ t).
 *
 * THREE-STAGE HYBRID ARCHITECTURE (Zero Naive Random Generation):
 *
 *   Stage 1 — Exact Incremental Score-Tracking Greedy Set Cover (Multi-Start Balanced):
 *     Maintains exact uncovered-target gain[c] for every candidate ticket c ∈ C(V, 6).
 *     Whenever a ticket B* is added, only newly covered targets u are enumerated via direct
 *     combinatorial neighbor generation, decrementing gain[c] for covering candidates in O(1)
 *     combinadic rank lookups. Ties are broken by minimum cumulative ball frequency to promote
 *     symmetric Balanced Incomplete Block Designs (BIBD-like structure).
 *
 *   Stage 2 — Exact Redundancy Pruning:
 *     Removes any subsumed ticket whose targets are all multiply covered (coverCount[u] ≥ 2),
 *     updating multiplicities strictly sequentially to preserve 100% coverage.
 *
 *   Stage 3 — Nurmela-Östergård Local Search Reduction ("Reduce-by-1" Tabu Search):
 *     Removes the least-critical ticket (fewest uniquely covered targets) and performs
 *     guided 1-element swaps on tickets at Hamming distance 1 from uncovered targets
 *     (|B ∩ u| = t - 1) using O(1) incremental uncovered-set maintenance and a Tabu list.
 *     Whenever uncovered count reaches 0, a strictly smaller 100%-guaranteed wheel is locked in.
 *
 *   Final Guard — Independent Exhaustive Mathematical Verification:
 *     Runs `verifyWheelCoverageExhaustive` across ALL C(v, m) target subsets before returning.
 */

import {
  TICKET_SIZE,
  binomial,
  popcount32,
  rank6FromMask,
  generateAllMasks,
  computeTheoreticalBounds,
  forEachCoveredTargetRank,
  forEachCoveringCandidateRank,
  verifyWheelCoverageExhaustive,
  maskToNumbers,
} from './combinatorics.js';

/**
 * Deterministic fast PRNG (Mulberry32) for reproducible randomized tie-breaking & tabu search.
 * @param {number} seed
 * @returns {() => number}
 */
function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes sum of pool-element frequencies for the 6 set bits in `mask`.
 * Lower score indicates better ball-usage balance across the wheel.
 * @param {number} mask
 * @param {Int32Array} elementFreq
 * @returns {number}
 */
function computeBalancePenalty(mask, elementFreq) {
  let m = mask;
  let score = 0;
  while (m !== 0) {
    const lowest = m & -m;
    score += elementFreq[31 - Math.clz32(lowest)];
    m ^= lowest;
  }
  return score;
}

/**
 * Increments element usage frequencies for the 6 bits in `mask`.
 * @param {number} mask
 * @param {Int32Array} elementFreq
 */
function recordElementFreq(mask, elementFreq) {
  let m = mask;
  while (m !== 0) {
    const lowest = m & -m;
    elementFreq[31 - Math.clz32(lowest)]++;
    m ^= lowest;
  }
}

/**
 * Stage 1: Single pass of Exact Incremental Score-Tracking Greedy Set Cover.
 *
 * @param {number} v
 * @param {number} t
 * @param {number} m
 * @param {Uint32Array} targetMasks
 * @param {Uint32Array} candMasks
 * @param {number} perTicketCoverage
 * @param {() => number} rng
 * @param {boolean} randomizeTies
 * @param {((pct: number) => void) | null} onProgress
 * @returns {number[]} Array of 6-bit ticket masks achieving 100% coverage
 */
function runIncrementalGreedyPass(
  v,
  t,
  m,
  targetMasks,
  candMasks,
  perTicketCoverage,
  rng,
  randomizeTies,
  onProgress
) {
  const numTargets = targetMasks.length;
  const numCandidates = candMasks.length;

  const gain = new Int32Array(numCandidates);
  gain.fill(perTicketCoverage);

  const covered = new Uint8Array(numTargets);
  const selected = new Uint8Array(numCandidates);
  const elementFreq = new Int32Array(v);

  // Separate scratch buffers for nested outer/inner neighbor enumerations
  const inBitsA = new Int32Array(8);
  const outBitsA = new Int32Array(24);
  const inBitsB = new Int32Array(8);
  const outBitsB = new Int32Array(24);

  /** @type {number[]} */
  const chosenMasks = [];
  let uncoveredRemaining = numTargets;
  let lastReportedPct = -1;

  while (uncoveredRemaining > 0) {
    let bestCand = -1;

    if (chosenMasks.length === 0) {
      // By full symmetry of V, every candidate initially covers exactly `perTicketCoverage` targets.
      bestCand = randomizeTies ? Math.floor(rng() * numCandidates) : 0;
    } else {
      let bestGain = -1;
      let bestPenalty = Infinity;
      let tieCount = 0;

      for (let c = 0; c < numCandidates; c++) {
        if (selected[c]) continue;
        const g = gain[c];
        if (g < bestGain) continue;

        if (g > bestGain) {
          bestGain = g;
          bestCand = c;
          bestPenalty = computeBalancePenalty(candMasks[c], elementFreq);
          tieCount = 1;
        } else if (g > 0) {
          // Tie on maximum marginal coverage: prefer balanced number distribution
          const pen = computeBalancePenalty(candMasks[c], elementFreq);
          if (pen < bestPenalty) {
            bestPenalty = pen;
            bestCand = c;
            tieCount = 1;
          } else if (pen === bestPenalty && randomizeTies) {
            tieCount++;
            if (rng() * tieCount < 1) {
              bestCand = c;
            }
          }
        }
      }
    }

    if (bestCand === -1 || gain[bestCand] <= 0) {
      throw new Error('Set Cover invariant violated: no positive-gain candidate found.');
    }

    selected[bestCand] = 1;
    const ticketMask = candMasks[bestCand];
    chosenMasks.push(ticketMask);
    recordElementFreq(ticketMask, elementFreq);

    // Incrementally mark newly covered targets and decrement gains of all candidates covering them
    forEachCoveredTargetRank(ticketMask, v, t, m, inBitsA, outBitsA, (uRank) => {
      if (covered[uRank] === 0) {
        covered[uRank] = 1;
        uncoveredRemaining--;
        forEachCoveringCandidateRank(targetMasks[uRank], v, t, m, inBitsB, outBitsB, (cRank) => {
          gain[cRank]--;
        });
      }
    });

    if (onProgress) {
      const pct = Math.floor(((numTargets - uncoveredRemaining) / numTargets) * 100);
      if (pct >= lastReportedPct + 4 || uncoveredRemaining === 0) {
        lastReportedPct = pct;
        onProgress(pct);
      }
    }
  }

  return chosenMasks;
}

/**
 * Stage 2: Exact sequential redundancy pruning.
 * Eliminates any ticket whose covered targets are all covered by at least one other ticket.
 *
 * @param {number[]} ticketMasks
 * @param {number} v
 * @param {number} t
 * @param {number} m
 * @param {number} numTargets
 * @returns {number[]}
 */
function pruneRedundantTickets(ticketMasks, v, t, m, numTargets) {
  if (ticketMasks.length <= 1) return ticketMasks.slice();

  const coverCount = new Uint16Array(numTargets);
  const inBits = new Int32Array(8);
  const outBits = new Int32Array(24);

  for (let i = 0; i < ticketMasks.length; i++) {
    forEachCoveredTargetRank(ticketMasks[i], v, t, m, inBits, outBits, (uRank) => {
      coverCount[uRank]++;
    });
  }

  const active = ticketMasks.slice();
  let removedAny = true;

  while (removedAny && active.length > 1) {
    removedAny = false;
    // Scan from newest to oldest (late greedy picks are most likely to become redundant)
    for (let i = active.length - 1; i >= 0; i--) {
      const mask = active[i];
      let hasUniqueTarget = false;
      forEachCoveredTargetRank(mask, v, t, m, inBits, outBits, (uRank) => {
        if (coverCount[uRank] === 1) {
          hasUniqueTarget = true;
        }
      });

      if (!hasUniqueTarget) {
        forEachCoveredTargetRank(mask, v, t, m, inBits, outBits, (uRank) => {
          coverCount[uRank]--;
        });
        active.splice(i, 1);
        removedAny = true;
      }
    }
  }

  return active;
}

/**
 * Stage 3: Nurmela-Östergård Guided Tabu Local Search Wheel Reduction ("Reduce-by-1").
 *
 * Repeatedly removes the ticket with fewest uniquely covered targets and applies fast
 * incremental 1-element swaps targeting uncovered subsets until uncoveredSize === 0,
 * shrinking the wheel strictly toward the theoretical lower bound within `timeBudgetMs`.
 *
 * @param {number[]} initialTickets
 * @param {number} v
 * @param {number} t
 * @param {number} m
 * @param {Uint32Array} targetMasks
 * @param {number} numCandidates
 * @param {number} lowerBound
 * @param {number} timeBudgetMs
 * @param {() => number} rng
 * @param {((ticketsCount: number, elapsedRatio: number) => void) | null} onProgress
 * @returns {{ tickets: number[], reductionsFound: number, iterationsRun: number }}
 */
function runLocalSearchReduction(
  initialTickets,
  v,
  t,
  m,
  targetMasks,
  numCandidates,
  lowerBound,
  timeBudgetMs,
  rng,
  onProgress
) {
  let bestTickets = initialTickets.slice();
  const numTargets = targetMasks.length;
  let reductionsFound = 0;
  let totalIterations = 0;

  if (bestTickets.length <= lowerBound || timeBudgetMs <= 0) {
    return { tickets: bestTickets, reductionsFound, iterationsRun: 0 };
  }

  const startTime = performance.now();
  const deadline = startTime + timeBudgetMs;

  const coverCount = new Uint16Array(numTargets);
  const uncoveredList = new Int32Array(numTargets);
  const uncoveredPos = new Int32Array(numTargets);
  const tabuUntil = new Int32Array(numCandidates);

  const inBits = new Int32Array(8);
  const outBits = new Int32Array(24);
  const outCandidates = new Int32Array(8);
  const inCandidates = new Int32Array(8);

  let uncoveredSize = 0;

  function addTicketCover(mask) {
    forEachCoveredTargetRank(mask, v, t, m, inBits, outBits, (uRank) => {
      if (coverCount[uRank] === 0) {
        const pos = uncoveredPos[uRank];
        const lastRank = uncoveredList[--uncoveredSize];
        if (pos !== uncoveredSize) {
          uncoveredList[pos] = lastRank;
          uncoveredPos[lastRank] = pos;
        }
        uncoveredPos[uRank] = -1;
      }
      coverCount[uRank]++;
    });
  }

  function removeTicketCover(mask) {
    forEachCoveredTargetRank(mask, v, t, m, inBits, outBits, (uRank) => {
      coverCount[uRank]--;
      if (coverCount[uRank] === 0) {
        uncoveredPos[uRank] = uncoveredSize;
        uncoveredList[uncoveredSize++] = uRank;
      }
    });
  }

  function countNewlyCovered(mask) {
    let gained = 0;
    forEachCoveredTargetRank(mask, v, t, m, inBits, outBits, (uRank) => {
      if (coverCount[uRank] === 0) {
        gained++;
      }
    });
    return gained;
  }

  // Outer loop: attempt to reduce wheel size from b -> b - 1 repeatedly
  while (bestTickets.length > lowerBound && performance.now() < deadline) {
    // Initialize cover state from bestTickets
    coverCount.fill(0);
    uncoveredPos.fill(-1);
    uncoveredSize = 0;

    for (let u = 0; u < numTargets; u++) {
      uncoveredPos[u] = u;
      uncoveredList[u] = u;
    }
    uncoveredSize = numTargets;

    const currentTickets = bestTickets.slice();
    const ticketSet = new Set(currentTickets);

    for (let i = 0; i < currentTickets.length; i++) {
      addTicketCover(currentTickets[i]);
    }

    // Choose ticket with fewest uniquely covered targets to drop
    let dropIdx = 0;
    let minUnique = Infinity;
    let tieCnt = 0;
    for (let i = 0; i < currentTickets.length; i++) {
      let uniq = 0;
      forEachCoveredTargetRank(currentTickets[i], v, t, m, inBits, outBits, (uRank) => {
        if (coverCount[uRank] === 1) uniq++;
      });
      if (uniq < minUnique) {
        minUnique = uniq;
        dropIdx = i;
        tieCnt = 1;
      } else if (uniq === minUnique) {
        tieCnt++;
        if (rng() * tieCnt < 1) dropIdx = i;
      }
    }

    const droppedMask = currentTickets[dropIdx];
    removeTicketCover(droppedMask);
    ticketSet.delete(droppedMask);
    currentTickets.splice(dropIdx, 1);

    if (uncoveredSize === 0) {
      bestTickets = pruneRedundantTickets(currentTickets, v, t, m, numTargets);
      reductionsFound++;
      continue;
    }

    tabuUntil.fill(0);
    const tabuTenure = Math.max(4, Math.min(28, Math.floor(currentTickets.length * 0.55) + 4));
    let bestUncovered = uncoveredSize;
    let stagnation = 0;
    const maxStagnation = Math.max(120, currentTickets.length * 14);
    let iter = 0;
    let reducedThisRound = false;

    const matchingIndices = [];
    const fallbackIndices = [];

    while (uncoveredSize > 0 && performance.now() < deadline && stagnation < maxStagnation) {
      iter++;
      totalIterations++;

      // Pick a random uncovered target subset u
      const uRank = uncoveredList[Math.floor(rng() * uncoveredSize)];
      const uMask = targetMasks[uRank];

      matchingIndices.length = 0;
      fallbackIndices.length = 0;

      // Find tickets within 1-swap reach of covering u (|B ∩ u| === t - 1)
      for (let i = 0; i < currentTickets.length; i++) {
        const overlap = popcount32(currentTickets[i] & uMask);
        if (overlap === t - 1) {
          matchingIndices.push(i);
        } else if (overlap === t - 2) {
          fallbackIndices.push(i);
        }
      }

      const poolIndices = matchingIndices.length > 0 ? matchingIndices : fallbackIndices;
      if (poolIndices.length === 0) {
        stagnation++;
        continue;
      }

      // Cap tickets evaluated per step on very large wheels to keep iteration throughput high
      const maxEvalTickets = 18;
      if (poolIndices.length > maxEvalTickets) {
        for (let i = 0; i < maxEvalTickets; i++) {
          const j = i + Math.floor(rng() * (poolIndices.length - i));
          const tmp = poolIndices[i];
          poolIndices[i] = poolIndices[j];
          poolIndices[j] = tmp;
        }
        poolIndices.length = maxEvalTickets;
      }

      let bestMoveTi = -1;
      let bestMoveNewMask = 0;
      let bestMoveResultUncovered = Infinity;
      let bestMoveTies = 0;

      for (let p = 0; p < poolIndices.length; p++) {
        const ti = poolIndices[p];
        const oldMask = currentTickets[ti];

        // Extract swap candidates: out ∈ oldMask \ uMask, in ∈ uMask \ oldMask
        let outLen = 0;
        let inLen = 0;
        let diffOut = oldMask & ~uMask;
        while (diffOut !== 0) {
          const b = diffOut & -diffOut;
          outCandidates[outLen++] = b;
          diffOut ^= b;
        }
        let diffIn = uMask & ~oldMask;
        while (diffIn !== 0) {
          const b = diffIn & -diffIn;
          inCandidates[inLen++] = b;
          diffIn ^= b;
        }

        // Temporarily remove oldMask to evaluate all its 1-swap replacements cleanly
        removeTicketCover(oldMask);
        const uncoveredWithoutOld = uncoveredSize;

        for (let oi = 0; oi < outLen; oi++) {
          const base = oldMask ^ outCandidates[oi];
          for (let ii = 0; ii < inLen; ii++) {
            const newMask = base | inCandidates[ii];
            if (ticketSet.has(newMask)) continue;

            const gained = countNewlyCovered(newMask);
            const resultUncovered = uncoveredWithoutOld - gained;

            const newRank = rank6FromMask(newMask);
            const isTabu = iter < tabuUntil[newRank];
            const aspiration = resultUncovered === 0 || resultUncovered < bestUncovered;

            if (isTabu && !aspiration) continue;

            if (resultUncovered < bestMoveResultUncovered) {
              bestMoveResultUncovered = resultUncovered;
              bestMoveTi = ti;
              bestMoveNewMask = newMask;
              bestMoveTies = 1;
            } else if (resultUncovered === bestMoveResultUncovered) {
              bestMoveTies++;
              if (rng() * bestMoveTies < 1) {
                bestMoveTi = ti;
                bestMoveNewMask = newMask;
              }
            }
          }
        }

        // Restore oldMask before checking next ticket
        addTicketCover(oldMask);

        // Immediate short-circuit if a 0-uncovered solution was already discovered!
        if (bestMoveResultUncovered === 0) break;
      }

      if (bestMoveTi === -1) {
        stagnation++;
        continue;
      }

      // Commit the selected 1-element swap
      const oldMask = currentTickets[bestMoveTi];
      removeTicketCover(oldMask);
      ticketSet.delete(oldMask);

      addTicketCover(bestMoveNewMask);
      ticketSet.add(bestMoveNewMask);
      currentTickets[bestMoveTi] = bestMoveNewMask;

      tabuUntil[rank6FromMask(oldMask)] = iter + tabuTenure;

      if (uncoveredSize < bestUncovered) {
        bestUncovered = uncoveredSize;
        stagnation = 0;
      } else {
        stagnation++;
      }

      if (uncoveredSize === 0) {
        bestTickets = pruneRedundantTickets(currentTickets, v, t, m, numTargets);
        reductionsFound++;
        reducedThisRound = true;
        if (onProgress) {
          onProgress(
            bestTickets.length,
            Math.min(1, (performance.now() - startTime) / timeBudgetMs)
          );
        }
        break;
      }

      if (onProgress && (iter & 63) === 0) {
        onProgress(
          bestTickets.length,
          Math.min(1, (performance.now() - startTime) / timeBudgetMs)
        );
      }
    }

    if (!reducedThisRound && performance.now() < deadline) {
      // Restart from a different randomly chosen dropped ticket if time remains
      continue;
    }
  }

  return { tickets: bestTickets, reductionsFound, iterationsRun: totalIterations };
}

/**
 * Generates a mathematically guaranteed Mega-Sena combinatorial wheel for the user's pool.
 *
 * @param {object} config
 * @param {number[]} config.pool User-selected Mega-Sena numbers (6 ≤ v ≤ 20)
 * @param {4 | 5} config.targetHits 4 = Quadra, 5 = Quina
 * @param {4 | 5 | 6} config.conditionHits Drawn numbers assumed inside pool (default 6; t ≤ m ≤ 6)
 * @param {'balanced' | 'deep'} [config.optimizationDepth='balanced']
 * @param {(progress: { stage: string, percent: number, detail: string }) => void} [config.onProgress]
 */
export function generateCombinatorialWheel({
  pool,
  targetHits,
  conditionHits = 6,
  optimizationDepth = 'balanced',
  onProgress,
}) {
  const startTime = performance.now();

  // Deduplicate and sort pool in ascending order
  const sortedPool = Array.from(new Set(pool.map(Number))).sort((a, b) => a - b);
  const v = sortedPool.length;
  const t = targetHits;
  const m = Math.max(t, Math.min(TICKET_SIZE, conditionHits));

  if (v < TICKET_SIZE || v > 20) {
    throw new RangeError(`Pool size v=${v} out of supported range [6, 20].`);
  }
  if (t !== 4 && t !== 5) {
    throw new RangeError(`Target guarantee t=${t} must be 4 (Quadra) or 5 (Quina).`);
  }

  const bounds = computeTheoreticalBounds(v, t, m);
  const fullWheelCount = binomial(v, TICKET_SIZE);

  // Fast exact path for trivial 1-ticket closures (e.g., v=6; v=7 Quina/Quadra-if-6; v=8 Quadra-if-6)
  if (bounds.perTicketCoverage >= bounds.universeSize) {
    const singleMask = (1 << TICKET_SIZE) - 1;
    const verification = verifyWheelCoverageExhaustive([singleMask], v, t, m);
    const tickets = [maskToNumbers(singleMask, sortedPool)];
    return {
      sortedPool,
      v,
      t,
      m,
      ticketMasks: new Uint32Array([singleMask]),
      tickets,
      ticketCount: 1,
      fullWheelCount,
      savingsRatio: 1 - 1 / fullWheelCount,
      bounds,
      achievedLowerBound: true,
      greedyInitialCount: 1,
      prunedCount: 1,
      localSearchReductions: 0,
      localSearchIterations: 0,
      verification,
      computeTimeMs: performance.now() - startTime,
    };
  }

  onProgress?.({
    stage: 'indexing',
    percent: 5,
    detail: `Generating ${bounds.universeSize.toLocaleString()} target subsets and ${fullWheelCount.toLocaleString()} candidate blocks…`,
  });

  const targetMasks = generateAllMasks(v, m);
  const candMasks = m === 6 ? targetMasks : generateAllMasks(v, TICKET_SIZE);

  // Stage 1: Multi-start Exact Incremental Greedy Set Cover
  // Fewer restarts on very large v so Stage 1 remains ultra-snappy
  const greedyRestarts =
    v <= 12 ? (optimizationDepth === 'deep' ? 5 : 3) :
    v <= 15 ? (optimizationDepth === 'deep' ? 3 : 2) : 1;

  /** @type {number[] | null} */
  let bestGreedy = null;

  for (let pass = 0; pass < greedyRestarts; pass++) {
    const rng = createRng(0x9e3779b9 ^ (v * 1009 + t * 97 + m * 31 + pass * 7919));
    const candidateSolution = runIncrementalGreedyPass(
      v,
      t,
      m,
      targetMasks,
      candMasks,
      bounds.perTicketCoverage,
      rng,
      pass > 0,
      pass === 0
        ? (pct) =>
            onProgress?.({
              stage: 'greedy',
              percent: 10 + Math.floor(pct * 0.45),
              detail: `Incremental Set Cover pass 1/${greedyRestarts} — ${pct}% of ${bounds.universeSize.toLocaleString()} subsets covered`,
            })
        : null
    );

    const prunedPass = pruneRedundantTickets(candidateSolution, v, t, m, targetMasks.length);
    if (bestGreedy === null || prunedPass.length < bestGreedy.length) {
      bestGreedy = prunedPass;
    }

    onProgress?.({
      stage: 'greedy',
      percent: 55 + Math.floor(((pass + 1) / greedyRestarts) * 10),
      detail: `Pass ${pass + 1}/${greedyRestarts} complete — best wheel: ${bestGreedy.length} tickets`,
    });

    if (bestGreedy.length <= bounds.lowerBound) {
      break;
    }
  }

  const greedyInitialCount = bestGreedy.length;
  const prunedTickets = pruneRedundantTickets(bestGreedy, v, t, m, targetMasks.length);

  // Stage 3: Nurmela-Östergård Tabu Local Search Wheel Reduction
  let finalMasks = prunedTickets;
  let localSearchReductions = 0;
  let localSearchIterations = 0;

  if (finalMasks.length > bounds.lowerBound) {
    const budgetMs =
      optimizationDepth === 'deep'
        ? (v <= 15 ? 1200 : 700)
        : (v <= 15 ? 380 : 250);

    onProgress?.({
      stage: 'optimizing',
      percent: 68,
      detail: `Optimizing ${finalMasks.length} tickets via Tabu Local Search (lower bound: ${bounds.lowerBound})…`,
    });

    const optRng = createRng(0x517cc1b7 ^ (v * 4099 + t * 257 + m * 13));
    const lsResult = runLocalSearchReduction(
      finalMasks,
      v,
      t,
      m,
      targetMasks,
      candMasks.length,
      bounds.lowerBound,
      budgetMs,
      optRng,
      (curCount, ratio) => {
        onProgress?.({
          stage: 'optimizing',
          percent: 68 + Math.floor(ratio * 24),
          detail: `Local search reduction: ${curCount} tickets (lower bound: ${bounds.lowerBound})`,
        });
      }
    );

    finalMasks = lsResult.tickets;
    localSearchReductions = lsResult.reductionsFound;
    localSearchIterations = lsResult.iterationsRun;
  }

  // Decode masks to sorted real Mega-Sena numbers and sort tickets lexicographically for clean UX
  const ticketEntries = finalMasks.map((mask) => ({
    mask,
    numbers: maskToNumbers(mask, sortedPool),
  }));

  ticketEntries.sort((a, b) => {
    for (let i = 0; i < TICKET_SIZE; i++) {
      if (a.numbers[i] !== b.numbers[i]) return a.numbers[i] - b.numbers[i];
    }
    return 0;
  });

  const sortedMasks = new Uint32Array(ticketEntries.length);
  const tickets = new Array(ticketEntries.length);
  for (let i = 0; i < ticketEntries.length; i++) {
    sortedMasks[i] = ticketEntries[i].mask;
    tickets[i] = ticketEntries[i].numbers;
  }

  // Final Independent Exhaustive Verification across ALL C(v, m) targets
  onProgress?.({
    stage: 'verifying',
    percent: 95,
    detail: `Independently verifying 100% coverage over all ${bounds.universeSize.toLocaleString()} target combinations…`,
  });

  const verification = verifyWheelCoverageExhaustive(sortedMasks, v, t, m);
  if (!verification.verified) {
    throw new Error(
      `Mathematical verification failed: ${verification.uncoveredCount} of ${verification.totalTargets} subsets uncovered.`
    );
  }

  return {
    sortedPool,
    v,
    t,
    m,
    ticketMasks: sortedMasks,
    tickets,
    ticketCount: tickets.length,
    fullWheelCount,
    savingsRatio: 1 - tickets.length / fullWheelCount,
    bounds,
    achievedLowerBound: tickets.length === bounds.lowerBound,
    greedyInitialCount,
    prunedCount: prunedTickets.length,
    localSearchReductions,
    localSearchIterations,
    verification,
    computeTimeMs: performance.now() - startTime,
  };
}
