# Power flow simulator

Interactive AC power flow tool for transmission studies: Newton-Raphson load flow, N-1 contingency
scan, P-V (nose) curves, and a battery that can supply real and reactive power. Plain JavaScript ES
modules, no dependencies, no framework. Runs in the browser and under Node for tests.

## Commands

- `npm test` runs the node:test suite. Run it after every change to `src/solver.js` or `src/analysis.js`.
- `npm run dev` serves the app at http://localhost:5173 (ES modules need http, not file://).
- `npm run build` writes `dist/power-flow-simulator.html`, a single self-contained file that works offline.
  Rebuild after any change and commit the result so the offline file stays current.

## Layout

- `src/solver.js`: Ybus, Newton-Raphson (polar), PV→PQ switching at reactive limits, line flows, Gauss-Jordan solver. Pure functions, no DOM.
- `src/cases/*.js`: network cases. One exported object per case: `baseMVA`, `buses`, `lines`, `bess`.
- `src/analysis.js`: turns a case plus settings into the solver's network (`buildNetwork`), limit checks, `n1Scan`, `pvCurve`, battery MVA clipping. No DOM.
- `src/ui/index.html` + `src/ui/app.js`: the page. All rendering is string-built SVG and HTML tables.
- `scripts/build.mjs`: bundler. Concatenates modules in the `ORDER` array, strips `import` lines and `export` keywords. Add any new module to `ORDER` in dependency order. Imports must be single-line, and top-level names must be unique across modules.
- `test/solver.test.js`: validation tests.

## Conventions

- Solver works in per unit on `baseMVA`; angles in radians. Cases and the UI use MW, MVAr and degrees. Convert only in `analysis.js` (in) and `app.js` (out).
- Bus types: 0 slack, 1 PV, 2 PQ. Lines: `b` is total line charging (split half to each end).
- Voltage limits: 0.95–1.05 pu normal, 0.90–1.10 pu when any line is out (`NORMAL_BAND`, `EMERGENCY_BAND`). Thermal limit is 100% of `rating` in MVA, taking the larger end.
- A non-converging case is reported as voltage collapse. Divergence is the proxy for being past the nose; keep that wording honest if you add continuation power flow.
- Keep solver and analysis free of DOM code so they stay testable in Node.

## Validation

The solver must reproduce the published Stagg and El-Abiad five-bus solution (test "matches the published…"):
voltages within 0.0005 pu, angles within 0.02°. If a change breaks that test, the change is wrong, not the test.
New cases should come with a published reference solution to test against (e.g. IEEE 14-bus from the UW
Power Systems Test Case Archive or MATPOWER `case14`).

## UI notes

- Design: Red Hat Display + Red Hat Text, oxford blue `#0b1f4b` header band, magenta `#e0115f` only for violations. Light and dark themes via `light-dark()` tokens in `index.html`.
- The diagram redraws on resize from fractional bus positions (`x`, `y` in the case file); text stays at fixed pixel sizes.
- One animation only (flow dashes along lines), disabled under `prefers-reduced-motion`.

## Ideas for next steps

- IEEE 14-bus case with a case picker and automatic diagram layout
- Transformers with off-nominal taps and phase shifters; switched shunt capacitors
- DC power flow and PTDF/LODF-based fast contingency screening
- Continuation power flow for a true nose point
- Optimal power flow / SCED with N-1 constraints
- CSV export of results
