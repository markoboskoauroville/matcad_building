// Spectrum, rock mass classification, wall areas and ground reaction against hand calculations.
const test = require("node:test");
const assert = require("node:assert/strict");
const { calcs } = require("../public/calc/engine.js");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const val = (r, sym) => r.lines.find((l) => l.sym === sym).value;

test("EN 1998-1 spectrum, ag = 0.2 g, ground D, type 1, q = 1.5", () => {
  const p = { agg: 0.2, ground: "D", stype: "1", q: 1.5, beta: 0.2 };
  const r = calcs.spectrum.run({ ...p, T1: 0.5 });
  near(val(r, "a_g"), 1.962, 1e-9, "ag");
  near(val(r, "S_d(0)"), 1.962 * 1.35 * 2 / 3, 1e-9, "Sd(0) = 1.7658");
  near(val(r, "S_d,max"), 4.41450, 1e-5, "plateau ag·S·2.5/q");
  near(val(r, "S_d(T_1)"), 4.41450, 1e-5, "T = 0.5 s on the plateau");
  near(calcs.spectrum.run({ ...p, T1: 1.0 }).lines.find((l) => l.sym === "S_d(T_1)").value, 4.4145 * 0.8, 1e-4, "T = 1 s: ·TC/T");
  near(calcs.spectrum.run({ ...p, T1: 3.0 }).lines.find((l) => l.sym === "S_d(T_1)").value, 4.4145 * 0.8 * 2 / 9, 1e-4, "T = 3 s: ·TC·TD/T²");
  near(calcs.spectrum.run({ ...p, T1: 0.1 }).lines.find((l) => l.sym === "S_d(T_1)").value, 1.962 * 1.35 * (2 / 3 + 0.5 * (2.5 / 1.5 - 2 / 3)), 1e-9, "T = 0.1 s rising branch");
});

test("spectrum lower bound β·ag governs for a large q", () => {
  const r = calcs.spectrum.run({ agg: 0.2, ground: "D", stype: "1", q: 4, beta: 0.2, T1: 4 });
  near(val(r, "S_d(T_1)"), 0.2 * 1.962, 1e-9, "β·ag = 0.3924 > 0.1655");
});

test("RMR89: ratings, total 52, class III", () => {
  const r = calcs.rmr.run({ ucs: 60, rqd: 60, sp: 0.3, cond: "20", water: "7", orient: "-5", Jn: 9, Jr: 1.5, Ja: 2, Jw: 1, SRF: 2.5 });
  assert.deepEqual(["R_1", "R_2", "R_3", "R_4", "R_5"].map((s) => val(r, s)), [7, 13, 10, 20, 7]);
  assert.equal(val(r, "RMR_b"), 57); assert.equal(val(r, "RMR"), 52); assert.equal(val(r, "K_RMR"), "III");
  near(val(r, "Q"), 2.0, 1e-9, "Q = (60/9)(1.5/2)(1/2.5)");
  near(val(r, "RMR_Q"), 9 * Math.log(2) + 44, 1e-9, "9 ln Q + 44 = 50.24");
});

test("RMR89 table boundaries", () => {
  const R = calcs.rmr.rate;
  assert.equal(R.ucs(250), 15); assert.equal(R.ucs(249), 12); assert.equal(R.ucs(0.5), 0);
  assert.equal(R.rqd(90), 20); assert.equal(R.rqd(75), 17); assert.equal(R.rqd(10), 3);
  assert.equal(R.sp(2), 20); assert.equal(R.sp(0.05), 5);
  assert.equal(R.cls(81), "I"); assert.equal(R.cls(80), "II"); assert.equal(R.cls(20), "V");
});

test("wall areas: 10 x 8 m plan", () => {
  const r = calcs.walls.run({ Lx: 10, Ly: 8, lx: 20, tx: 0.3, ox: 0, ly: 16, ty: 0.25, oy: 50, pmin: 3 });
  near(val(r, "A_floor"), 80, 1e-9, "A"); near(val(r, "p_x"), 7.5, 1e-9, "6/80"); near(val(r, "p_y"), 2.5, 1e-9, "2/80");
  near(val(r, "p_gross"), 12.5, 1e-9, "(6 + 4)/80");
  assert.equal(r.checks.find((c) => c.id === "px").ok, true); assert.equal(r.checks.find((c) => c.id === "py").ok, false);
});

const G = { r0: 5, p0: 10, c: 1, phi: 30, E: 2000, nu: 0.3, tc: 0.2, Ec: 30000, nuc: 0.2, scc: 30, Ls: 2 };
test("ground reaction curve, Duncan Fama: elastic, critical and plastic points", () => {
  const m = calcs.grc.m;
  near(m.u(6, G).u * 1000, 13.0, 1e-9, "elastic, pi = 6 MPa: r0(1+ν)(p0−pi)/E = 13.0 mm");
  const c = m.u(0, G);
  near(c.pcr, 4.13397, 1e-4, "pcr = (2·10 − 3.4641)/4");
  near(c.rp, 9.2016, 1e-3, "rp at pi = 0");
  near(c.u * 1000, 77.39, 0.02, "u at pi = 0");
  near(m.u(c.pcr - 1e-9, G).u, m.u(c.pcr + 1e-9, G).u, 1e-9, "continuous at pcr");
});

test("deformation profile and shotcrete ring", () => {
  const m = calcs.grc.m;
  near(m.ldp(5, 5, 1.84031), 0.66934, 2e-4, "u/umax one radius behind the face");
  near(m.ldp(0, 5, 1.84031), 0.25293, 2e-4, "u0* at the face");
  const s = m.ring(5, 0.2, 30000, 0.2, 30);
  near(s.pmax, 1.176, 1e-9, "ps,max = 15·(1 − 4.8²/25)");
  near(s.ks, 257.6, 0.1, "Ks");
  const r = calcs.grc.run({ ...G, Ls: 4 });
  const peq = val(r, "p_eq"), ueq = val(r, "u_eq") / 1000, us0 = val(r, "u_s0") / 1000;
  near(ueq, us0 + peq / s.ks, 1e-6, "equilibrium on both curves");
});
