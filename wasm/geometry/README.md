# Geometry WASM prototype (experimental, not wired into the app)

`pointSegment.wat` ports two functions from
`src/modules/civilflow/lib/shared/geometry.ts`:
`distToSegment` (point-to-segment distance with the projection clamped to
`[0, 1]`; a degenerate segment falls back to the distance to its start point,
exactly like the TS code) and `distToPolyline` as a **batch API over linear
memory** (`polylineDistance(px, py, ptr, n)`, f64 x,y pairs; `Infinity` when
n < 2).

## Run

```bash
bun run wasm:geometry   # = bun wasm/geometry/buildAndCheck.mjs
```

Compiles the WAT with `wabt` (devDependency), instantiates it and compares it
against the TS implementations: 2,008 point-segment cases (fixed + seeded
random sweep in [-100, 100]) and 300 polylines of 2..200 points. Result at first
run: **max abs diff 0 in both APIs**.

The compiled `.wasm` is NOT versioned (`.gitignore`): it is regenerated from the
`.wat` with the pinned `wabt` version, so the source of truth is the WAT.

## Batch benchmark (C11/C13 measurement)

`benchmark.mjs` compiles the same WAT with `wabt` (in memory, writes no
`.wasm`) and measures, per polyline size, **20,000 calls**: TS
`distToPolyline`, WASM `polylineDistance` with the polyline already in memory,
and WASM **including the memory write of the polyline on every call** (the
transfer cost). Median of 7 rounds after 1,000 warm-up calls. Run:

```bash
bun wasm/geometry/benchmark.mjs
```

Real result (bun 1.5.0, Windows x64; ms per 20k calls):

| n (points) | TS | WASM | WASM + transfer | write only | TS/WASM | TS/(WASM+transfer) | Verdict |
|---|---|---|---|---|---|---|---|
| 10 | 4.15 | 0.68 | 1.02 | 0.18 | 6.14× | 4.08× | batch amortizes even copying |
| 50 | 20.59 | 3.80 | 4.70 | 1.13 | 5.42× | 4.38× | batch amortizes even copying |
| 200 | 240.67 | 16.79 | 38.43 | 7.66 | 14.34× | 6.26× | batch amortizes even copying |

Yes: batched, WASM beats TS at every size even when the polyline is copied into
memory on each call. The gap grows with n (per-segment work dominates), and the
transfer is a real but minor part (write-only column). Single distance calls
(one segment per call) remain dominated by call overhead, as noted below.

Honest caveat: absolute ms vary between runs (JIT/OS noise; a second run gave
n=200: TS 149.00, WASM 23.40, WASM+transfer 35.12), but the checksum of all
results is identical run to run and the verdict never changed.

## Hydraulic kernels (C14, implemented and evaluated — not wired into the app)

`hydraulic.wat` ports `hunterCurva`/`hunterQ` (`utils/hunterCurve.ts`), the
`caudalHunterLPS` alias (same curve; checked against
`calcSanitaryCore.ts`) and `diametroManning` (`utils/calcSanitaryCore.ts`),
including their guard clauses (0 for `n <= 0`, the 240 branch, 0 for invalid
Manning inputs; NaN/Infinity propagate like the TS code).

WASM MVP has no `pow`/`ln`, so both are implemented by iteration in the WAT
(exports `ln`, `exp`, `pow` are exposed only for error characterization):

- `ln`: binary decomposition (mantissa/exponent bit extraction; subnormals
  scaled by 2^64 exactly) reduces `x` to `m` in [1, sqrt(2)) with
  `x = m·2^e`, then `ln(x) = e·ln(2) + 2·atanh(z)` with `z = (m−1)/(m+1)`,
  |z| ≤ 0.1716, summed for 20 odd terms (first omitted term < 1e-31).
- `exp`: halve `x` until |y| ≤ 0.35, Taylor series with 24 terms (first
  omitted term < 1e-33), then square `m` times (number of halvings). The
  relative error grows by ~2^m, which bounds the reported maxima below.
- `pow(x, y) = exp(y·ln(x))` for `x ≥ 0` (the only domain the kernels use;
  negative `x` returns NaN, matching `Math.pow` for the fractional exponents
  used: 0.6875, 0.7504, 0.375). The compiled module is 1,110 bytes.

### Parity (50,000 deterministic cases, tolerance 1e-9)

```bash
bun wasm/geometry/hydraulicBuildAndCheck.mjs
```

| Cases | Max abs diff | Worst case |
|---|---|---|
| Hunter, 30,000 (`n` edges incl. 239/240/241, negatives, every integer 0..5000, NaN/±Infinity): `hunterCurva` / `caudalHunterLPS` | 5.91e-12 | `n = 1,000,000` → 2353.053056491728 vs 2353.053056491734 (relative 2.5e-15) |
| Hunter `hunterQ` (same 30,000) | **0** (no rounding-boundary crossing) | — |
| Manning, 20,000 (valid `Q` ∈ [1e-5, 1] m³/s, `n` ∈ (0, 0.05], `S` ∈ (0, 0.1]; invalid with one parameter ≤ 0; NaN/±Infinity) | 1.33e-15 | `Q=1, n=0.05, S=0.0005` → 2.0929020484422485 vs 2.092902048442247 |
| Helper kernels vs JS natives, 5,000 each | `ln` 1.78e-15 abs; `exp` 2.51e-10 abs (2.0e4 scale, ~1.3e-14 relative); `pow` 4.62e-7 abs (4.9e7 scale, ~9.5e-15 relative) | see script output |

**PARITY OK.** No case exceeded 1e-9, so no iteration adjustment was needed.

### Batch benchmark (C14 measurement)

`benchmarkHydraulic.mjs`: 20,000 calls per kernel, median of 7 rounds after
1,000 warm-up calls; "WASM + transfer" writes the inputs into linear memory
on every call and reads them back before invoking the kernel.

```bash
bun wasm/geometry/benchmarkHydraulic.mjs
```

Real result (bun 1.5.0, Windows x64; ms per 20k calls):

| Kernel | TS | WASM | WASM + transfer | TS/WASM | TS/(WASM+transfer) | Verdict |
|---|---|---|---|---|---|---|
| `hunterQ` (n ∈ [0, 5000]) | 0.99 | 4.51 | 5.20 | 0.22× | 0.19× | WASM loses (iterative `pow` vs native `Math.pow`) |
| `diametroManning` (valid Q/n/S) | 0.81 | 4.39 | 4.59 | 0.19× | 0.18× | WASM loses (iterative `pow` vs native `Math.pow`) |

A second run gave hunterQ TS 2.14 / WASM 3.58 / WASM+transfer 4.36 and
Manning 0.84 / 3.43 / 2.90 (checksum identical both runs). Absolute ms are
JIT-noisy, the verdict never changed: unlike the batched geometry kernels
(4–6× with transfer), these are **scalar** calls and the iterative `ln`/`exp`
loops cost several times the native libm `Math.pow`. WASM only pays off for
the hydraulic kernels if a future batch API amortizes the call and the
`pow` — as a scalar per-row replacement it does not.

`espLoss` (`lib/rci/hydraulics.ts`) stays unported: it is string-heavy
(parsing + `Map` + object allocation), so the honest expectation remains
that only moving the whole parse+accumulate could pay off.

Status: implemented and evaluated (stage C14). No app code imports this module.

## Decision criteria before any production adoption

- Re-run parity on retinas/large coordinates (the TS uses `Math.hypot`; WASM uses
  `sqrt(x*x + y*y)`, which can overflow for extreme values — polygon coordinates
  here are drawing units, well below overflow range, but verify before scaling).
- Measure the real gain on the hot path (`HitTester` per mouse event) — a single
  distance call is dominated by JS/WASM call overhead; batch APIs (whole polyline
  distance) are where WASM could win.
- Bundle cost: 191 bytes for the geometry module (1,110 bytes for the
  hydraulic one); instantiating per call must be cached.
- CSP already allows it: production headers include `'wasm-unsafe-eval'`.
- Hydraulic kernels: scalar WASM loses to native `Math.pow`
  (measurements above); do not adopt per-row. Only a batch API that
  amortizes both the call and the `pow` loops could change that verdict.

Status: evaluation only (stages C11/C13 geometry, C14 hydraulic). No app code
imports these modules.
