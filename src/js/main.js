/**
 * @fileoverview Unified Application Controller for MegaSena Wheel Lab.
 *
 * Manages TWO complementary production modes:
 *   - Mode 1 (Default): Full 60-Number Mega-Sena Unconditional Quadra Closure L(60, 6, 4, 6)
 *     Inputs: Unit bet price + Quadra/Quina/Sena prizes.
 *     Outputs: Exact simple 6-number games guaranteeing ≥ 1 Quadra across ALL 50,063,860 draws,
 *              total cost, exact closed-form expected return, break-even jackpot, live 60-ball
 *              draw verifier, and one-click Copy / .CSV / .TXT export.
 *   - Mode 2: Custom Number Pool (6-20 Numbers) — Exact Set Cover L(v, 6, t, m) for Quadra/Quina.
 */

import {
  MEGA_SENA_TOTAL_NUMBERS,
  TICKET_SIZE,
  SAFE_POOL_WARNING_THRESHOLD,
  MAX_POOL_SIZE,
  binomial,
  computeTheoreticalBounds,
  computePoolCaptureOdds,
  generateQuickPick,
} from './combinatorics.js';
import { generateCombinatorialWheel } from './setCoverEngine.js';
import { simulateAllDrawsExhaustive, evaluateSingleDraw } from './roiSimulator.js';
import {
  generateFull60QuadraWheel,
  computeFull60Financials,
  evaluateFull60SingleDraw,
} from './full60Engine.js';
import {
  padBall,
  formatBRL,
  buildPlainTicketsText,
  buildTxtReport,
  buildFull60TxtReport,
  buildCsvContent,
  downloadTextFile,
  copyToClipboard,
} from './exporter.js';
import {
  renderVerificationBanner,
  renderKpiGrid,
  renderScenarioTable,
  renderDistributionCharts,
  renderDrawInspector,
  renderTicketsList,
  renderFull60ProofBanner,
  renderFull60KpiGrid,
  renderFull60FinancialTable,
  renderFull60ConstructionCard,
  renderFull60DrawTester,
} from './uiRenderer.js';

const DEFAULT_CUSTOM_POOL = [4, 12, 17, 23, 29, 35, 41, 48, 53, 59];
const TICKETS_PER_PAGE = 60;

const state = {
  activeMode: /** @type {'full60' | 'custom'} */ ('full60'),

  worker: /** @type {Worker | null} */ (null),
  activeJobId: 0,
  isComputingFull60: false,
  isComputingCustom: false,

  full60: /** @type {any} */ (null),
  f60TestedDraw: new Set([4, 12, 23, 35, 48, 59]),
  f60TestedResult: /** @type {any} */ (null),
  f60SearchFilter: '',
  f60WinningOnly: false,
  f60TicketPage: 1,

  customInitialized: false,
  selectedPool: new Set(DEFAULT_CUSTOM_POOL),
  targetHits: /** @type {4 | 5} */ (4),
  conditionMode: /** @type {'6' | '5' | 'strict'} */ ('6'),
  optimizationDepth: /** @type {'balanced' | 'deep'} */ ('balanced'),
  safeguardConfirmed: false,
  wheel: /** @type {any} */ (null),
  simulation: /** @type {any} */ (null),
  inspectedBalls: new Set(),
  inspectedResult: /** @type {any} */ (null),
  searchFilter: '',
  winningOnly: false,
  ticketPage: 1,
};

const dom = {
  headerNotationBadge: document.getElementById('headerNotationBadge'),
  engineStatusPill: document.getElementById('engineStatusPill'),
  engineStatusText: document.getElementById('engineStatusText'),
  tabFull60: document.getElementById('tabFull60'),
  tabCustomPool: document.getElementById('tabCustomPool'),
  full60Section: document.getElementById('full60Section'),
  customPoolSection: document.getElementById('customPoolSection'),

  f60UnitPrice: /** @type {HTMLInputElement} */ (document.getElementById('f60UnitPrice')),
  f60PrizeQuadra: /** @type {HTMLInputElement} */ (document.getElementById('f60PrizeQuadra')),
  f60PrizeQuina: /** @type {HTMLInputElement} */ (document.getElementById('f60PrizeQuina')),
  f60PrizeSena: /** @type {HTMLInputElement} */ (document.getElementById('f60PrizeSena')),
  btnRunFull60: /** @type {HTMLButtonElement} */ (document.getElementById('btnRunFull60')),
  f60ProgressContainer: document.getElementById('f60ProgressContainer'),
  f60ProgressDetail: document.getElementById('f60ProgressDetail'),
  f60ProgressPercent: document.getElementById('f60ProgressPercent'),
  f60ProgressBar: document.getElementById('f60ProgressBar'),

  f60ResultsSection: document.getElementById('f60ResultsSection'),
  f60ProofBanner: document.getElementById('f60ProofBanner'),
  f60KpiGrid: document.getElementById('f60KpiGrid'),
  f60BreakEvenBadge: document.getElementById('f60BreakEvenBadge'),
  f60FinancialBody: document.getElementById('f60FinancialBody'),
  f60Footnote: document.getElementById('f60Footnote'),
  f60ConstructionCard: document.getElementById('f60ConstructionCard'),

  f60TesterGrid: document.getElementById('f60TesterGrid'),
  f60TesterSummary: document.getElementById('f60TesterSummary'),
  btnF60TestRandom: document.getElementById('btnF60TestRandom'),
  btnF60TestSplit33: document.getElementById('btnF60TestSplit33'),
  btnF60TestSplit42: document.getElementById('btnF60TestSplit42'),
  btnF60TestSplit60: document.getElementById('btnF60TestSplit60'),
  btnF60TestClear: document.getElementById('btnF60TestClear'),

  f60TicketsCountTitle: document.getElementById('f60TicketsCountTitle'),
  btnF60Copy: document.getElementById('btnF60Copy'),
  btnF60ExportCsv: document.getElementById('btnF60ExportCsv'),
  btnF60ExportTxt: document.getElementById('btnF60ExportTxt'),
  f60SearchInput: /** @type {HTMLInputElement} */ (document.getElementById('f60SearchInput')),
  f60FilterWinningWrap: document.getElementById('f60FilterWinningWrap'),
  chkF60WinningOnly: /** @type {HTMLInputElement} */ (document.getElementById('chkF60WinningOnly')),
  f60WinningCount: document.getElementById('f60WinningCount'),
  f60TicketsPagination: document.getElementById('f60TicketsPagination'),
  f60TicketsGrid: document.getElementById('f60TicketsGrid'),

  volanteGrid: document.getElementById('volanteGrid'),
  poolCountDisplay: document.getElementById('poolCountDisplay'),
  selectedPoolPills: document.getElementById('selectedPoolPills'),
  quickPickCount: /** @type {HTMLInputElement} */ (document.getElementById('quickPickCount')),
  btnQuickPick: document.getElementById('btnQuickPick'),
  btnClearPool: document.getElementById('btnClearPool'),

  safeguardBanner: document.getElementById('safeguardBanner'),
  safeguardPoolSize: document.getElementById('safeguardPoolSize'),
  safeguardMessage: document.getElementById('safeguardMessage'),
  chkSafeguardConfirm: /** @type {HTMLInputElement} */ (document.getElementById('chkSafeguardConfirm')),

  segButtons: document.querySelectorAll('.seg-btn'),
  conditionSelect: /** @type {HTMLSelectElement} */ (document.getElementById('conditionSelect')),
  conditionHint: document.getElementById('conditionHint'),
  designNotationBadge: document.getElementById('designNotationBadge'),
  optDepthSelect: /** @type {HTMLSelectElement} */ (document.getElementById('optDepthSelect')),

  inputUnitPrice: /** @type {HTMLInputElement} */ (document.getElementById('inputUnitPrice')),
  inputPrizeQuadra: /** @type {HTMLInputElement} */ (document.getElementById('inputPrizeQuadra')),
  inputPrizeQuina: /** @type {HTMLInputElement} */ (document.getElementById('inputPrizeQuina')),
  inputPrizeSena: /** @type {HTMLInputElement} */ (document.getElementById('inputPrizeSena')),

  pfFullWheel: document.getElementById('pfFullWheel'),
  pfUniverse: document.getElementById('pfUniverse'),
  pfLowerBound: document.getElementById('pfLowerBound'),
  pfPoolOdds: document.getElementById('pfPoolOdds'),

  btnGenerate: /** @type {HTMLButtonElement} */ (document.getElementById('btnGenerate')),
  btnCancel: /** @type {HTMLButtonElement} */ (document.getElementById('btnCancel')),
  progressContainer: document.getElementById('progressContainer'),
  progressDetail: document.getElementById('progressDetail'),
  progressPercent: document.getElementById('progressPercent'),
  progressBar: document.getElementById('progressBar'),

  resultsSection: document.getElementById('resultsSection'),
  verificationBanner: document.getElementById('verificationBanner'),
  kpiGrid: document.getElementById('kpiGrid'),
  simSubtitle: document.getElementById('simSubtitle'),
  profitChanceBadge: document.getElementById('profitChanceBadge'),
  scenarioTableBody: document.getElementById('scenarioTableBody'),
  financialFootnote: document.getElementById('financialFootnote'),
  tierDistributionBox: document.getElementById('tierDistributionBox'),
  overlapHistogramBox: document.getElementById('overlapHistogramBox'),

  inspectorPoolBalls: document.getElementById('inspectorPoolBalls'),
  inspectorSummary: document.getElementById('inspectorSummary'),
  btnInspectWorst: document.getElementById('btnInspectWorst'),
  btnInspectQuina: /** @type {HTMLButtonElement} */ (document.getElementById('btnInspectQuina')),
  btnInspectBest: document.getElementById('btnInspectBest'),
  btnInspectRandom: document.getElementById('btnInspectRandom'),
  btnInspectClear: document.getElementById('btnInspectClear'),

  ticketsCountTitle: document.getElementById('ticketsCountTitle'),
  btnCopyTickets: document.getElementById('btnCopyTickets'),
  btnExportCsv: document.getElementById('btnExportCsv'),
  btnExportTxt: document.getElementById('btnExportTxt'),
  ticketSearchInput: /** @type {HTMLInputElement} */ (document.getElementById('ticketSearchInput')),
  filterWinningWrap: document.getElementById('filterWinningWrap'),
  chkWinningOnly: /** @type {HTMLInputElement} */ (document.getElementById('chkWinningOnly')),
  winningFilterCount: document.getElementById('winningFilterCount'),
  ticketsPagination: document.getElementById('ticketsPagination'),
  ticketsGrid: document.getElementById('ticketsGrid'),

  btnMathModal: document.getElementById('btnMathModal'),
  btnCloseMathModal: document.getElementById('btnCloseMathModal'),
  mathModal: /** @type {HTMLDialogElement} */ (document.getElementById('mathModal')),
  btnThemeToggle: document.getElementById('btnThemeToggle'),
  themeIcon: document.getElementById('themeIcon'),
  toast: document.getElementById('toast'),
};

let toastTimer = null;
function showToast(msg) {
  dom.toast.textContent = msg;
  dom.toast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.remove('show'), 2600);
}

function setEngineStatus(mode, text) {
  dom.engineStatusPill.className = `status-pill status-${mode}`;
  dom.engineStatusText.textContent = text;
}

function destroyWorker() {
  if (state.worker) {
    state.worker.terminate();
    state.worker = null;
  }
}

function switchMode(mode) {
  state.activeMode = mode;
  const isFull60 = mode === 'full60';

  dom.tabFull60.classList.toggle('active', isFull60);
  dom.tabFull60.setAttribute('aria-selected', isFull60 ? 'true' : 'false');
  dom.tabCustomPool.classList.toggle('active', !isFull60);
  dom.tabCustomPool.setAttribute('aria-selected', !isFull60 ? 'true' : 'false');

  dom.full60Section.classList.toggle('hidden', !isFull60);
  dom.customPoolSection.classList.toggle('hidden', isFull60);

  if (isFull60) {
    dom.headerNotationBadge.textContent = 'L(60, 6, 4, 6)';
    if (state.full60) {
      setEngineStatus('ready', `Verified (${state.full60.ticketCount.toLocaleString()} games)`);
    }
  } else {
    dom.headerNotationBadge.textContent = `L(${state.selectedPool.size}, 6, ${state.targetHits}, ${getEffectiveConditionM()})`;
    if (!state.customInitialized) {
      state.customInitialized = true;
      runCustomWheelComputation();
    } else if (state.wheel) {
      setEngineStatus('ready', `Verified (${state.wheel.ticketCount} games)`);
    }
  }
}

function getFull60Financials() {
  return {
    unitPrice: Math.max(0.01, parseFloat(dom.f60UnitPrice.value) || 6.0),
    prizeQuadra: Math.max(0, parseFloat(dom.f60PrizeQuadra.value) || 0),
    prizeQuina: Math.max(0, parseFloat(dom.f60PrizeQuina.value) || 0),
    prizeSena: Math.max(0, parseFloat(dom.f60PrizeSena.value) || 0),
  };
}

function setFull60Busy(busy, detail = '') {
  state.isComputingFull60 = busy;
  dom.btnRunFull60.disabled = busy;
  dom.f60ProgressContainer.classList.toggle('hidden', !busy);
  if (busy) {
    setEngineStatus('busy', 'Building L(60,6,4,6)…');
    dom.f60ProgressDetail.textContent = detail || 'Constructing 60-number covering design…';
    dom.f60ProgressPercent.textContent = '0%';
    dom.f60ProgressBar.style.width = '0%';
  }
}

function runFull60Computation() {
  const jobId = ++state.activeJobId;
  const financials = getFull60Financials();

  setFull60Busy(true, 'Starting Web Worker for L(60, 6, 4, 6)…');
  destroyWorker();

  let launched = false;
  if (typeof Worker !== 'undefined') {
    try {
      const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      state.worker = worker;
      launched = true;

      worker.onmessage = (e) => {
        if (e.data.id !== state.activeJobId) return;
        const { type, payload } = e.data;
        if (type === 'PROGRESS') {
          dom.f60ProgressDetail.textContent = payload.detail;
          dom.f60ProgressPercent.textContent = `${payload.percent}%`;
          dom.f60ProgressBar.style.width = `${payload.percent}%`;
        } else if (type === 'FULL_60_RESULT') {
          onFull60Success(payload);
        } else if (type === 'ERROR') {
          setFull60Busy(false);
          setEngineStatus('error', 'Computation Error');
          showToast(`Error: ${payload.message}`);
        }
      };

      worker.onerror = () => {
        if (jobId === state.activeJobId && state.isComputingFull60) {
          destroyWorker();
          runFull60MainFallback(financials);
        }
      };

      worker.postMessage({ id: jobId, type: 'SOLVE_FULL_60', payload: { financials } });
    } catch {
      launched = false;
    }
  }

  if (!launched) {
    runFull60MainFallback(financials);
  }
}

function runFull60MainFallback(financials) {
  setTimeout(() => {
    try {
      const res = generateFull60QuadraWheel({ financials });
      onFull60Success(res);
    } catch (err) {
      setFull60Busy(false);
      setEngineStatus('error', 'Computation Error');
      showToast(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, 16);
}

function onFull60Success(result) {
  state.full60 = result;
  state.f60SearchFilter = '';
  dom.f60SearchInput.value = '';
  state.f60WinningOnly = false;
  dom.chkF60WinningOnly.checked = false;
  state.f60TicketPage = 1;

  recomputeFull60TestedDraw();
  setFull60Busy(false);
  if (state.activeMode === 'full60') {
    setEngineStatus('ready', `Verified (${result.ticketCount.toLocaleString()} games)`);
  }
  dom.f60ResultsSection.classList.remove('hidden');
  renderFull60All();
}

function refreshFull60FinancialsLive() {
  if (!state.full60 || state.isComputingFull60) return;
  state.full60.analysis = computeFull60Financials(
    state.full60.ticketCount,
    getFull60Financials()
  );
  recomputeFull60TestedDraw();
  renderFull60All();
}

function recomputeFull60TestedDraw() {
  if (!state.full60 || state.f60TestedDraw.size !== TICKET_SIZE) {
    state.f60TestedResult = null;
    return;
  }
  state.f60TestedResult = evaluateFull60SingleDraw(
    state.full60.lowMasks,
    state.full60.highMasks,
    Array.from(state.f60TestedDraw),
    getFull60Financials()
  );
}

function renderFull60All() {
  const f60 = state.full60;
  if (!f60) return;

  renderFull60ProofBanner(dom.f60ProofBanner, f60);
  renderFull60KpiGrid(dom.f60KpiGrid, f60);
  renderFull60FinancialTable(dom.f60FinancialBody, dom.f60BreakEvenBadge, dom.f60Footnote, f60);
  renderFull60ConstructionCard(dom.f60ConstructionCard, f60);
  renderFull60DrawTester(
    dom.f60TesterGrid,
    dom.f60TesterSummary,
    state.f60TestedDraw,
    state.f60TestedResult,
    onToggleF60TestBall
  );
  dom.f60TicketsCountTitle.textContent = f60.ticketCount.toLocaleString();
  renderFull60Tickets();
}

function onToggleF60TestBall(num) {
  if (state.f60TestedDraw.has(num)) {
    state.f60TestedDraw.delete(num);
  } else {
    if (state.f60TestedDraw.size >= TICKET_SIZE) {
      const oldest = state.f60TestedDraw.values().next().value;
      state.f60TestedDraw.delete(oldest);
    }
    state.f60TestedDraw.add(num);
  }
  recomputeFull60TestedDraw();
  state.f60TicketPage = 1;
  renderFull60DrawTester(
    dom.f60TesterGrid,
    dom.f60TesterSummary,
    state.f60TestedDraw,
    state.f60TestedResult,
    onToggleF60TestBall
  );
  renderFull60Tickets();
}

function renderFull60Tickets() {
  if (!state.full60) return;
  const tickets = state.full60.tickets;
  const winningMap = state.f60TestedResult ? state.f60TestedResult.winningMap : null;

  if (winningMap) {
    dom.f60FilterWinningWrap.classList.remove('hidden');
    dom.f60WinningCount.textContent = String(winningMap.size);
  } else {
    dom.f60FilterWinningWrap.classList.add('hidden');
    state.f60WinningOnly = false;
    dom.chkF60WinningOnly.checked = false;
  }

  const filterTokens = state.f60SearchFilter
    .trim()
    .split(/[\s,\-]+/)
    .map((s) => parseInt(s, 10))
    .filter((n) => !Number.isNaN(n) && n >= 1 && n <= MEGA_SENA_TOTAL_NUMBERS);

  /** @type {number[]} */
  const filteredIndices = [];
  for (let i = 0; i < tickets.length; i++) {
    if (state.f60WinningOnly && winningMap && !winningMap.has(i)) continue;
    if (filterTokens.length > 0) {
      const nums = tickets[i];
      let ok = true;
      for (const tok of filterTokens) {
        if (!nums.includes(tok)) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
    }
    filteredIndices.push(i);
  }

  renderTicketsList({
    gridContainer: dom.f60TicketsGrid,
    paginationContainer: dom.f60TicketsPagination,
    tickets,
    filteredIndices,
    page: state.f60TicketPage,
    pageSize: TICKETS_PER_PAGE,
    highlightedBalls: state.f60TestedDraw,
    winningMap,
    onPageChange: (newPage) => {
      state.f60TicketPage = newPage;
      renderFull60Tickets();
    },
  });
}

function randomDistinctFromRange(min, max, count) {
  const arr = [];
  for (let i = min; i <= max; i++) arr.push(i);
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(Math.random() * (arr.length - i));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, count);
}

function applyF60TestDraw(numbers) {
  state.f60TestedDraw = new Set(numbers.sort((a, b) => a - b));
  recomputeFull60TestedDraw();
  state.f60TicketPage = 1;
  renderFull60All();
}

function getSortedPool() {
  return Array.from(state.selectedPool).sort((a, b) => a - b);
}

function getEffectiveConditionM() {
  if (state.conditionMode === 'strict') return state.targetHits;
  if (state.conditionMode === '5') return Math.max(state.targetHits, 5);
  return 6;
}

function getCustomFinancialParams() {
  return {
    unitPrice: Math.max(0.01, parseFloat(dom.inputUnitPrice.value) || 6.0),
    prizeQuadra: Math.max(0, parseFloat(dom.inputPrizeQuadra.value) || 0),
    prizeQuina: Math.max(0, parseFloat(dom.inputPrizeQuina.value) || 0),
    prizeSena: Math.max(0, parseFloat(dom.inputPrizeSena.value) || 0),
  };
}

function initVolanteGrid() {
  const frag = document.createDocumentFragment();
  for (let n = 1; n <= MEGA_SENA_TOTAL_NUMBERS; n++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ball-btn';
    btn.dataset.num = String(n);
    btn.textContent = padBall(n);
    btn.setAttribute('aria-label', `Number ${padBall(n)}`);
    btn.addEventListener('click', () => togglePoolNumber(n));
    frag.appendChild(btn);
  }
  dom.volanteGrid.appendChild(frag);
}

function togglePoolNumber(num) {
  if (state.isComputingCustom) return;
  if (state.selectedPool.has(num)) {
    state.selectedPool.delete(num);
  } else {
    if (state.selectedPool.size >= MAX_POOL_SIZE) {
      showToast(`Custom pool exact covering is capped at ${MAX_POOL_SIZE} numbers. Use All-60 mode for all 60!`);
      return;
    }
    state.selectedPool.add(num);
  }
  if (state.selectedPool.size <= SAFE_POOL_WARNING_THRESHOLD) {
    state.safeguardConfirmed = false;
    dom.chkSafeguardConfirm.checked = false;
  }
  syncPoolUI();
}

function syncPoolUI() {
  const sorted = getSortedPool();
  const v = sorted.length;
  const atCap = v >= MAX_POOL_SIZE;

  dom.poolCountDisplay.textContent = String(v);
  dom.poolCountDisplay.style.color =
    v < TICKET_SIZE
      ? 'var(--rose-400)'
      : v > SAFE_POOL_WARNING_THRESHOLD
        ? 'var(--gold-400)'
        : 'var(--emerald-400)';

  for (const btn of dom.volanteGrid.querySelectorAll('.ball-btn')) {
    const n = Number(btn.dataset.num);
    const isSel = state.selectedPool.has(n);
    btn.classList.toggle('selected', isSel);
    btn.classList.toggle('disabled-cap', atCap && !isSel);
    btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
  }

  if (v === 0) {
    dom.selectedPoolPills.innerHTML = `<span class="muted" style="font-size: 0.78rem;">No numbers selected yet — pick at least 6 balls or click Randomize.</span>`;
  } else {
    dom.selectedPoolPills.innerHTML = sorted
      .map(
        (n) =>
          `<button type="button" class="pool-pill" data-remove="${n}" title="Click to remove ${padBall(n)}">${padBall(n)} ×</button>`
      )
      .join('');
    dom.selectedPoolPills.querySelectorAll('.pool-pill').forEach((el) => {
      el.addEventListener('click', () => togglePoolNumber(Number(el.dataset.remove)));
    });
  }

  const opt5 = dom.conditionSelect.querySelector('option[value="5"]');
  if (opt5) {
    opt5.disabled = state.targetHits === 5;
    if (state.targetHits === 5 && state.conditionMode === '5') {
      state.conditionMode = '6';
      dom.conditionSelect.value = '6';
    }
  }

  syncPreflightAndSafeguard();
}

function syncPreflightAndSafeguard() {
  const v = state.selectedPool.size;
  const t = state.targetHits;
  const m = getEffectiveConditionM();
  const financials = getCustomFinancialParams();

  const notation = v >= TICKET_SIZE ? `L(${v}, 6, ${t}, ${m})` : 'Select ≥ 6 numbers';
  dom.designNotationBadge.textContent = notation;
  if (state.activeMode === 'custom') {
    dom.headerNotationBadge.textContent = notation;
  }

  if (m === 6) {
    dom.conditionHint.textContent =
      'Default economical wheel: covers 100% of all C(v, 6) possible 6-number draws inside your pool.';
  } else if (m === t) {
    dom.conditionHint.textContent = `Strict ${t}-subset covering design C(v, 6, ${t}): guarantees ${t === 5 ? 'Quina' : 'Quadra'} even if only ${t} of the 6 drawn numbers hit your pool.`;
  } else {
    dom.conditionHint.textContent =
      'Intermediate closure L(v, 6, 4, 5): guarantees Quadra if at least 5 of the 6 drawn numbers hit your pool.';
  }

  if (v < TICKET_SIZE) {
    dom.pfFullWheel.textContent = '—';
    dom.pfUniverse.textContent = '—';
    dom.pfLowerBound.textContent = 'Select ≥ 6';
    dom.pfPoolOdds.textContent = '—';
    dom.safeguardBanner.classList.add('hidden');
    dom.btnGenerate.disabled = true;
    return;
  }

  const fullWheel = binomial(v, TICKET_SIZE);
  const bounds = computeTheoreticalBounds(v, t, m);
  const odds = computePoolCaptureOdds(v);
  const minPossibleCost = bounds.lowerBound * financials.unitPrice;

  dom.pfFullWheel.textContent = `${fullWheel.toLocaleString()} (${formatBRL(fullWheel * financials.unitPrice)})`;
  dom.pfUniverse.textContent = `${bounds.universeSize.toLocaleString()} subsets`;
  dom.pfLowerBound.textContent = `≥ ${bounds.lowerBound.toLocaleString()} tickets`;
  dom.pfPoolOdds.textContent = `1 in ${Math.round(odds.oneInN).toLocaleString()}`;

  if (v > SAFE_POOL_WARNING_THRESHOLD) {
    dom.safeguardBanner.classList.remove('hidden');
    dom.safeguardPoolSize.textContent = String(v);
    dom.safeguardMessage.innerHTML =
      `Selecting <strong>${v} numbers</strong> expands the combinatorial space to ` +
      `<strong>${fullWheel.toLocaleString()}</strong> candidate 6-number blocks ` +
      `(target universe: <strong>${bounds.universeSize.toLocaleString()}</strong> subsets; ` +
      `theoretical minimum: <strong>≥ ${bounds.lowerBound.toLocaleString()} tickets</strong> / ` +
      `at least <strong>${formatBRL(minPossibleCost)}</strong>). ` +
      `Computation runs in a background Web Worker and can be cancelled anytime.`;
    dom.btnGenerate.disabled = state.isComputingCustom || !state.safeguardConfirmed;
  } else {
    dom.safeguardBanner.classList.add('hidden');
    dom.btnGenerate.disabled = state.isComputingCustom;
  }
}

function setCustomBusy(busy, detail = '') {
  state.isComputingCustom = busy;
  dom.btnGenerate.disabled =
    busy || (state.selectedPool.size > SAFE_POOL_WARNING_THRESHOLD && !state.safeguardConfirmed);
  dom.btnCancel.classList.toggle('hidden', !busy);
  dom.progressContainer.classList.toggle('hidden', !busy);
  if (busy) {
    setEngineStatus('busy', 'Solving Set Cover…');
    dom.progressDetail.textContent = detail || 'Launching combinatorial engine…';
    dom.progressPercent.textContent = '0%';
    dom.progressBar.style.width = '0%';
  }
}

function runCustomWheelComputation() {
  const sortedPool = getSortedPool();
  if (sortedPool.length < TICKET_SIZE) {
    showToast('Please select at least 6 numbers.');
    return;
  }
  if (sortedPool.length > SAFE_POOL_WARNING_THRESHOLD && !state.safeguardConfirmed) {
    showToast('Please acknowledge the large-pool performance safeguard first.');
    return;
  }

  const jobId = ++state.activeJobId;
  const payload = {
    pool: sortedPool,
    targetHits: state.targetHits,
    conditionHits: getEffectiveConditionM(),
    optimizationDepth: state.optimizationDepth,
    financials: getCustomFinancialParams(),
  };

  setCustomBusy(true, 'Starting Web Worker…');
  destroyWorker();

  let workerLaunched = false;
  if (typeof Worker !== 'undefined') {
    try {
      const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      state.worker = worker;
      workerLaunched = true;

      worker.onmessage = (e) => {
        if (e.data.id !== state.activeJobId) return;
        const { type, payload: data } = e.data;
        if (type === 'PROGRESS') {
          dom.progressDetail.textContent = data.detail;
          dom.progressPercent.textContent = `${data.percent}%`;
          dom.progressBar.style.width = `${data.percent}%`;
        } else if (type === 'RESULT') {
          const wheel = {
            ...data.wheel,
            ticketMasks: Uint32Array.from(data.wheel.ticketMasks),
          };
          onCustomSuccess(wheel, data.simulation);
        } else if (type === 'ERROR') {
          setCustomBusy(false);
          setEngineStatus('error', 'Computation Error');
          showToast(`Error: ${data.message}`);
        }
      };

      worker.onerror = () => {
        if (jobId === state.activeJobId && state.isComputingCustom) {
          destroyWorker();
          runCustomMainFallback(payload);
        }
      };

      worker.postMessage({ id: jobId, type: 'SOLVE_AND_SIMULATE', payload });
    } catch {
      workerLaunched = false;
    }
  }

  if (!workerLaunched) {
    runCustomMainFallback(payload);
  }
}

function runCustomMainFallback(payload) {
  setTimeout(() => {
    try {
      const wheel = generateCombinatorialWheel({
        pool: payload.pool,
        targetHits: payload.targetHits,
        conditionHits: payload.conditionHits,
        optimizationDepth: payload.optimizationDepth,
      });
      const simulation = simulateAllDrawsExhaustive(
        wheel.ticketMasks,
        wheel.sortedPool,
        payload.financials
      );
      onCustomSuccess(wheel, simulation);
    } catch (err) {
      setCustomBusy(false);
      setEngineStatus('error', 'Computation Error');
      showToast(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, 16);
}

function onCustomSuccess(wheel, simulation) {
  state.wheel = wheel;
  state.simulation = simulation;
  state.searchFilter = '';
  dom.ticketSearchInput.value = '';
  state.winningOnly = false;
  dom.chkWinningOnly.checked = false;
  state.ticketPage = 1;

  state.inspectedBalls = new Set(simulation.minimumGuaranteed.exampleDraw);
  recomputeInspectedDraw();

  setCustomBusy(false);
  if (state.activeMode === 'custom') {
    setEngineStatus('ready', `Verified (${wheel.ticketCount} games)`);
  }
  dom.resultsSection.classList.remove('hidden');
  renderAllCustomResults();
}

function refreshCustomFinancialsLive() {
  syncPreflightAndSafeguard();
  if (!state.wheel || state.isComputingCustom) return;

  state.simulation = simulateAllDrawsExhaustive(
    state.wheel.ticketMasks,
    state.wheel.sortedPool,
    getCustomFinancialParams()
  );
  recomputeInspectedDraw();
  renderAllCustomResults();
}

function recomputeInspectedDraw() {
  if (!state.wheel || state.inspectedBalls.size !== TICKET_SIZE) {
    state.inspectedResult = null;
    return;
  }
  state.inspectedResult = evaluateSingleDraw(
    state.wheel.ticketMasks,
    state.wheel.tickets,
    state.wheel.sortedPool,
    Array.from(state.inspectedBalls),
    getCustomFinancialParams()
  );
}

function renderAllCustomResults() {
  const { wheel, simulation } = state;
  if (!wheel || !simulation) return;

  renderVerificationBanner(dom.verificationBanner, wheel);
  renderKpiGrid(dom.kpiGrid, wheel, simulation);
  renderScenarioTable(
    dom.scenarioTableBody,
    dom.simSubtitle,
    dom.profitChanceBadge,
    dom.financialFootnote,
    wheel,
    simulation
  );
  renderDistributionCharts(dom.tierDistributionBox, dom.overlapHistogramBox, wheel, simulation);

  dom.btnInspectQuina.disabled = !simulation.sampleQuinaDraw;
  renderDrawInspector(
    dom.inspectorPoolBalls,
    dom.inspectorSummary,
    wheel.sortedPool,
    state.inspectedBalls,
    state.inspectedResult,
    onToggleInspectBall
  );

  dom.ticketsCountTitle.textContent = wheel.ticketCount.toLocaleString();
  renderFilteredCustomTickets();
}

function onToggleInspectBall(num) {
  if (state.inspectedBalls.has(num)) {
    state.inspectedBalls.delete(num);
  } else {
    if (state.inspectedBalls.size >= TICKET_SIZE) {
      const first = state.inspectedBalls.values().next().value;
      state.inspectedBalls.delete(first);
    }
    state.inspectedBalls.add(num);
  }
  recomputeInspectedDraw();
  state.ticketPage = 1;
  renderDrawInspector(
    dom.inspectorPoolBalls,
    dom.inspectorSummary,
    state.wheel.sortedPool,
    state.inspectedBalls,
    state.inspectedResult,
    onToggleInspectBall
  );
  renderFilteredCustomTickets();
}

function renderFilteredCustomTickets() {
  if (!state.wheel) return;
  const tickets = state.wheel.tickets;
  const winningMap = state.inspectedResult ? state.inspectedResult.winningMap : null;

  if (winningMap) {
    dom.filterWinningWrap.classList.remove('hidden');
    dom.winningFilterCount.textContent = String(winningMap.size);
  } else {
    dom.filterWinningWrap.classList.add('hidden');
    state.winningOnly = false;
    dom.chkWinningOnly.checked = false;
  }

  const filterTokens = state.searchFilter
    .trim()
    .split(/[\s,\-]+/)
    .map((s) => parseInt(s, 10))
    .filter((n) => !Number.isNaN(n) && n >= 1 && n <= MEGA_SENA_TOTAL_NUMBERS);

  /** @type {number[]} */
  const filteredIndices = [];
  for (let i = 0; i < tickets.length; i++) {
    if (state.winningOnly && winningMap && !winningMap.has(i)) continue;
    if (filterTokens.length > 0) {
      const nums = tickets[i];
      let matchesAll = true;
      for (const tok of filterTokens) {
        if (!nums.includes(tok)) {
          matchesAll = false;
          break;
        }
      }
      if (!matchesAll) continue;
    }
    filteredIndices.push(i);
  }

  renderTicketsList({
    gridContainer: dom.ticketsGrid,
    paginationContainer: dom.ticketsPagination,
    tickets,
    filteredIndices,
    page: state.ticketPage,
    pageSize: TICKETS_PER_PAGE,
    highlightedBalls: state.inspectedBalls,
    winningMap,
    onPageChange: (newPage) => {
      state.ticketPage = newPage;
      renderFilteredCustomTickets();
    },
  });
}

function bindEvents() {
  dom.tabFull60.addEventListener('click', () => switchMode('full60'));
  dom.tabCustomPool.addEventListener('click', () => switchMode('custom'));

  let f60Timer = null;
  const onF60FinInput = () => {
    if (f60Timer) clearTimeout(f60Timer);
    f60Timer = setTimeout(refreshFull60FinancialsLive, 80);
  };
  dom.f60UnitPrice.addEventListener('input', onF60FinInput);
  dom.f60PrizeQuadra.addEventListener('input', onF60FinInput);
  dom.f60PrizeQuina.addEventListener('input', onF60FinInput);
  dom.f60PrizeSena.addEventListener('input', onF60FinInput);

  document.querySelectorAll('.f60-preset').forEach((chip) => {
    chip.addEventListener('click', () => {
      dom.f60PrizeQuadra.value = chip.getAttribute('data-q4') || '800';
      dom.f60PrizeQuina.value = chip.getAttribute('data-q5') || '58000';
      dom.f60PrizeSena.value = chip.getAttribute('data-q6') || '15000000';
      refreshFull60FinancialsLive();
      showToast(`Applied ${chip.textContent} prize scenario.`);
    });
  });

  dom.btnRunFull60.addEventListener('click', runFull60Computation);

  dom.btnF60TestRandom.addEventListener('click', () => {
    applyF60TestDraw(randomDistinctFromRange(1, 60, 6));
  });
  dom.btnF60TestSplit33.addEventListener('click', () => {
    const low = randomDistinctFromRange(1, 30, 3);
    const high = randomDistinctFromRange(31, 60, 3);
    applyF60TestDraw([...low, ...high]);
  });
  dom.btnF60TestSplit42.addEventListener('click', () => {
    const low = randomDistinctFromRange(1, 30, 4);
    const high = randomDistinctFromRange(31, 60, 2);
    applyF60TestDraw([...low, ...high]);
  });
  dom.btnF60TestSplit60.addEventListener('click', () => {
    applyF60TestDraw(randomDistinctFromRange(1, 30, 6));
  });
  dom.btnF60TestClear.addEventListener('click', () => {
    state.f60TestedDraw.clear();
    state.f60TestedResult = null;
    state.f60WinningOnly = false;
    dom.chkF60WinningOnly.checked = false;
    state.f60TicketPage = 1;
    renderFull60All();
  });

  dom.f60SearchInput.addEventListener('input', () => {
    state.f60SearchFilter = dom.f60SearchInput.value;
    state.f60TicketPage = 1;
    renderFull60Tickets();
  });
  dom.chkF60WinningOnly.addEventListener('change', () => {
    state.f60WinningOnly = dom.chkF60WinningOnly.checked;
    state.f60TicketPage = 1;
    renderFull60Tickets();
  });
  dom.btnF60Copy.addEventListener('click', async () => {
    if (!state.full60) return;
    const text = buildPlainTicketsText(state.full60.tickets);
    const ok = await copyToClipboard(text);
    showToast(
      ok
        ? `Copied all ${state.full60.ticketCount.toLocaleString()} simple games to clipboard.`
        : 'Clipboard access blocked — use .CSV or .TXT export.'
    );
  });
  dom.btnF60ExportCsv.addEventListener('click', () => {
    if (!state.full60) return;
    const csv = buildCsvContent(state.full60.tickets);
    const fname = `megasena-full60-quadra-${state.full60.ticketCount}games.csv`;
    downloadTextFile(fname, csv, 'text/csv;charset=utf-8');
    showToast(`Exported ${fname}`);
  });
  dom.btnF60ExportTxt.addEventListener('click', () => {
    if (!state.full60) return;
    const txt = buildFull60TxtReport(state.full60);
    const fname = `megasena-full60-quadra-${state.full60.ticketCount}games.txt`;
    downloadTextFile(fname, txt, 'text/plain;charset=utf-8');
    showToast(`Exported ${fname}`);
  });

  dom.btnQuickPick.addEventListener('click', () => {
    if (state.isComputingCustom) return;
    const n = Math.max(TICKET_SIZE, Math.min(MAX_POOL_SIZE, parseInt(dom.quickPickCount.value, 10) || 10));
    dom.quickPickCount.value = String(n);
    state.selectedPool = new Set(generateQuickPick(n));
    state.safeguardConfirmed = false;
    dom.chkSafeguardConfirm.checked = false;
    syncPoolUI();
    showToast(`Quick-picked ${n} random numbers.`);
  });

  document.querySelectorAll('.chip[data-preset]').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (state.isComputingCustom) return;
      const n = Number(chip.getAttribute('data-preset'));
      dom.quickPickCount.value = String(n);
      state.selectedPool = new Set(generateQuickPick(n));
      state.safeguardConfirmed = false;
      dom.chkSafeguardConfirm.checked = false;
      syncPoolUI();
    });
  });

  dom.btnClearPool.addEventListener('click', () => {
    if (state.isComputingCustom) return;
    state.selectedPool.clear();
    state.safeguardConfirmed = false;
    dom.chkSafeguardConfirm.checked = false;
    syncPoolUI();
  });

  dom.chkSafeguardConfirm.addEventListener('change', () => {
    state.safeguardConfirmed = dom.chkSafeguardConfirm.checked;
    syncPreflightAndSafeguard();
  });

  dom.segButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.isComputingCustom) return;
      const target = /** @type {4 | 5} */ (Number(btn.getAttribute('data-target')));
      state.targetHits = target;
      dom.segButtons.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      syncPoolUI();
    });
  });

  dom.conditionSelect.addEventListener('change', () => {
    state.conditionMode = /** @type {'6' | '5' | 'strict'} */ (dom.conditionSelect.value);
    syncPreflightAndSafeguard();
  });

  dom.optDepthSelect.addEventListener('change', () => {
    state.optimizationDepth = /** @type {'balanced' | 'deep'} */ (dom.optDepthSelect.value);
  });

  let finTimer = null;
  const onCustomFinInput = () => {
    if (finTimer) clearTimeout(finTimer);
    finTimer = setTimeout(refreshCustomFinancialsLive, 120);
  };
  dom.inputUnitPrice.addEventListener('input', onCustomFinInput);
  dom.inputPrizeQuadra.addEventListener('input', onCustomFinInput);
  dom.inputPrizeQuina.addEventListener('input', onCustomFinInput);
  dom.inputPrizeSena.addEventListener('input', onCustomFinInput);

  dom.btnGenerate.addEventListener('click', runCustomWheelComputation);
  dom.btnCancel.addEventListener('click', () => {
    state.activeJobId++;
    destroyWorker();
    setCustomBusy(false);
    setEngineStatus('ready', 'Cancelled');
    showToast('Computation cancelled.');
  });

  dom.btnInspectWorst.addEventListener('click', () => {
    if (!state.simulation) return;
    state.inspectedBalls = new Set(state.simulation.minimumGuaranteed.exampleDraw);
    recomputeInspectedDraw();
    state.ticketPage = 1;
    renderAllCustomResults();
  });

  dom.btnInspectQuina.addEventListener('click', () => {
    if (!state.simulation?.sampleQuinaDraw) return;
    state.inspectedBalls = new Set(state.simulation.sampleQuinaDraw);
    recomputeInspectedDraw();
    state.ticketPage = 1;
    renderAllCustomResults();
  });

  dom.btnInspectBest.addEventListener('click', () => {
    if (!state.simulation) return;
    state.inspectedBalls = new Set(state.simulation.maximumScenario.exampleDraw);
    recomputeInspectedDraw();
    state.ticketPage = 1;
    renderAllCustomResults();
  });

  dom.btnInspectRandom.addEventListener('click', () => {
    if (!state.wheel) return;
    const pool = state.wheel.sortedPool.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    state.inspectedBalls = new Set(pool.slice(0, TICKET_SIZE));
    recomputeInspectedDraw();
    state.ticketPage = 1;
    renderAllCustomResults();
  });

  dom.btnInspectClear.addEventListener('click', () => {
    state.inspectedBalls.clear();
    state.inspectedResult = null;
    state.winningOnly = false;
    dom.chkWinningOnly.checked = false;
    state.ticketPage = 1;
    renderAllCustomResults();
  });

  dom.ticketSearchInput.addEventListener('input', () => {
    state.searchFilter = dom.ticketSearchInput.value;
    state.ticketPage = 1;
    renderFilteredCustomTickets();
  });

  dom.chkWinningOnly.addEventListener('change', () => {
    state.winningOnly = dom.chkWinningOnly.checked;
    state.ticketPage = 1;
    renderFilteredCustomTickets();
  });

  dom.btnCopyTickets.addEventListener('click', async () => {
    if (!state.wheel) return;
    const text = buildPlainTicketsText(state.wheel.tickets);
    const ok = await copyToClipboard(text);
    showToast(
      ok
        ? `Copied ${state.wheel.ticketCount} formatted games to clipboard.`
        : 'Clipboard access blocked — use .TXT export instead.'
    );
  });

  dom.btnExportCsv.addEventListener('click', () => {
    if (!state.wheel) return;
    const csv = buildCsvContent(state.wheel.tickets);
    const fname = `megasena-L${state.wheel.v}-6-${state.wheel.t}-${state.wheel.m}-${state.wheel.ticketCount}games.csv`;
    downloadTextFile(fname, csv, 'text/csv;charset=utf-8');
    showToast(`Exported ${fname}`);
  });

  dom.btnExportTxt.addEventListener('click', () => {
    if (!state.wheel || !state.simulation) return;
    const txt = buildTxtReport(state.wheel, state.simulation);
    const fname = `megasena-L${state.wheel.v}-6-${state.wheel.t}-${state.wheel.m}-${state.wheel.ticketCount}games.txt`;
    downloadTextFile(fname, txt, 'text/plain;charset=utf-8');
    showToast(`Exported ${fname}`);
  });

  dom.btnMathModal.addEventListener('click', () => dom.mathModal.showModal());
  dom.btnCloseMathModal.addEventListener('click', () => dom.mathModal.close());
  dom.mathModal.addEventListener('click', (e) => {
    if (e.target === dom.mathModal) dom.mathModal.close();
  });

  dom.btnThemeToggle.addEventListener('click', () => {
    const html = document.documentElement;
    const next = html.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    html.setAttribute('data-theme', next);
    dom.themeIcon.textContent = next === 'light' ? '☾' : '☀';
  });
}

initVolanteGrid();
bindEvents();
syncPoolUI();

runFull60Computation();
