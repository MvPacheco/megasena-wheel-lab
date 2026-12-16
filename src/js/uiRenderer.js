/**
 * @fileoverview Pure UI Rendering Module for MegaSena Wheel Lab.
 *
 * Separates DOM rendering cleanly from combinatorial computation and application state.
 */

import { padBall, formatBRL } from './exporter.js';

/**
 * Formats signed percentage (e.g., "+1,245.0%" or "-45.2%").
 * @param {number} pct
 * @returns {string}
 */
export function formatSignedPct(pct) {
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

/**
 * Renders the 100% Mathematical Coverage Verification Banner.
 * @param {HTMLElement} container
 * @param {object} wheel
 */
export function renderVerificationBanner(container, wheel) {
  const guaranteeName = wheel.t === 5 ? 'Quina (≥ 5 hits)' : 'Quadra (≥ 4 hits)';
  const conditionText =
    wheel.m === 6
      ? `all ${wheel.verification.totalTargets.toLocaleString()} possible 6-number draws inside your ${wheel.v}-number pool`
      : wheel.m === wheel.t
        ? `all ${wheel.verification.totalTargets.toLocaleString()} possible ${wheel.t}-number subsets inside your ${wheel.v}-number pool`
        : `all ${wheel.verification.totalTargets.toLocaleString()} possible ${wheel.m}-number subsets inside your ${wheel.v}-number pool`;

  const optimalityBadge = wheel.achievedLowerBound
    ? `<span class="badge badge-gold">★ Provably Optimal (Lower Bound Reached)</span>`
    : `<span class="badge badge-emerald mono">Bound ≥ ${wheel.bounds.lowerBound}</span>`;

  const reductionBadge =
    wheel.localSearchReductions > 0
      ? `<span class="badge badge-emerald mono">Tabu Reduced -${wheel.localSearchReductions} tickets</span>`
      : '';

  container.innerHTML = `
    <div class="proof-left">
      <div class="proof-check" aria-hidden="true">✓</div>
      <div>
        <div class="proof-title">
          100.00% Mathematical Coverage Verified — ${guaranteeName} Guaranteed
        </div>
        <div class="proof-detail">
          Independently verified across <strong>${conditionText}</strong>
          (avg cover multiplicity: <span class="mono">${wheel.verification.avgCoverMultiplicity.toFixed(2)}×</span> · computed in <span class="mono">${Math.round(wheel.computeTimeMs)}ms</span>).
        </div>
      </div>
    </div>
    <div class="proof-badges">
      <span class="badge badge-mono">L(${wheel.v}, 6, ${wheel.t}, ${wheel.m})</span>
      ${optimalityBadge}
      ${reductionBadge}
    </div>
  `;
}

/**
 * Renders the 4 Executive KPI Cards.
 * @param {HTMLElement} container
 * @param {object} wheel
 * @param {object} sim
 */
export function renderKpiGrid(container, wheel, sim) {
  const minNet = sim.minimumGuaranteed.netProfit;
  const minHits = sim.minimumGuaranteed.hits;
  const worstSummary = [
    minHits.senas > 0 ? `${minHits.senas} Sena` : null,
    minHits.quinas > 0 ? `${minHits.quinas} Quina${minHits.quinas > 1 ? 's' : ''}` : null,
    minHits.quadras > 0 ? `${minHits.quadras} Quadra${minHits.quadras > 1 ? 's' : ''}` : null,
  ]
    .filter(Boolean)
    .join(' + ');

  container.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Total Tickets Required</div>
      <div class="kpi-value mono">${wheel.ticketCount.toLocaleString()}</div>
      <div class="kpi-sub">
        vs <span class="mono">${wheel.fullWheelCount.toLocaleString()}</span> full wheel
        (<strong style="color: var(--emerald-400)">-${sim.costs.savingsPct.toFixed(2)}%</strong> games)
      </div>
    </div>

    <div class="kpi-card">
      <div class="kpi-label">Total Cost (${formatBRL(sim.financials.unitPrice)} / bet)</div>
      <div class="kpi-value mono">${formatBRL(sim.costs.totalCost)}</div>
      <div class="kpi-sub">
        Saves <strong style="color: var(--emerald-400)">${formatBRL(sim.costs.costSaved)}</strong> vs official ${wheel.v}-ball bet
      </div>
    </div>

    <div class="kpi-card">
      <div class="kpi-label">Min Guaranteed Gross Return</div>
      <div class="kpi-value mono accent-gold">${formatBRL(sim.minimumGuaranteed.grossReturn)}</div>
      <div class="kpi-sub">
        Worst-case floor: <strong>${worstSummary || '0 wins'}</strong>
      </div>
    </div>

    <div class="kpi-card">
      <div class="kpi-label">Min Guaranteed Net Profit / Loss</div>
      <div class="kpi-value mono ${minNet >= 0 ? 'positive' : 'negative'}">${formatBRL(minNet)}</div>
      <div class="kpi-sub">
        Floor ROI: <strong class="mono ${minNet >= 0 ? 'val-pos' : 'val-neg'}">${formatSignedPct(sim.minimumGuaranteed.roiPct)}</strong>
        · Profitable in <strong class="mono">${(sim.expected.profitableProbability * 100).toFixed(1)}%</strong> of draws
      </div>
    </div>
  `;
}

/**
 * Renders the Exhaustive Scenario Comparison Table (Worst, Avg No-Sena, Avg Full, Quina Tier, Sena Tier).
 * @param {HTMLElement} tbody
 * @param {HTMLElement} subtitleEl
 * @param {HTMLElement} profitBadgeEl
 * @param {HTMLElement} footnoteEl
 * @param {object} wheel
 * @param {object} sim
 */
export function renderScenarioTable(tbody, subtitleEl, profitBadgeEl, footnoteEl, wheel, sim) {
  subtitleEl.textContent = `Exhaustively simulated across all ${sim.totalDrawsSimulated.toLocaleString()} possible 6-number draws inside your ${wheel.v}-number pool (accounting for overlapping multi-ticket wins).`;

  const profPct = (sim.expected.profitableProbability * 100).toFixed(1);
  profitBadgeEl.textContent = `Break-Even / Profit: ${profPct}% of draws`;
  profitBadgeEl.className = `badge mono ${sim.expected.profitableProbability >= 0.5 ? 'badge-emerald' : 'badge-gold'}`;

  const rows = [
    {
      title: 'Minimum Guaranteed (Floor)',
      sub: `Worst-case draw: ${sim.minimumGuaranteed.exampleDraw.map(padBall).join('-')}`,
      q4: String(sim.minimumGuaranteed.hits.quadras),
      q5: String(sim.minimumGuaranteed.hits.quinas),
      q6: String(sim.minimumGuaranteed.hits.senas),
      gross: sim.minimumGuaranteed.grossReturn,
      net: sim.minimumGuaranteed.netProfit,
      roi: sim.minimumGuaranteed.roiPct,
    },
    {
      title: 'Expected Value (Excl. Sena)',
      sub: 'Mean Quadra + Quina overlap across all draws',
      q4: sim.expected.quadras.toFixed(2),
      q5: sim.expected.quinas.toFixed(2),
      q6: '0.00',
      gross: sim.expected.grossReturnExclSena,
      net: sim.expected.netProfitExclSena,
      roi: sim.expected.roiExclSenaPct,
    },
    {
      title: 'Expected Value (Full — Incl. Sena)',
      sub: `Includes ${(sim.expected.senas * 100).toFixed(2)}% chance of direct Sena hit`,
      q4: sim.expected.quadras.toFixed(2),
      q5: sim.expected.quinas.toFixed(2),
      q6: sim.expected.senas.toFixed(4),
      gross: sim.expected.grossReturn,
      net: sim.expected.netProfit,
      roi: sim.expected.roiPct,
    },
  ];

  if (sim.tiers.quina.drawCount > 0) {
    const t5 = sim.tiers.quina;
    const t5Roi = sim.costs.totalCost > 0 ? (t5.avgNet / sim.costs.totalCost) * 100 : 0;
    rows.push({
      title: 'If Highest Hit = Quina (Avg)',
      sub: `${(t5.probability * 100).toFixed(2)}% of pool draws (${t5.drawCount.toLocaleString()} draws)`,
      q4: t5.avgQuadras.toFixed(2),
      q5: t5.avgQuinas.toFixed(2),
      q6: '0',
      gross: t5.avgGross,
      net: t5.avgNet,
      roi: t5Roi,
    });
  }

  if (sim.tiers.sena.drawCount > 0) {
    const t6 = sim.tiers.sena;
    const t6Roi = sim.costs.totalCost > 0 ? (t6.avgNet / sim.costs.totalCost) * 100 : 0;
    rows.push({
      title: 'If Sena Jackpot Hits (Avg)',
      sub: `${(t6.probability * 100).toFixed(2)}% of pool draws (${t6.drawCount.toLocaleString()} draws)`,
      q4: t6.avgQuadras.toFixed(2),
      q5: t6.avgQuinas.toFixed(2),
      q6: '1',
      gross: t6.avgGross,
      net: t6.avgNet,
      roi: t6Roi,
    });
  }

  tbody.innerHTML = rows
    .map((r) => {
      const netCls = r.net >= 0 ? 'val-pos' : 'val-neg';
      return `
        <tr>
          <td>
            <div class="row-title">${r.title}</div>
            <div class="row-sub">${r.sub}</div>
          </td>
          <td class="num">${r.q4}</td>
          <td class="num">${r.q5}</td>
          <td class="num">${r.q6}</td>
          <td class="num">${formatBRL(r.gross)}</td>
          <td class="num ${netCls}">${formatBRL(r.net)}</td>
          <td class="num ${netCls}">${formatSignedPct(r.roi)}</td>
        </tr>
      `;
    })
    .join('');

  const odds = sim.poolCaptureOdds;
  footnoteEl.innerHTML = `
    <strong>Unconditional Mega-Sena Reality Check:</strong> The chance of all 6 drawn Mega-Sena balls landing inside any chosen ${wheel.v}-number pool is
    <span class="mono">${odds.combinationsInPool.toLocaleString()} / ${odds.totalMegaSenaCombinations.toLocaleString()}</span>
    (<strong>1 in ${Math.round(odds.oneInN).toLocaleString()}</strong> draws).
    All ROI values above are strictly <em>conditioned on all 6 drawn numbers hitting inside your pool</em>.
  `;
}

/**
 * Renders the Highest-Tier Probability Bars & Overlapping Multi-Win Histogram.
 * @param {HTMLElement} tierBox
 * @param {HTMLElement} histBox
 * @param {object} wheel
 * @param {object} sim
 */
export function renderDistributionCharts(tierBox, histBox, wheel, sim) {
  const tiersList = [
    {
      label: 'Sena (6 hits + overlapping prizes)',
      prob: sim.tiers.sena.probability,
      draws: sim.tiers.sena.drawCount,
      barClass: 'bar-cyan',
    },
    {
      label: 'Quina (5 hits, no Sena)',
      prob: sim.tiers.quina.probability,
      draws: sim.tiers.quina.drawCount,
      barClass: 'bar-gold',
    },
    {
      label: 'Quadra Only (4 hits)',
      prob: sim.tiers.quadra.probability,
      draws: sim.tiers.quadra.drawCount,
      barClass: 'bar-emerald',
    },
  ];

  tierBox.innerHTML = `
    <h3>Highest Prize Tier Probability (Given 6 Drawn ∈ Pool)</h3>
    <div class="bar-list">
      ${tiersList
        .map((item) => {
          const pct = item.prob * 100;
          return `
            <div class="bar-row">
              <div class="bar-row-meta">
                <span>${item.label}</span>
                <span class="mono"><strong>${pct.toFixed(2)}%</strong> <span class="muted">(${item.draws.toLocaleString()})</span></span>
              </div>
              <div class="bar-track">
                <div class="bar-fill ${item.barClass}" style="width: ${Math.max(pct > 0 ? 1.5 : 0, pct)}%"></div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;

  // Pick the most informative simultaneous-win histogram (Quinas for t=5, Quadras for t=4)
  const showQuinas = wheel.t === 5;
  const rawHist = showQuinas ? sim.histograms.quinas : sim.histograms.quadras;
  // Compact buckets if > 10 distinct counts
  let buckets = rawHist;
  if (rawHist.length > 10) {
    const head = rawHist.slice(0, 9);
    const tail = rawHist.slice(9);
    const tailDraws = tail.reduce((acc, b) => acc + b.draws, 0);
    buckets = [
      ...head.map((b) => ({ label: `${b.hitsCount}`, prob: b.probability })),
      { label: `${tail[0].hitsCount}+`, prob: tailDraws / sim.totalDrawsSimulated },
    ];
  } else {
    buckets = rawHist.map((b) => ({ label: `${b.hitsCount}`, prob: b.probability }));
  }

  const maxProb = Math.max(...buckets.map((b) => b.prob), 0.01);

  histBox.innerHTML = `
    <h3>Simultaneous ${showQuinas ? 'Quinas' : 'Quadras'} Won per Draw (Overlapping Multi-Wins)</h3>
    <div class="hist-grid">
      ${buckets
        .map((b) => {
          const heightPct = Math.max(5, Math.round((b.prob / maxProb) * 100));
          return `
            <div class="hist-col" title="${b.label} simultaneous wins: ${(b.prob * 100).toFixed(2)}% of draws">
              <span class="hist-pct mono">${(b.prob * 100).toFixed(0)}%</span>
              <div class="hist-bar" style="height: ${heightPct}%; ${showQuinas ? 'background: linear-gradient(180deg, #fbbf24, #d97706);' : ''}"></div>
              <span class="hist-label mono">${b.label}×</span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

/**
 * Renders the Interactive Draw Inspector balls and live result summary.
 * @param {HTMLElement} ballsContainer
 * @param {HTMLElement} summaryContainer
 * @param {number[]} sortedPool
 * @param {Set<number>} inspectedSet
 * @param {object | null} evalResult
 * @param {(num: number) => void} onToggleBall
 */
export function renderDrawInspector(
  ballsContainer,
  summaryContainer,
  sortedPool,
  inspectedSet,
  evalResult,
  onToggleBall
) {
  ballsContainer.innerHTML = '';
  for (const num of sortedPool) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `insp-ball${inspectedSet.has(num) ? ' active' : ''}`;
    btn.textContent = padBall(num);
    btn.setAttribute('aria-pressed', inspectedSet.has(num) ? 'true' : 'false');
    btn.addEventListener('click', () => onToggleBall(num));
    ballsContainer.appendChild(btn);
  }

  if (!evalResult) {
    const remaining = 6 - inspectedSet.size;
    summaryContainer.innerHTML = `
      <span class="muted">
        Select <strong>${remaining}</strong> more number${remaining === 1 ? '' : 's'} from your pool above (or click a scenario preset) to highlight every winning ticket live.
      </span>
    `;
    return;
  }

  const netCls = evalResult.netProfit >= 0 ? 'val-pos' : 'val-neg';
  summaryContainer.innerHTML = `
    <div>
      <div class="insp-metric-label">Simulated 6-Number Draw</div>
      <div class="mono" style="font-weight: 800; color: var(--gold-400); font-size: 0.95rem;">
        ${evalResult.drawnNumbers.map(padBall).join(' - ')}
      </div>
    </div>
    <div class="inspector-metrics">
      <div class="insp-metric">
        <span class="insp-metric-label">Quadras</span>
        <span class="insp-metric-val" style="color: var(--emerald-400)">${evalResult.quadras}</span>
      </div>
      <div class="insp-metric">
        <span class="insp-metric-label">Quinas</span>
        <span class="insp-metric-val" style="color: var(--gold-400)">${evalResult.quinas}</span>
      </div>
      <div class="insp-metric">
        <span class="insp-metric-label">Senas</span>
        <span class="insp-metric-val" style="color: var(--cyan-400)">${evalResult.senas}</span>
      </div>
      <div class="insp-metric">
        <span class="insp-metric-label">Gross Return</span>
        <span class="insp-metric-val">${formatBRL(evalResult.grossReturn)}</span>
      </div>
      <div class="insp-metric">
        <span class="insp-metric-label">Net P/L (ROI)</span>
        <span class="insp-metric-val ${netCls}">${formatBRL(evalResult.netProfit)} (${formatSignedPct(evalResult.roiPct)})</span>
      </div>
    </div>
  `;
}

/**
 * Renders paginated, searchable, highlight-aware ticket rows.
 * Format matches: Game 01: 04 - 12 - 23 - 35 - 48 - 59
 *
 * @param {object} opts
 * @param {HTMLElement} opts.gridContainer
 * @param {HTMLElement} opts.paginationContainer
 * @param {number[][]} opts.tickets
 * @param {number[]} opts.filteredIndices
 * @param {number} opts.page
 * @param {number} opts.pageSize
 * @param {Set<number>} opts.highlightedBalls
 * @param {Map<number, { hits: number, tier: 'sena' | 'quina' | 'quadra' }> | null} opts.winningMap
 * @param {(newPage: number) => void} opts.onPageChange
 */
export function renderTicketsList({
  gridContainer,
  paginationContainer,
  tickets,
  filteredIndices,
  page,
  pageSize,
  highlightedBalls,
  winningMap,
  onPageChange,
}) {
  const totalTickets = tickets.length;
  const totalFiltered = filteredIndices.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.max(1, Math.min(page, totalPages));
  const start = (safePage - 1) * pageSize;
  const end = Math.min(totalFiltered, start + pageSize);
  const padWidth = Math.max(2, String(totalTickets).length);

  if (totalFiltered === 0) {
    gridContainer.innerHTML = `<div class="muted" style="padding: 1rem;">No generated games match the active filter.</div>`;
    paginationContainer.innerHTML = '';
    return;
  }

  const frag = document.createDocumentFragment();
  for (let fi = start; fi < end; fi++) {
    const idx = filteredIndices[fi];
    const nums = tickets[idx];
    const win = winningMap ? winningMap.get(idx) : null;

    const row = document.createElement('div');
    row.className = `ticket-row${win ? ` win-${win.tier}` : ''}`;

    const label = `Game ${String(idx + 1).padStart(padWidth, '0')}:`;
    const ballsHtml = nums
      .map((n) => `<span class="t-ball${highlightedBalls.has(n) ? ' hit' : ''}">${padBall(n)}</span>`)
      .join('<span class="t-sep">-</span>');

    const badgeHtml = win
      ? `<span class="win-tag win-tag-${win.tier}">${win.tier} (${win.hits})</span>`
      : '';

    row.innerHTML = `
      <div class="ticket-text">
        <span class="ticket-id">${label}</span>
        ${ballsHtml}
      </div>
      ${badgeHtml}
    `;
    frag.appendChild(row);
  }

  gridContainer.innerHTML = '';
  gridContainer.appendChild(frag);

  // Pagination controls
  if (totalPages <= 1) {
    paginationContainer.innerHTML = `<span class="muted mono">Showing ${totalFiltered} of ${totalTickets}</span>`;
    return;
  }

  paginationContainer.innerHTML = `
    <span class="muted mono">${start + 1}–${end} of ${totalFiltered}</span>
    <button type="button" class="btn btn-ghost btn-sm" id="pgPrev" ${safePage <= 1 ? 'disabled' : ''}>← Prev</button>
    <span class="mono">Page ${safePage}/${totalPages}</span>
    <button type="button" class="btn btn-ghost btn-sm" id="pgNext" ${safePage >= totalPages ? 'disabled' : ''}>Next →</button>
  `;

  paginationContainer.querySelector('#pgPrev')?.addEventListener('click', () => onPageChange(safePage - 1));
  paginationContainer.querySelector('#pgNext')?.addEventListener('click', () => onPageChange(safePage + 1));
}
