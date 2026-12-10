// UI for the simulator: state, one-line diagram, tables, N-1 scan and P-V chart.
import { solve } from '../solver.js';
import { STAGG5 } from '../cases/stagg5.js';
import { buildNetwork, checkLimits, loadingPct, n1Scan, pvCurve, bessOutput, lineName } from '../analysis.js';

const CASE = STAGG5;
const BUS = CASE.buses, LN = CASE.lines, BASE = CASE.baseMVA;
const lname = i => lineName(CASE, i);
const DEFAULTS = { scale: 100, pg2: BUS[1].pg, v1: BUS[0].vset, v2: BUS[1].vset, bb: CASE.bess.defaultBus, bp: 0, bq: 0 };
const S = { ...DEFAULTS, out: new Set(), pvb: 4 };
const PRESETS = [
  ['Base case', {}],
  ['Trip South–Elm', { out: [4] }],
  ['Same, plus 40 MVAr battery at Elm', { out: [4], bq: 40 }],
  ['Trip North–South at 130%', { out: [0], scale: 130 }],
  ['Heavy load 220%', { scale: 220 }],
];
const $ = id => document.getElementById(id);
const f = (v, d = 1) => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d).replace('-', '−');
const settings = (over = {}) => ({ scale: S.scale, out: S.out, pg: { 1: S.pg2 }, vset: { 0: S.v1, 1: S.v2 }, bess: { bus: S.bb, p: S.bp, q: S.bq }, ...over });
const vcls = (x, lo, hi) => (x < lo - 1e-9 || x > hi + 1e-9 ? 'bad' : x < lo + 0.02 || x > hi - 0.02 ? 'wn' : '');
const ldc = p => (p > 100 ? 'var(--hot)' : p > 80 ? 'var(--warn)' : 'light-dark(#5b7bc4,#7f9de0)');
const outNames = () => [...S.out].map(lname).join(', ');

function render() {
  const r = solve(buildNetwork(CASE, settings()));
  const c = r.ok ? checkLimits(CASE, r, S.out) : null;
  $('find').textContent = !r.ok
    ? `No solution: ${r.why.toLowerCase()}. The network cannot serve this load${S.out.size ? ' with ' + outNames() + ' out' : ''}.`
    : c.violations.length
      ? `${c.violations.length} violation${c.violations.length > 1 ? 's' : ''}: ${c.violations.map(v => v.text).join(' · ')}`
      : `All voltages and line loadings within limits${S.out.size ? ' after ' + outNames() + ' trips' : ''}`;

  const kp = [];
  if (r.ok) {
    const vmin = Math.min(...r.V), ld = loadingPct(CASE, r), mx = Math.max(...ld);
    const pl = BUS.reduce((a, b) => a + b.pl, 0) * S.scale / 100;
    const pg = r.P[0] * BASE + S.pg2 + bessOutput(CASE, S.bp, S.bq).p;
    kp.push(
      [f(pl, 0) + ' MW', 'Total load'],
      [f(pg, 0) + ' MW', 'Generation incl. battery'],
      [f(r.flows.reduce((a, x) => a + (x ? x.loss : 0), 0) * BASE, 2) + ' MW', 'Line losses'],
      [vmin.toFixed(3) + ' pu', 'Lowest voltage · ' + BUS[r.V.indexOf(vmin)].name, vmin < c.lo],
      [Math.round(mx) + '%', 'Highest loading · ' + lname(ld.indexOf(mx)), mx > 100],
      [r.it + '', 'Newton iterations'],
    );
  } else kp.push(['—', 'Solver did not converge', true]);
  $('kpis').innerHTML = kp.map(([b, s, bad]) => `<div class="kpi${bad ? ' bad' : ''}"><b class="num">${b}</b><span>${s}</span></div>`).join('');

  lastR = r; lastC = c;
  drawDia(); tables(r, c); renderN1(); renderPv();

  ['scale', 'pg2', 'v1', 'v2', 'bp', 'bq'].forEach(k => ($(k).value = S[k]));
  $('o_scale').textContent = S.scale + '%';
  $('o_pg2').textContent = S.pg2 + ' MW';
  $('o_v1').textContent = S.v1.toFixed(3) + ' pu';
  $('o_v2').textContent = S.v2.toFixed(3) + ' pu';
  $('o_bp').textContent = S.bp + ' MW';
  $('o_bq').textContent = S.bq + ' MVAr';
  const b = bessOutput(CASE, S.bp, S.bq);
  $('bnote').textContent = b.clipped ? `Rating reached: reactive output limited to ${f(b.q, 0)} MVAr at ${S.bp} MW.` : '';
  $('lines').innerHTML = LN.map((l, i) => `<button data-l="${i}" aria-pressed="${S.out.has(i)}">${lname(i)}</button>`).join('');
  $('presets').innerHTML = PRESETS.map((p, i) => `<button data-p="${i}">${p[0]}</button>`).join('');
}

const dia = $('dia');
let lastR, lastC;
function drawDia() {
  const r = lastR, c = lastC, W = dia.clientWidth, H = dia.clientHeight, sm = W < 520;
  if (!W || !r) return;
  const P = BUS.map(b => [b.type < 2 ? Math.max(b.x * W, 96) : b.x * W, b.y * H]);
  let s = '';
  LN.forEach((l, i) => {
    const a = P[l.from], b = P[l.to], off = S.out.has(i), fl = r.ok && !off ? r.flows[i] : null;
    const pct = fl ? (fl.s * BASE * 100) / l.rating : 0;
    const w = off ? 2 : 2.5 + Math.min(pct, 140) / 14, col = off || !r.ok ? 'var(--mute)' : ldc(pct);
    const [A, Bp] = fl && fl.pf >= 0 ? [a, b] : [b, a], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const dur = fl ? Math.max(0.35, 3.2 / ((Math.abs(fl.pf) * BASE) / 30 + 0.4)) : 0;
    s += `<g class="ln" data-l="${i}" tabindex="0" role="button" aria-label="${lname(i)}, ${off ? 'tripped, press to restore' : 'press to trip'}">
      <line class="hit" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="transparent" stroke-width="26"/>
      <line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${col}" stroke-width="${w}" stroke-linecap="round" ${off ? 'stroke-dasharray="6 7"' : ''}/>`;
    if (fl && Math.abs(fl.pf) > 0.005)
      s += `<line class="flow" x1="${A[0]}" y1="${A[1]}" x2="${Bp[0]}" y2="${Bp[1]}" stroke="#fff" stroke-opacity=".8" stroke-width="${Math.max(1.5, w / 3)}" stroke-dasharray="3 25" stroke-linecap="round" style="animation-duration:${dur}s"/>`;
    const txt = off ? 'tripped' : !r.ok ? '' : sm ? Math.round(pct) + '%' : `${f(Math.abs(fl.pf) * BASE, 0)} MW · ${Math.round(pct)}%`;
    const tw = txt.length * 7 + 14;
    if (txt) s += `<rect x="${mx - tw / 2}" y="${my - 12}" width="${tw}" height="24" rx="12" fill="var(--panel)" stroke="${off ? 'var(--mute)' : col}"/><text x="${mx}" y="${my + 4.5}" text-anchor="middle" font-size="13" font-weight="600" fill="var(--ink)">${txt}</text>`;
    s += '</g>';
  });
  BUS.forEach((b, i) => {
    const [x, y] = P[i], v = r.ok ? r.V[i] : null;
    const cl = v == null ? 'var(--mute)' : { bad: 'var(--hot)', wn: 'var(--warn)', '': 'var(--ok)' }[vcls(v, c.lo, c.hi)];
    const ly = b.y < 0.5 ? y - 24 : y + 38;
    s += `<rect x="${x - 34}" y="${y - 5}" width="68" height="10" rx="3" fill="${cl}"/>`;
    if (b.type < 2) s += `<line x1="${x - 34}" y1="${y}" x2="${x - 58}" y2="${y}" stroke="var(--ink)" stroke-width="2"/><circle cx="${x - 72}" cy="${y}" r="14" fill="var(--panel)" stroke="var(--ink)" stroke-width="2"/><path d="M${x - 80} ${y}q4-7 8 0t8 0" fill="none" stroke="var(--ink)" stroke-width="2"/>`;
    if (i === S.bb && (S.bp || S.bq)) s += `<rect x="${x + 38}" y="${y - 11}" width="30" height="22" rx="3" fill="var(--panel)" stroke="#2a5bd7" stroke-width="2"/><text x="${x + 53}" y="${y + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#2a5bd7">BESS</text>`;
    const anc = b.x > 0.8 ? 'end' : 'middle', lx = b.x > 0.8 ? x + 34 : x;
    const vc = v != null && vcls(v, c.lo, c.hi) === 'bad' ? 'var(--hot)' : 'var(--mute)';
    s += `<text x="${lx}" y="${ly}" text-anchor="${anc}" font-family="Red Hat Display,system-ui,sans-serif" font-size="15" font-weight="700" fill="var(--ink)" stroke="var(--panel)" stroke-width="5" stroke-linejoin="round" paint-order="stroke">${b.name} <tspan font-weight="500" fill="${vc}">${v == null ? '' : v.toFixed(3) + ' pu'}${v == null || sm ? '' : ' ∠' + f((r.th[i] * 180) / Math.PI, 1) + '°'}</tspan></text>`;
  });
  dia.innerHTML = s;
}

function tables(r, c) {
  const tp = ['Slack', 'PV', 'PQ'], k = S.scale / 100;
  $('tb').innerHTML = BUS.map((b, i) => {
    if (!r.ok) return `<tr><td>${b.name}</td><td>${tp[b.type]}</td><td colspan="6" class="mute">no solution</td></tr>`;
    const hasB = i === S.bb && (S.bp || S.bq), pg = r.P[i] * BASE + b.pl * k, qg = r.Q[i] * BASE + b.ql * k;
    return `<tr><td>${b.name}</td><td>${tp[b.type]}${r.lim.includes(i) ? ' <span class="mute">(Q limit)</span>' : ''}</td>
      <td class="num ${vcls(r.V[i], c.lo, c.hi)}">${r.V[i].toFixed(4)}</td><td class="num">${f((r.th[i] * 180) / Math.PI, 2)}</td>
      <td class="num">${b.type < 2 || hasB ? f(pg, 1) : ''}</td><td class="num">${b.type < 2 || hasB ? f(qg, 1) : ''}</td>
      <td class="num">${f(b.pl * k, 1)}</td><td class="num">${f(b.ql * k, 1)}</td></tr>`;
  }).join('');
  $('tl').innerHTML = LN.map((l, i) => {
    const fl = r.ok ? r.flows[i] : null;
    if (!fl) return `<tr><td>${lname(i)}</td><td colspan="6" class="mute">${S.out.has(i) ? 'tripped' : 'no solution'}</td></tr>`;
    const p = (fl.s * BASE * 100) / l.rating;
    return `<tr><td>${lname(i)}</td><td class="num">${f(fl.pf * BASE, 1)}</td><td class="num">${f(fl.qf * BASE, 1)}</td><td class="num">${f(fl.s * BASE, 1)}</td><td class="num">${l.rating}</td><td class="num ${p > 100 ? 'bad' : p > 80 ? 'wn' : ''}">${p.toFixed(0)}%</td><td class="num">${f(fl.loss * BASE, 2)}</td></tr>`;
  }).join('');
  $('td').innerHTML = LN.map((l, i) => `<tr><td>${lname(i)}</td><td class="num">${l.r}</td><td class="num">${l.x}</td><td class="num">${l.b}</td><td class="num">${l.rating}</td></tr>`).join('');
}

function renderN1() {
  const rows = n1Scan(CASE, settings());
  let bad = 0;
  $('tn').innerHTML = rows.map(x => {
    const cur = S.out.size === 1 && S.out.has(x.line), cls = `pick${cur ? ' cur' : ''}`;
    if (!x.ok) { bad++; return `<tr class="${cls}" data-n="${x.line}"><td>${lname(x.line)}</td><td class="bad">${x.why}</td><td colspan="3"></td></tr>`; }
    if (!x.secure) bad++;
    return `<tr class="${cls}" data-n="${x.line}"><td>${lname(x.line)}</td><td class="${x.secure ? '' : 'bad'}">${x.secure ? 'Secure' : 'Insecure'}</td>
      <td class="num ${vcls(x.vmin, ...x.band)}">${x.vmin.toFixed(3)} <span class="mute">${BUS[x.vminBus].name}</span></td>
      <td class="num ${x.lmax > 100 ? 'bad' : x.lmax > 80 ? 'wn' : ''}">${Math.round(x.lmax)}%</td><td class="num">${x.violations.length}</td></tr>`;
  }).join('');
  $('n1sum').textContent = bad
    ? `${bad} of ${LN.length} single outages break a limit or have no solution${S.out.size ? ' (on top of the lines already out)' : ''}: at these settings the system is not N-1 secure.`
    : 'Every single outage stays within limits: the system is N-1 secure at these settings.';
}

let pvData = null;
function renderPv() {
  const i = S.pvb;
  pvData = { a: pvCurve(CASE, settings({ out: new Set() }), i), b: S.out.size ? pvCurve(CASE, settings(), i) : null };
  const na = pvData.a.at(-1), nb = pvData.b && pvData.b.at(-1);
  $('pvnote').textContent = (na ? `Intact network: solution exists up to about ${na[0]}% load (${BUS[i].name} at ${na[1].toFixed(2)} pu).` : '')
    + (pvData.b ? ` With ${outNames()} out: about ${nb ? nb[0] : '—'}%, so the margin above today's ${S.scale}% is ${nb ? Math.max(0, nb[0] - S.scale) : 0} points.`
      : na ? ` Margin above today's ${S.scale}%: ${Math.max(0, na[0] - S.scale)} points.` : '')
    + ' South hitting its reactive limit shows as a kink.';
  drawPv();
}
function drawPv() {
  const s = $('pv'), W = s.clientWidth, H = s.clientHeight;
  if (!W || !pvData) return;
  const m = { l: 46, r: 14, t: 12, b: 38 }, all = [...pvData.a, ...(pvData.b || [])];
  const xm = Math.max(...all.map(p => p[0]), S.scale) + 20;
  const X = v => m.l + (v / xm) * (W - m.l - m.r), Y = v => m.t + ((1.1 - v) / 0.6) * (H - m.t - m.b);
  const path = pts => pts.map((p, k) => (k ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(Math.max(0.5, p[1])).toFixed(1)).join('');
  let g = '';
  [0.6, 0.7, 0.8, 0.9, 1, 1.1].forEach(v => (g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="12" fill="var(--mute)">${v.toFixed(1)}</text>`));
  const step = xm > 400 ? 100 : 50;
  for (let v = 0; v <= xm; v += step) g += `<text x="${X(v)}" y="${H - m.b + 18}" text-anchor="middle" font-size="12" fill="var(--mute)">${v}%</text>`;
  g += `<text x="${(m.l + W - m.r) / 2}" y="${H - 4}" text-anchor="middle" font-size="12" fill="var(--mute)">System load</text>`;
  const lo = S.out.size ? 0.9 : 0.95;
  g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(lo)}" y2="${Y(lo)}" stroke="var(--hot)" stroke-dasharray="4 4"/>`;
  g += `<line x1="${X(S.scale)}" x2="${X(S.scale)}" y1="${m.t}" y2="${H - m.b}" stroke="var(--ink)" stroke-opacity=".35"/>`;
  if (pvData.a.length) g += `<path d="${path(pvData.a)}" fill="none" stroke="#2a5bd7" stroke-width="2.5"/>`;
  if (pvData.b && pvData.b.length) g += `<path d="${path(pvData.b)}" fill="none" stroke="var(--hot)" stroke-width="2.5"/>`;
  const lab = (pts, col, t) => {
    if (!pts || !pts.length) return '';
    const p = pts.at(-1);
    return `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="4" fill="${col}"/><text x="${Math.min(X(p[0]) + 6, W - m.r - 60)}" y="${Y(p[1]) + 16}" font-size="12" font-weight="600" fill="${col}">${t}</text>`;
  };
  g += lab(pvData.a, '#2a5bd7', 'Intact') + lab(pvData.b, 'var(--hot)', 'Outage');
  s.innerHTML = g;
}

const ro = new ResizeObserver(() => { drawDia(); drawPv(); });
ro.observe($('fig')); ro.observe($('pvfig'));

const opts = CASE.bess.buses.map(i => `<option value="${i}">${BUS[i].name}</option>`).join('');
$('bb').innerHTML = opts; $('bb').value = S.bb;
$('pvb').innerHTML = opts; $('pvb').value = S.pvb;

let raf = 0;
const go = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); };
['scale', 'pg2', 'v1', 'v2', 'bp', 'bq'].forEach(k => $(k).addEventListener('input', e => { S[k] = +e.target.value; go(); }));
$('bb').addEventListener('change', e => { S.bb = +e.target.value; go(); });
$('pvb').addEventListener('change', e => { S.pvb = +e.target.value; renderPv(); });
const toggle = i => { S.out.has(i) ? S.out.delete(i) : S.out.add(i); go(); };
document.addEventListener('click', e => {
  const t = e.target.closest('[data-l],[data-p],[data-n]');
  if (!t) return;
  if (t.dataset.l != null) toggle(+t.dataset.l);
  else if (t.dataset.n != null) { S.out = new Set([+t.dataset.n]); go(); }
  else {
    const p = PRESETS[+t.dataset.p][1];
    Object.assign(S, DEFAULTS, p, { out: new Set(p.out || []) });
    $('bb').value = S.bb;
    go();
  }
});
dia.addEventListener('keydown', e => {
  const g = e.target.closest('.ln');
  if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(+g.dataset.l); }
});
render();
