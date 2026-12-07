/* Calculation engine: pure functions, SI units, no page code.
   Each calculation: { id, params:[{id, sym, unit, def, step, group}], run(p) -> { lines, checks, plot } }
   lines: worksheet rows { sym, expr, subst, value, unit }  (expr and subst are plain text with · ² ³ ⁴)
   Loaded as a classic script in the page (window.CalcEngine) and with require() in the tests. */
(function (root) {
  "use strict";

  // numbers as an engineer writes them: 4 significant digits, no exponent for ordinary sizes
  function fmt(x, sig) {
    if (!isFinite(x)) return "—";
    if (x === 0) return "0";
    sig = sig || 4;
    const a = Math.abs(x);
    if (a >= 1e6 || a < 1e-3) {   // 2.313·10⁸
      const [m, ex] = x.toExponential(sig - 1).split("e"), sup = "⁰¹²³⁴⁵⁶⁷⁸⁹";
      return m.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") + "·10" + String(+ex).replace("-", "⁻").replace(/\d/g, (d) => sup[d]);
    }
    const d = Math.max(0, sig - 1 - Math.floor(Math.log10(a)));
    return x.toFixed(Math.min(d, 6)).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  }
  const row = (sym, expr, subst, value, unit) => ({ sym, expr, subst, value, unit: unit || "" });

  /* ---------- 1. Simply supported beam: uniform load and one point load ----------
     Statics by superposition; elastic curve of a prismatic beam (Euler-Bernoulli).
     Design values with partial factors γG, γQ; deflection with characteristic values. */
  const beam = {
    id: "beam",
    params: [
      { id: "L", sym: "L", unit: "m", def: 6, step: 0.05, group: "geometry" },
      { id: "b", sym: "b", unit: "m", def: 2.5, step: 0.05, group: "geometry" },
      { id: "gk", sym: "g_k", unit: "kN/m²", def: 3.0, step: 0.1, group: "loads" },
      { id: "qk", sym: "q_k", unit: "kN/m²", def: 2.0, step: 0.1, group: "loads" },
      { id: "gs", sym: "g_s", unit: "kN/m", def: 0.5, step: 0.05, group: "loads" },
      { id: "Pk", sym: "P_k", unit: "kN", def: 0, step: 1, group: "loads" },
      { id: "a", sym: "a", unit: "m", def: 3, step: 0.05, group: "loads" },
      { id: "gG", sym: "γ_G", unit: "", def: 1.35, step: 0.05, group: "loads" },
      { id: "gQ", sym: "γ_Q", unit: "", def: 1.5, step: 0.05, group: "loads" },
      { id: "E", sym: "E", unit: "N/mm²", def: 210000, step: 1000, group: "section" },
      { id: "I", sym: "I", unit: "cm⁴", def: 8356, step: 1, group: "section" },
      { id: "W", sym: "W", unit: "cm³", def: 557, step: 1, group: "section" },
      { id: "fy", sym: "f_y", unit: "N/mm²", def: 235, step: 5, group: "section" },
      { id: "lim", sym: "n_lim", unit: "", def: 250, step: 10, group: "section" },
    ],
    // internal forces and deflection at x for given line load w [kN/m] and point load P [kN] at a
    forces(L, w, P, a) {
      const RA = w * L / 2 + P * (L - a) / L, RB = w * L / 2 + P * a / L;
      const V = (x) => RA - w * x - (x > a ? P : 0);
      const M = (x) => RA * x - w * x * x / 2 - (x > a ? P * (x - a) : 0);
      // candidates for the largest moment: where V changes sign, and under the load
      const xs = [a];
      if (w > 0) { const x0 = RA / w, x1 = (RA - P) / w; if (x0 >= 0 && x0 <= a) xs.push(x0); if (x1 >= a && x1 <= L) xs.push(x1); }
      let xm = xs[0]; for (const x of xs) if (M(x) > M(xm)) xm = x;
      return { RA, RB, V, M, xm, Mmax: M(xm) };
    },
    // deflection [mm] at x [m]; w in kN/m (= N/mm), P in kN, E in N/mm², I in mm⁴
    defl(L, w, P, a, E, I, x) {
      const Lm = L * 1000, X = x * 1000, A = a * 1000, B = Lm - A, EI = E * I, Pn = P * 1000;
      let y = w * X * (Lm ** 3 - 2 * Lm * X * X + X ** 3) / (24 * EI);
      if (Pn) y += X <= A ? Pn * B * X * (Lm * Lm - B * B - X * X) / (6 * Lm * EI)
                         : Pn * A * (Lm - X) * (Lm * Lm - A * A - (Lm - X) ** 2) / (6 * Lm * EI);
      return y;
    },
    run(p) {
      const L = +p.L, b = +p.b, a = Math.min(Math.max(+p.a, 0), L), lines = [], checks = [];
      const gl = p.gk * b + +p.gs, ql = p.qk * b;
      lines.push(row("g_line", "g_k·b + g_s", `${fmt(p.gk)}·${fmt(b)} + ${fmt(p.gs)}`, gl, "kN/m"));
      lines.push(row("q_line", "q_k·b", `${fmt(p.qk)}·${fmt(b)}`, ql, "kN/m"));
      const w = p.gG * gl + p.gQ * ql, P = p.gQ * p.Pk;
      lines.push(row("w_Ed", "γ_G·g_line + γ_Q·q_line", `${fmt(p.gG)}·${fmt(gl)} + ${fmt(p.gQ)}·${fmt(ql)}`, w, "kN/m"));
      if (+p.Pk) lines.push(row("P_Ed", "γ_Q·P_k", `${fmt(p.gQ)}·${fmt(p.Pk)}`, P, "kN"));
      const f = beam.forces(L, w, P, a);
      lines.push(row("R_A", P ? "w_Ed·L/2 + P_Ed·(L − a)/L" : "w_Ed·L/2",
        P ? `${fmt(w)}·${fmt(L)}/2 + ${fmt(P)}·(${fmt(L)} − ${fmt(a)})/${fmt(L)}` : `${fmt(w)}·${fmt(L)}/2`, f.RA, "kN"));
      lines.push(row("R_B", P ? "w_Ed·L/2 + P_Ed·a/L" : "w_Ed·L/2",
        P ? `${fmt(w)}·${fmt(L)}/2 + ${fmt(P)}·${fmt(a)}/${fmt(L)}` : `${fmt(w)}·${fmt(L)}/2`, f.RB, "kN"));
      const Vmax = Math.max(Math.abs(f.RA), Math.abs(f.RB));
      lines.push(row("V_Ed,max", "max(|R_A|, |R_B|)", `max(${fmt(f.RA)}, ${fmt(f.RB)})`, Vmax, "kN"));
      if (!P) lines.push(row("M_Ed,max", "w_Ed·L²/8", `${fmt(w)}·${fmt(L)}²/8`, f.Mmax, "kN·m"));
      else {
        lines.push(row("x_M", "V(x_M) = 0  or  x_M = a", "", f.xm, "m"));
        lines.push(row("M_Ed,max", f.xm > a ? "R_A·x_M − w_Ed·x_M²/2 − P_Ed·(x_M − a)" : "R_A·x_M − w_Ed·x_M²/2",
          f.xm > a ? `${fmt(f.RA)}·${fmt(f.xm)} − ${fmt(w)}·${fmt(f.xm)}²/2 − ${fmt(P)}·(${fmt(f.xm)} − ${fmt(a)})`
                   : `${fmt(f.RA)}·${fmt(f.xm)} − ${fmt(w)}·${fmt(f.xm)}²/2`, f.Mmax, "kN·m"));
      }
      const sig = f.Mmax * 1e6 / (p.W * 1e3);
      lines.push(row("σ_Ed", "M_Ed,max / W", `${fmt(f.Mmax)}·10⁶ / (${fmt(p.W)}·10³)`, sig, "N/mm²"));
      checks.push({ id: "stress", ok: sig <= p.fy, value: sig / p.fy, text: `σ_Ed / f_y = ${fmt(sig)} / ${fmt(p.fy)} = ${fmt(sig / p.fy, 3)} ${sig <= p.fy ? "≤" : ">"} 1` });
      // serviceability: characteristic loads
      const wk = gl + ql, I = p.I * 1e4, E = +p.E;
      lines.push(row("w_k", "g_line + q_line", `${fmt(gl)} + ${fmt(ql)}`, wk, "kN/m"));
      const dU = 5 * wk * (L * 1000) ** 4 / (384 * E * I);
      lines.push(row("δ_w", "5·w_k·L⁴ / (384·E·I)", `5·${fmt(wk)}·${fmt(L * 1000)}⁴ / (384·${fmt(E)}·${fmt(I)})`, dU, "mm"));
      let d = dU;
      if (+p.Pk) {
        const ap = Math.min(a, L - a) * 1000, Lm = L * 1000;
        const dP = p.Pk * 1000 * ap * (3 * Lm * Lm - 4 * ap * ap) / (48 * E * I);
        lines.push(row("δ_P", "P_k·a'·(3L² − 4a'²) / (48·E·I),  a' = min(a, L − a)",
          `${fmt(p.Pk * 1000)}·${fmt(ap)}·(3·${fmt(Lm)}² − 4·${fmt(ap)}²) / (48·${fmt(E)}·${fmt(I)})`, dP, "mm"));
        d += dP;
        lines.push(row("δ_mid", "δ_w + δ_P", `${fmt(dU)} + ${fmt(dP)}`, d, "mm"));
      }
      lines.push(row("L/δ", "L / δ", `${fmt(L * 1000)} / ${fmt(d)}`, L * 1000 / d, ""));
      checks.push({ id: "defl", ok: L * 1000 / d >= p.lim, value: (p.lim * d) / (L * 1000), text: `L/δ = ${fmt(L * 1000 / d, 3)} ${L * 1000 / d >= p.lim ? "≥" : "<"} ${fmt(p.lim)}` });
      // the curves for the drawing
      const n = 200, xs = [], V = [], M = [], D = [];
      for (let i = 0; i <= n; i++) {
        const x = L * i / n; xs.push(x); V.push(f.V(x)); M.push(f.M(x)); D.push(beam.defl(L, wk, +p.Pk, a, E, I, x));
      }
      if (P) {   // the jump in shear under the load: two points at x = a, before and after
        const k = xs.findIndex((x) => x > a), da = beam.defl(L, wk, +p.Pk, a, E, I, a);
        if (k > 0) { xs.splice(k, 0, a, a); V.splice(k, 0, f.V(a), f.V(a) - P); M.splice(k, 0, f.M(a), f.M(a)); D.splice(k, 0, da, da); }
      }
      const dmax = Math.max(...D), xd = xs[D.indexOf(dmax)];
      return { lines, checks, plot: { kind: "beam", L, a, w, P, xs, V, M, D, xm: f.xm, Mmax: f.Mmax, RA: f.RA, RB: f.RB, dmax, xd } };
    },
  };

  /* ---------- 2. Elastic design response spectrum, EN 1998-1:2004 §3.2.2.5, eq. (3.13)-(3.16) ----------
     Ground types A-E: S, TB, TC, TD from Table 3.2 (Type 1) and Table 3.3 (Type 2), recommended values. */
  const GROUND = {
    1: { A: [1.0, 0.15, 0.4, 2.0], B: [1.2, 0.15, 0.5, 2.0], C: [1.15, 0.2, 0.6, 2.0], D: [1.35, 0.2, 0.8, 2.0], E: [1.4, 0.15, 0.5, 2.0] },
    2: { A: [1.0, 0.05, 0.25, 1.2], B: [1.35, 0.05, 0.25, 1.2], C: [1.5, 0.1, 0.25, 1.2], D: [1.8, 0.1, 0.3, 1.2], E: [1.6, 0.05, 0.25, 1.2] },
  };
  const G = 9.81;
  function sd(T, ag, S, TB, TC, TD, q, beta) {
    if (T <= TB) return { v: ag * S * (2 / 3 + T / TB * (2.5 / q - 2 / 3)), br: 1 };
    if (T <= TC) return { v: ag * S * 2.5 / q, br: 2 };
    if (T <= TD) { const v = ag * S * 2.5 / q * TC / T; return v >= beta * ag ? { v, br: 3 } : { v: beta * ag, br: 5 }; }
    const v = ag * S * 2.5 / q * TC * TD / (T * T); return v >= beta * ag ? { v, br: 4 } : { v: beta * ag, br: 5 };
  }
  const spectrum = {
    id: "spectrum",
    params: [
      { id: "agg", sym: "a_g/g", unit: "", def: 0.2, step: 0.01, group: "site" },
      { id: "ground", sym: "ground", unit: "", def: "D", type: "select", options: ["A", "B", "C", "D", "E"], group: "site" },
      { id: "stype", sym: "type", unit: "", def: "1", type: "select", options: ["1", "2"], group: "site" },
      { id: "q", sym: "q", unit: "", def: 1.5, step: 0.1, group: "structure" },
      { id: "beta", sym: "β", unit: "", def: 0.2, step: 0.05, group: "structure" },
      { id: "T1", sym: "T_1", unit: "s", def: 0.5, step: 0.01, group: "structure" },
    ],
    sd,
    table: GROUND,
    run(p) {
      const lines = [], checks = [], q = +p.q, beta = +p.beta, T1 = Math.max(0, +p.T1);
      const [S, TB, TC, TD] = GROUND[String(p.stype)][String(p.ground)];
      const ag = p.agg * G;
      lines.push(row("a_g", "(a_g/g)·g", `${fmt(+p.agg)}·${G}`, ag, "m/s²"));
      lines.push(row("S", `EN 1998-1, Table 3.${p.stype === "2" ? 3 : 2}, ${p.ground}`, "", S, ""));
      lines.push(row("T_B", "—", "", TB, "s")); lines.push(row("T_C", "—", "", TC, "s")); lines.push(row("T_D", "—", "", TD, "s"));
      lines.push(row("S_d(0)", "a_g·S·2/3", `${fmt(ag)}·${fmt(S)}·2/3`, ag * S * 2 / 3, "m/s²"));
      const plat = ag * S * 2.5 / q;
      lines.push(row("S_d,max", "a_g·S·2.5/q", `${fmt(ag)}·${fmt(S)}·2.5/${fmt(q)}`, plat, "m/s²"));
      lines.push(row("β·a_g", "β·a_g", `${fmt(beta)}·${fmt(ag)}`, beta * ag, "m/s²"));
      const r1 = sd(T1, ag, S, TB, TC, TD, q, beta);
      const EX = {
        1: ["a_g·S·[2/3 + T_1/T_B·(2.5/q − 2/3)]", `${fmt(ag)}·${fmt(S)}·[2/3 + ${fmt(T1)}/${fmt(TB)}·(2.5/${fmt(q)} − 2/3)]`],
        2: ["a_g·S·2.5/q", `${fmt(ag)}·${fmt(S)}·2.5/${fmt(q)}`],
        3: ["a_g·S·2.5/q·T_C/T_1", `${fmt(ag)}·${fmt(S)}·2.5/${fmt(q)}·${fmt(TC)}/${fmt(T1)}`],
        4: ["a_g·S·2.5/q·T_C·T_D/T_1²", `${fmt(ag)}·${fmt(S)}·2.5/${fmt(q)}·${fmt(TC)}·${fmt(TD)}/${fmt(T1)}²`],
        5: ["β·a_g", `${fmt(beta)}·${fmt(ag)}`],
      }[r1.br];
      lines.push(row("S_d(T_1)", EX[0], EX[1], r1.v, "m/s²"));
      lines.push(row("S_d(T_1)/g", "S_d(T_1)/g", `${fmt(r1.v)}/${G}`, r1.v / G, ""));
      checks.push({ id: "branch", ok: true, info: true, text: `T_1 = ${fmt(T1)} s → ${["", "0 ≤ T ≤ T_B", "T_B ≤ T ≤ T_C", "T_C ≤ T ≤ T_D", "T_D ≤ T ≤ 4 s", "β·a_g"][r1.br]}` });
      const xs = [], ys = [];
      for (let i = 0; i <= 400; i++) { const T = 4 * i / 400; xs.push(T); ys.push(sd(T, ag, S, TB, TC, TD, q, beta).v); }
      return { lines, checks, plot: { kind: "charts", charts: [{ title: "Sd", x: "T", xunit: "s", yunit: "m/s²", h: 300,
        series: [{ xs, ys, cls: "cx-sv", key: "Sd" }], marks: [{ x: T1, y: r1.v, label: `S_d(T_1) = ${fmt(r1.v)}` }],
        vlines: [{ x: TB, label: "T_B" }, { x: TC, label: "T_C" }, { x: TD, label: "T_D" }] }] } };
    },
  };

  /* ---------- 3. Rock mass classification: RMR89 (Bieniawski 1989) and Q (Barton, Lien, Lunde 1974) ----------
     Ratings from the 1989 tables (class boundaries; the 1989 charts give continuous ratings). RMR ≈ 9·ln Q + 44. */
  const band = (v, steps) => { for (const [lo, r] of steps) if (v >= lo) return r; return steps[steps.length - 1][1]; };
  const RMR = {
    ucs: (v) => band(v, [[250, 15], [100, 12], [50, 7], [25, 4], [5, 2], [1, 1], [-Infinity, 0]]),
    rqd: (v) => band(v, [[90, 20], [75, 17], [50, 13], [25, 8], [-Infinity, 3]]),
    sp: (v) => band(v, [[2, 20], [0.6, 15], [0.2, 10], [0.06, 8], [-Infinity, 5]]),
    cls: (r) => (r > 80 ? "I" : r > 60 ? "II" : r > 40 ? "III" : r > 20 ? "IV" : "V"),
    qcls: (q) => band(q, [[400, "Q9"], [100, "Q8"], [40, "Q7"], [10, "Q6"], [4, "Q5"], [1, "Q4"], [0.1, "Q3"], [0.01, "Q2"], [-Infinity, "Q1"]]),
  };
  const rmr = {
    id: "rmr",
    params: [
      { id: "ucs", sym: "σ_ci", unit: "MPa", def: 60, step: 1, group: "rmr" },
      { id: "rqd", sym: "RQD", unit: "%", def: 60, step: 1, group: "rmr" },
      { id: "sp", sym: "s_j", unit: "m", def: 0.3, step: 0.01, group: "rmr" },
      { id: "cond", sym: "R_4", unit: "", def: "20", type: "select", options: ["30", "25", "20", "10", "0"], group: "rmr" },
      { id: "water", sym: "R_5", unit: "", def: "7", type: "select", options: ["15", "10", "7", "4", "0"], group: "rmr" },
      { id: "orient", sym: "R_6", unit: "", def: "-5", type: "select", options: ["0", "-2", "-5", "-10", "-12"], group: "rmr" },
      { id: "Jn", sym: "J_n", unit: "", def: 9, step: 0.5, group: "q" },
      { id: "Jr", sym: "J_r", unit: "", def: 1.5, step: 0.5, group: "q" },
      { id: "Ja", sym: "J_a", unit: "", def: 2, step: 0.5, group: "q" },
      { id: "Jw", sym: "J_w", unit: "", def: 1, step: 0.05, group: "q" },
      { id: "SRF", sym: "SRF", unit: "", def: 2.5, step: 0.5, group: "q" },
    ],
    rate: RMR,
    run(p) {
      const lines = [], checks = [];
      const r1 = RMR.ucs(+p.ucs), r2 = RMR.rqd(+p.rqd), r3 = RMR.sp(+p.sp), r4 = +p.cond, r5 = +p.water, r6 = +p.orient;
      lines.push(row("R_1", "B89 A.1: σ_ci", `σ_ci = ${fmt(+p.ucs)} MPa`, r1, ""));
      lines.push(row("R_2", "B89 A.1: RQD", `RQD = ${fmt(+p.rqd)} %`, r2, ""));
      lines.push(row("R_3", "B89 A.1: s_j", `s_j = ${fmt(+p.sp)} m`, r3, ""));
      lines.push(row("R_4", "B89 A.1, A.4", "", r4, ""));
      lines.push(row("R_5", "B89 A.1", "", r5, ""));
      const basic = r1 + r2 + r3 + r4 + r5, total = basic + r6;
      lines.push(row("RMR_b", "R_1 + R_2 + R_3 + R_4 + R_5", `${r1} + ${r2} + ${r3} + ${r4} + ${r5}`, basic, ""));
      lines.push(row("RMR", "RMR_b + R_6", `${basic} + (${r6})`, total, ""));
      lines.push(row("K_RMR", "I > 80 > II > 60 > III > 40 > IV > 20 > V", `RMR = ${total}`, RMR.cls(total), ""));
      const rq = Math.max(10, +p.rqd), Q = (rq / p.Jn) * (p.Jr / p.Ja) * (p.Jw / p.SRF);
      lines.push(row("Q", "(RQD/J_n)·(J_r/J_a)·(J_w/SRF)", `(${fmt(rq)}/${fmt(+p.Jn)})·(${fmt(+p.Jr)}/${fmt(+p.Ja)})·(${fmt(+p.Jw)}/${fmt(+p.SRF)})`, Q, ""));
      const rc = 9 * Math.log(Q) + 44;
      lines.push(row("RMR_Q", "9·ln Q + 44", `9·ln ${fmt(Q)} + 44`, rc, ""));
      checks.push({ id: "rmrclass", ok: true, info: true, cls: RMR.cls(total), text: `RMR = ${total} → ${RMR.cls(total)}` });
      checks.push({ id: "qclass", ok: true, info: true, cls: RMR.qcls(Q), text: `Q = ${fmt(Q, 3)}` });
      checks.push({ id: "agree", ok: Math.abs(rc - total) <= 10, text: `|RMR_Q − RMR| = ${fmt(Math.abs(rc - total), 3)} ${Math.abs(rc - total) <= 10 ? "≤" : ">"} 10` });
      return { lines, checks, plot: { kind: "charts", charts: [
        { type: "bars", title: "ratings", h: 230, items: [["R_1", r1, 15], ["R_2", r2, 20], ["R_3", r3, 20], ["R_4", r4, 30], ["R_5", r5, 15], ["R_6", r6, 0, -12]] },
        { type: "scale", title: "rmrscale", h: 135, bands: [[0, 20, "V"], [20, 40, "IV"], [40, 60, "III"], [60, 80, "II"], [80, 100, "I"]], marks: [{ v: total, label: `RMR = ${total}` }, { v: Math.max(0, Math.min(100, rc)), label: `9·ln Q + 44 = ${fmt(rc, 3)}`, low: true }] },
      ] } };
    },
  };

  /* ---------- 4. Wall area as a share of the floor area, per direction ----------
     An indicator for masonry buildings under earthquake (compare EN 1998-1 §9.7, simple masonry buildings). */
  const walls = {
    id: "walls",
    params: [
      { id: "Lx", sym: "L_x", unit: "m", def: 20, step: 0.05, group: "plan" },
      { id: "Ly", sym: "L_y", unit: "m", def: 12, step: 0.05, group: "plan" },
      { id: "lx", sym: "l_w,x", unit: "m", def: 52, step: 0.1, group: "wallsx" },
      { id: "tx", sym: "t_x", unit: "m", def: 0.5, step: 0.01, group: "wallsx" },
      { id: "ox", sym: "o_x", unit: "%", def: 25, step: 1, group: "wallsx" },
      { id: "ly", sym: "l_w,y", unit: "m", def: 36, step: 0.1, group: "wallsy" },
      { id: "ty", sym: "t_y", unit: "m", def: 0.5, step: 0.01, group: "wallsy" },
      { id: "oy", sym: "o_y", unit: "%", def: 25, step: 1, group: "wallsy" },
      { id: "pmin", sym: "p_min", unit: "%", def: 3.5, step: 0.1, group: "wallsy" },
    ],
    run(p) {
      const lines = [], checks = [], A = p.Lx * p.Ly;
      lines.push(row("A_floor", "L_x·L_y", `${fmt(+p.Lx)}·${fmt(+p.Ly)}`, A, "m²"));
      const gx = p.lx * p.tx, nx = gx * (1 - p.ox / 100), gy = p.ly * p.ty, ny = gy * (1 - p.oy / 100);
      lines.push(row("A_x,gross", "l_w,x·t_x", `${fmt(+p.lx)}·${fmt(+p.tx)}`, gx, "m²"));
      lines.push(row("A_x,net", "A_x,gross·(1 − o_x)", `${fmt(gx)}·(1 − ${fmt(p.ox / 100)})`, nx, "m²"));
      lines.push(row("A_y,gross", "l_w,y·t_y", `${fmt(+p.ly)}·${fmt(+p.ty)}`, gy, "m²"));
      lines.push(row("A_y,net", "A_y,gross·(1 − o_y)", `${fmt(gy)}·(1 − ${fmt(p.oy / 100)})`, ny, "m²"));
      const px = 100 * nx / A, py = 100 * ny / A, pg = 100 * (gx + gy) / A, pn = 100 * (nx + ny) / A;
      lines.push(row("p_x", "100·A_x,net / A_floor", `100·${fmt(nx)}/${fmt(A)}`, px, "%"));
      lines.push(row("p_y", "100·A_y,net / A_floor", `100·${fmt(ny)}/${fmt(A)}`, py, "%"));
      lines.push(row("p_gross", "100·(A_x,gross + A_y,gross) / A_floor", `100·(${fmt(gx)} + ${fmt(gy)})/${fmt(A)}`, pg, "%"));
      lines.push(row("p_net", "100·(A_x,net + A_y,net) / A_floor", `100·(${fmt(nx)} + ${fmt(ny)})/${fmt(A)}`, pn, "%"));
      checks.push({ id: "px", ok: px >= p.pmin, text: `p_x = ${fmt(px, 3)} % ${px >= p.pmin ? "≥" : "<"} ${fmt(+p.pmin)} %` });
      checks.push({ id: "py", ok: py >= p.pmin, text: `p_y = ${fmt(py, 3)} % ${py >= p.pmin ? "≥" : "<"} ${fmt(+p.pmin)} %` });
      return { lines, checks, plot: { kind: "charts", charts: [
        { type: "plan", title: "plan", h: 260, Lx: +p.Lx, Ly: +p.Ly, tx: +p.tx, ty: +p.ty },
        { type: "bars", title: "shares", h: 150, unit: "%", ref: { v: +p.pmin, label: `p_min = ${fmt(+p.pmin)} %` },
          items: [["p_x", px, Math.max(px, py, p.pmin) * 1.25], ["p_y", py, Math.max(px, py, p.pmin) * 1.25]] },
      ] } };
    },
  };

  /* ---------- 5. Ground reaction curve, support curve, deformation along the axis (convergence-confinement) ----------
     Circular opening, hydrostatic stress, Mohr-Coulomb rock: Duncan Fama (1993) as given by Hoek, Practical Rock
     Engineering (2007); longitudinal profile: Vlachopoulos & Diederichs (2009); closed shotcrete ring: Hoek (2007),
     after Carranza-Torres & Fairhurst (2000). */
  const grcm = {
    consts(c, phi) { const s = Math.sin(phi * Math.PI / 180), co = Math.cos(phi * Math.PI / 180); return { k: (1 + s) / (1 - s), scm: 2 * c * co / (1 - s) }; },
    // radial displacement [m] at internal pressure pi [MPa]; plastic radius [m]
    u(pi, p) {
      const { k, scm } = grcm.consts(p.c, p.phi), pcr = (2 * p.p0 - scm) / (1 + k);
      if (pi >= pcr) return { u: p.r0 * (1 + p.nu) * (p.p0 - pi) / p.E, rp: p.r0, pcr };
      const rp = p.r0 * Math.pow(2 * (p.p0 * (k - 1) + scm) / ((1 + k) * ((k - 1) * pi + scm)), 1 / (k - 1));
      const u = p.r0 * (1 + p.nu) / p.E * (2 * (1 - p.nu) * (p.p0 - pcr) * (rp / p.r0) ** 2 - (1 - 2 * p.nu) * (p.p0 - pi));
      return { u, rp, pcr };
    },
    ldp(X, r0, R) {   // u/u_max at distance X from the face (X > 0 behind the face, X < 0 ahead)
      const u0 = Math.exp(-0.15 * R) / 3, x = X / r0;
      return x <= 0 ? u0 * Math.exp(x) : 1 - (1 - u0) * Math.exp(-3 * x / (2 * R));
    },
    ring(r0, tc, Ec, nuc, scc) {
      const ri = r0 - tc;
      return { pmax: scc / 2 * (1 - ri * ri / (r0 * r0)), ks: Ec / (1 + nuc) * (r0 * r0 - ri * ri) / ((1 - 2 * nuc) * r0 * r0 + ri * ri) / r0 };
    },
  };
  const grc = {
    id: "grc",
    params: [
      { id: "r0", sym: "r_0", unit: "m", def: 5, step: 0.1, group: "opening" },
      { id: "p0", sym: "p_0", unit: "MPa", def: 10, step: 0.1, group: "opening" },
      { id: "c", sym: "c", unit: "MPa", def: 1, step: 0.05, group: "rock" },
      { id: "phi", sym: "φ", unit: "°", def: 30, step: 1, group: "rock" },
      { id: "E", sym: "E_rm", unit: "MPa", def: 2000, step: 50, group: "rock" },
      { id: "nu", sym: "ν", unit: "", def: 0.3, step: 0.01, group: "rock" },
      { id: "tc", sym: "t_c", unit: "m", def: 0.2, step: 0.01, group: "support" },
      { id: "Ec", sym: "E_c", unit: "MPa", def: 30000, step: 500, group: "support" },
      { id: "nuc", sym: "ν_c", unit: "", def: 0.2, step: 0.01, group: "support" },
      { id: "scc", sym: "σ_cc", unit: "MPa", def: 30, step: 1, group: "support" },
      { id: "Ls", sym: "L_s", unit: "m", def: 2, step: 0.1, group: "support" },
    ],
    m: grcm,
    run(p) {
      p = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, +v]));
      const lines = [], checks = [], { k, scm } = grcm.consts(p.c, p.phi);
      lines.push(row("k", "(1 + sin φ)/(1 − sin φ)", `(1 + sin ${fmt(p.phi)}°)/(1 − sin ${fmt(p.phi)}°)`, k, ""));
      lines.push(row("σ_cm", "2·c·cos φ/(1 − sin φ)", `2·${fmt(p.c)}·cos ${fmt(p.phi)}°/(1 − sin ${fmt(p.phi)}°)`, scm, "MPa"));
      const pcr = (2 * p.p0 - scm) / (1 + k);
      lines.push(row("p_cr", "(2·p_0 − σ_cm)/(1 + k)", `(2·${fmt(p.p0)} − ${fmt(scm)})/(1 + ${fmt(k)})`, pcr, "MPa"));
      const g0 = grcm.u(0, p);
      if (pcr > 0) {
        lines.push(row("r_p", "r_0·[2·(p_0·(k − 1) + σ_cm) / ((1 + k)·σ_cm)]^(1/(k − 1))", `${fmt(p.r0)}·[2·(${fmt(p.p0)}·${fmt(k - 1)} + ${fmt(scm)}) / (${fmt(1 + k)}·${fmt(scm)})]^(1/${fmt(k - 1)})`, g0.rp, "m"));
        lines.push(row("u_max", "r_0·(1 + ν)/E·[2·(1 − ν)·(p_0 − p_cr)·(r_p/r_0)² − (1 − 2ν)·p_0]",
          `${fmt(p.r0)}·${fmt(1 + p.nu)}/${fmt(p.E)}·[2·${fmt(1 - p.nu)}·(${fmt(p.p0)} − ${fmt(pcr)})·(${fmt(g0.rp / p.r0)})² − ${fmt(1 - 2 * p.nu)}·${fmt(p.p0)}]`, g0.u * 1000, "mm"));
      } else lines.push(row("u_max", "r_0·(1 + ν)·p_0/E", `${fmt(p.r0)}·${fmt(1 + p.nu)}·${fmt(p.p0)}/${fmt(p.E)}`, g0.u * 1000, "mm"));
      const R = g0.rp / p.r0, u0 = Math.exp(-0.15 * R) / 3;
      lines.push(row("u_0*", "exp(−0.15·r_p/r_0)/3", `exp(−0.15·${fmt(R)})/3`, u0, ""));
      const fi = grcm.ldp(p.Ls, p.r0, R), uin = fi * g0.u;
      lines.push(row("u_s0", "u_max·[1 − (1 − u_0*)·exp(−3·L_s/(2·r_p))]", `${fmt(g0.u * 1000)}·[1 − ${fmt(1 - u0)}·exp(−3·${fmt(p.Ls)}/(2·${fmt(g0.rp)}))]`, uin * 1000, "mm"));
      const s = grcm.ring(p.r0, p.tc, p.Ec, p.nuc, p.scc);
      lines.push(row("p_s,max", "σ_cc/2·[1 − (r_0 − t_c)²/r_0²]", `${fmt(p.scc)}/2·[1 − (${fmt(p.r0 - p.tc)})²/${fmt(p.r0)}²]`, s.pmax, "MPa"));
      lines.push(row("K_s", "E_c/(1 + ν_c)·(r_0² − (r_0 − t_c)²)/((1 − 2ν_c)·r_0² + (r_0 − t_c)²)/r_0",
        `${fmt(p.Ec)}/${fmt(1 + p.nuc)}·(${fmt(p.r0)}² − ${fmt(p.r0 - p.tc)}²)/(${fmt(1 - 2 * p.nuc)}·${fmt(p.r0)}² + ${fmt(p.r0 - p.tc)}²)/${fmt(p.r0)}`, s.ks, "MPa/m"));
      // equilibrium: u_rock(p) = u_s0 + p/K_s, by bisection
      const f = (x) => grcm.u(x, p).u - (uin + x / s.ks);
      let lo = 0, hi = Math.min(p.p0, s.pmax), peq = null;
      if (f(0) <= 0) peq = 0; else if (f(hi) > 0) peq = null;
      else { for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; } peq = (lo + hi) / 2; }
      if (peq !== null) {
        const ueq = grcm.u(peq, p).u;
        lines.push(row("p_eq", "u(p_eq) = u_s0 + p_eq/K_s", "", peq, "MPa"));
        lines.push(row("u_eq", "u(p_eq)", "", ueq * 1000, "mm"));
        lines.push(row("FS", "p_s,max / p_eq", `${fmt(s.pmax)} / ${fmt(peq)}`, peq > 0 ? s.pmax / peq : Infinity, ""));
        checks.push({ id: "fs", ok: peq === 0 || s.pmax / peq >= 1.5, text: `FS = ${peq > 0 ? fmt(s.pmax / peq, 3) : "∞"} ${peq === 0 || s.pmax / peq >= 1.5 ? "≥" : "<"} 1.5` });
      } else checks.push({ id: "fs", ok: false, text: "u(p_s,max) > u_s0 + p_s,max/K_s" });
      checks.push({ id: "strain", ok: g0.u / p.r0 <= 0.01, text: `u_max/r_0 = ${fmt(100 * g0.u / p.r0, 3)} % ${g0.u / p.r0 <= 0.01 ? "≤" : ">"} 1 %` });
      // curves
      const ps = [], us = [];
      for (let i = 0; i <= 200; i++) { const x = p.p0 * i / 200; ps.push(x); us.push(grcm.u(x, p).u * 1000); }
      const su = [], sp = [];
      for (let i = 0; i <= 50; i++) { const x = s.pmax * i / 50; sp.push(x); su.push((uin + x / s.ks) * 1000); }
      const lx = [], ly = [];
      for (let i = 0; i <= 200; i++) { const X = -2 * p.r0 + 12 * p.r0 * i / 200; lx.push(X); ly.push(grcm.ldp(X, p.r0, R) * g0.u * 1000); }
      return { lines, checks, plot: { kind: "charts", charts: [
        { title: "grc", x: "u", xunit: "mm", yunit: "MPa", h: 300,
          series: [{ xs: us, ys: ps, cls: "cx-sv", key: "rock" }, { xs: su, ys: sp, cls: "cx-sm", key: "support" }],
          marks: peq !== null ? [{ x: grcm.u(peq, p).u * 1000, y: peq, label: `p_eq = ${fmt(peq)} MPa` }] : [] },
        { title: "ldp", x: "X", xunit: "m", yunit: "mm", h: 220, series: [{ xs: lx, ys: ly, cls: "cx-sd", key: "ldp" }],
          marks: [{ x: p.Ls, y: uin * 1000, label: `u_s0 = ${fmt(uin * 1000)} mm` }], vlines: [{ x: 0, label: "0" }] },
      ] } };
    },
  };

  const CalcEngine = { fmt, calcs: { beam, spectrum, rmr, walls, grc } };
  if (typeof module !== "undefined" && module.exports) module.exports = CalcEngine;
  else root.CalcEngine = CalcEngine;
})(typeof window !== "undefined" ? window : this);
