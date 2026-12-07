// The player's pure core (pod-core.js): steps, stops that wait, the Watch/Skip pair, the later list, resume. node --test tests/podcast.test.mjs
// The same file runs in SVEMIR (static/pod-core.js) and in the matcad build repo (public/vendor/pod-core.js) on every push.
import test from "node:test"; import assert from "node:assert/strict"; import { createRequire } from "node:module";
import { fileURLToPath } from "node:url"; import path from "node:path"; import fs from "node:fs";
const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.env.POD_CORE || [path.join(here, "../static/pod-core.js"), path.join(here, "../public/vendor/pod-core.js")].find(f => fs.existsSync(f));
const C = createRequire(import.meta.url)(SRC);
// a guide of four steps: talk, talk + film wait, question wait, talk
const ep = { duration: 40, chapters: [{ title: "One", start: 0.25 }],
  lines: [{ start: 0.25, end: 8, text: "Hello there. I am the host.", words: [[0.3,0.6],[0.6,1],[1.2,1.3],[1.3,1.4],[1.4,1.6],[1.6,2]] },
          { start: 8.5, end: 15, text: "Watch the film.", wait: { lab: "film", src: "/f.mp4" } },
          { start: 15.5, end: 25, text: "One question.", wait: { lab: "q", q: "first", ids: ["a"] } },
          { start: 25.5, end: 39, text: "Thank you." }] };
const has = n => n === "film" || n === "q";
test("step order: lineAt and step targets", () => {
  assert.equal(C.lineAt(ep.lines, 0), 0); assert.equal(C.lineAt(ep.lines, 8.46), 1); assert.equal(C.lineAt(ep.lines, 30), 3);
  assert.equal(C.stepTarget(ep.lines, 3, 1), 8.51); assert.equal(C.stepTarget(ep.lines, 40, 1), null);
  assert.equal(C.stepTarget(ep.lines, 12, -1), 8.51); assert.equal(C.stepTarget(ep.lines, 9, -1), 0.26);
});
test("stops: one per wait, at the end of that step's speech, in order", () => {
  const S = C.stops(ep, has);
  assert.deepEqual(S.map(s => [s.lab, s.at]), [["film", 15], ["q", 25]]);
  assert.equal(C.stops(ep, n => n === "q").length, 1);
});
test("pause on the film: plain listening reaches the stop once", () => {
  const S = C.stops(ep, has);
  assert.equal(C.crossed(S, 14.8, 14.95, true), null);
  assert.equal(C.crossed(S, 14.95, 15.05, true).lab, "film");
  assert.equal(C.crossed(S, 15.05, 15.2, true), null); assert.equal(C.crossed(S, 14.9, 15.1, false), null);
});
test("question wait/skip: after the film the question stops; then it plays on", () => {
  const S = C.stops(ep, has); C.crossed(S, 14.95, 15.05, true);
  const q = C.crossed(S, 24.9, 25.02, true); assert.equal(q.lab, "q"); assert.deepEqual(q.arg.ids, ["a"]);
  assert.equal(C.crossed(S, 25.02, 25.3, true), null);
});
test("seeking over a stop never triggers it; going back before it arms it again", () => {
  const S = C.stops(ep, has);
  assert.equal(C.crossed(S, 10, 20, true), null); C.crossed(S, 20, 12, true);
  assert.equal(C.crossed(S, 14.9, 15.05, true).lab, "film");
});
test("resume: the saved step, never past the end, nothing for a fresh start", () => {
  assert.equal(C.resumeAt(ep.lines, { i: 2 }), 15.51);
  assert.equal(C.resumeAt(ep.lines, { i: 9 }), 0); assert.equal(C.resumeAt(ep.lines, null), 0); assert.equal(C.resumeAt(ep.lines, { i: 0 }), 0);
});
test("teleprompter cells: whole sentences, timed by their first word", () => {
  const c = C.wordCells(ep.lines[0].text, ep.lines[0].words, 15);
  assert.deepEqual(c.map(x => [x.text, x.t, x.from, x.to]), [["Hello there.", 0.3, 0, 1], ["I am the host.", 1.2, 2, 5]]);
  assert.equal(C.wordCells("a b", [[0, 1]], 50), null);
});
// ---- the Watch / Skip pair (Marko, 7.12.2026) ----
const run = (m, secs) => { let r = null; for (let t = 0; t < secs - 1e-9 && !r; t += 0.1) r = m.tick(0.1); return r };
test("skip before start: the film never starts, the wait is settled as skipped", () => {
  const m = C.wait("film"); assert.equal(m.state, "offer");
  assert.equal(m.tap("skip"), "skip"); assert.equal(m.state, "skipped"); assert.ok(m.settled());
  assert.equal(run(m, 5), null); assert.equal(m.tap("go"), null);         // nothing starts after a skip
});
test("default start after the countdown: a film starts by itself after about 3 s, not before", () => {
  const m = C.wait("film");
  assert.equal(run(m, 2.8), null); assert.equal(m.state, "offer");
  assert.equal(run(m, 0.3), "start"); assert.equal(m.state, "running");
});
test("skip mid-film: Skip stays available while the film plays; the end of a skipped film does nothing", () => {
  const m = C.wait("film"); m.tap("go"); assert.equal(m.state, "running");
  assert.equal(m.tap("skip"), "skip"); assert.equal(m.ended(), null); assert.equal(m.state, "skipped");
  const w = C.wait("film"); w.tap("go"); assert.equal(w.ended(), "done");  // watched to the end: done
});
test("a question waits: never skipped or sent by itself; Done or Skip settle it", () => {
  const m = C.wait("q"); assert.equal(m.state, "running");                // the fields are there at once
  assert.equal(run(m, 60), null); assert.equal(m.state, "running");
  assert.equal(m.tap("go"), "done");
  const k = C.wait("q"); assert.equal(k.tap("skip"), "skip");
});
test("a calculation to try passes by itself after its countdown (kept for later); Try it opens it", () => {
  const m = C.wait("calc"); assert.equal(run(m, 7), "pass"); assert.equal(m.state, "passed");
  const t = C.wait("calc"); assert.equal(t.tap("go"), "start"); assert.equal(t.tap("go"), "done");
});
test("the later list: skipped items under their chapter, one per step, removed when done", () => {
  let L = C.later.add([], { i: 6, kind: "film", title: "Fly-through", ch: 0 });
  L = C.later.add(L, { i: 7, kind: "q", title: "Learn", ch: 0 }); L = C.later.add(L, { i: 6, kind: "film", title: "Fly-through", ch: 0 });
  L = C.later.add(L, { i: 20, kind: "calc", title: "Beam", ch: 2 });
  assert.deepEqual(L.map(x => x.i), [6, 7, 20]); assert.deepEqual(C.later.of(L, 0).map(x => x.i), [6, 7]);
  assert.deepEqual(C.later.drop(L, 7).map(x => x.i), [6, 20]);
});
const real = process.env.GUIDE_JSON;
test("the real guide episode: every step timed, waits resolvable, stops in order", { skip: !real || !fs.existsSync(real) }, () => {
  const g = JSON.parse(fs.readFileSync(real, "utf8"));
  g.lines.forEach((l, i) => { assert.ok(l.end > l.start); assert.equal(l.words.length, l.text.split(" ").length); assert.ok(l.words.every(Boolean), "step " + i);
    if (i) assert.ok(l.start >= g.lines[i - 1].end); });
  const S = C.stops(g, n => ["film", "q", "calc"].includes(n));
  assert.ok(S.length >= 2); assert.ok(S.every((s, i) => !i || s.at > S[i - 1].at));
});
