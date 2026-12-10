# Power flow simulator

An interactive AC power flow simulator for a five-bus transmission network. Trip lines, change load,
generator setpoints and a battery's output, and see voltages, line loadings, N-1 security and P-V
margins update on a one-line diagram.

## Use it

- **Offline:** open `dist/power-flow-simulator.html` in any browser. No install or internet needed.
- **Develop:** `npm run dev`, then open http://localhost:5173. Needs Node 18 or newer, with no packages to install.

## What it does

- Full AC Newton-Raphson load flow, with generator reactive limits (PV→PQ switching)
- Click a line on the diagram to trip it; buses are coloured by voltage, lines by loading
- Automatic N-1 contingency scan at the current settings
- P-V nose curve for the intact network and for the current outage
- A 60 MVA battery whose real and reactive power you set, clipped to its rating

## Commands

| Command | What it does |
|---|---|
| `npm test` | Runs the validation tests, including a match to the published Stagg and El-Abiad solution |
| `npm run dev` | Serves the app locally |
| `npm run build` | Rebuilds the offline single-file version in `dist/` |

## Data

Line impedances and charging come from the five-bus system in Stagg and El-Abiad, *Computer Methods
in Power System Analysis* (1968). Loads match that system. Line ratings, the South generator's
reactive limits and the battery are illustrative.

## Working on it with Claude Code

Open this folder and run `claude`. `CLAUDE.md` explains the architecture, conventions and next-step ideas.
