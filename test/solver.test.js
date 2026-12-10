import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve } from '../src/solver.js';
import { STAGG5 } from '../src/cases/stagg5.js';
import { buildNetwork, checkLimits, n1Scan, pvCurve, bessOutput } from '../src/analysis.js';

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ± ${tol}`);
const deg = r => (r * 180) / Math.PI;

// Original textbook formulation: South is a PQ bus injecting 40 + j30, North held at 1.06 pu.
function textbookCase() {
  const net = buildNetwork(STAGG5, { vset: { 0: 1.06 } });
  net.buses[1].type = 2;
  net.buses[1].qg = 0.30;
  return net;
}

test('matches the published Stagg and El-Abiad five-bus solution', () => {
  const r = solve(textbookCase());
  assert.ok(r.ok);
  // Published: V2 1.0474∠−2.81°, V3 1.0242∠−4.99°, V4 1.0236∠−5.33°, V5 1.0179∠−6.15°
  const ref = [[1.06, 0], [1.0474, -2.81], [1.0242, -4.99], [1.0236, -5.33], [1.0179, -6.15]];
  ref.forEach(([v, a], i) => {
    close(r.V[i], v, 5e-4, `V at bus ${i + 1}`);
    close(deg(r.th[i]), a, 0.02, `angle at bus ${i + 1}`);
  });
  // Published slack output is about 129.6 MW and −7.4 MVAr.
  close(r.P[0] * 100, 129.6, 0.2, 'slack MW');
  close(r.Q[0] * 100, -7.4, 0.3, 'slack MVAr');
});

test('converges quickly from a flat start', () => {
  const r = solve(buildNetwork(STAGG5));
  assert.ok(r.ok);
  assert.ok(r.it <= 6, `took ${r.it} iterations`);
});

test('real power balances: generation = load + losses', () => {
  const net = buildNetwork(STAGG5, { scale: 140 });
  const r = solve(net);
  const gen = r.P.reduce((a, p, i) => a + p + net.buses[i].pl, 0);
  const load = net.buses.reduce((a, b) => a + b.pl, 0);
  const loss = r.flows.reduce((a, f) => a + f.loss, 0);
  close(gen, load + loss, 1e-6, 'power balance');
});

test('line flow ends are consistent with bus injections', () => {
  const net = buildNetwork(STAGG5);
  const r = solve(net);
  const inj = Array(5).fill(0);
  net.lines.forEach((l, i) => { inj[l.f] += r.flows[i].pf; inj[l.t] += r.flows[i].pt; });
  inj.forEach((p, i) => close(p, r.P[i], 1e-6, `injection at bus ${i}`));
});

test('detects an islanded bus', () => {
  // Elm connects only through South–Elm (4) and Main–Elm (6)
  const r = solve(buildNetwork(STAGG5, { out: new Set([4, 6]) }));
  assert.equal(r.ok, false);
  assert.equal(r.why, 'Islanded');
});

test('PV bus switches to PQ when it hits its reactive limit', () => {
  const r = solve(buildNetwork(STAGG5, { scale: 220 }));
  assert.ok(r.ok);
  assert.ok(r.lim.includes(1), 'South should be at its Q limit');
  close(r.Q[1] * 100 + STAGG5.buses[1].ql * 2.2, STAGG5.buses[1].qmax, 1e-4, 'South Q at qmax');
});

test('reports voltage collapse past the nose', () => {
  const r = solve(buildNetwork(STAGG5, { scale: 130, out: new Set([0]) }));
  assert.equal(r.ok, false);
  assert.equal(r.why, 'Voltage collapse');
});

test('reactive injection raises local voltage', () => {
  const out = new Set([4]);
  const a = solve(buildNetwork(STAGG5, { out }));
  const b = solve(buildNetwork(STAGG5, { out, bess: { bus: 4, p: 0, q: 40 } }));
  assert.ok(b.V[4] > a.V[4] + 0.03);
  assert.ok(checkLimits(STAGG5, a, out).violations.some(v => v.kind === 'lowV'));
  assert.ok(!checkLimits(STAGG5, b, out).violations.some(v => v.kind === 'lowV'));
});

test('battery output is clipped to its MVA rating', () => {
  const b = bessOutput(STAGG5, 50, 60);
  close(Math.hypot(b.p, b.q), 60, 1e-9, 'apparent power');
  assert.ok(b.clipped);
});

test('base case N-1 scan finds the two insecure outages', () => {
  const rows = n1Scan(STAGG5, {});
  const insecure = rows.filter(r => !r.secure).map(r => r.line);
  assert.deepEqual(insecure, [0, 4]);
});

test('P-V curve: an outage reduces the loadability margin', () => {
  const intact = pvCurve(STAGG5, {}, 4).at(-1)[0];
  const outage = pvCurve(STAGG5, { out: new Set([0]) }, 4).at(-1)[0];
  assert.ok(intact > 250 && outage < intact, `intact ${intact}%, outage ${outage}%`);
});
