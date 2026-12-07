// Simply supported beam against hand calculations (textbook formulas: M = wL²/8, V = wL/2, δ = 5wL⁴/384EI,
// M = PL/4, δ = PL³/48EI, M = P·a·b/L) and against a numerical double integration of M/EI.
const test = require("node:test");
const assert = require("node:assert/strict");
const { calcs } = require("../public/calc/engine.js");
const beam = calcs.beam;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const val = (r, sym) => r.lines.find((l) => l.sym === sym).value;
const base = { L: 6, b: 2.5, gk: 3, qk: 2, gs: 0.5, Pk: 0, a: 3, gG: 1.35, gQ: 1.5, E: 210000, I: 8356, W: 557, fy: 235, lim: 250 };

test("uniform load: line loads, design load, reactions, moment", () => {
  const r = beam.run(base);
  near(val(r, "g_line"), 8.0, 1e-9, "g_line");
  near(val(r, "q_line"), 5.0, 1e-9, "q_line");
  near(val(r, "w_Ed"), 18.3, 1e-9, "w_Ed = 1.35·8 + 1.5·5");
  near(val(r, "R_A"), 54.9, 1e-9, "R_A = wL/2");
  near(val(r, "M_Ed,max"), 82.35, 1e-9, "M = wL²/8");
  near(r.plot.xm, 3, 1e-9, "max moment at mid-span");
  near(val(r, "σ_Ed"), 82.35e6 / 557e3, 1e-6, "σ = M/W");
});

test("uniform load: deflection by formula, 12.502 mm, and by integration of M/EI", () => {
  const r = beam.run(base);
  near(val(r, "δ_w"), 12.502, 0.001, "5wL⁴/384EI");
  // independent check: integrate the curvature M(x)/EI of the characteristic load twice (trapezoid rule)
  const L = 6000, w = 13, EI = 210000 * 8356e4, n = 6000, h = L / n;
  const M = (x) => w * x * (L - x) / 2;
  let th = [0], y = [0];
  for (let i = 1; i <= n; i++) th.push(th[i - 1] + h * (M((i - 1) * h) + M(i * h)) / (2 * EI));
  for (let i = 1; i <= n; i++) y.push(y[i - 1] + h * (th[i - 1] + th[i]) / 2);
  const corr = (i) => y[i] - y[n] * i / n;   // supports at both ends: remove the rigid rotation
  near(Math.abs(corr(n / 2)), 12.502, 0.002, "integrated mid-span deflection");
  near(r.plot.dmax, 12.502, 0.002, "largest value of the drawn curve");
});

test("point load at mid-span: PL/4 and PL³/48EI", () => {
  const r = beam.run({ ...base, gk: 0, qk: 0, gs: 0, Pk: 10, a: 3 });
  near(val(r, "P_Ed"), 15, 1e-9, "P_Ed = 1.5·10");
  near(val(r, "M_Ed,max"), 15 * 6 / 4, 1e-9, "PL/4");
  near(val(r, "δ_P"), 10000 * 6000 ** 3 / (48 * 210000 * 8356e4), 1e-6, "PL³/48EI = 2.5645 mm");
  near(val(r, "δ_P"), 2.5645, 0.0005, "2.5645 mm");
});

test("point load off centre: P·a·b/L under the load, reactions by moments", () => {
  const r = beam.run({ ...base, gk: 0, qk: 0, gs: 0, Pk: 10, a: 2 });
  near(val(r, "R_A"), 15 * 4 / 6, 1e-9, "R_A = P·b/L");
  near(val(r, "R_B"), 15 * 2 / 6, 1e-9, "R_B = P·a/L");
  near(val(r, "M_Ed,max"), 15 * 2 * 4 / 6, 1e-9, "P·a·b/L = 20 kN·m");
  near(r.plot.xm, 2, 1e-9, "under the load");
});

test("checks: stress and deflection limits", () => {
  const r = beam.run(base);
  assert.equal(r.checks.find((c) => c.id === "stress").ok, true);
  assert.equal(r.checks.find((c) => c.id === "defl").ok, true);   // 6000/12.5 = 480 ≥ 250
  const s = beam.run({ ...base, I: 2000 });
  assert.equal(s.checks.find((c) => c.id === "defl").ok, false);
});
