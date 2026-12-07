/* Calculation page: inputs step by step, a live drawing, the worksheet line by line, print.
   Reads its texts and example inputs from <script type="application/json" id="calcdata"> on the page:
   { ui, calcs: { <id>: { labels: {groups, params, plots, checks}, examples: [{name, values}] } } }
   CalcView(root, D, {page}) mounts one calculator into root; the page makes one, the guide's slot can make another (one module). */
(function () {
  "use strict";
  const E = window.CalcEngine, fmt = E.fmt;
  function CalcView(root, D, o = {}) {
  const U = D.ui, page = !!o.page;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sub = (s) => esc(s).replace(/([A-Za-zσδγφν'*)])_([A-Za-z0-9,*]+)/g, "$1<sub>$2</sub>");
  const tsub = (s) => esc(s).replace(/([A-Za-zσδγφν'*)])_([A-Za-z0-9,*]+)/g, '$1<tspan baseline-shift="sub" font-size="75%">$2</tspan>');
  const shown = (v) => (typeof v === "string" ? esc(v) : fmt(v));
  const $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)];
  let calc, T, groups, val, step = 0;

  function mount(id) {
    if (!E.calcs[id] || !D.calcs[id]) id = Object.keys(D.calcs)[0];
    calc = E.calcs[id]; T = D.calcs[id].labels; const ex = D.calcs[id].examples || [];
    groups = [...new Set(calc.params.map((p) => p.group))];
    val = Object.fromEntries(calc.params.map((p) => [p.id, p.def]));
    if (ex[0]) Object.assign(val, ex[0].values);
    if (page) {
      document.querySelectorAll("[data-calc]").forEach((b) => b.setAttribute("aria-current", b.dataset.calc === id ? "true" : "false"));
      document.querySelectorAll(".cx-about[data-for]").forEach((d) => (d.hidden = d.dataset.for !== id));
    }
    const P = (p) => T.params[p.id] || {};
    const input = (p) => p.type === "select"
      ? `<select data-p="${p.id}">${p.options.map((o) => `<option value="${esc(o)}" ${String(val[p.id]) === String(o) ? "selected" : ""}>${esc((P(p).options || {})[o] || o)}</option>`).join("")}</select>`
      : `<input type="number" inputmode="decimal" step="${p.step}" data-p="${p.id}" value="${val[p.id]}">`;
    root.onsubmit = (e) => e.preventDefault();   // Enter in a field never reloads the page (an inline handler is refused by the site's CSP)
    root.innerHTML = `
      <div class="cx-ex">${ex.map((x, i) => `<button type="button" class="chip" data-ex="${i}" ${i === 0 ? 'aria-pressed="true"' : ""}>${esc(x.name)}</button>`).join("")}</div>
      <div class="cx-grid">
        <form class="cx-in" autocomplete="off">
          <ol class="cx-steps">${groups.map((g, i) => `<li><button type="button" data-step="${i}">${i + 1}. ${esc(T.groups[g] || g)}</button></li>`).join("")}</ol>
          ${groups.map((g, i) => `<fieldset data-g="${i}"><legend>${i + 1}. ${esc(T.groups[g] || g)}</legend>${calc.params.filter((p) => p.group === g).map((p) => `
            <label class="cx-f"><span class="cx-l">${esc(P(p).label || p.id)} <i>${sub(p.sym)}</i></span>
            <span class="cx-v">${input(p)}<span class="cx-u">${esc(p.unit)}</span></span>
            ${P(p).hint ? `<small>${esc(P(p).hint)}</small>` : ""}</label>`).join("")}</fieldset>`).join("")}
          <div class="cx-nav"><button type="button" class="btn ghost" data-go="-1">${esc(U.back)}</button><button type="button" class="btn" data-go="1">${esc(U.next)}</button></div>
        </form>
        <figure class="cx-fig"><div class="cx-svg"></div><div class="cx-tip" hidden></div><figcaption class="mono">${esc(U.figure)}</figcaption></figure>
      </div>
      <div class="cx-checks" aria-live="polite"></div>
      <h3>${esc(U.sheet)}</h3>
      <table class="cx-inputs print-only"><tbody></tbody></table>
      <table class="cx-sheet"><tbody></tbody></table>
      <p class="cx-act"><button type="button" class="btn" id="cx-print">${esc(U.print)}</button></p>`;
    show(0); update();
  }
  function show(i) {
    step = Math.max(0, Math.min(groups.length - 1, i));
    $$("fieldset[data-g]").forEach((f) => f.classList.toggle("on", +f.dataset.g === step));
    $$("[data-step]").forEach((b) => b.setAttribute("aria-current", +b.dataset.step === step ? "step" : "false"));
    $('[data-go="-1"]').disabled = step === 0; $('[data-go="1"]').disabled = step === groups.length - 1;
  }
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.calc && page) { history.replaceState(null, "", "#" + b.dataset.calc); mount(b.dataset.calc); return; }
    if (!root.contains(b)) return;
    if (b.dataset.step) show(+b.dataset.step);
    if (b.dataset.go) show(step + +b.dataset.go);
    if (b.dataset.ex) {
      Object.assign(val, D.calcs[calc.id].examples[+b.dataset.ex].values);
      $$("[data-ex]").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
      $$("[data-p]").forEach((x) => (x.value = val[x.dataset.p])); update();
    }
    if (b.id === "cx-print") window.print();
  });
  const onEdit = (ev) => {
    const x = ev.target; if (!x.dataset || !x.dataset.p || !root.contains(x)) return;
    if (x.tagName === "SELECT") { val[x.dataset.p] = x.value; update(); return; }
    const v = parseFloat(String(x.value).replace(",", ".")); if (isFinite(v)) { val[x.dataset.p] = v; update(); }
  };
  document.addEventListener("input", onEdit); document.addEventListener("change", onEdit);

  // ---------- drawing ----------
  const W = 720, X0 = 64, X1 = 690, title = (k) => esc((T.plots || {})[k] || k);
  const MARKERS = `<defs><marker id="ah" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L8,4 L0,7 z" class="cx-head"/></marker>
    <marker id="ahp" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" class="cx-headp"/></marker></defs>`;
  function nice(lo, hi, n) {   // round axis ticks
    const span = hi - lo || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const st = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => span / k <= n) || 10 * mag;
    const out = []; for (let v = Math.ceil(lo / st) * st; v <= hi + st * 1e-9; v += st) out.push(+v.toFixed(10)); return out;
  }
  function panel(y, h, xs, ys, cls, ttl, down, mark) {   // beam diagrams: filled to the axis
    const L = xs[xs.length - 1] || 1, m = Math.max(1e-12, ...ys.map(Math.abs)), mid = y + 22 + (h - 22) / 2;
    const sx = (x) => X0 + (X1 - X0) * x / L, sy = (v) => mid + (down ? 1 : -1) * v / m * ((h - 22) / 2 - 14);
    const pts = xs.map((x, i) => `${sx(x).toFixed(1)},${sy(ys[i]).toFixed(1)}`).join(" ");
    let s = `<text class="cx-t" x="8" y="${y + 12}">${ttl}</text><line class="cx-ax" x1="${X0}" x2="${X1}" y1="${mid}" y2="${mid}"/>`;
    s += `<polygon class="${cls} fill" points="${sx(0)},${mid} ${pts} ${sx(L)},${mid}"/><polyline class="${cls}" points="${pts}"/>`;
    for (const [i, anchor] of mark) {
      const v = ys[i], tx = Math.min(Math.max(sx(xs[i]), X0 + 30), X1 - 30), ty = sy(v) + (((down ? 1 : -1) * v) >= 0 ? 14 : -6);
      s += `<text class="cx-val" x="${tx}" y="${ty}" text-anchor="${anchor}">${fmt(v, 4)}</text>`;
    }
    return s;
  }
  function drawBeam(p) {
    const L = p.L, sx = (x) => X0 + (X1 - X0) * x / L, by = 58;
    let s = `<svg viewBox="0 0 ${W} 520" role="img" aria-label="${esc(U.figure)}" xmlns="http://www.w3.org/2000/svg">${MARKERS}`;
    s += `<text class="cx-t" x="8" y="12">${title("scheme")}</text>`;
    if (p.w > 0) {
      s += `<line class="cx-load" x1="${X0}" x2="${X1}" y1="26" y2="26"/>`;
      for (let i = 0; i <= 16; i++) { const x = X0 + (X1 - X0) * i / 16; s += `<line class="cx-load" x1="${x}" x2="${x}" y1="26" y2="${by - 4}" marker-end="url(#ah)"/>`; }
      s += `<text class="cx-val" x="${X1}" y="20" text-anchor="end">${tsub("w_Ed")} = ${fmt(p.w)} kN/m</text>`;
    }
    if (p.P) {
      const x = sx(p.a), left = x < (X0 + X1) / 2;
      s += `<line class="cx-pt" x1="${x}" x2="${x}" y1="4" y2="${by - 4}" marker-end="url(#ahp)"/><text class="cx-val" x="${left ? x + 6 : x - 6}" y="12" text-anchor="${left ? "start" : "end"}">${tsub("P_Ed")} = ${fmt(p.P)} kN</text>`;
    }
    s += `<line class="cx-beam" x1="${X0}" x2="${X1}" y1="${by}" y2="${by}"/>`;
    s += `<path class="cx-sup" d="M${X0},${by} l-9,15 h18 z"/><path class="cx-sup" d="M${X1},${by} l-9,15 h18 z"/><line class="cx-ax" x1="${X1 - 12}" x2="${X1 + 12}" y1="${by + 19}" y2="${by + 19}"/>`;
    s += `<text class="cx-val" x="${X0}" y="${by + 30}" text-anchor="middle">A</text><text class="cx-val" x="${X1}" y="${by + 30}" text-anchor="middle">B</text>`;
    s += `<text class="cx-val" x="${(X0 + X1) / 2}" y="${by + 30}" text-anchor="middle">L = ${fmt(L)} m</text>`;
    const n = p.xs.length - 1, mM = Math.max(...p.M), iM = p.M.indexOf(mM), iD = p.D.indexOf(p.dmax);
    s += panel(100, 140, p.xs, p.V, "cx-sv", title("V"), false, [[0, "start"], [n, "end"]]);
    s += panel(250, 140, p.xs, p.M, "cx-sm", title("M"), true, [[iM, "middle"]]);
    s += panel(400, 110, p.xs, p.D, "cx-sd", title("D"), true, [[iD, "middle"]]);
    s += `<line class="cx-cross" x1="0" x2="0" y1="0" y2="512" visibility="hidden"/><rect class="cx-hit" x="${X0}" y="0" width="${X1 - X0}" height="520"/></svg>`;
    $(".cx-svg").innerHTML = s;
    hover((x) => {
      let i = 0; for (let k = 0; k < p.xs.length; k++) if (Math.abs(p.xs[k] - x * L) < Math.abs(p.xs[i] - x * L)) i = k;
      return { px: sx(p.xs[i]), html: `x = ${fmt(p.xs[i])} m<br>V = ${fmt(p.V[i])} kN<br>M = ${fmt(p.M[i])} kN·m<br>δ = ${fmt(p.D[i])} mm` };
    });
  }
  // a line chart: series [{xs, ys, cls, key}], marks [{x, y, label}], vlines [{x, label}]
  function line(c, y0, pts) {
    const h = c.h, top = y0 + 38, bot = y0 + h - 30, all = c.series.flatMap((s) => s.xs), allY = c.series.flatMap((s) => s.ys);
    const xmin = Math.min(0, ...all), xmax = Math.max(...all) || 1, ymin = Math.min(0, ...allY), ymax = Math.max(...allY) * 1.08 || 1;
    const sx = (x) => X0 + (X1 - X0) * (x - xmin) / (xmax - xmin), sy = (v) => bot - (bot - top) * (v - ymin) / (ymax - ymin);
    let s = `<text class="cx-t" x="8" y="${y0 + 12}">${title(c.title)}</text>`;
    for (const t of nice(ymin, ymax, 4)) s += `<line class="cx-gl" x1="${X0}" x2="${X1}" y1="${sy(t)}" y2="${sy(t)}"/><text class="cx-tick" x="${X0 - 6}" y="${sy(t) + 4}" text-anchor="end">${fmt(t)}</text>`;
    for (const t of nice(xmin, xmax, 8)) s += `<text class="cx-tick" x="${sx(t)}" y="${bot + 15}" text-anchor="middle">${fmt(t)}</text>`;
    s += `<line class="cx-ax" x1="${X0}" x2="${X1}" y1="${sy(Math.max(ymin, 0))}" y2="${sy(Math.max(ymin, 0))}"/><line class="cx-ax" x1="${X0}" x2="${X0}" y1="${top}" y2="${bot}"/>`;
    s += `<text class="cx-tick" x="${X1}" y="${bot + 28}" text-anchor="end">${tsub(c.x)} (${esc(c.xunit)})</text><text class="cx-tick" x="${X0 - 6}" y="${top - 10}" text-anchor="end">${esc(c.yunit)}</text>`;
    for (const v of c.vlines || []) s += `<line class="cx-cross" x1="${sx(v.x)}" x2="${sx(v.x)}" y1="${top}" y2="${bot}"/><text class="cx-tick" x="${sx(v.x) + 3}" y="${bot - 5}">${tsub(v.label)}</text>`;
    for (const se of c.series) {
      s += `<polyline class="${se.cls}" points="${se.xs.map((x, i) => `${sx(x).toFixed(1)},${sy(se.ys[i]).toFixed(1)}`).join(" ")}"/>`;
      se.xs.forEach((x, i) => { if (i % 4 === 0) pts.push({ px: sx(x), py: sy(se.ys[i]), html: `${title(se.key)}<br>${tsub(c.x)} = ${fmt(x)} ${esc(c.xunit)}<br>${fmt(se.ys[i])} ${esc(c.yunit)}` }); });
    }
    if (c.series.length > 1) c.series.forEach((se, k) => {   // legend, and the name at the end of each line
      const lx = X1 - 170, ly = top + 4 + 16 * k;
      s += `<line class="${se.cls}" x1="${lx}" x2="${lx + 18}" y1="${ly}" y2="${ly}"/><text class="cx-tick" x="${lx + 24}" y="${ly + 4}">${title(se.key)}</text>`;
    });
    for (const m of c.marks || []) {
      const left = sx(m.x) > (X0 + X1) / 2;
      s += `<circle class="cx-dot" cx="${sx(m.x)}" cy="${sy(m.y)}" r="5"/><text class="cx-val" x="${sx(m.x) + (left ? -9 : 9)}" y="${sy(m.y) - 8}" text-anchor="${left ? "end" : "start"}">${tsub(m.label)}</text>`;
    }
    return s;
  }
  function bars(c, y0) {   // items [[sym, value, max, min]]
    const top = y0 + 26, rowh = Math.min(28, (c.h - 40) / c.items.length);
    const lo = Math.min(0, ...c.items.map((i) => i[3] || 0), ...c.items.map((i) => i[1])), hi = Math.max(...c.items.map((i) => Math.max(i[2], i[1])), c.ref ? c.ref.v : 0) || 1;
    const B0 = X0 + 30, B1 = X1 - 70, sx = (v) => B0 + (B1 - B0) * (v - lo) / (hi - lo);
    let s = `<text class="cx-t" x="8" y="${y0 + 12}">${title(c.title)}</text>`;
    c.items.forEach(([sym, v, max, min], k) => {
      const y = top + k * rowh, a = sx(Math.min(0, v)), b = sx(Math.max(0, v));
      s += `<rect class="cx-track" x="${sx(min || 0)}" y="${y}" width="${Math.max(0, sx(max) - sx(min || 0))}" height="${rowh - 8}" rx="3"/>`;
      s += `<rect class="cx-bar" x="${a}" y="${y}" width="${Math.max(1.5, b - a)}" height="${rowh - 8}" rx="3"/>`;
      s += `<text class="cx-val" x="${B0 - 8}" y="${y + rowh / 2}" text-anchor="end">${tsub(sym)}</text><text class="cx-val" x="${Math.max(sx(max), b) + 8}" y="${y + rowh / 2}">${fmt(v, 3)}${c.unit ? " " + esc(c.unit) : ""}</text>`;
    });
    if (lo < 0) s += `<line class="cx-ax" x1="${sx(0)}" x2="${sx(0)}" y1="${top - 4}" y2="${top + c.items.length * rowh}"/>`;
    if (c.ref) s += `<line class="cx-refl" x1="${sx(c.ref.v)}" x2="${sx(c.ref.v)}" y1="${top - 6}" y2="${top + c.items.length * rowh}"/><text class="cx-tick" x="${sx(c.ref.v)}" y="${top + c.items.length * rowh + 12}" text-anchor="middle">${tsub(c.ref.label)}</text>`;
    return s;
  }
  function scale(c, y0) {   // 0-100 bands with markers
    const top = y0 + 52, sx = (v) => X0 + (X1 - X0) * v / 100;
    let s = `<text class="cx-t" x="8" y="${y0 + 12}">${title(c.title)}</text>`;
    c.bands.forEach(([a, b, lab], k) => {
      s += `<rect class="cx-band b${k}" x="${sx(a) + 1}" y="${top}" width="${sx(b) - sx(a) - 2}" height="24" rx="3"/><text class="cx-val" x="${(sx(a) + sx(b)) / 2}" y="${top + 16}" text-anchor="middle">${esc(lab)}</text>`;
      s += `<text class="cx-tick" x="${sx(a)}" y="${top + 38}" text-anchor="middle">${a}</text>`;
    });
    s += `<text class="cx-tick" x="${sx(100)}" y="${top + 38}" text-anchor="middle">100</text>`;
    for (const m of c.marks) {
      const x = sx(m.v), y = m.low ? top + 30 : top - 4;
      s += `<path class="cx-mark" d="M${x},${y} l-6,${m.low ? 9 : -9} h12 z"/><text class="cx-val" x="${Math.min(Math.max(x, X0 + 60), X1 - 60)}" y="${m.low ? y + 30 : y - 13}" text-anchor="middle">${tsub(m.label)}</text>`;
    }
    return s;
  }
  function plan(c, y0) {   // schematic: walls in x on the long sides, walls in y on the short sides
    const top = y0 + 28, avail = c.h - 50, k = Math.min((X1 - X0 - 40) / c.Lx, avail / c.Ly), w = c.Lx * k, h = c.Ly * k, x = X0 + 20, tX = Math.max(3, c.tx * k), tY = Math.max(3, c.ty * k);
    let s = `<text class="cx-t" x="8" y="${y0 + 12}">${title(c.title)}</text>`;
    s += `<rect class="cx-floor" x="${x}" y="${top}" width="${w}" height="${h}"/>`;
    s += `<rect class="cx-wx" x="${x}" y="${top}" width="${w}" height="${tX}"/><rect class="cx-wx" x="${x}" y="${top + h - tX}" width="${w}" height="${tX}"/>`;
    s += `<rect class="cx-wy" x="${x}" y="${top}" width="${tY}" height="${h}"/><rect class="cx-wy" x="${x + w - tY}" y="${top}" width="${tY}" height="${h}"/>`;
    s += `<text class="cx-val" x="${x + w / 2}" y="${top + h + 16}" text-anchor="middle">${tsub("L_x")} = ${fmt(c.Lx)} m</text><text class="cx-val" x="${x + w + 8}" y="${top + h / 2}">${tsub("L_y")} = ${fmt(c.Ly)} m</text>`;
    s += `<text class="cx-tick" x="${x + 10}" y="${top + tX + 14}">${title("wx")}</text><text class="cx-tick" x="${x + tY + 6}" y="${top + h / 2}">${title("wy")}</text>`;
    return s;
  }
  function drawCharts(p) {
    const H = p.charts.reduce((a, c) => a + c.h + 10, 0), pts = [];
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(U.figure)}" xmlns="http://www.w3.org/2000/svg">`, y = 0;
    for (const c of p.charts) { s += c.type === "bars" ? bars(c, y) : c.type === "scale" ? scale(c, y) : c.type === "plan" ? plan(c, y) : line(c, y, pts); y += c.h + 10; }
    s += `<line class="cx-cross" x1="0" x2="0" y1="0" y2="${H}" visibility="hidden"/>${pts.length ? `<rect class="cx-hit" x="0" y="0" width="${W}" height="${H}"/>` : ""}</svg>`;
    $(".cx-svg").innerHTML = s;
    if (pts.length) hover((fx, u, v) => {
      let best = pts[0], d = Infinity;
      for (const q of pts) { const dd = (q.px - u) ** 2 + (q.py - v) ** 2; if (dd < d) { d = dd; best = q; } }
      return { px: best.px, html: best.html };
    });
  }
  function hover(pick) {
    const svg = $(".cx-svg svg"), cross = svg.querySelector(".cx-cross"), tip = $(".cx-tip"), hit = svg.querySelector(".cx-hit");
    if (!hit) return;
    hit.addEventListener("pointermove", (ev) => {
      const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, u = (ev.clientX - r.left) / r.width * vb.width, v = (ev.clientY - r.top) / r.height * vb.height;
      const o = pick(Math.max(0, Math.min(1, (u - X0) / (X1 - X0))), u, v);
      cross.setAttribute("x1", o.px); cross.setAttribute("x2", o.px); cross.setAttribute("visibility", "visible");
      tip.hidden = false; tip.innerHTML = o.html.replace(/<tspan[^>]*>/g, "<sub>").replace(/<\/tspan>/g, "</sub>");
      tip.style.left = Math.min(r.width - 170, (ev.clientX - r.left) + 12) + "px"; tip.style.top = (ev.clientY - r.top + 12) + "px";
    });
    hit.addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); tip.hidden = true; });
  }

  function update() {
    let res; try { res = calc.run(val); } catch (e) { return; }
    (res.plot.kind === "beam" ? drawBeam : drawCharts)(res.plot);
    $(".cx-sheet tbody").innerHTML = res.lines.map((l) => `<tr><th>${sub(l.sym)}</th><td class="cx-e">:= ${sub(l.expr)}</td>
      <td class="cx-s">${l.subst ? "= " + sub(l.subst) : ""}</td><td class="cx-r">= <b>${shown(l.value)}</b> ${esc(l.unit)}</td></tr>`).join("");
    const P = (p) => T.params[p.id] || {};
    $(".cx-inputs tbody").innerHTML = calc.params.map((p) => `<tr><th>${sub(p.sym)}</th><td>${esc(P(p).label || p.id)}</td><td>${p.type === "select" ? esc((P(p).options || {})[val[p.id]] || val[p.id]) : fmt(+val[p.id])} ${esc(p.unit)}</td></tr>`).join("");
    $(".cx-checks").innerHTML = res.checks.map((c) => {
      const name = esc((T.checks || {})[c.id] || c.id), extra = c.cls && (T.classes || {})[c.cls] ? ` · ${esc(T.classes[c.cls])}` : "";
      return c.info ? `<p class="cx-chk info"><span class="cx-ic" aria-hidden="true">→</span>${name}: <span class="mono">${sub(c.text)}</span>${extra}</p>`
        : `<p class="cx-chk ${c.ok ? "ok" : "no"}"><span class="cx-ic" aria-hidden="true">${c.ok ? "✓" : "✗"}</span>${name}: <span class="mono">${sub(c.text)}</span> · <b>${esc(c.ok ? U.ok : U.notok)}</b></p>`;
    }).join("");
  }
  return { mount };
  }
  window.CalcView = CalcView;
  const el = document.getElementById("calc"), data = document.getElementById("calcdata");
  if (el && data) CalcView(el, JSON.parse(data.textContent), { page: true }).mount((location.hash || "").slice(1) || JSON.parse(data.textContent).start);
})();
