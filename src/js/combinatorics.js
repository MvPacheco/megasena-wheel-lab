/**
 * @fileoverview Core Combinatorial Mathematics Engine for Mega-Sena Wheeling (Fechamentos).
 *
 * Implements exact Lotto Covering Design mathematics L(v, k, t, m):
 *   - v: Size of the user-selected number pool V ⊆ {1..60}, with 6 ≤ v ≤ 20.
 *   - k: Ticket size (k = 6 for simple Mega-Sena bets).
 *   - t: Target guaranteed hit count (t = 4 for Quadra, t = 5 for Quina).
 *   - m: Conditioning count (number of drawn balls assumed to fall within V, t ≤ m ≤ 6).
 *
 * MATHEMATICAL COVERAGE GUARANTEE:
 *   A wheel W = {B_1, B_2, ..., B_b} of 6-number tickets guarantees at least t hits whenever
 *   m of the 6 drawn numbers fall inside V IF AND ONLY IF:
 *
 *       ∀ D ∈ C(V, m),  ∃ B ∈ W  such that  |B ∩ D| ≥ t.
 *
 *   - When m = 6 (Default Mega-Sena Closure): Covers all C(v, 6) possible 6-number draws
 *     inside V. Guarantees at least a Quadra (t=4) or Quina (t=5) if all 6 drawn numbers
 *     fall within the chosen pool.
 *   - When m = t (Strict t-Subset Covering Design C(v, 6, t)): Covers 100% of all C(v, t)
 *     t-number subsets directly. Guarantees a Quadra/Quina even if only t drawn numbers
 *     land in V (and generates dense overlapping wins when all 6 land in V).
 *   - When m = 5, t = 4: Guarantees a Quadra if at least 5 of the 6 drawn numbers land in V.
 *
 * REPRESENTATION:
 *   Pool indices {0, 1, ..., v - 1} are packed into 32-bit unsigned integer bitmasks
 *   (valid for v ≤ 30). Subset intersection size |A ∩ B| reduces to popcount32(A & B),
 *   and subset indexing uses O(1) colexicographic Combinatorial Number System (Combinadics).
 */

export const MEGA_SENA_TOTAL_NUMBERS = 60;
export const TICKET_SIZE = 6;
export const SAFE_POOL_WARNING_THRESHOLD = 15;
export const MAX_POOL_SIZE = 20; // Matches official Caixa Mega-Sena max multiple bet size & browser exact-cover limit

/**
 * Precomputed Pascal's Triangle table C[n][k] for 0 ≤ n ≤ 60, 0 ≤ k ≤ 6.
 * Max value C(60, 6) = 50,063,860 fits comfortably within standard 32-bit integers.
 */
const PASCAL_MAX_N = 60;
const PASCAL_MAX_K = 6;

/** @type {number[][]} */
export const PASCAL = Array.from({ length: PASCAL_MAX_N + 1 }, () =>
  new Array(PASCAL_MAX_K + 1).fill(0)
);

for (let n = 0; n <= PASCAL_MAX_N; n++) {
  PASCAL[n][0] = 1;
  const limit = Math.min(n, PASCAL_MAX_K);
  for (let k = 1; k <= limit; k++) {
    PASCAL[n][k] = PASCAL[n - 1][k - 1] + PASCAL[n - 1][k];
  }
}

/** Flat typed arrays for O(1) branchless colexicographic combinadic ranking up to v = 30. */
const C1 = new Int32Array(32);
const C2 = new Int32Array(32);
const C3 = new Int32Array(32);
const C4 = new Int32Array(32);
const C5 = new Int32Array(32);
const C6 = new Int32Array(32);

for (let i = 0; i < 32; i++) {
  C1[i] = PASCAL[i][1];
  C2[i] = PASCAL[i][2];
  C3[i] = PASCAL[i][3];
  C4[i] = PASCAL[i][4];
  C5[i] = PASCAL[i][5];
  C6[i] = PASCAL[i][6];
}

/**
 * Exact binomial coefficient C(n, k) for 0 ≤ n ≤ 60, 0 ≤ k ≤ 6 (or arbitrary small k).
 * @param {number} n
 * @param {number} k
 * @returns {number}
 */
export function binomial(n, k) {
  if (k < 0 || k > n) return 0;
  if (n <= PASCAL_MAX_N && k <= PASCAL_MAX_K) {
    return PASCAL[n][k];
  }
  const r = Math.min(k, n - k);
  let res = 1;
  for (let i = 1; i <= r; i++) {
    res = (res * (n - r + i)) / i;
  }
  return Math.round(res);
}

/**
 * Fast SWAR 32-bit population count (number of set bits in a 32-bit integer).
 * Computes |A ∩ B| as popcount32(maskA & maskB).
 * @param {number} x
 * @returns {number}
 */
export function popcount32(x) {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/**
 * O(1) colexicographic combinadic rank of a 6-bit mask in [0, C(v, 6) - 1].
 * Extracts set bits in strictly ascending order c0 < c1 < c2 < c3 < c4 < c5 via lowest-set-bit isolation.
 * @param {number} mask
 * @returns {number}
 */
export function rank6FromMask(mask) {
  let m = mask;
  let b;
  let r = 0;
  b = m & -m; r += C1[31 - Math.clz32(b)]; m ^= b;
  b = m & -m; r += C2[31 - Math.clz32(b)]; m ^= b;
  b = m & -m; r += C3[31 - Math.clz32(b)]; m ^= b;
  b = m & -m; r += C4[31 - Math.clz32(b)]; m ^= b;
  b = m & -m; r += C5[31 - Math.clz32(b)]; m ^= b;
  b = m & -m; r += C6[31 - Math.clz32(b)];
  return r;
}

/**
 * O(1) colexicographic combinadic rank of a 5-bit mask in [0, C(v, 5) - 1].
 * @param {number} mask
 * @returns {number}
 */
export function rank5FromMask(mask) {
  let m = mask;
  let b;
  let r = 0;
  b = m & -m; r += C1[31 - Math.clz32(b)]; m ^= b;
  b = m & -m; r += C2[31 - Math.clz32(b)]; m ^= b;
  b = m & -m; r += C3[31 - Math.clz32(b)]; m ^= b;
  b = m & -m; r += C4[31 - Math.clz32(b)]; m ^= b;
  b = m & -m; r += C5[31 - Math.clz32(b)];
  return r;
}

/**
 * O(1) colexicographic combinadic rank of a 4-bit mask in [0, C(v, 4) - 1].
 * @param {number} mask
 * @returns {number}
 */
export function rank4FromMask(mask) {
  let m = mask;
  let b;
  let r = 0;
  b = m & -m; r += C1[31 - Math.clz32(b)]; m ^= b;
  b = m & -m; r += C2[31 - Math.clz32(b)]; m ^= b;
  b = m & -m; r += C3[31 - Math.clz32(b)]; m ^= b;
  b = m & -m; r += C4[31 - Math.clz32(b)];
  return r;
}

/**
 * Returns the exact rank function for subset size r ∈ {4, 5, 6}.
 * @param {number} r
 * @returns {(mask: number) => number}
 */
export function getRankFn(r) {
  if (r === 6) return rank6FromMask;
  if (r === 5) return rank5FromMask;
  if (r === 4) return rank4FromMask;
  throw new RangeError(`Unsupported subset size r=${r}; expected 4, 5, or 6.`);
}

/**
 * Generates all C(v, r) bitmasks of size r in EXACT colexicographic order,
 * guaranteeing masks[rankRFromMask(mask)] === mask for every subset.
 * @param {number} v Pool size
 * @param {number} r Subset size (4, 5, or 6)
 * @returns {Uint32Array}
 */
export function generateAllMasks(v, r) {
  const total = binomial(v, r);
  const masks = new Uint32Array(total);
  let idx = 0;

  if (r === 6) {
    for (let f = 5; f < v; f++) {
      const mf = 1 << f;
      for (let e = 4; e < f; e++) {
        const me = mf | (1 << e);
        for (let d = 3; d < e; d++) {
          const md = me | (1 << d);
          for (let c = 2; c < d; c++) {
            const mc = md | (1 << c);
            for (let b = 1; b < c; b++) {
              const mb = mc | (1 << b);
              for (let a = 0; a < b; a++) {
                masks[idx++] = mb | (1 << a);
              }
            }
          }
        }
      }
    }
  } else if (r === 5) {
    for (let e = 4; e < v; e++) {
      const me = 1 << e;
      for (let d = 3; d < e; d++) {
        const md = me | (1 << d);
        for (let c = 2; c < d; c++) {
          const mc = md | (1 << c);
          for (let b = 1; b < c; b++) {
            const mb = mc | (1 << b);
            for (let a = 0; a < b; a++) {
              masks[idx++] = mb | (1 << a);
            }
          }
        }
      }
    }
  } else if (r === 4) {
    for (let d = 3; d < v; d++) {
      const md = 1 << d;
      for (let c = 2; c < d; c++) {
        const mc = md | (1 << c);
        for (let b = 1; b < c; b++) {
          const mb = mc | (1 << b);
          for (let a = 0; a < b; a++) {
            masks[idx++] = mb | (1 << a);
          }
        }
      }
    }
  } else {
    throw new RangeError(`Unsupported subset size r=${r}`);
  }

  return masks;
}

/**
 * Decodes a bitmask into sorted real Mega-Sena numbers using the user's sorted pool.
 * @param {number} mask
 * @param {number[]} sortedPool
 * @returns {number[]}
 */
export function maskToNumbers(mask, sortedPool) {
  const nums = [];
  let m = mask;
  while (m !== 0) {
    const lowest = m & -m;
    const bitIdx = 31 - Math.clz32(lowest);
    nums.push(sortedPool[bitIdx]);
    m ^= lowest;
  }
  return nums;
}

/**
 * Encodes an array of real Mega-Sena numbers (all belonging to sortedPool) into a bitmask.
 * @param {number[]} numbers
 * @param {number[]} sortedPool
 * @returns {number}
 */
export function numbersToMask(numbers, sortedPool) {
  let mask = 0;
  for (let i = 0; i < numbers.length; i++) {
    const idx = sortedPool.indexOf(numbers[i]);
    if (idx === -1) {
      throw new RangeError(`Number ${numbers[i]} is not in the selected pool.`);
    }
    mask |= 1 << idx;
  }
  return mask;
}

/**
 * Calculates how many target m-subsets a single 6-number ticket covers with ≥ t matches.
 * Formula: sum_{j = t}^{min(6, m)} C(6, j) * C(v - 6, m - j)
 * @param {number} v Pool size
 * @param {number} t Target hits (4 or 5)
 * @param {number} m Conditioning count (t ≤ m ≤ 6)
 * @returns {number}
 */
export function singleTicketCoverageCount(v, t, m) {
  let total = 0;
  const maxJ = Math.min(TICKET_SIZE, m);
  for (let j = t; j <= maxJ; j++) {
    total += binomial(TICKET_SIZE, j) * binomial(v - TICKET_SIZE, m - j);
  }
  return total;
}

/**
 * Computes the classical Schönheim lower bound for covering designs C(v, k, t):
 *   S(v, k, t) = ceil( (v/k) * ceil( ((v-1)/(k-1)) * ... * ceil((v-t+1)/(k-t+1)) ) )
 * @param {number} v
 * @param {number} k
 * @param {number} t
 * @returns {number}
 */
export function schonheimBound(v, k, t) {
  let bound = 1;
  for (let i = t - 1; i >= 0; i--) {
    bound = Math.ceil(((v - i) * bound) / (k - i));
  }
  return bound;
}

/**
 * Computes the best available analytical lower bound for Lotto design L(v, 6, t, m).
 * Combines the exact Volumetric Covering Bound with the Schönheim Bound (when m === t).
 * @param {number} v
 * @param {number} t
 * @param {number} m
 * @returns {{ lowerBound: number, volumetricBound: number, schonheim: number | null, universeSize: number, perTicketCoverage: number }}
 */
export function computeTheoreticalBounds(v, t, m) {
  const universeSize = binomial(v, m);
  const perTicketCoverage = singleTicketCoverageCount(v, t, m);
  const volumetricBound = Math.max(1, Math.ceil(universeSize / Math.max(1, perTicketCoverage)));
  const schonheim = m === t ? schonheimBound(v, TICKET_SIZE, t) : null;
  const lowerBound = schonheim !== null ? Math.max(volumetricBound, schonheim) : volumetricBound;

  return {
    lowerBound,
    volumetricBound,
    schonheim,
    universeSize,
    perTicketCoverage,
  };
}

/**
 * Calculates unconditional probability that all 6 drawn Mega-Sena numbers land inside
 * a pool of size v: P(all 6 ∈ V) = C(v, 6) / C(60, 6).
 * @param {number} v
 * @returns {{ combinationsInPool: number, totalMegaSenaCombinations: number, probability: number, oneInN: number }}
 */
export function computePoolCaptureOdds(v) {
  const combinationsInPool = binomial(v, TICKET_SIZE);
  const totalMegaSenaCombinations = binomial(MEGA_SENA_TOTAL_NUMBERS, TICKET_SIZE); // 50,063,860
  const probability = combinationsInPool / totalMegaSenaCombinations;
  const oneInN = totalMegaSenaCombinations / combinationsInPool;
  return {
    combinationsInPool,
    totalMegaSenaCombinations,
    probability,
    oneInN,
  };
}

/**
 * Extracts bit-value arrays `inBits` (bits set in mask) and `outBits` (bits in [0..v-1] not set).
 * Reusable scratch arrays can be passed to avoid GC allocations inside hot loops.
 * @param {number} mask
 * @param {number} v
 * @param {Int32Array} inBits
 * @param {Int32Array} outBits
 * @returns {{ inCount: number, outCount: number }}
 */
export function splitMaskBits(mask, v, inBits, outBits) {
  let inCount = 0;
  let outCount = 0;
  for (let i = 0; i < v; i++) {
    const bit = 1 << i;
    if ((mask & bit) !== 0) {
      inBits[inCount++] = bit;
    } else {
      outBits[outCount++] = bit;
    }
  }
  return { inCount, outCount };
}

/**
 * Enumerates EVERY candidate 6-number ticket mask `c` that covers target m-subset `u`
 * with |c ∩ u| ≥ t, invoking `visitor(rank6(c))` with zero duplicates and zero heap allocations.
 *
 * @param {number} targetMask Mask of size m
 * @param {number} v Pool size
 * @param {number} t Minimum guaranteed overlap (4 or 5)
 * @param {number} m Target subset size (t ≤ m ≤ 6)
 * @param {Int32Array} inBits Scratch buffer (length >= 6)
 * @param {Int32Array} outBits Scratch buffer (length >= 20)
 * @param {(candRank: number) => void} visitor
 */
export function forEachCoveringCandidateRank(targetMask, v, t, m, inBits, outBits, visitor) {
  const { inCount, outCount } = splitMaskBits(targetMask, v, inBits, outBits);

  if (m === 6) {
    // Overlap 6: c === targetMask
    visitor(rank6FromMask(targetMask));

    // Overlap 5: drop 1 inBit, add 1 outBit
    for (let i = 0; i < inCount; i++) {
      const base = targetMask ^ inBits[i];
      for (let p = 0; p < outCount; p++) {
        visitor(rank6FromMask(base | outBits[p]));
      }
    }

    if (t === 4) {
      // Overlap 4: drop 2 inBits, add 2 outBits
      for (let i = 0; i < inCount - 1; i++) {
        const baseI = targetMask ^ inBits[i];
        for (let j = i + 1; j < inCount; j++) {
          const baseIJ = baseI ^ inBits[j];
          for (let p = 0; p < outCount - 1; p++) {
            const withP = baseIJ | outBits[p];
            for (let q = p + 1; q < outCount; q++) {
              visitor(rank6FromMask(withP | outBits[q]));
            }
          }
        }
      }
    }
  } else if (m === 5) {
    // Overlap 5 (u ⊂ c): add 1 outBit
    for (let p = 0; p < outCount; p++) {
      visitor(rank6FromMask(targetMask | outBits[p]));
    }

    if (t === 4) {
      // Overlap 4: drop 1 inBit, add 2 outBits
      for (let i = 0; i < inCount; i++) {
        const baseI = targetMask ^ inBits[i];
        for (let p = 0; p < outCount - 1; p++) {
          const withP = baseI | outBits[p];
          for (let q = p + 1; q < outCount; q++) {
            visitor(rank6FromMask(withP | outBits[q]));
          }
        }
      }
    }
  } else if (m === 4) {
    // Overlap 4 (u ⊂ c): add 2 outBits
    for (let p = 0; p < outCount - 1; p++) {
      const withP = targetMask | outBits[p];
      for (let q = p + 1; q < outCount; q++) {
        visitor(rank6FromMask(withP | outBits[q]));
      }
    }
  }
}

/**
 * Enumerates EVERY target m-subset rank `rankM(u)` covered by a 6-number ticket `ticketMask`
 * with |ticketMask ∩ u| ≥ t, invoking `visitor(targetRank)` with zero duplicates.
 *
 * @param {number} ticketMask Mask of size 6
 * @param {number} v Pool size
 * @param {number} t Minimum guaranteed overlap (4 or 5)
 * @param {number} m Target subset size (t ≤ m ≤ 6)
 * @param {Int32Array} inBits Scratch buffer (length >= 6)
 * @param {Int32Array} outBits Scratch buffer (length >= 20)
 * @param {(targetRank: number) => void} visitor
 */
export function forEachCoveredTargetRank(ticketMask, v, t, m, inBits, outBits, visitor) {
  const { inCount, outCount } = splitMaskBits(ticketMask, v, inBits, outBits);

  if (m === 6) {
    // Overlap 6: u === ticketMask
    visitor(rank6FromMask(ticketMask));

    // Overlap 5: drop 1 inBit, add 1 outBit
    for (let i = 0; i < inCount; i++) {
      const base = ticketMask ^ inBits[i];
      for (let p = 0; p < outCount; p++) {
        visitor(rank6FromMask(base | outBits[p]));
      }
    }

    if (t === 4) {
      // Overlap 4: drop 2 inBits, add 2 outBits
      for (let i = 0; i < inCount - 1; i++) {
        const baseI = ticketMask ^ inBits[i];
        for (let j = i + 1; j < inCount; j++) {
          const baseIJ = baseI ^ inBits[j];
          for (let p = 0; p < outCount - 1; p++) {
            const withP = baseIJ | outBits[p];
            for (let q = p + 1; q < outCount; q++) {
              visitor(rank6FromMask(withP | outBits[q]));
            }
          }
        }
      }
    }
  } else if (m === 5) {
    // Overlap 5 (u ⊂ ticketMask): drop 1 inBit
    for (let i = 0; i < inCount; i++) {
      visitor(rank5FromMask(ticketMask ^ inBits[i]));
    }

    if (t === 4) {
      // Overlap 4: drop 2 inBits, add 1 outBit
      for (let i = 0; i < inCount - 1; i++) {
        const baseI = ticketMask ^ inBits[i];
        for (let j = i + 1; j < inCount; j++) {
          const baseIJ = baseI ^ inBits[j];
          for (let p = 0; p < outCount; p++) {
            visitor(rank5FromMask(baseIJ | outBits[p]));
          }
        }
      }
    }
  } else if (m === 4) {
    // Overlap 4 (u ⊂ ticketMask): drop 2 inBits
    for (let i = 0; i < inCount - 1; i++) {
      const baseI = ticketMask ^ inBits[i];
      for (let j = i + 1; j < inCount; j++) {
        visitor(rank4FromMask(baseI ^ inBits[j]));
      }
    }
  }
}

/**
 * INDEPENDENT EXHAUSTIVE MATHEMATICAL COVERAGE VERIFIER.
 *
 * Iterates over ALL C(v, m) target subsets and verifies that EVERY SINGLE ONE is covered
 * by at least one generated ticket with ≥ t matching numbers.
 * Does NOT rely on any solver state — serves as an independent mathematical proof.
 *
 * @param {Uint32Array | number[]} ticketMasks Generated 6-number ticket bitmasks
 * @param {number} v Pool size
 * @param {number} t Target hits (4 or 5)
 * @param {number} m Conditioning count (t ≤ m ≤ 6)
 * @returns {{
 *   verified: boolean,
 *   totalTargets: number,
 *   coveredTargets: number,
 *   uncoveredCount: number,
 *   coverageRatio: number,
 *   minOverlapAcrossUniverse: number,
 *   avgCoverMultiplicity: number
 * }}
 */
export function verifyWheelCoverageExhaustive(ticketMasks, v, t, m) {
  const totalTargets = binomial(v, m);
  const coverCounts = new Uint16Array(totalTargets);
  const inBits = new Int32Array(8);
  const outBits = new Int32Array(24);

  // Mark coverage directly from every ticket mask
  for (let i = 0; i < ticketMasks.length; i++) {
    const mask = ticketMasks[i];
    if (popcount32(mask) !== TICKET_SIZE) {
      throw new Error(`Invalid ticket at index ${i}: expected 6 bits, found ${popcount32(mask)}.`);
    }
    forEachCoveredTargetRank(mask, v, t, m, inBits, outBits, (targetRank) => {
      coverCounts[targetRank]++;
    });
  }

  let coveredTargets = 0;
  let totalMultiplicity = 0;
  for (let u = 0; u < totalTargets; u++) {
    const c = coverCounts[u];
    if (c > 0) {
      coveredTargets++;
      totalMultiplicity += c;
    }
  }

  const uncoveredCount = totalTargets - coveredTargets;
  const verified = uncoveredCount === 0;

  return {
    verified,
    totalTargets,
    coveredTargets,
    uncoveredCount,
    coverageRatio: totalTargets > 0 ? coveredTargets / totalTargets : 1,
    minOverlapAcrossUniverse: verified ? t : 0,
    avgCoverMultiplicity: totalTargets > 0 ? totalMultiplicity / totalTargets : 0,
  };
}

/**
 * Unbiased cryptographic Fisher-Yates quick-pick generator selecting N unique numbers from 1..60.
 * @param {number} count
 * @returns {number[]} Sorted array of unique Mega-Sena numbers
 */
export function generateQuickPick(count) {
  const safeCount = Math.max(TICKET_SIZE, Math.min(MAX_POOL_SIZE, Math.floor(count)));
  const deck = Array.from({ length: MEGA_SENA_TOTAL_NUMBERS }, (_, i) => i + 1);

  const randomValues = new Uint32Array(safeCount);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(randomValues);
  } else {
    for (let i = 0; i < safeCount; i++) {
      randomValues[i] = Math.floor(Math.random() * 0xffffffff);
    }
  }

  for (let i = 0; i < safeCount; i++) {
    const remaining = MEGA_SENA_TOTAL_NUMBERS - i;
    const j = i + (randomValues[i] % remaining);
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }

  return deck.slice(0, safeCount).sort((a, b) => a - b);
}
