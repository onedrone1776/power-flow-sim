// Five-bus test system. Impedances and line charging follow Stagg and El-Abiad,
// "Computer Methods in Power System Analysis" (1968). Line ratings, the South
// generator's reactive limits and the battery rating are illustrative additions.
// Loads and generation in MW / MVAr; impedances in per unit on baseMVA.
// x, y place each bus on the one-line diagram (fractions of width and height).

export const STAGG5 = {
  name: 'Stagg and El-Abiad five-bus system',
  baseMVA: 100,
  buses: [
    { name: 'North', type: 0, vset: 1.04, pg: 0, pl: 0, ql: 0, x: 0.16, y: 0.18 },
    { name: 'South', type: 1, vset: 1.02, pg: 40, pl: 20, ql: 10, qmin: -40, qmax: 50, x: 0.16, y: 0.80 },
    { name: 'Lake', type: 2, pl: 45, ql: 15, x: 0.53, y: 0.18 },
    { name: 'Main', type: 2, pl: 40, ql: 5, x: 0.87, y: 0.48 },
    { name: 'Elm', type: 2, pl: 60, ql: 10, x: 0.53, y: 0.80 },
  ],
  lines: [
    { from: 0, to: 1, r: 0.02, x: 0.06, b: 0.06, rating: 150 },
    { from: 0, to: 2, r: 0.08, x: 0.24, b: 0.05, rating: 100 },
    { from: 1, to: 2, r: 0.06, x: 0.18, b: 0.04, rating: 60 },
    { from: 1, to: 3, r: 0.06, x: 0.18, b: 0.04, rating: 60 },
    { from: 1, to: 4, r: 0.04, x: 0.12, b: 0.03, rating: 80 },
    { from: 2, to: 3, r: 0.01, x: 0.03, b: 0.02, rating: 80 },
    { from: 3, to: 4, r: 0.08, x: 0.24, b: 0.05, rating: 60 },
  ],
  bess: { ratingMVA: 60, buses: [2, 3, 4], defaultBus: 4 },
};
