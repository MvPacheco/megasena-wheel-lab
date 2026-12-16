# MegaSena Wheel Lab — Combinatorial Covering Engine $L(v, 6, t, m)$

A production-ready, zero-backend client-side web application for designing **mathematically guaranteed Mega-Sena combinatorial wheels (*fechamentos*)** and performing **exhaustive financial ROI simulations** across all possible winning outcomes inside a user-selected number pool.

> **Live App (GitHub Pages):** `https://mvpacheco.github.io/megasena-wheel-lab/`

---

## Architectural & Tech Stack Rationale

**Stack:** Zero-Build Modern ES2022+ Modular JavaScript + HTML5 + CSS3 + **Dedicated Web Worker** + **32-bit Bitmask & TypedArray Combinatorics**

Why this architecture is optimal for lottery covering designs:
1. **Near-Native Combinatorial Speed in Browser:** Pool subsets ($v \le 20$) pack into 32-bit integers (`Uint32Array`), reducing set intersection $|A \cap B|$ to branchless SWAR `popcount32` and subset indexing to $O(1)$ colexicographic combinadics (`Math.clz32` + precomputed Pascal arrays).
2. **Non-Blocking UI & Live Telemetry:** All Set Cover optimization, Nurmela-Östergård Local Search reduction, independent coverage verification, and exhaustive $\binom{v}{6}$ ROI simulation execute inside a dedicated **Web Worker** (`src/js/worker.js`), keeping the interface responsive with real-time progress and one-click cancellation.
3. **Zero Backend Cost & Instant GitHub Pages Hosting:** No servers, no build fragility, zero external runtime dependencies (`node_modules`-free), and instantaneous deployment via GitHub Pages / GitHub Actions.

---

## Mathematical Formulation: Lotto Covering Designs $L(v, 6, t, m)$

Given a pool $V \subseteq \{1, \dots, 60\}$ of $v = |V|$ numbers ($6 \le v \le 20$), simple ticket size $k = 6$, target hit guarantee $t \in \{4, 5\}$ (**Quadra** or **Quina**), and conditioning count $m \in \{t, \dots, 6\}$:

$$\forall D \in \binom{V}{m}, \quad \exists B \in \mathcal{W} \quad \text{such that} \quad |B \cap D| \ge t$$

### Supported Conditioning Modes
| Mode | Notation | Target Universe | Guarantee Meaning |
| :--- | :--- | :--- | :--- |
| **All 6 Drawn in Pool *(Default)*** | $L(v, 6, t, 6)$ | All $\binom{v}{6}$ 6-number draws | Guarantees $\ge t$ hits (Quadra or Quina) if all 6 drawn numbers fall inside your pool. Maximum ticket economy. |
| **5 of 6 Drawn in Pool** | $L(v, 6, 4, 5)$ | All $\binom{v}{5}$ 5-subsets | Guarantees a Quadra even if only 5 of the 6 drawn numbers fall inside your pool. |
| **Strict $t$-Subset Cover** | $C(v, 6, t)$ | All $\binom{v}{t}$ $t$-subsets | Covers 100% of all 4- or 5-number subsets directly; guarantees a win even if only $t$ drawn numbers land in your pool. |

### Three-Stage Set Cover Optimization Engine
1. **Stage 1 — Exact Incremental Score-Tracking Greedy Set Cover (Multi-Start Balanced):** Maintains exact marginal uncovered counts `gain[c]` for every candidate 6-ticket, updating only newly covered targets via direct combinatorial neighbor enumeration and $O(1)$ combinadic rank lookups. Ties break by minimum cumulative ball frequency to encourage balanced block designs.
2. **Stage 2 — Sequential Redundancy Pruning:** Removes any subsumed ticket whose covered targets all maintain cover multiplicity $\ge 2$.
3. **Stage 3 — Nurmela-Östergård Tabu Local Search Reduction (*Reduce-by-1*):** Drops the ticket with the fewest uniquely covered targets and applies fast incremental 1-element swaps targeting uncovered subsets (`|B ∩ u| = t - 1`) with an $O(1)$ uncovered set and Tabu tenure until uncovered count reaches 0, driving wheel size down toward the analytical Volumetric and Schönheim lower bounds.
4. **Independent Exhaustive Verification:** Every generated wheel is independently verified across 100% of all $\binom{v}{m}$ target subsets before returning.

---

## Features

- **Interactive 60-Ball Mega-Sena Volante:** Click balls `01`–`60` or use the cryptographically unbiased Fisher-Yates **Quick-Pick Randomizer** for $N$ numbers (`6`–`20`) with quick presets (`8`, `10`, `12`, `15`).
- **Performance Safeguards ($v > 15$):** Dynamic combinatorial complexity preview before launching, explicit confirmation safeguard above 15 numbers, hard safety cap at 20 numbers (matching Caixa's official multiple-bet limit), and live Web Worker cancellation.
- **Exhaustive Financial & ROI Simulation:** Evaluates **every single one** of the $\binom{v}{6}$ possible 6-number winning draws inside your pool, computing:
  - Exact simultaneous overlapping **Quadras, Quinas, and Senas** across all tickets.
  - **Minimum Guaranteed Gross Return** & **Net Profit/Loss (Worst-Case Floor)** + Floor ROI%.
  - **Expected Return & Net Profit/Loss** (both excluding Sena and including Sena jackpot).
  - Exact **Highest-Tier Probability** and **Overlapping Multi-Win Histogram** charts.
  - Unconditional Mega-Sena pool-capture probability ($\binom{v}{6} / \binom{60}{6}$) for full mathematical transparency.
- **Live Financial Recalculation:** Edit Unit Bet Price (default `R$ 6.00`) or estimated prizes (`R$ 800.00` / `R$ 58,000.00` / `R$ 15,000,000.00`) and see instant exact ROI updates without recomputing the wheel.
- **Interactive 6-Number Draw Inspector:** Load Worst Case, Quina Case, Sena Case, Random 6, or click any 6 pool numbers to visually highlight every winning ticket and matched number live.
- **Formatted Tickets & One-Click Export:** Clean `Game 01: 04 - 12 - 23 - 35 - 48 - 59` formatting with pagination, number filtering, one-click **Copy All**, **`.csv`** (UTF-8 BOM for Excel), and **`.txt`** full report export.

---

## Project Structure

```text
MegaSena/
├── .github/
│   └── workflows/
│       └── deploy-pages.yml          # GitHub Actions auto-deployment to GitHub Pages
├── .gitignore                        # Clean ignore rules
├── .nojekyll                         # Bypass Jekyll processing on GitHub Pages
├── index.html                        # Production SPA entry point
├── README.md                         # Documentation, math & deployment guide
├── src/
│   ├── css/
│   │   └── styles.css                # Institutional quantitative design system (Dark/Light)
│   └── js/
│       ├── combinatorics.js          # Pascal/Combinadics, bitmask ops, lower bounds, verifier
│       ├── setCoverEngine.js         # Incremental Set Cover + Pruning + Tabu Local Search
│       ├── roiSimulator.js           # Exhaustive C(v, 6) draw simulator & exact ROI metrics
│       ├── worker.js                 # Dedicated Web Worker for non-blocking computation
│       ├── exporter.js               # Formatting, clipboard copy, .csv & .txt exporters
│       ├── uiRenderer.js             # Pure DOM rendering components & charts
│       └── main.js                   # Application controller & state orchestration
└── tests/
    ├── combinatorics.test.js         # Automated math, brute-force coverage & ROI tests
    └── test-runner.html              # Browser-runnable verification test runner
```

---

## Running Locally

Because modern browsers enforce CORS on ES Modules and Web Workers over `file://`, serve the directory over any lightweight local HTTP server:

```bash
# Option 1: Node.js (npx)
npx serve .

# Option 2: Python 3
python -m http.server 8080

# Option 3: VS Code
# Install "Live Server" extension and click "Go Live" on index.html
```

Then open:
- **Application:** `http://localhost:8080/`
- **Automated Combinatorial Verification Suite:** `http://localhost:8080/tests/test-runner.html`

---

## Deploying to GitHub Pages

This repository ships with `.nojekyll` and `.github/workflows/deploy-pages.yml` pre-configured.

1. Open your GitHub repository → **Settings** → **Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions** (or **Deploy from a branch** → `main` / `/ (root)`).
3. Push to `main` (or trigger the **Deploy MegaSena Wheel Lab to GitHub Pages** workflow manually from the **Actions** tab).
4. Your live site is published at `https://<your-username>.github.io/<repo-name>/`.

---

## Disclaimer

Combinatorial covering designs provide a **100% deterministic mathematical guarantee strictly conditioned on the drawn numbers landing inside your selected pool**. They optimize ticket overlap and reduce cost compared to full wheels, but do not alter the uniform random probability of Mega-Sena draws. Play responsibly.
