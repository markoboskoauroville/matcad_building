// Sheets kept under the account: names, the format check, both places to keep them, and that one user never reaches another's.
import test from "node:test";
import assert from "node:assert/strict";
import { store, nameOk, check, userDir, useGit } from "../functions/api/sheets/_store.js";
import { onRequestPut, onRequestGet, onRequestDelete } from "../functions/api/sheets/[name].js";
import { onRequestGet as listGet } from "../functions/api/sheets/index.js";
const SHEET = JSON.stringify({ format: "worksheet", version: 1, regions: [{ type: "math", x: 1, y: 1, src: "a := 5" }] });
function fakeKv() { const m = new Map(); return { m, async get(k) { return m.has(k) ? m.get(k).v : null; }, async put(k, v, o) { m.set(k, { v, metadata: o && o.metadata }); }, async delete(k) { m.delete(k); },
  async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: m.get(name).metadata })), list_complete: true }; } }; }
// a pretend contents API of a repository: files in a Map of path -> {content, sha}
function fakeGit() {
  const files = new Map(); let n = 0; const calls = [];
  const fetcher = async (url, init = {}) => {
    const u = new URL(url); const path = decodeURIComponent(u.pathname.replace(/^\/repos\/o\/r\/contents\//, "")); calls.push([init.method || "GET", path, init.headers.authorization]);
    const res = (status, body) => ({ status, ok: status < 300, json: async () => body });
    if (!init.method) { if (files.has(path)) { const f = files.get(path); return res(200, { type: "file", name: path.split("/").pop(), sha: f.sha, size: f.content.length, content: f.content, encoding: "base64" }); }
      const kids = [...files.keys()].filter((k) => k.startsWith(path + "/") && !k.slice(path.length + 1).includes("/")); return kids.length ? res(200, kids.map((k) => ({ type: "file", name: k.split("/").pop(), size: 10, sha: files.get(k).sha }))) : res(404, {}); }
    const b = JSON.parse(init.body);
    if (init.method === "PUT") { const old = files.get(path); if (old && b.sha !== old.sha) return res(409, {}); if (!old && b.sha) return res(422, {}); files.set(path, { content: b.content, sha: "s" + ++n }); return res(old ? 200 : 201, {}); }
    if (init.method === "DELETE") { const old = files.get(path); if (!old || b.sha !== old.sha) return res(409, {}); files.delete(path); return res(200, {}); }
    return res(405, {});
  };
  return { files, fetcher, calls };
}
test("names: plain titles pass, paths and tricks do not", () => {
  for (const ok of ["Beam 1", "Greda (v2)", "nosač_3.1", "a"]) assert.equal(nameOk(ok), true, ok);
  for (const bad of ["", "../x", "a/b", "a\\b", ".hidden", "x.", " x", "a..b", "x".repeat(81), "a:b", "a\nb", 5]) assert.equal(nameOk(bad), false, String(bad));
  assert.equal(userDir("A.B+c@X.org"), "a.b_c@x.org"); assert.ok(!/\.\.|\//.test(userDir("../../etc"))); assert.ok(!userDir("a/b@x").includes("/"));
});
test("only a sheet in our format is kept", () => {
  assert.equal(check(SHEET), null); assert.match(check("{}"), /not a worksheet/); assert.match(check("<html>"), /not a worksheet/); assert.match(check(""), /empty/);
  assert.match(check(JSON.stringify({ format: "worksheet", regions: [], pad: "x".repeat(260 * 1024) })), /larger/);
});
test("site storage: save, list, open, remove; each user sees only their own", async () => {
  const env = { DB: fakeKv() }, s = store(env); assert.equal(s.kind, "site");
  assert.equal(await s.put("a@x.org", "Beam", SHEET), true); assert.equal(await s.put("a@x.org", "Beam", SHEET), false); await s.put("b@x.org", "Other", SHEET);
  assert.deepEqual((await s.list("a@x.org")).map((f) => f.name), ["Beam"]); assert.equal(await s.get("a@x.org", "Beam"), SHEET); assert.equal(await s.get("a@x.org", "Other"), null);
  assert.equal(await s.del("a@x.org", "Other"), false); assert.equal(await s.del("a@x.org", "Beam"), true); assert.deepEqual(await s.list("a@x.org"), []);
});
test("GitHub storage: the same interface, files under the user's own folder, the token only in the header", async () => {
  const g = fakeGit(), env = { GH_TOKEN: "t0k", GH_REPO: "o/r" }; assert.equal(useGit(env), true); assert.equal(useGit({ GH_TOKEN: "t", GH_REPO: "bad name" }), false);
  const s = store(env, g.fetcher); assert.equal(s.kind, "github");
  assert.equal(await s.put("a@x.org", "Greda č", SHEET), true); assert.ok(g.files.has("worksheets/a@x.org/Greda č.wsheet"));
  assert.equal(await s.put("a@x.org", "Greda č", SHEET.replace("5", "6")), false); assert.match(await s.get("a@x.org", "Greda č"), /a := 6/);
  await s.put("b@x.org", "Other", SHEET); assert.deepEqual((await s.list("a@x.org")).map((f) => f.name), ["Greda č"]); assert.equal(await s.get("a@x.org", "Other"), null);
  assert.equal(await s.del("a@x.org", "Greda č"), true); assert.deepEqual(await s.list("a@x.org"), []); assert.equal(await s.del("a@x.org", "Greda č"), false);
  assert.ok(g.calls.every((c) => c[2] === "Bearer t0k"));
});
test("the routes: bad names and bad bodies are refused, a storage failure says nothing was changed", async () => {
  const env = { DB: fakeKv() }, data = { who: { email: "a@x.org", role: "user" } }; const req = (body) => new Request("https://s.test/api/sheets/x", { method: "PUT", body });
  assert.equal((await onRequestPut({ request: req(SHEET), env, params: { name: "..%2Fx" }, data })).status, 400);
  assert.equal((await onRequestPut({ request: req("nope"), env, params: { name: "Beam" }, data })).status, 400);
  const ok = await onRequestPut({ request: req(SHEET), env, params: { name: "Beam%201" }, data }); assert.deepEqual(await ok.json(), { ok: true, name: "Beam 1", new: true, store: "site" });
  assert.equal(await (await onRequestGet({ env, params: { name: "Beam%201" }, data })).text(), SHEET);
  assert.equal((await onRequestGet({ env, params: { name: "Beam%201" }, data: { who: { email: "b@x.org" } } })).status, 404);
  assert.deepEqual((await (await listGet({ env, data })).json()).sheets.map((f) => f.name), ["Beam 1"]);
  assert.equal((await onRequestDelete({ env, params: { name: "Beam%201" }, data })).status, 200); assert.equal((await onRequestDelete({ env, params: { name: "Beam%201" }, data })).status, 404);
  const broken = { DB: { list: async () => { throw new Error("down"); } } }; const r = await onRequestPut({ request: req(SHEET), env: broken, params: { name: "Beam" }, data }); assert.equal(r.status, 502);
});
