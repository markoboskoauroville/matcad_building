/* Calculation page: inputs step by step, a live drawing, the worksheet line by line, print.
   Reads its texts and example inputs from <script type="application/json" id="calcdata"> on the page. */
(function () {
  "use strict";
  const E = window.CalcEngine, fmt = E.fmt;
  const D = JSON.parse(document.getElementById("calcdata").textContent);
  const T = D.labels, calc = E.calcs[D.calc], root = document.getElementById("calc");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sub = (s) => esc(s).replace(/([A-Za-zσδγ'])_([A-Za-z,]+)/g, "$1<sub>$2</sub>");
  const groups = [...new Set(calc.params.map((p) => p.group))];
  const val = Object.fromEntries(calc.params.map((p) => [p.id, p.def]));
  const ex0 = (D.examples || [])[0];
  if (ex0) Object.assign(val, ex0.values);
  let step = 0, res = null;

  root.innerHTML = `
    <div class="cx-ex">${(D.examples || []).map((x, i) => `<button type="button" class="chip" data-ex="${i}" ${i === 0 ? 'aria-pressed="true"' : ""}>${esc(x.name)}</button>`).join("")}</div>
    <div class="cx-grid">
      <form class="cx-in" autocomplete="off" onsubmit="return false">
        <ol class="cx-steps">${groups.map((g, i) => `<li><button type="button" data-step="${i}">${i + 1}. ${esc(T.groups[g] || g)}</button></li>`).join("")}</ol>
        ${groups.map((g, i) => `<fieldset data-g="${i}"><legend>${i + 1}. ${esc(T.groups[g] || g)}</legend>${calc.params.filter((p) => p.group === g).map((p) => `
          <label class="cx-f"><span class="cx-l">${esc((T.params[p.id] || {}).label || p.id)} <i>${sub(p.sym)}</i></span>
          <span class="cx-v"><input type="number" inputmode="decimal" step="${p.step}" data-p="${p.id}" value="${val[p.id]}"><span class="cx-u">${esc(p.unit)}</span></span>
          ${(T.params[p.id] || {}).hint ? `<small>${esc(T.params[p.id].hint)}</small>` : ""}</label>`).join("")}</fieldset>`).join("")}
        <div class="cx-nav"><button type="button" class="btn ghost" data-go="-1">${esc(T.ui.back)}</button><button type="button" class="btn" data-go="1">${esc(T.ui.next)}</button></div>
      </form>
      <figure class="cx-fig"><div class="cx-svg"></div><div class="cx-tip" hidden></div><figcaption class="mono">${esc(T.ui.figure)}</figcaption></figure>
    </div>
    <div class="cx-checks" aria-live="polite"></div>
    <h3>${esc(T.ui.sheet)}</h3>
    <table class="cx-inputs print-only"><tbody></tbody></table>
    <table class="cx-sheet"><tbody></tbody></table>
    <p class="cx-act"><button type="button" class="btn" id="cx-print">${esc(T.ui.print)}</button></p>`;

  const $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)];
  function show(i) {
    step = Math.max(0, Math.min(groups.length - 1, i));
    $$("fieldset[data-g]").forEach((f) => f.classList.toggle("on", +f.dataset.g === step));
    $$("[data-step]").forEach((b) => b.setAttribute("aria-current", +b.dataset.step === step ? "step" : "false"));
    $('[data-go="-1"]').disabled = step === 0; $('[data-go="1"]').disabled = step === groups.length - 1;
  }
  root.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.step) show(+b.dataset.step);
    if (b.dataset.go) show(step + +b.dataset.go);
    if (b.dataset.ex) {
      Object.assign(val, D.examples[+b.dataset.ex].values);
      $$("[data-ex]").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
      $$("input[data-p]").forEach((x) => (x.value = val[x.dataset.p])); update();
    }
    if (b.id === "cx-print") window.print();
  });
  root.addEventListener("input", (ev) => {
    const x = ev.target; if (!x.dataset.p) return;
    const v = parseFloat(String(x.value).replace(",", ".")); if (isFinite(v)) { val[x.dataset.p] = v; update(); }
  });

  // ---------- drawing ----------
  const W = 720, X0 = 64, X1 = 690;
  function panel(y, h, xs, ys, cls, title, down, mark) {
    const L = xs[xs.length - 1] || 1, m = Math.max(1e-12, ...ys.map(Math.abs)), mid = y + 22 + (h - 22) / 2;
    const sx = (x) => X0 + (X1 - X0) * x / L, sy = (v) => mid + (down ? 1 : -1) * v / m * ((h - 22) / 2 - 14);
    const pts = xs.map((x, i) => `${sx(x).toFixed(1)},${sy(ys[i]).toFixed(1)}`).join(" ");
    let s = `<text class="cx-t" x="8" y="${y + 12}">${esc(title)}</text>`;
    s += `<line class="cx-ax" x1="${X0}" x2="${X1}" y1="${mid}" y2="${mid}"/>`;
    s += `<polygon class="${cls} fill" points="${sx(0)},${mid} ${pts} ${sx(L)},${mid}"/><polyline class="${cls}" points="${pts}"/>`;
    for (const [i, anchor] of mark) {
      const v = ys[i], tx = Math.min(Math.max(sx(xs[i]), X0 + 30), X1 - 30), ty = sy(v) + (((down ? 1 : -1) * v) >= 0 ? 14 : -6);
      s += `<text class="cx-val" x="${tx}" y="${ty}" text-anchor="${anchor}">${fmt(v, 4)}</text>`;
    }
    return s;
  }
  function draw(p) {
    const L = p.L, sx = (x) => X0 + (X1 - X0) * x / L, by = 58;
    let s = `<svg viewBox="0 0 ${W} 520" role="img" aria-label="${esc(T.ui.figure)}" xmlns="http://www.w3.org/2000/svg">`;
    // the beam, its supports and loads
    s += `<text class="cx-t" x="8" y="12">${esc(T.plots.scheme)}</text>`;
    if (p.w > 0) {
      s += `<line class="cx-load" x1="${X0}" x2="${X1}" y1="26" y2="26"/>`;
      for (let i = 0; i <= 16; i++) { const x = X0 + (X1 - X0) * i / 16; s += `<line class="cx-load" x1="${x}" x2="${x}" y1="26" y2="${by - 4}" marker-end="url(#ah)"/>`; }
      s += `<text class="cx-val" x="${X1}" y="20" text-anchor="end">w<tspan baseline-shift="sub" font-size="9">Ed</tspan> = ${fmt(p.w)} kN/m</text>`;
    }
    if (p.P) {
      const x = sx(p.a);
      s += `<line class="cx-pt" x1="${x}" x2="${x}" y1="4" y2="${by - 4}" marker-end="url(#ahp)"/><text class="cx-val" x="${x < (X0 + X1) / 2 ? x + 6 : x - 6}" y="12" text-anchor="${x < (X0 + X1) / 2 ? "start" : "end"}">P<tspan baseline-shift="sub" font-size="9">Ed</tspan> = ${fmt(p.P)} kN</text>`;
    }
    s += `<line class="cx-beam" x1="${X0}" x2="${X1}" y1="${by}" y2="${by}"/>`;
    s += `<path class="cx-sup" d="M${X0},${by} l-9,15 h18 z"/><path class="cx-sup" d="M${X1},${by} l-9,15 h18 z"/><line class="cx-ax" x1="${X1 - 12}" x2="${X1 + 12}" y1="${by + 19}" y2="${by + 19}"/>`;
    s += `<text class="cx-val" x="${X0}" y="${by + 30}" text-anchor="middle">A</text><text class="cx-val" x="${X1}" y="${by + 30}" text-anchor="middle">B</text>`;
    s += `<text class="cx-val" x="${(X0 + X1) / 2}" y="${by + 30}" text-anchor="middle">L = ${fmt(L)} m</text>`;
    const n = p.xs.length - 1, iM = p.xs.findIndex((x, i) => p.M[i] === Math.max(...p.M)), iD = p.D.indexOf(p.dmax);
    s += panel(100, 140, p.xs, p.V, "cx-sv", T.plots.V, false, [[0, "start"], [n, "end"]]);
    s += panel(250, 140, p.xs, p.M, "cx-sm", T.plots.M, true, [[iM, "middle"]]);
    s += panel(400, 110, p.xs, p.D, "cx-sd", T.plots.D, true, [[iD, "middle"]]);
    s += `<line class="cx-cross" x1="0" x2="0" y1="0" y2="512" visibility="hidden"/><rect class="cx-hit" x="${X0}" y="0" width="${X1 - X0}" height="520"/>`;
    s += `<defs><marker id="ah" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L8,4 L0,7 z" class="cx-head"/></marker>
          <marker id="ahp" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" class="cx-headp"/></marker></defs></svg>`;
    $(".cx-svg").innerHTML = s;
    const svg = $(".cx-svg svg"), cross = svg.querySelector(".cx-cross"), tip = $(".cx-tip");
    svg.querySelector(".cx-hit").addEventListener("pointermove", (ev) => {
      const r = svg.getBoundingClientRect(), u = (ev.clientX - r.left) / r.width * W, x = Math.max(0, Math.min(L, (u - X0) / (X1 - X0) * L));
      let i = 0; for (let k = 0; k < p.xs.length; k++) if (Math.abs(p.xs[k] - x) < Math.abs(p.xs[i] - x)) i = k;
      cross.setAttribute("x1", sx(p.xs[i])); cross.setAttribute("x2", sx(p.xs[i])); cross.setAttribute("visibility", "visible");
      tip.hidden = false;
      tip.innerHTML = `x = ${fmt(p.xs[i])} m<br>V = ${fmt(p.V[i])} kN<br>M = ${fmt(p.M[i])} kN·m<br>δ = ${fmt(p.D[i])} mm`;
      tip.style.left = Math.min(r.width - 150, (ev.clientX - r.left) + 12) + "px"; tip.style.top = (ev.clientY - r.top + 12) + "px";
    });
    svg.querySelector(".cx-hit").addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); tip.hidden = true; });
  }

  function update() {
    try { res = calc.run(val); } catch (e) { return; }
    draw(res.plot);
    $(".cx-sheet tbody").innerHTML = res.lines.map((l) => `<tr><th>${sub(l.sym)}</th><td class="cx-e">:= ${sub(l.expr)}</td>
      <td class="cx-s">${l.subst ? "= " + esc(l.subst) : ""}</td><td class="cx-r">= <b>${fmt(l.value)}</b> ${esc(l.unit)}</td></tr>`).join("");
    $(".cx-inputs tbody").innerHTML = calc.params.map((p) => `<tr><th>${sub(p.sym)}</th><td>${esc((T.params[p.id] || {}).label || p.id)}</td><td>${fmt(+val[p.id])} ${esc(p.unit)}</td></tr>`).join("");
    $(".cx-checks").innerHTML = res.checks.map((c) => `<p class="cx-chk ${c.ok ? "ok" : "no"}"><span class="cx-ic" aria-hidden="true">${c.ok ? "✓" : "✗"}</span>
      ${esc((T.checks || {})[c.id] || c.id)}: <span class="mono">${sub(c.text)}</span> · <b>${esc(c.ok ? T.ui.ok : T.ui.notok)}</b></p>`).join("");
  }
  show(0); update();
})();
