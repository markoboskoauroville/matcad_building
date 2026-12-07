// The pure core of the ONE podcast player (static/podcast.js loads it first as window.PodCore; node --test loads it as a module).
// No DOM, no names: steps, stops that wait, the Watch/Skip pair of every wait, the list of what was skipped for later, resume.
(function () {
"use strict";
function cells(text, max = 170) {
  const s = String(text).match(/[^.!?]+[.!?]+["')]*\s*|[^.!?]+$/g) || [text], out = []; let cur = "";
  s.forEach(p => { if (cur && (cur + p).length > max) { out.push(cur.trim()); cur = p } else cur += p });
  if (cur.trim()) out.push(cur.trim()); return out;
}
// cells by words: words = [[start,end]|null] per text.split(" ") token; a cell = whole sentences up to max characters, timed by its first word
function wordCells(text, words, max = 170) {
  const tok = String(text).split(" "); if (!Array.isArray(words) || words.length !== tok.length) return null;
  const sents0 = []; let s = []; tok.forEach((w, i) => { s.push(i); if (/[.!?]["')]*$/.test(w)) { sents0.push(s); s = [] } }); if (s.length) sents0.push(s);
  const len = ix => ix.map(i => tok[i]).join(" ").length, out = []; let cur = [];
  // a sentence longer than a cell is cut at its commas (or, failing that, between words), so a cell always fits its bubble
  const sents = []; sents0.forEach(p => { if (len(p) <= max) { sents.push(p); return }
    let piece = []; p.forEach(i => { piece.push(i); const L = len(piece);
      if ((/[,;:]["')]*$/.test(tok[i]) && L >= max * 0.35) || L >= max * 0.9) { sents.push(piece); piece = [] } });
    if (piece.length) { if (sents.length && len(sents[sents.length - 1].concat(piece)) <= max && len(piece) < max * 0.3) sents[sents.length - 1] = sents[sents.length - 1].concat(piece); else sents.push(piece) } });
  sents.forEach(p => { if (cur.length && len(cur.concat(p)) > max) { out.push(cur); cur = p.slice() } else cur = cur.concat(p) }); if (cur.length) out.push(cur);
  return out.map(ix => { const f = ix.find(i => words[i]); return { from: ix[0], to: ix[ix.length - 1], text: ix.map(i => tok[i]).join(" "), t: f != null ? words[f][0] : null } });
}
// how each kind of wait behaves (Marko, 7.12.2026: "watch or skip"): the same pair every time, Skip always there;
// a film starts by itself after a short visible countdown; a question waits and is never skipped or sent by itself;
// a calculation to try passes by itself after its countdown (and is kept for later, like a skip).
const POLICY = {
  film: { primary: "watch", auto: 3, autoDo: "start", later: "watchLater", hidePrimaryWhileRunning: true },
  q:    { primary: "done", auto: 0, startNow: true, later: "answerLater" },
  calc: { primary: "try", auto: 6, autoDo: "pass", later: "tryLater", runningPrimary: "done" },
  look: { primary: "go", auto: 0, startNow: true, later: "later" },   // a picture to use by hand (a compare wipe): there at once, Continue goes on
  other:{ primary: "go", auto: 0, later: "later" }
};
// one wait: offer (the pair, maybe a countdown) -> running (the film plays, the fields are there) -> done | skipped | passed
function wait(kind) {
  const pol = POLICY[kind] || POLICY.other;
  const m = { kind, pol, state: pol.startNow ? "running" : "offer", left: pol.auto || 0,
    tick(dt) { if (m.state !== "offer" || !pol.auto) return null; m.left = Math.max(0, m.left - dt); if (m.left > 0) return null;
      if (pol.autoDo === "pass") { m.state = "passed"; return "pass" } m.state = "running"; return "start" },
    tap(b) {
      if (b === "skip" && (m.state === "offer" || m.state === "running")) { m.state = "skipped"; return "skip" }
      if (b === "go" && m.state === "offer") { m.state = "running"; return "start" }
      if (b === "go" && m.state === "running") { m.state = "done"; return "done" }
      return null },
    ended() { if (m.state === "running") { m.state = "done"; return "done" } return null },
    settled() { return m.state === "done" || m.state === "skipped" || m.state === "passed" } };
  return m;
}
// the list of what was skipped, per user: one entry per step, the newest wins; done removes it
const later = {
  add(list, it) { return (list || []).filter(x => x.i !== it.i).concat([{ i: it.i, kind: it.kind, title: it.title || "", ch: it.ch }]).sort((a, b) => a.i - b.i) },
  drop(list, i) { return (list || []).filter(x => x.i !== i) },
  of(list, ch) { return (list || []).filter(x => x.ch === ch) }
};
const Core = { cells, wordCells, POLICY, wait, later,
  lineAt(lines, t) { let k = 0; for (let i = 0; i < lines.length; i++) { if (t >= lines[i].start - 0.05) k = i; else break } return k },
  lineEnd(ep, i) { const L = ep.lines || [], l = L[i]; const e = l && l.end != null ? l.end : (i + 1 < L.length ? L[i + 1].start : ep.duration); return Math.min(e, ep.duration - 0.15) },
  // one step back restarts the step when more than 1.5 s in, else goes to the step before; forward = the next step (null at the end)
  stepTarget(lines, t, dir) { if (!lines.length) return null; const i = Core.lineAt(lines, t);
    if (dir > 0) return i + 1 < lines.length ? lines[i + 1].start + 0.01 : null;
    return (t - lines[i].start > 1.5 || i === 0) ? lines[i].start + 0.01 : lines[i - 1].start + 0.01 },
  // every place the episode stops and waits: chapters[].lab at lab_at, lines[].wait at the end of that line's speech
  stops(ep, has) { const out = [];
    (ep.chapters || []).forEach(c => { if (c.lab && has(c.lab)) out.push({ c, lab: c.lab, at: c.lab_at != null ? c.lab_at : c.start, say: c.lab_say, armed: true }) });
    (ep.lines || []).forEach((l, i) => { const w = l.wait; if (!w) return; const lab = typeof w === "string" ? w : w.lab;
      if (has(lab)) out.push({ line: i, lab, arg: w, at: Core.lineEnd(ep, i), armed: true }) });
    return out.sort((a, b) => a.at - b.at) },
  // only plain listening reaches a stop: a seek over it never triggers; going back before it arms it again
  crossed(S, prevT, t, playing) { let hit = null; S.forEach(s => { if (t < s.at - 0.5) s.armed = true;
    if (!hit && s.armed && playing && prevT < s.at && t >= s.at && t - prevT < 2) { s.armed = false; hit = s } }); return hit },
  resumeAt(lines, saved) { const i = saved && Number.isInteger(saved.i) ? saved.i : -1; return i > 0 && i < lines.length ? lines[i].start + 0.01 : 0 },
};
if (typeof module === "object" && module.exports) module.exports = Core;
if (typeof window !== "undefined") window.PodCore = Core;
})();
