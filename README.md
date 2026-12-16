# MegaSena Wheel Lab — Full 60-Number Unconditional Quadra Closure $L(60, 6, 4, 6)$

A production-ready, zero-backend client-side web application that calculates and generates the exact 6-number Mega-Sena simple bets required to **unconditionally guarantee at least a Quadra across ALL 50,063,860 possible Mega-Sena draws**, alongside total cost, exact closed-form expected return, break-even jackpot analysis, and a custom 6–20 number wheel builder.

> **Live App (GitHub Pages):** https://mvpacheco.github.io/megasena-wheel-lab/

---

## Two Production Modes

### 1. Full 60-Number Mega-Sena — Unconditional Quadra Closure *(Default)*
- **Inputs:** Unit bet price (`R$ 6.00`) + estimated **Quadra**, **Quina**, and **Sena** prizes (with quick presets for Regular Draw, Accumulated R$ 100M, and Mega da Virada R$ 600M).
- **Outputs:**
  - **Exact 6-number simple bets required** to cover 100% of all $\binom{60}{6} = 50,063,860$ draws (no subset assumptions — every possible Mega-Sena draw wins $\ge 1$ Quadra).
  - **Total Investment Cost** (`Games × Unit Price`) and comparison against the volumetric lower bound ($\lceil 50,063,860 / 21,790 \rceil = 2,298$).
  - **Exact Closed-Form Expected Return & ROI** via Linearity of Expectation across all 50,063,860 draws (Quadras, Quinas, Senas, Expected Net P/L, and exact **Break-Even Sena Jackpot**).
  - **Live 60-Ball Result Verifier:** Click any 6 numbers out of `01–60` (or test random / `3+3` / `4+2` / `6+0` draws) to verify winning games in `< 1ms`.
  - **Full Export:** Paginated, searchable game list with one-click **Copy All**, **`.CSV`** (UTF-8 BOM), and **`.TXT`** report export.

### 2. Custom Number Pool (6–20 Numbers — Quadra or Quina)
- Select any 6–20 numbers from the 60-ball Volante (or Fisher-Yates Quick-Pick), choose **Quadra (4 hits)** or **Quina (5 hits)**, and run our 3-stage **Incremental Set Cover + Redundancy Pruning + Nurmela-Östergård Tabu Local Search** solver with exhaustive $\binom{v}{6}$ ROI simulation.

---

## Mathematical Proof of Unconditional 60-Number Quadra Coverage $L(60, 6, 4, 6)$

Partition all 60 Mega-Sena numbers into two halves $A = \{1, \dots, 30\}$ and $B = \{31, \dots, 60\}$, and split each half into two 15-number quarters ($A = A_1 \cup A_2$, $B = B_1 \cup B_2$). For **any** 6-number draw $D \in \binom{\{1,\dots,60\}}{6}$, let $a = |D \cap A|$ and $b = |D \cap B|$ ($a + b = 6$):

1. **$a \ge 4$ (`6+0`, `5+1`, `4+2`):** Covered 100% by a verified covering design **$C(30, 6, 4)$** on $A$ (Hybrid cyclic $\mathbb{Z}_{30}$ orbit Set Cover + individual tail cover + pruning, exhaustively verified across all $\binom{30}{4} = 27,405$ 4-subsets).
2. **$b \ge 4$ (`2+4`, `1+5`, `0+6`):** Covered 100% symmetrically by **$C(30, 6, 4)$** mapped onto $B$.
3. **$a = 3, b = 3$ (`3+3`):** By the Pigeonhole Principle, $\ge 2$ drawn numbers fall in $A_1$ or $A_2$, and $\ge 2$ fall in $B_1$ or $B_2$. Exact projective **Steiner Triple Systems $STS(15) = PG(3, 2)$** ($x \oplus y \oplus z = 0$ over $\mathbb{F}_2^4 \setminus \{0\}$, 35 triples per quarter) produce **$L(30, 3, 2, 3) = 70$** triples per half (provably optimal by Mantel's Theorem, exhaustively verified on all $\binom{30}{3} = 4,060$ triples). Their $70 \times 70 = \mathbf{4,900}$ Cartesian unions guarantee $\ge 2 + 2 = \mathbf{4}$ hits.

### Exact Closed-Form Expected Value (Linearity of Expectation)
For any wheel of $B$ unique 6-number games across all $\binom{60}{6} = 50,063,860$ uniform draws:

$$\mathbb{E}[\text{Quadras}] = B \cdot \frac{21,465}{50,063,860}, \qquad \mathbb{E}[\text{Quinas}] = B \cdot \frac{324}{50,063,860}, \qquad \mathbb{E}[\text{Senas}] = \frac{B}{50,063,860}$$

---

## Project Structure

```text
MegaSena/
├── .github/workflows/deploy-pages.yml   # GitHub Actions Pages deployment
├── .gitignore
├── .nojekyll
├── index.html                           # Production SPA entry point
├── README.md
├── src/
│   ├── css/styles.css                   # Responsive dark/light quantitative design system
│   └── js/
│       ├── combinatorics.js             # Pascal/Combinadics, bitmask ops, lower bounds, verifier
│       ├── full60Engine.js              # Full-60 L(60,6,4,6): PG(3,2) STS(15), cyclic C(30,6,4), EV
│       ├── setCoverEngine.js            # Custom pool (6-20) Incremental Set Cover + Tabu Search
│       ├── roiSimulator.js              # Exhaustive C(v, 6) simulator for custom pools
│       ├── worker.js                    # Dedicated Web Worker for non-blocking execution
│       ├── exporter.js                  # Clipboard copy, .csv (UTF-8 BOM) & .txt reports
│       ├── uiRenderer.js                # Pure DOM components, KPI cards, charts & tables
│       └── main.js                      # Application controller (Full-60 & Custom modes)
└── tests/
    ├── combinatorics.test.js            # 10 automated math, STS(15), Full-60 & ROI proofs
    └── test-runner.html                 # Browser-runnable verification test runner
```

---

## Running Locally

Serve the folder over any static HTTP server (required by browsers for ES Modules & Web Workers):

```bash
npx serve .
# or
python -m http.server 8080
```

- **App:** `http://localhost:8080/`
- **Automated Test Suite:** `http://localhost:8080/tests/test-runner.html`
