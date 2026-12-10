// Study functions built on the solver: case building, limit checks, N-1 scan, P-V curve.
import { solve } from './solver.js';

export const NORMAL_BAND = [0.95, 1.05];
export const EMERGENCY_BAND = [0.90, 1.10];

// Clip battery reactive output to the inverter's MVA rating at the given real power.
export function bessOutput(caseData, pMW, qMVAr) {
  const S = caseData.bess.ratingMVA, qmax = Math.sqrt(Math.max(0, S * S - pMW * pMW));
  const q = Math.max(-qmax, Math.min(qmax, qMVAr));
  return { p: pMW, q, clipped: Math.abs(qMVAr) > qmax + 1e-9, qmax };
}

// Turn a case plus operating settings into the solver's per-unit network.
// settings: { scale (%), out: Set of tripped line indices, pg: {busIdx: MW}, vset: {busIdx: pu},
//             bess: { bus, p (MW), q (MVAr) } }
export function buildNetwork(caseData, settings = {}) {
  const base = caseData.baseMVA, k = (settings.scale ?? 100) / 100, out = settings.out || new Set();
  const b = settings.bess ? bessOutput(caseData, settings.bess.p, settings.bess.q) : { p: 0, q: 0 };
  return {
    buses: caseData.buses.map((bu, i) => {
      const pg = settings.pg?.[i] ?? bu.pg ?? 0;
      const atBess = settings.bess && settings.bess.bus === i;
      return {
        type: bu.type,
        vset: settings.vset?.[i] ?? bu.vset,
        pg: (pg + (atBess ? b.p : 0)) / base,
        qg: (atBess ? b.q : 0) / base,
        pl: (bu.pl * k) / base,
        ql: (bu.ql * k) / base,
        qmin: (bu.qmin ?? -999) / base,
        qmax: (bu.qmax ?? 999) / base,
        bsh: bu.bsh || 0,
      };
    }),
    lines: caseData.lines.map((l, i) => ({ f: l.from, t: l.to, r: l.r, x: l.x, b: l.b, on: !out.has(i) })),
  };
}

export const lineName = (caseData, i) =>
  caseData.buses[caseData.lines[i].from].name + '–' + caseData.buses[caseData.lines[i].to].name;

// Voltage band is normal with all lines in, emergency with any line out.
export function checkLimits(caseData, result, out) {
  const [lo, hi] = out.size ? EMERGENCY_BAND : NORMAL_BAND, v = [];
  result.V.forEach((x, i) => {
    if (x < lo - 1e-9) v.push({ kind: 'lowV', bus: i, value: x, text: `${caseData.buses[i].name} at ${x.toFixed(3)} pu` });
    if (x > hi + 1e-9) v.push({ kind: 'highV', bus: i, value: x, text: `${caseData.buses[i].name} high at ${x.toFixed(3)} pu` });
  });
  result.flows.forEach((f, i) => {
    if (!f) return;
    const pct = (f.s * caseData.baseMVA * 100) / caseData.lines[i].rating;
    if (pct > 100) v.push({ kind: 'thermal', line: i, value: pct, text: `${lineName(caseData, i)} at ${Math.round(pct)}%` });
  });
  return { violations: v, lo, hi };
}

export const loadingPct = (caseData, result) =>
  result.flows.map((f, i) => (f ? (f.s * caseData.baseMVA * 100) / caseData.lines[i].rating : 0));

// Take each line out in turn (on top of any already out) and report the outcome.
export function n1Scan(caseData, settings) {
  return caseData.lines.map((_, i) => {
    const out = new Set(settings.out || []);
    out.add(i);
    const r = solve(buildNetwork(caseData, { ...settings, out }));
    if (!r.ok) return { line: i, ok: false, why: r.why, secure: false };
    const c = checkLimits(caseData, r, out), ld = loadingPct(caseData, r);
    const vmin = Math.min(...r.V), lmax = Math.max(...ld);
    return { line: i, ok: true, secure: !c.violations.length, violations: c.violations, vmin, vminBus: r.V.indexOf(vmin), lmax, lmaxLine: ld.indexOf(lmax), band: [c.lo, c.hi] };
  });
}

// Scale all loads at constant power factor until the solver fails; the last point approximates the nose.
export function pvCurve(caseData, settings, bus, { from = 20, to = 600, step = 2 } = {}) {
  const pts = [];
  for (let s = from; s <= to; s += step) {
    const r = solve(buildNetwork(caseData, { ...settings, scale: s }));
    if (!r.ok) break;
    pts.push([s, r.V[bus]]);
  }
  return pts;
}
