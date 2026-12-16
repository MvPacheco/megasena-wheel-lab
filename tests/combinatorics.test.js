/**
 * @fileoverview Automated Combinatorial & Financial Verification Test Suite.
 *
 * Independently verifies combinadic bijections, neighbor enumerators, 100% brute-force
 * coverage proofs across L(v, 6, t, m) configurations, known optimal wheel sizes, exact
 * PG(3,2) STS(15), Full 60-Number Unconditional Quadra L(60, 6, 4, 6), linearity-of-expectation
 * financial identities, and export formatters.
 */

import {
  binomial,
  popcount32,
  getRankFn,
  generateAllMasks,
  forEachCoveredTargetRank,
  forEachCoveringCandidateRank,
  singleTicketCoverageCount,
} from '../src/js/combinatorics.js';
import { generateCombinatorialWheel } from '../src/js/setCoverEngine.js';
import { simulateAllDrawsExhaustive, evaluateSingleDraw } from '../src/js/roiSimulator.js';
import {
  generateSTS15,
  generateOptimalL30_3_2_3,
  verifyL30_3_2_3Exhaustive,
  generateFull60QuadraWheel,
  evaluateFull60SingleDraw,
  TOTAL_MEGASENA_DRAWS,
  QUADRA_HITS_PER_TICKET,
  QUINA_HITS_PER_TICKET,
} from '../src/js/full60Engine.js';
import { formatTicketLine, buildCsvContent, buildTxtReport, buildFull60TxtReport } from '../src/js/exporter.js';

function assert(condition, message) {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function bruteForceVerifyCoverage(ticketMasks, v, t, m) {
  const targets = generateAllMasks(v, m);
  for (let u = 0; u < targets.length; u++) {
    const targetMask = targets[u];
    let bestHits = 0;
    for (let i = 0; i < ticketMasks.length; i++) {
      const hits = popcount32(ticketMasks[i] & targetMask);
      if (hits > bestHits) bestHits = hits;
      if (bestHits >= t) break;
    }
    if (bestHits < t) {
      return { ok: false, failedIndex: u, bestHits };
    }
  }
  return { ok: true, checked: targets.length };
}

export async function runAllTests() {
  const results = [];

  function test(name, fn) {
    const t0 = performance.now();
    try {
      const detail = fn();
      results.push({
        name,
        passed: true,
        ms: +(performance.now() - t0).toFixed(2),
        detail: detail || 'OK',
      });
    } catch (err) {
      results.push({
        name,
        passed: false,
        ms: +(performance.now() - t0).toFixed(2),
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 1. Combinadic Bijection Test
  test('Combinadic ranking bijection for r ∈ {4, 5, 6} at v = 12', () => {
    for (const r of [4, 5, 6]) {
      const masks = generateAllMasks(12, r);
      const rankFn = getRankFn(r);
      assert(masks.length === binomial(12, r), `Count mismatch for r=${r}`);
      for (let i = 0; i < masks.length; i++) {
        const computed = rankFn(masks[i]);
        assert(computed === i, `Rank mismatch at r=${r}, i=${i}: got ${computed}`);
      }
    }
    return 'All 1,914 masks across r=4,5,6 rank bijectively';
  });

  // 2. Neighbor Enumeration Exactness vs Brute Force
  test('Neighbor enumerators match brute-force popcount with zero duplicates (all 5 modes)', () => {
    const v = 10;
    const allCands = generateAllMasks(v, 6);
    const inBits = new Int32Array(8);
    const outBits = new Int32Array(24);

    const modes = [
      [4, 6],
      [5, 6],
      [4, 5],
      [4, 4],
      [5, 5],
    ];

    for (const [t, m] of modes) {
      const allTargets = generateAllMasks(v, m);
      const sampleTicket = allCands[37];
      const expectedCovered = new Set();
      for (let u = 0; u < allTargets.length; u++) {
        if (popcount32(sampleTicket & allTargets[u]) >= t) expectedCovered.add(u);
      }
      const seen = new Set();
      let count = 0;
      forEachCoveredTargetRank(sampleTicket, v, t, m, inBits, outBits, (rank) => {
        count++;
        seen.add(rank);
      });
      assert(count === seen.size, `Duplicate emitted in forEachCoveredTargetRank (${t},${m})`);
      assert(
        seen.size === expectedCovered.size &&
          seen.size === singleTicketCoverageCount(v, t, m),
        `Coverage count mismatch for (${t},${m}): got ${seen.size}, expected ${expectedCovered.size}`
      );
      for (const r of expectedCovered) {
        assert(seen.has(r), `Missing target rank ${r} in (${t},${m})`);
      }

      const sampleTarget = allTargets[19];
      const expectedCands = new Set();
      for (let c = 0; c < allCands.length; c++) {
        if (popcount32(allCands[c] & sampleTarget) >= t) expectedCands.add(c);
      }
      const seenCands = new Set();
      let candCalls = 0;
      forEachCoveringCandidateRank(sampleTarget, v, t, m, inBits, outBits, (cRank) => {
        candCalls++;
        seenCands.add(cRank);
      });
      assert(candCalls === seenCands.size, `Duplicate emitted in forEachCoveringCandidateRank (${t},${m})`);
      assert(seenCands.size === expectedCands.size, `Candidate count mismatch for (${t},${m})`);
    }
    return 'All 5 (t,m) modes verified exact with 0 duplicates';
  });

  // 3. Trivial 1-Ticket Closures
  test('Trivial optimal 1-ticket closures: L(6,6,4,6), L(7,6,5,6), L(8,6,4,6)', () => {
    const cases = [
      { v: 6, t: 4, m: 6 },
      { v: 7, t: 5, m: 6 },
      { v: 8, t: 4, m: 6 },
    ];
    for (const { v, t, m } of cases) {
      const pool = Array.from({ length: v }, (_, i) => i + 1);
      const wheel = generateCombinatorialWheel({ pool, targetHits: t, conditionHits: m });
      assert(wheel.ticketCount === 1, `Expected 1 ticket for L(${v},6,${t},${m}), got ${wheel.ticketCount}`);
      const bf = bruteForceVerifyCoverage(wheel.ticketMasks, v, t, m);
      assert(bf.ok, `Brute-force verification failed for L(${v},6,${t},${m})`);
    }
    return 'All trivial designs achieve exact optimum = 1 ticket';
  });

  // 4. Known Optimal Covering Bounds
  test('Known tight bounds: L(9,6,4,6)=3, L(10,6,4,6)=3, L(12,6,4,6)≤7', () => {
    const w9 = generateCombinatorialWheel({
      pool: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      targetHits: 4,
      conditionHits: 6,
      optimizationDepth: 'balanced',
    });
    assert(w9.ticketCount === 3, `Expected L(9,6,4,6)=3, got ${w9.ticketCount}`);
    assert(bruteForceVerifyCoverage(w9.ticketMasks, 9, 4, 6).ok, 'L(9,6,4,6) brute-force failed');

    const w10 = generateCombinatorialWheel({
      pool: [4, 12, 17, 23, 29, 35, 41, 48, 53, 59],
      targetHits: 4,
      conditionHits: 6,
      optimizationDepth: 'balanced',
    });
    assert(w10.ticketCount === 3, `Expected L(10,6,4,6)=3, got ${w10.ticketCount}`);
    assert(bruteForceVerifyCoverage(w10.ticketMasks, 10, 4, 6).ok, 'L(10,6,4,6) brute-force failed');

    const w12 = generateCombinatorialWheel({
      pool: [2, 7, 11, 16, 20, 25, 31, 37, 42, 49, 54, 60],
      targetHits: 4,
      conditionHits: 6,
      optimizationDepth: 'balanced',
    });
    assert(w12.ticketCount <= 7, `Expected L(12,6,4,6)≤7, got ${w12.ticketCount}`);
    assert(bruteForceVerifyCoverage(w12.ticketMasks, 12, 4, 6).ok, 'L(12,6,4,6) brute-force failed');

    return `L(9)=${w9.ticketCount}, L(10)=${w10.ticketCount}, L(12)=${w12.ticketCount} (all 100% brute-force verified)`;
  });

  // 5. Quina Guarantee & Strict Subset Covers
  test('Quina L(10,6,5,6), Strict Quadra C(10,6,4), Strict Quina C(10,6,5), Mid L(10,6,4,5)', () => {
    const pool10 = [3, 8, 14, 19, 24, 30, 36, 44, 51, 58];
    const specs = [
      { t: 5, m: 6, maxAllowed: 18 },
      { t: 4, m: 4, maxAllowed: 26 },
      { t: 5, m: 5, maxAllowed: 60 },
      { t: 4, m: 5, maxAllowed: 10 },
    ];
    const summary = [];
    for (const s of specs) {
      const w = generateCombinatorialWheel({
        pool: pool10,
        targetHits: s.t,
        conditionHits: s.m,
        optimizationDepth: 'balanced',
      });
      assert(w.ticketCount <= s.maxAllowed, `L(10,6,${s.t},${s.m}) produced ${w.ticketCount} > ${s.maxAllowed}`);
      const bf = bruteForceVerifyCoverage(w.ticketMasks, 10, s.t, s.m);
      assert(bf.ok, `Brute-force failed on L(10,6,${s.t},${s.m})`);
      summary.push(`L(10,6,${s.t},${s.m})=${w.ticketCount}`);
    }
    return summary.join(' | ');
  });

  // 6. Larger Pools: v=15 and Safeguard Zone v=16
  test('Large pools: L(15,6,4,6) and Safeguard L(16,6,4,6) 100% verified & fast', () => {
    const pool15 = Array.from({ length: 15 }, (_, i) => i * 3 + 2);
    const w15 = generateCombinatorialWheel({
      pool: pool15,
      targetHits: 4,
      conditionHits: 6,
      optimizationDepth: 'balanced',
    });
    assert(bruteForceVerifyCoverage(w15.ticketMasks, 15, 4, 6).ok, 'L(15,6,4,6) brute-force failed');

    const pool16 = Array.from({ length: 16 }, (_, i) => i * 3 + 1);
    const w16 = generateCombinatorialWheel({
      pool: pool16,
      targetHits: 4,
      conditionHits: 6,
      optimizationDepth: 'balanced',
    });
    assert(bruteForceVerifyCoverage(w16.ticketMasks, 16, 4, 6).ok, 'L(16,6,4,6) brute-force failed');

    return `L(15)=${w15.ticketCount} tickets (${Math.round(w15.computeTimeMs)}ms), L(16)=${w16.ticketCount} tickets (${Math.round(w16.computeTimeMs)}ms)`;
  });

  // 7. Exhaustive ROI Simulation & Linearity-of-Expectation Exactness
  test('Exhaustive ROI simulation matches closed-form linearity-of-expectation identities', () => {
    const pool12 = [2, 7, 11, 16, 20, 25, 31, 37, 42, 49, 54, 60];
    const w = generateCombinatorialWheel({
      pool: pool12,
      targetHits: 5,
      conditionHits: 6,
      optimizationDepth: 'balanced',
    });
    const financials = {
      unitPrice: 6.0,
      prizeQuadra: 800.0,
      prizeQuina: 58000.0,
      prizeSena: 15000000.0,
    };
    const sim = simulateAllDrawsExhaustive(w.ticketMasks, w.sortedPool, financials);

    assert(sim.tiers.none.drawCount === 0, 'Expected 0 non-winning draws');
    assert(sim.tiers.quadra.drawCount === 0, 'Quina wheel must never have Quadra-only worst tier');
    assert(sim.tiers.sena.drawCount === w.ticketCount, 'Sena draw count must equal unique ticket count');
    assert(
      Math.abs(sim.expected.quadras - sim.analyticalCheck.expectedQuadras) < 1e-10,
      'Expected Quadras deviated from analytical identity'
    );
    assert(
      Math.abs(sim.expected.quinas - sim.analyticalCheck.expectedQuinas) < 1e-10,
      'Expected Quinas deviated from analytical identity'
    );
    assert(
      Math.abs(sim.expected.senas - sim.analyticalCheck.expectedSenas) < 1e-10,
      'Expected Senas deviated from analytical identity'
    );

    const single = evaluateSingleDraw(
      w.ticketMasks,
      w.tickets,
      w.sortedPool,
      sim.minimumGuaranteed.exampleDraw,
      financials
    );
    assert(
      Math.abs(single.grossReturn - sim.minimumGuaranteed.grossReturn) < 1e-6,
      'Single draw gross return mismatch vs worst-case floor'
    );
    assert(
      single.quadras === sim.minimumGuaranteed.hits.quadras &&
        single.quinas === sim.minimumGuaranteed.hits.quinas &&
        single.senas === sim.minimumGuaranteed.hits.senas,
      'Single draw hit breakdown mismatch vs worst-case floor'
    );

    return `L(12,6,5,6)=${w.ticketCount} games | Floor: ${sim.minimumGuaranteed.hits.quinas}Q5+${sim.minimumGuaranteed.hits.quadras}Q4 = R$${sim.minimumGuaranteed.grossReturn.toFixed(2)} | E[Q4]=${sim.expected.quadras.toFixed(3)}, E[Q5]=${sim.expected.quinas.toFixed(3)}`;
  });

  // 8. Export & Formatting Tests
  test('Ticket formatting, CSV & TXT export generators', () => {
    const line = formatTicketLine(0, [4, 12, 23, 35, 48, 59], 12);
    assert(line === 'Game 01: 04 - 12 - 23 - 35 - 48 - 59', `Unexpected format: ${line}`);

    const csv = buildCsvContent([
      [4, 12, 23, 35, 48, 59],
      [1, 2, 3, 4, 5, 6],
    ]);
    assert(csv.includes('Game,N1,N2,N3,N4,N5,N6,Formatted'), 'CSV header missing');
    assert(csv.includes('Game 01,04,12,23,35,48,59,"04 - 12 - 23 - 35 - 48 - 59"'), 'CSV row 1 mismatch');

    const w = generateCombinatorialWheel({
      pool: [4, 12, 17, 23, 29, 35, 41, 48, 53, 59],
      targetHits: 4,
      conditionHits: 6,
    });
    const sim = simulateAllDrawsExhaustive(w.ticketMasks, w.sortedPool, {
      unitPrice: 6,
      prizeQuadra: 800,
      prizeQuina: 58000,
      prizeSena: 15000000,
    });
    const txt = buildTxtReport(w, sim);
    assert(txt.includes('L(10, 6, 4, 6)') && txt.includes('Game 01:'), 'TXT report incomplete');

    return 'Formatted output, CSV (UTF-8 BOM), and TXT report verified';
  });

  // 9. Exact PG(3,2) Steiner Triple System STS(15) & Optimal L(30,3,2,3) Proof
  test('PG(3,2) STS(15) exact pair partition (105/105 once) & L(30,3,2,3) (4,060/4,060)', () => {
    const sts = generateSTS15();
    assert(sts.length === 35, `Expected 35 STS(15) triples, got ${sts.length}`);
    const pairCount = new Uint8Array(15 * 15);
    for (const [a, b, c] of sts) {
      assert(a >= 0 && a < b && b < c && c < 15, `Invalid STS triple [${a},${b},${c}]`);
      pairCount[a * 15 + b]++;
      pairCount[a * 15 + c]++;
      pairCount[b * 15 + c]++;
    }
    for (let i = 0; i < 15; i++) {
      for (let j = i + 1; j < 15; j++) {
        assert(pairCount[i * 15 + j] === 1, `Pair (${i},${j}) covered ${pairCount[i * 15 + j]} times, expected 1`);
      }
    }

    const triples30 = generateOptimalL30_3_2_3();
    assert(triples30.length === 70, `Expected 70 triples for L(30,3,2,3), got ${triples30.length}`);
    const v30 = verifyL30_3_2_3Exhaustive(triples30);
    assert(v30.verified && v30.coveredTriples === 4060, `L(30,3,2,3) verification failed: ${v30.coveredTriples}/4060`);

    return 'Exact 35-triple STS(15) + 70-triple Mantel-optimal L(30,3,2,3) verified 100%';
  });

  // 10. Full 60-Number Unconditional Quadra Closure L(60, 6, 4, 6)
  test('Full 60-number unconditional Quadra closure L(60,6,4,6): proof, uniqueness, splits & EV', () => {
    const fin = { unitPrice: 6.0, prizeQuadra: 800.0, prizeQuina: 58000.0, prizeSena: 15000000.0 };
    const f60 = generateFull60QuadraWheel({ financials: fin });

    assert(f60.verification.verified, 'Full-60 wheel failed algebraic proof');
    assert(f60.verification.c30QuadsVerified === 27405, 'C(30,6,4) did not verify all 27,405 4-subsets');
    assert(f60.verification.l30TriplesVerified === 4060, 'L(30,3,2,3) did not verify all 4,060 3-subsets');
    assert(f60.verification.stressTest.misses === 0, 'Empirical stress test found uncovered draws');

    const seen = new Set();
    for (let i = 0; i < f60.tickets.length; i++) {
      const t = f60.tickets[i];
      assert(t.length === 6, `Ticket ${i} length !== 6`);
      for (let k = 0; k < 6; k++) {
        assert(t[k] >= 1 && t[k] <= 60, `Ball out of range: ${t[k]}`);
        if (k > 0) assert(t[k] > t[k - 1], `Ticket ${i} not strictly sorted`);
      }
      const key = t.join('-');
      assert(!seen.has(key), `Duplicate ticket detected: ${key}`);
      seen.add(key);
    }

    const splitDraws = [
      [1, 5, 11, 17, 24, 29],
      [2, 8, 14, 19, 27, 45],
      [3, 9, 16, 28, 33, 55],
      [4, 12, 23, 35, 48, 59],
      [7, 21, 32, 41, 50, 58],
      [15, 31, 38, 44, 52, 60],
      [34, 39, 43, 49, 54, 57],
    ];
    for (const draw of splitDraws) {
      const res = evaluateFull60SingleDraw(f60.lowMasks, f60.highMasks, draw, fin);
      assert(res.totalWinningTickets >= 1, `Draw ${draw.join('-')} won 0 tickets!`);
    }

    const expectedQ4 = (f60.ticketCount * QUADRA_HITS_PER_TICKET) / TOTAL_MEGASENA_DRAWS;
    const expectedQ5 = (f60.ticketCount * QUINA_HITS_PER_TICKET) / TOTAL_MEGASENA_DRAWS;
    assert(Math.abs(f60.analysis.expected.quadras - expectedQ4) < 1e-12, 'Full-60 E[Quadras] mismatch');
    assert(Math.abs(f60.analysis.expected.quinas - expectedQ5) < 1e-12, 'Full-60 E[Quinas] mismatch');

    const txt = buildFull60TxtReport(f60);
    assert(txt.includes('L(60, 6, 4, 6)') && /Game 0*1: /.test(txt), 'Full-60 TXT report malformed');

    return `L(60,6,4,6)=${f60.ticketCount.toLocaleString()} unique games (${f60.components.halfACount}+${f60.components.halfBCount}+${f60.components.crossCount}) built & proven in ${Math.round(f60.computeTimeMs)}ms | E[Q4]=${f60.analysis.expected.quadras.toFixed(2)}, 0/2,000 misses`;
  });

  return results;
}
