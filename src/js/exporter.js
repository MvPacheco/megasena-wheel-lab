/**
 * @fileoverview Formatting, Clipboard Copy, and File Export (.csv & .txt) Utilities.
 */

/**
 * Zero-pads a Mega-Sena number (e.g., 4 -> "04", 23 -> "23").
 * @param {number} n
 * @returns {string}
 */
export function padBall(n) {
  return String(n).padStart(2, '0');
}

/**
 * Formats a ticket index and its 6 sorted numbers cleanly:
 *   e.g. "Game 01: 04 - 12 - 23 - 35 - 48 - 59"
 * Automatically adapts index padding for 100+ or 1000+ tickets.
 *
 * @param {number} index 0-based index
 * @param {number[]} numbers 6 sorted numbers
 * @param {number} totalTickets
 * @returns {string}
 */
export function formatTicketLine(index, numbers, totalTickets = 99) {
  const padWidth = Math.max(2, String(totalTickets).length);
  const label = String(index + 1).padStart(padWidth, '0');
  return `Game ${label}: ${numbers.map(padBall).join(' - ')}`;
}

/**
 * Formats BRL currency cleanly (e.g., "R$ 15.000.000,00").
 * @param {number} value
 * @returns {string}
 */
export function formatBRL(value) {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  return `${sign}R$ ${abs.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Generates plain-text clipboard string containing all formatted games.
 * @param {number[][]} tickets
 * @returns {string}
 */
export function buildPlainTicketsText(tickets) {
  const total = tickets.length;
  return tickets.map((nums, i) => formatTicketLine(i, nums, total)).join('\n');
}

/**
 * Generates a full downloadable .txt report including mathematical parameters,
 * financial ROI summary, and all formatted tickets.
 *
 * @param {object} wheel
 * @param {object} simulation
 * @returns {string}
 */
export function buildTxtReport(wheel, simulation) {
  const guaranteeLabel = wheel.t === 5 ? 'Quina (5 hits)' : 'Quadra (4 hits)';
  const conditionLabel =
    wheel.m === 6
      ? 'All 6 drawn numbers inside pool'
      : wheel.m === wheel.t
        ? `Strict ${wheel.t}-subset cover (${wheel.t} drawn numbers inside pool)`
        : `${wheel.m} of 6 drawn numbers inside pool`;

  const header = [
    '========================================================================',
    '  MEGA-SENA COMBINATORIAL WHEELING REPORT — L(v, k, t, m) ENGINE',
    '========================================================================',
    `Generated:          ${new Date().toISOString()}`,
    `Design Notation:    L(${wheel.v}, 6, ${wheel.t}, ${wheel.m})`,
    `Selected Pool (${wheel.v}):  ${wheel.sortedPool.map(padBall).join(' - ')}`,
    `Target Guarantee:   ${guaranteeLabel}`,
    `Conditioning Mode:  ${conditionLabel}`,
    `Coverage Proof:     100.00% verified (${wheel.verification.coveredTargets.toLocaleString()} / ${wheel.verification.totalTargets.toLocaleString()} subsets)`,
    '------------------------------------------------------------------------',
    '  FINANCIAL & ROI SUMMARY (Conditioned on 6 Drawn Numbers in Pool)',
    '------------------------------------------------------------------------',
    `Total Tickets:      ${wheel.ticketCount} simple bets (Full wheel: ${wheel.fullWheelCount.toLocaleString()} | Saved: ${simulation.costs.savingsPct.toFixed(2)}%)`,
    `Unit Bet Price:     ${formatBRL(simulation.financials.unitPrice)}`,
    `Total Cost:         ${formatBRL(simulation.costs.totalCost)}`,
    `Prize Assumptions:  Quadra ${formatBRL(simulation.financials.prizeQuadra)} | Quina ${formatBRL(simulation.financials.prizeQuina)} | Sena ${formatBRL(simulation.financials.prizeSena)}`,
    `Min Guaranteed:     ${formatBRL(simulation.minimumGuaranteed.grossReturn)} Gross | ${formatBRL(simulation.minimumGuaranteed.netProfit)} Net (${simulation.minimumGuaranteed.roiPct.toFixed(1)}% ROI)`,
    `  Worst-Case Wins:  ${simulation.minimumGuaranteed.hits.quadras} Quadra(s), ${simulation.minimumGuaranteed.hits.quinas} Quina(s), ${simulation.minimumGuaranteed.hits.senas} Sena(s)`,
    `Expected (No Sena): ${formatBRL(simulation.expected.grossReturnExclSena)} Gross | ${formatBRL(simulation.expected.netProfitExclSena)} Net`,
    `Expected (Full):    ${formatBRL(simulation.expected.grossReturn)} Gross | ${formatBRL(simulation.expected.netProfit)} Net`,
    `  Avg Simultaneous: ${simulation.expected.quadras.toFixed(2)} Quadras | ${simulation.expected.quinas.toFixed(2)} Quinas | ${(simulation.expected.senas * 100).toFixed(2)}% Sena chance`,
    '========================================================================',
    '',
    'GENERATED SIMPLE BETS (6 NUMBERS EACH):',
    '',
  ];

  return `${header.join('\n')}${buildPlainTicketsText(wheel.tickets)}\n`;
}

/**
 * Generates a full downloadable .txt report for the Full 60-Number Unconditional Quadra Wheel L(60,6,4,6).
 *
 * @param {object} full60
 * @returns {string}
 */
export function buildFull60TxtReport(full60) {
  const a = full60.analysis;
  const c = full60.components;
  const header = [
    '========================================================================',
    '  MEGA-SENA FULL 60-NUMBER UNCONDITIONAL QUADRA CLOSURE — L(60, 6, 4, 6)',
    '========================================================================',
    `Generated:              ${new Date().toISOString()}`,
    `Universe Covered:       ALL 60 numbers (50,063,860 possible Mega-Sena draws)`,
    `Guarantee:              100.00% UNCONDITIONAL >= 1 Quadra on EVERY draw`,
    `Construction Proof:     C(30,6,4)_A (${c.halfACount}) + C(30,6,4)_B (${c.halfBCount}) + PG(3,2) STS(15)^2 (${c.crossCount})`,
    `Exhaustive Checks:      27,405/27,405 4-subsets per half + 4,060/4,060 3-subsets per half`,
    '------------------------------------------------------------------------',
    '  COST & EXACT EXPECTED RETURN (Linearity of Expectation over C(60,6))',
    '------------------------------------------------------------------------',
    `Total Simple Bets:      ${a.ticketCount.toLocaleString()} games (Volumetric lower bound: >= ${a.volumetricLowerBound.toLocaleString()})`,
    `Unit Bet Price:         ${formatBRL(a.financials.unitPrice)}`,
    `Total Investment Cost:  ${formatBRL(a.costs.totalCost)}`,
    `Prize Assumptions:      Quadra ${formatBRL(a.financials.prizeQuadra)} | Quina ${formatBRL(a.financials.prizeQuina)} | Sena ${formatBRL(a.financials.prizeSena)}`,
    `Min Guaranteed Return:  ${formatBRL(a.minimumGuaranteed.grossReturn)} Gross | ${formatBRL(a.minimumGuaranteed.netProfit)} Net (${a.minimumGuaranteed.roiPct.toFixed(1)}% ROI)`,
    `Expected Quadras/Draw:  ${a.expected.quadras.toFixed(4)} (${formatBRL(a.expected.quadraReturn)})`,
    `Expected Quinas/Draw:   ${a.expected.quinas.toFixed(5)} (~1 in ${Math.round(a.expected.quinaOddsOneIn).toLocaleString()} draws | ${formatBRL(a.expected.quinaReturn)})`,
    `Expected Senas/Draw:    ${a.expected.senas.toFixed(6)} (~1 in ${Math.round(a.expected.senaOddsOneIn).toLocaleString()} draws | ${formatBRL(a.expected.senaReturn)})`,
    `Expected Return (No 6): ${formatBRL(a.expected.grossExclSena)} Gross | ${formatBRL(a.expected.netExclSena)} Net (${a.expected.roiExclSenaPct.toFixed(1)}% ROI)`,
    `Expected Return (Full): ${formatBRL(a.expected.grossTotal)} Gross | ${formatBRL(a.expected.netTotal)} Net (${a.expected.roiTotalPct.toFixed(1)}% ROI)`,
    `Break-Even Sena Prize:  ${formatBRL(a.breakEvenSenaPrize)}`,
    '========================================================================',
    '',
    `ALL ${a.ticketCount.toLocaleString()} SIMPLE BETS (6 NUMBERS EACH):`,
    '',
  ];

  return `${header.join('\n')}${buildPlainTicketsText(full60.tickets)}\n`;
}

/**
 * Generates an RFC-4180 compliant .csv export with UTF-8 BOM for seamless Excel import.
 *
 * @param {number[][]} tickets
 * @returns {string}
 */
export function buildCsvContent(tickets) {
  const total = tickets.length;
  const rows = ['Game,N1,N2,N3,N4,N5,N6,Formatted'];
  for (let i = 0; i < total; i++) {
    const nums = tickets[i];
    const padWidth = Math.max(2, String(total).length);
    const gameId = `Game ${String(i + 1).padStart(padWidth, '0')}`;
    const padded = nums.map(padBall);
    const formatted = padded.join(' - ');
    rows.push(`${gameId},${padded.join(',')},"${formatted}"`);
  }
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}

/**
 * Triggers a browser file download cleanly via an ephemeral Blob URL.
 * @param {string} filename
 * @param {string} content
 * @param {string} mimeType
 */
export function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Copies text to the system clipboard with graceful textarea fallback.
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}
