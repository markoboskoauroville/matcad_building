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

  const CalcEngine = { fmt, calcs: { beam } };
  if (typeof module !== "undefined" && module.exports) module.exports = CalcEngine;
  else root.CalcEngine = CalcEngine;
})(typeof window !== "undefined" ? window : this);
