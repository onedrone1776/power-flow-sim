// AC power flow: full Newton-Raphson in polar form.
// All quantities are per unit on the case's MVA base; angles in radians.
//
// Input network:
//   buses: [{ type: 0 slack | 1 PV | 2 PQ, vset, pg, qg, pl, ql, qmin, qmax, bsh }]
//   lines: [{ f, t, r, x, b (total line charging), on }]
// Output: { ok: true, it, V, th, P, Q, flows, lim } or { ok: false, why }

export const SLACK = 0, PV = 1, PQ = 2;

export function buildYbus(net) {
  const n = net.buses.length;
  const G = [...Array(n)].map(() => Array(n).fill(0));
  const B = [...Array(n)].map(() => Array(n).fill(0));
  for (const l of net.lines) {
    if (!l.on) continue;
    const i = l.f, j = l.t, d = l.r * l.r + l.x * l.x, g = l.r / d, b = -l.x / d;
    G[i][i] += g; G[j][j] += g;
    B[i][i] += b + l.b / 2; B[j][j] += b + l.b / 2;
    G[i][j] -= g; G[j][i] -= g; B[i][j] -= b; B[j][i] -= b;
  }
  net.buses.forEach((bu, i) => { B[i][i] += bu.bsh || 0; });
  return { G, B };
}

export function isConnected(net) {
  const n = net.buses.length, seen = new Set([0]), stack = [0];
  while (stack.length) {
    const k = stack.pop();
    for (const l of net.lines) {
      if (!l.on) continue;
      const o = l.f === k ? l.t : l.t === k ? l.f : -1;
      if (o >= 0 && !seen.has(o)) { seen.add(o); stack.push(o); }
    }
  }
  return seen.size === n;
}

export function solve(net, { tol = 1e-8, maxIt = 30, maxQSwitches = 6 } = {}) {
  const n = net.buses.length;
  if (!isConnected(net)) return { ok: false, why: 'Islanded' };
  const { G, B } = buildYbus(net);
  const type = net.buses.map(b => b.type);
  const V = net.buses.map(b => (b.type < PQ ? b.vset : 1));
  const th = Array(n).fill(0);
  const Psp = net.buses.map(b => (b.pg || 0) - b.pl);
  const Qsp = net.buses.map(b => (b.qg || 0) - b.ql);
  const lim = [];
  let it = 0;

  const calc = () => {
    const P = Array(n).fill(0), Q = Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
      const a = th[i] - th[k], c = Math.cos(a), s = Math.sin(a);
      P[i] += V[i] * V[k] * (G[i][k] * c + B[i][k] * s);
      Q[i] += V[i] * V[k] * (G[i][k] * s - B[i][k] * c);
    }
    return [P, Q];
  };

  for (let outer = 0; outer < maxQSwitches; outer++) {
    let conv = false;
    for (let m = 0; m < maxIt; m++, it++) {
      const [P, Q] = calc();
      const pv = [], pq = [];
      for (let i = 0; i < n; i++) { if (type[i] !== SLACK) pv.push(i); if (type[i] === PQ) pq.push(i); }
      const mis = [...pv.map(i => Psp[i] - P[i]), ...pq.map(i => Qsp[i] - Q[i])];
      if (Math.max(...mis.map(Math.abs)) < tol) { conv = true; break; }
      // Jacobian partial derivatives; a = true means w.r.t. angle, false w.r.t. magnitude
      const dP = (i, k, a) => {
        const t = th[i] - th[k];
        if (a) return i === k ? -Q[i] - B[i][i] * V[i] * V[i] : V[i] * V[k] * (G[i][k] * Math.sin(t) - B[i][k] * Math.cos(t));
        return i === k ? P[i] / V[i] + G[i][i] * V[i] : V[i] * (G[i][k] * Math.cos(t) + B[i][k] * Math.sin(t));
      };
      const dQ = (i, k, a) => {
        const t = th[i] - th[k];
        if (a) return i === k ? P[i] - G[i][i] * V[i] * V[i] : -V[i] * V[k] * (G[i][k] * Math.cos(t) + B[i][k] * Math.sin(t));
        return i === k ? Q[i] / V[i] - B[i][i] * V[i] : V[i] * (G[i][k] * Math.sin(t) - B[i][k] * Math.cos(t));
      };
      const J = [
        ...pv.map(i => [...pv.map(k => dP(i, k, true)), ...pq.map(k => dP(i, k, false))]),
        ...pq.map(i => [...pv.map(k => dQ(i, k, true)), ...pq.map(k => dQ(i, k, false))]),
      ];
      const dx = gauss(J, mis);
      if (!dx || dx.some(v => !isFinite(v) || Math.abs(v) > 5)) return { ok: false, why: 'Voltage collapse', it };
      pv.forEach((i, r) => (th[i] += dx[r]));
      pq.forEach((i, r) => (V[i] += dx[pv.length + r]));
      if (V.some(v => v < 0.3)) return { ok: false, why: 'Voltage collapse', it };
    }
    if (!conv) return { ok: false, why: 'Voltage collapse', it };

    // Generator reactive limits: a PV bus that exceeds them becomes PQ at the limit.
    const [, Q] = calc();
    let changed = false;
    for (let i = 0; i < n; i++) {
      if (type[i] !== PV) continue;
      const b = net.buses[i], qgen = Q[i] + b.ql - (b.qg || 0);
      if (qgen > b.qmax + 1e-6) { type[i] = PQ; Qsp[i] = b.qmax + (b.qg || 0) - b.ql; lim.push(i); changed = true; }
      else if (qgen < b.qmin - 1e-6) { type[i] = PQ; Qsp[i] = b.qmin + (b.qg || 0) - b.ql; lim.push(i); changed = true; }
    }
    if (!changed) break;
  }

  const [P, Q] = calc();
  return { ok: true, it, V, th, P, Q, flows: lineFlows(net, V, th), lim, type };
}

export function lineFlows(net, V, th) {
  return net.lines.map(l => {
    if (!l.on) return null;
    const i = l.f, j = l.t, d = l.r * l.r + l.x * l.x, g = l.r / d, b = -l.x / d, bs = l.b / 2;
    const end = (a, c) => {
      const t = th[a] - th[c];
      return [
        V[a] * V[a] * g - V[a] * V[c] * (g * Math.cos(t) + b * Math.sin(t)),
        -V[a] * V[a] * (b + bs) - V[a] * V[c] * (g * Math.sin(t) - b * Math.cos(t)),
      ];
    };
    const [pf, qf] = end(i, j), [pt, qt] = end(j, i);
    return { pf, qf, pt, qt, s: Math.max(Math.hypot(pf, qf), Math.hypot(pt, qt)), loss: pf + pt };
  });
}

// Gauss-Jordan elimination with partial pivoting. Returns null if singular.
export function gauss(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const q = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= q * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}
