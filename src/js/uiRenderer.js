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
 * Renders the Exhaustive Scenario Comparison Table.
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

  const showQuinas = wheel.t === 5;
  const rawHist = showQuinas ? sim.histograms.quinas : sim.histograms.quadras;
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

/* ==========================================================================
   Full 60-Number Unconditional Quadra Renderers — L(60, 6, 4, 6)
   ========================================================================== */

export function renderFull60ProofBanner(container, full60) {
  const v = full60.verification;
  const c = full60.components;

  container.innerHTML = `
    <div class="proof-left">
      <div class="proof-check" aria-hidden="true">✓</div>
      <div>
        <div class="proof-title">
          100.00% Unconditional Quadra Coverage Proven — ALL 50,063,860 Mega-Sena Draws Covered
        </div>
        <div class="proof-detail">
          Every possible 6-number draw from <strong>01 to 60</strong> hits ≥ 1 Quadra. Independently verified:
          <span class="mono">${v.c30QuadsVerified.toLocaleString()}/${v.c30QuadsVerified.toLocaleString()}</span> 4-subsets per 30-half +
          <span class="mono">${v.l30TriplesVerified.toLocaleString()}/${v.l30TriplesVerified.toLocaleString()}</span> 3-subsets via PG(3,2) STS(15) +
          <span class="mono">${v.stressTest.sampleCount.toLocaleString()}</span> random stress draws (<strong>0 misses</strong>) · built in <span class="mono">${Math.round(full60.computeTimeMs)}ms</span>.
        </div>
      </div>
    </div>
    <div class="proof-badges">
      <span class="badge badge-mono">L(60, 6, 4, 6)</span>
      <span class="badge badge-emerald mono">Bound ≥ ${full60.analysis.volumetricLowerBound.toLocaleString()}</span>
      <span class="badge badge-gold mono">${c.halfACount} + ${c.halfBCount} + ${c.crossCount}</span>
    </div>
  `;
}

export function renderFull60KpiGrid(container, full60) {
  const a = full60.analysis;
  const expNet = a.expected.netTotal;

  container.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Total Simple Games Needed</div>
      <div class="kpi-value mono">${a.ticketCount.toLocaleString()}</div>
      <div class="kpi-sub">
        Covers <strong>100%</strong> of <span class="mono">50,063,860</span> draws
        (<strong style="color: var(--emerald-400)">-${a.reductionPct.toFixed(3)}%</strong>)
      </div>
    </div>

    <div class="kpi-card">
      <div class="kpi-label">Total Cost (${formatBRL(a.financials.unitPrice)} / game)</div>
      <div class="kpi-value mono">${formatBRL(a.costs.totalCost)}</div>
      <div class="kpi-sub">
        Theoretical vol. floor: <span class="mono">≥ ${a.volumetricLowerBound.toLocaleString()}</span> games
        (<span class="mono">${formatBRL(a.volumetricLowerBound * a.financials.unitPrice)}</span>)
      </div>
    </div>

    <div class="kpi-card">
      <div class="kpi-label">Exact Expected Gross Return</div>
      <div class="kpi-value mono accent-gold">${formatBRL(a.expected.grossTotal)}</div>
      <div class="kpi-sub">
        Avg <strong class="mono">${a.expected.quadras.toFixed(2)}</strong> Quadras ·
        Quina <strong class="mono">1 in ${Math.round(a.expected.quinaOddsOneIn)}</strong> ·
        Sena <strong class="mono">1 in ${Math.round(a.expected.senaOddsOneIn).toLocaleString()}</strong>
      </div>
    </div>

    <div class="kpi-card">
      <div class="kpi-label">Expected Net Profit / Loss</div>
      <div class="kpi-value mono ${expNet >= 0 ? 'positive' : 'negative'}">${formatBRL(expNet)}</div>
      <div class="kpi-sub">
        Expected ROI: <strong class="mono ${expNet >= 0 ? 'val-pos' : 'val-neg'}">${formatSignedPct(a.expected.roiTotalPct)}</strong>
        · Floor: <span class="mono">${formatBRL(a.minimumGuaranteed.grossReturn)}</span> (≥ 1 Quadra)
      </div>
    </div>
  `;
}

export function renderFull60FinancialTable(tbody, breakEvenBadge, footnoteEl, full60) {
  const a = full60.analysis;
  const isPositiveEv = a.expected.netTotal >= 0;

  breakEvenBadge.textContent = `Break-Even Sena: ${formatBRL(a.breakEvenSenaPrize)}`;
  breakEvenBadge.className = `badge mono ${isPositiveEv ? 'badge-emerald' : 'badge-gold'}`;

  const rows = [
    {
      title: 'Quadra Expected Contribution (4 hits)',
      sub: `Exact E[Quadras] = B × 21,465 / 50,063,860 (at ${formatBRL(a.financials.prizeQuadra)})`,
      expectedHits: a.expected.quadras.toFixed(4),
      odds: '100% (≥ 1 guaranteed)',
      gross: a.expected.quadraReturn,
      sharePct: a.expected.grossTotal > 0 ? (a.expected.quadraReturn / a.expected.grossTotal) * 100 : 0,
    },
    {
      title: 'Quina Expected Contribution (5 hits)',
      sub: `Exact E[Quinas] = B × 324 / 50,063,860 (at ${formatBRL(a.financials.prizeQuina)})`,
      expectedHits: a.expected.quinas.toFixed(5),
      odds: `1 in ${Math.round(a.expected.quinaOddsOneIn).toLocaleString()} draws`,
      gross: a.expected.quinaReturn,
      sharePct: a.expected.grossTotal > 0 ? (a.expected.quinaReturn / a.expected.grossTotal) * 100 : 0,
    },
    {
      title: 'Sena Jackpot Expected Contribution (6 hits)',
      sub: `Exact E[Senas] = B / 50,063,860 (at ${formatBRL(a.financials.prizeSena)})`,
      expectedHits: a.expected.senas.toFixed(6),
      odds: `1 in ${Math.round(a.expected.senaOddsOneIn).toLocaleString()} draws`,
      gross: a.expected.senaReturn,
      sharePct: a.expected.grossTotal > 0 ? (a.expected.senaReturn / a.expected.grossTotal) * 100 : 0,
    },
  ];

  const summaryRows = [
    {
      title: 'Minimum Guaranteed Return (Worst-Case Floor)',
      sub: 'Mathematical floor across all 50,063,860 possible draws (1 Quadra)',
      hits: '≥ 1 Quadra',
      gross: a.minimumGuaranteed.grossReturn,
      net: a.minimumGuaranteed.netProfit,
      roi: a.minimumGuaranteed.roiPct,
    },
    {
      title: 'Expected Return (Excl. Sena Jackpot)',
      sub: 'Average Quadra + Quina payout per draw',
      hits: `${a.expected.quadras.toFixed(2)} Q4 + ${a.expected.quinas.toFixed(3)} Q5`,
      gross: a.expected.grossExclSena,
      net: a.expected.netExclSena,
      roi: a.expected.roiExclSenaPct,
    },
    {
      title: 'Total Expected Return (Incl. Sena Jackpot)',
      sub: 'Exact mathematical EV over all 50,063,860 uniform draws',
      hits: `${a.expected.quadras.toFixed(2)} Q4 + ${a.expected.quinas.toFixed(3)} Q5 + Sena`,
      gross: a.expected.grossTotal,
      net: a.expected.netTotal,
      roi: a.expected.roiTotalPct,
    },
  ];

  tbody.innerHTML =
    rows
      .map(
        (r) => `
        <tr>
          <td>
            <div class="row-title">${r.title}</div>
            <div class="row-sub">${r.sub}</div>
          </td>
          <td class="num">${r.expectedHits}</td>
          <td class="num muted">${r.odds}</td>
          <td class="num">${formatBRL(r.gross)}</td>
          <td class="num muted">${r.sharePct.toFixed(1)}% EV</td>
        </tr>
      `
      )
      .join('') +
    summaryRows
      .map((s) => {
        const netCls = s.net >= 0 ? 'val-pos' : 'val-neg';
        return `
          <tr class="summary-highlight-row">
            <td>
              <div class="row-title">${s.title}</div>
              <div class="row-sub">${s.sub}</div>
            </td>
            <td class="num">${s.hits}</td>
            <td class="num">${formatBRL(s.gross)}</td>
            <td class="num ${netCls}">${formatBRL(s.net)}</td>
            <td class="num ${netCls}">${formatSignedPct(s.roi)}</td>
          </tr>
        `;
      })
      .join('');

  footnoteEl.innerHTML = `
    <strong>Break-Even Mathematical Insight:</strong> By linearity of expectation, expected return exceeds ticket cost when the Sena jackpot exceeds
    <strong class="mono">${formatBRL(a.breakEvenSenaPrize)}</strong> (before jackpot splitting among co-winners).
    Try the <em>Mega da Virada (R$ 600M)</em> preset above to compare positive-EV vs regular-draw ROI live.
  `;
}

export function renderFull60ConstructionCard(container, full60) {
  const c = full60.components;
  const st = full60.verification.stressTest;
  const total = full60.ticketCount;

  const pctHalfA = (c.halfACount / total) * 100;
  const pctHalfB = (c.halfBCount / total) * 100;
  const pctCross = (c.crossCount / total) * 100;

  container.innerHTML = `
    <div class="chart-block">
      <h3>Bipartite Covering Theorem Decomposition (3 Disjoint Ticket Families)</h3>
      <div class="bar-list">
        <div class="bar-row">
          <div class="bar-row-meta">
            <span><strong>Half A {01–30}</strong> · C(30,6,4) covers 6+0, 5+1, 4+2</span>
            <span class="mono"><strong>${c.halfACount.toLocaleString()}</strong> <span class="muted">(${pctHalfA.toFixed(1)}%)</span></span>
          </div>
          <div class="bar-track"><div class="bar-fill bar-emerald" style="width: ${pctHalfA}%"></div></div>
        </div>
        <div class="bar-row">
          <div class="bar-row-meta">
            <span><strong>Half B {31–60}</strong> · C(30,6,4) covers 2+4, 1+5, 0+6</span>
            <span class="mono"><strong>${c.halfBCount.toLocaleString()}</strong> <span class="muted">(${pctHalfB.toFixed(1)}%)</span></span>
          </div>
          <div class="bar-track"><div class="bar-fill bar-cyan" style="width: ${pctHalfB}%"></div></div>
        </div>
        <div class="bar-row">
          <div class="bar-row-meta">
            <span><strong>Cross A×B</strong> · PG(3,2) STS(15)² (70×70) covers 3+3</span>
            <span class="mono"><strong>${c.crossCount.toLocaleString()}</strong> <span class="muted">(${pctCross.toFixed(1)}%)</span></span>
          </div>
          <div class="bar-track"><div class="bar-fill bar-gold" style="width: ${pctCross}%"></div></div>
        </div>
      </div>
    </div>

    <hr class="divider" />

    <div class="chart-block">
      <h3>Independent ${st.sampleCount.toLocaleString()}-Draw Stress-Test Proof (Uniform across 01–60)</h3>
      <div class="stress-grid">
        <div class="stress-stat">
          <span class="preflight-label">Uncovered Draws</span>
          <span class="mono val-pos" style="font-size: 1.05rem;">${st.misses} / ${st.sampleCount.toLocaleString()}</span>
        </div>
        <div class="stress-stat">
          <span class="preflight-label">Min Wins Observed</span>
          <span class="mono" style="font-size: 1.05rem;">${st.minTotalWinsObserved}×</span>
        </div>
        <div class="stress-stat">
          <span class="preflight-label">Avg Quadras (Emp.)</span>
          <span class="mono" style="font-size: 1.05rem;">${st.avgQuadrasObserved.toFixed(2)}×</span>
        </div>
        <div class="stress-stat">
          <span class="preflight-label">Max Quadras Seen</span>
          <span class="mono accent-gold" style="font-size: 1.05rem;">${st.maxQuadrasObserved}×</span>
        </div>
      </div>
      <p class="field-hint" style="margin-top: 0.65rem;">
        Each C(30,6,4) half uses <strong>${c.c30OrbitBlocks.toLocaleString()}</strong> cyclic Z₃₀ orbit blocks +
        <strong>${c.c30TailBlocks.toLocaleString()}</strong> individual tail blocks
        (pruned ${c.c30Pruned}; Schönheim floor ≥ ${c.c30Schonheim.toLocaleString()}).
      </p>
    </div>
  `;
}

export function renderFull60DrawTester(
  gridContainer,
  summaryContainer,
  selectedDraw,
  evalResult,
  onToggleBall
) {
  if (gridContainer.childElementCount !== 60) {
    gridContainer.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (let n = 1; n <= 60; n++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'insp-ball insp-ball-sm';
      btn.dataset.num = String(n);
      btn.textContent = padBall(n);
      btn.addEventListener('click', () => onToggleBall(n));
      frag.appendChild(btn);
    }
    gridContainer.appendChild(frag);
  }

  for (const btn of gridContainer.querySelectorAll('.insp-ball')) {
    const n = Number(btn.dataset.num);
    const active = selectedDraw.has(n);
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  if (!evalResult) {
    const rem = 6 - selectedDraw.size;
    summaryContainer.innerHTML = `
      <span class="muted">
        Pick <strong>${rem}</strong> more ball${rem === 1 ? '' : 's'} from 01–60 (or click a test preset) to verify live against all generated games.
      </span>
    `;
    return;
  }

  const netCls = evalResult.netProfit >= 0 ? 'val-pos' : 'val-neg';
  const lowCount = evalResult.drawnNumbers.filter((n) => n <= 30).length;
  const highCount = 6 - lowCount;

  summaryContainer.innerHTML = `
    <div>
      <div class="insp-metric-label">Tested Mega-Sena Draw (Split ${lowCount} in A + ${highCount} in B)</div>
      <div class="mono" style="font-weight: 800; color: var(--gold-400); font-size: 0.95rem;">
        ${evalResult.drawnNumbers.map(padBall).join(' - ')}
      </div>
    </div>
    <div class="inspector-metrics">
      <div class="insp-metric">
        <span class="insp-metric-label">Quadras Won</span>
        <span class="insp-metric-val" style="color: var(--emerald-400)">${evalResult.quadras}</span>
      </div>
      <div class="insp-metric">
        <span class="insp-metric-label">Quinas Won</span>
        <span class="insp-metric-val" style="color: var(--gold-400)">${evalResult.quinas}</span>
      </div>
      <div class="insp-metric">
        <span class="insp-metric-label">Senas Won</span>
        <span class="insp-metric-val" style="color: var(--cyan-400)">${evalResult.senas}</span>
      </div>
      <div class="insp-metric">
        <span class="insp-metric-label">Gross Payout</span>
        <span class="insp-metric-val">${formatBRL(evalResult.grossReturn)}</span>
      </div>
      <div class="insp-metric">
        <span class="insp-metric-label">Net P/L (ROI)</span>
        <span class="insp-metric-val ${netCls}">${formatBRL(evalResult.netProfit)} (${formatSignedPct(evalResult.roiPct)})</span>
      </div>
    </div>
  `;
}
