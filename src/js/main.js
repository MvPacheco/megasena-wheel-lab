/**
 * @fileoverview Application Controller for MegaSena Wheel Lab.
 *
 * Orchestrates user inputs, the 60-ball Volante, performance safeguards (v > 15),
 * dedicated Web Worker execution (with graceful main-thread fallback), instant live
 * financial recalculations, interactive 6-number draw inspection, and exports.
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
  padBall,
  formatBRL,
  buildPlainTicketsText,
  buildTxtReport,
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
} from './uiRenderer.js';

const DEFAULT_POOL = [4, 12, 17, 23, 29, 35, 41, 48, 53, 59];
const TICKETS_PER_PAGE = 60;

const state = {
  selectedPool: new Set(DEFAULT_POOL),
  targetHits: /** @type {4 | 5} */ (4),
  conditionMode: /** @type {'6' | '5' | 'strict'} */ ('6'),
  optimizationDepth: /** @type {'balanced' | 'deep'} */ ('balanced'),
  safeguardConfirmed: false,
  isComputing: false,

  // Active Worker & job tracking
  worker: /** @type {Worker | null} */ (null),
  activeJobId: 0,

  // Computed outputs
  wheel: /** @type {any} */ (null),
  simulation: /** @type {any} */ (null),

  // Interactive Draw Inspector state
  inspectedBalls: new Set(),
  inspectedResult: /** @type {any} */ (null),

  // Ticket table filter & pagination
  searchFilter: '',
  winningOnly: false,
  ticketPage: 1,
};

// DOM References
const dom = {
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

  engineStatusPill: document.getElementById('engineStatusPill'),
  engineStatusText: document.getElementById('engineStatusText'),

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

function getSortedPool() {
  return Array.from(state.selectedPool).sort((a, b) => a - b);
}

function getEffectiveConditionM() {
  if (state.conditionMode === 'strict') return state.targetHits;
  if (state.conditionMode === '5') return Math.max(state.targetHits, 5);
  return 6;
}

function getFinancialParams() {
  return {
    unitPrice: Math.max(0.01, parseFloat(dom.inputUnitPrice.value) || 6.0),
    prizeQuadra: Math.max(0, parseFloat(dom.inputPrizeQuadra.value) || 0),
    prizeQuina: Math.max(0, parseFloat(dom.inputPrizeQuina.value) || 0),
    prizeSena: Math.max(0, parseFloat(dom.inputPrizeSena.value) || 0),
  };
}

/**
 * Builds the 60-ball Mega-Sena Volante DOM once.
 */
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
  if (state.isComputing) return;
  if (state.selectedPool.has(num)) {
    state.selectedPool.delete(num);
  } else {
    if (state.selectedPool.size >= MAX_POOL_SIZE) {
      showToast(`Exact covering is capped at ${MAX_POOL_SIZE} numbers (Caixa official limit).`);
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

  // Update 60 balls
  const buttons = dom.volanteGrid.querySelectorAll('.ball-btn');
  for (const btn of buttons) {
    const n = Number(btn.dataset.num);
    const isSel = state.selectedPool.has(n);
    btn.classList.toggle('selected', isSel);
    btn.classList.toggle('disabled-cap', atCap && !isSel);
    btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
  }

  // Selected pool chips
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

  // Condition dropdown availability (m = 5 equals Strict when t = 5)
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
  const financials = getFinancialParams();

  dom.designNotationBadge.textContent =
    v >= TICKET_SIZE ? `L(${v}, 6, ${t}, ${m})` : `Select ≥ 6 numbers`;

  // Update condition helper text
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

  // Performance Safeguard Banner for v > 15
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
    dom.btnGenerate.disabled = state.isComputing || !state.safeguardConfirmed;
  } else {
    dom.safeguardBanner.classList.add('hidden');
    dom.btnGenerate.disabled = state.isComputing;
  }
}

/**
 * Terminates any active Web Worker cleanly.
 */
function destroyWorker() {
  if (state.worker) {
    state.worker.terminate();
    state.worker = null;
  }
}

function setComputingUI(busy, detail = '') {
  state.isComputing = busy;
  dom.btnGenerate.disabled = busy || (state.selectedPool.size > SAFE_POOL_WARNING_THRESHOLD && !state.safeguardConfirmed);
  dom.btnCancel.classList.toggle('hidden', !busy);
  dom.progressContainer.classList.toggle('hidden', !busy);
  if (busy) {
    setEngineStatus('busy', 'Solving Set Cover…');
    dom.progressDetail.textContent = detail || 'Launching combinatorial engine…';
    dom.progressPercent.textContent = '0%';
    dom.progressBar.style.width = '0%';
  }
}

/**
 * Launches Set Cover + Exhaustive ROI Simulation inside a dedicated Web Worker,
 * with automatic main-thread fallback if Workers are restricted by host environment.
 */
function runWheelComputation() {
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
    financials: getFinancialParams(),
  };

  setComputingUI(true, 'Starting Web Worker…');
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
          onComputationSuccess(wheel, data.simulation);
        } else if (type === 'ERROR') {
          onComputationError(data.message);
        }
      };

      worker.onerror = () => {
        // Fallback to main thread if module worker failed to load (e.g. file:// origin)
        if (jobId === state.activeJobId && state.isComputing) {
          destroyWorker();
          runMainThreadFallback(payload);
        }
      };

      worker.postMessage({ id: jobId, type: 'SOLVE_AND_SIMULATE', payload });
    } catch {
      workerLaunched = false;
    }
  }

  if (!workerLaunched) {
    runMainThreadFallback(payload);
  }
}

function runMainThreadFallback(payload) {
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
      onComputationSuccess(wheel, simulation);
    } catch (err) {
      onComputationError(err instanceof Error ? err.message : String(err));
    }
  }, 16);
}

function onComputationSuccess(wheel, simulation) {
  state.wheel = wheel;
  state.simulation = simulation;
  state.searchFilter = '';
  dom.ticketSearchInput.value = '';
  state.winningOnly = false;
  dom.chkWinningOnly.checked = false;
  state.ticketPage = 1;

  // Pre-load the Worst-Case Floor draw into the interactive inspector so user sees proof immediately
  state.inspectedBalls = new Set(simulation.minimumGuaranteed.exampleDraw);
  recomputeInspectedDraw();

  setComputingUI(false);
  setEngineStatus('ready', `Verified (${wheel.ticketCount} games)`);
  dom.resultsSection.classList.remove('hidden');

  renderAllResults();
}

function onComputationError(message) {
  setComputingUI(false);
  setEngineStatus('error', 'Computation Error');
  showToast(`Error: ${message}`);
}

/**
 * Re-runs ONLY the ultra-fast (< 10ms) exhaustive ROI simulation when user edits
 * Unit Bet Price or Prize Estimates, without recomputing the combinatorial wheel!
 */
function refreshFinancialsLive() {
  syncPreflightAndSafeguard();
  if (!state.wheel || state.isComputing) return;

  const financials = getFinancialParams();
  state.simulation = simulateAllDrawsExhaustive(
    state.wheel.ticketMasks,
    state.wheel.sortedPool,
    financials
  );
  recomputeInspectedDraw();
  renderAllResults();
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
    getFinancialParams()
  );
}

function renderAllResults() {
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
  renderFilteredTickets();
}

function onToggleInspectBall(num) {
  if (state.inspectedBalls.has(num)) {
    state.inspectedBalls.delete(num);
  } else {
    if (state.inspectedBalls.size >= TICKET_SIZE) {
      // Replace oldest selection seamlessly so user can explore effortlessly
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
  renderFilteredTickets();
}

function renderFilteredTickets() {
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

  // Parse space/comma/hyphen-separated ball filter tokens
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
      renderFilteredTickets();
    },
  });
}

function bindEvents() {
  // Quick-Pick button
  dom.btnQuickPick.addEventListener('click', () => {
    if (state.isComputing) return;
    const n = Math.max(TICKET_SIZE, Math.min(MAX_POOL_SIZE, parseInt(dom.quickPickCount.value, 10) || 10));
    dom.quickPickCount.value = String(n);
    state.selectedPool = new Set(generateQuickPick(n));
    state.safeguardConfirmed = false;
    dom.chkSafeguardConfirm.checked = false;
    syncPoolUI();
    showToast(`Quick-picked ${n} random numbers.`);
  });

  // Preset pool chips
  document.querySelectorAll('.chip[data-preset]').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (state.isComputing) return;
      const n = Number(chip.getAttribute('data-preset'));
      dom.quickPickCount.value = String(n);
      state.selectedPool = new Set(generateQuickPick(n));
      state.safeguardConfirmed = false;
      dom.chkSafeguardConfirm.checked = false;
      syncPoolUI();
    });
  });

  dom.btnClearPool.addEventListener('click', () => {
    if (state.isComputing) return;
    state.selectedPool.clear();
    state.safeguardConfirmed = false;
    dom.chkSafeguardConfirm.checked = false;
    syncPoolUI();
  });

  dom.chkSafeguardConfirm.addEventListener('change', () => {
    state.safeguardConfirmed = dom.chkSafeguardConfirm.checked;
    syncPreflightAndSafeguard();
  });

  // Target guarantee toggle (Quadra vs Quina)
  dom.segButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.isComputing) return;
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

  // Live financial recalculation (debounced lightly)
  let finTimer = null;
  const onFinInput = () => {
    if (finTimer) clearTimeout(finTimer);
    finTimer = setTimeout(refreshFinancialsLive, 120);
  };
  dom.inputUnitPrice.addEventListener('input', onFinInput);
  dom.inputPrizeQuadra.addEventListener('input', onFinInput);
  dom.inputPrizeQuina.addEventListener('input', onFinInput);
  dom.inputPrizeSena.addEventListener('input', onFinInput);

  // Generate & Cancel
  dom.btnGenerate.addEventListener('click', runWheelComputation);
  dom.btnCancel.addEventListener('click', () => {
    state.activeJobId++;
    destroyWorker();
    setComputingUI(false);
    setEngineStatus('ready', 'Cancelled');
    showToast('Computation cancelled.');
  });

  // Inspector scenario presets
  dom.btnInspectWorst.addEventListener('click', () => {
    if (!state.simulation) return;
    state.inspectedBalls = new Set(state.simulation.minimumGuaranteed.exampleDraw);
    recomputeInspectedDraw();
    state.ticketPage = 1;
    renderAllResults();
  });

  dom.btnInspectQuina.addEventListener('click', () => {
    if (!state.simulation?.sampleQuinaDraw) return;
    state.inspectedBalls = new Set(state.simulation.sampleQuinaDraw);
    recomputeInspectedDraw();
    state.ticketPage = 1;
    renderAllResults();
  });

  dom.btnInspectBest.addEventListener('click', () => {
    if (!state.simulation) return;
    state.inspectedBalls = new Set(state.simulation.maximumScenario.exampleDraw);
    recomputeInspectedDraw();
    state.ticketPage = 1;
    renderAllResults();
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
    renderAllResults();
  });

  dom.btnInspectClear.addEventListener('click', () => {
    state.inspectedBalls.clear();
    state.inspectedResult = null;
    state.winningOnly = false;
    dom.chkWinningOnly.checked = false;
    state.ticketPage = 1;
    renderAllResults();
  });

  // Ticket filters
  dom.ticketSearchInput.addEventListener('input', () => {
    state.searchFilter = dom.ticketSearchInput.value;
    state.ticketPage = 1;
    renderFilteredTickets();
  });

  dom.chkWinningOnly.addEventListener('change', () => {
    state.winningOnly = dom.chkWinningOnly.checked;
    state.ticketPage = 1;
    renderFilteredTickets();
  });

  // Export & Copy buttons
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

  // Math Modal
  dom.btnMathModal.addEventListener('click', () => dom.mathModal.showModal());
  dom.btnCloseMathModal.addEventListener('click', () => dom.mathModal.close());
  dom.mathModal.addEventListener('click', (e) => {
    if (e.target === dom.mathModal) dom.mathModal.close();
  });

  // Theme Toggle
  dom.btnThemeToggle.addEventListener('click', () => {
    const html = document.documentElement;
    const next = html.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    html.setAttribute('data-theme', next);
    dom.themeIcon.textContent = next === 'light' ? '☾' : '☀';
  });
}

// Bootstrap Application
initVolanteGrid();
bindEvents();
syncPoolUI();

// Run immediate initial showcase wheel on the default 10-number pool (< 40ms)
runWheelComputation();
