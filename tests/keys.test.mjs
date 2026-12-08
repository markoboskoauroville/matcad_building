// Access keys and the address for programs (/api/v1): a key acts as its owner, only there, and ends when removed.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, cpSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "functions");
const DIR = mkdtempSync(join(tmpdir(), "fnk-")); cpSync(SRC, DIR, { recursive: true }); writeFileSync(join(DIR, "package.json"), '{"type":"module"}');
const imp = (p) => import(join(DIR, p));
const mw = await imp("_middleware.js"), lib = await imp("_lib.js"), keys = await imp("api/_keys.js"), v1 = await imp("api/v1/[[path]].js"), keyRoute = await imp("api/keys.js");
function kv() { const m = new Map(); const out = (e, type) => { if (!e) return null; const t = typeof type === "object" ? type.type : type; if (t === "json") return JSON.parse(e.v); if (t === "arrayBuffer") return new TextEncoder().encode(e.v).buffer; return e.v; };
  return { m, async get(k, t) { return out(m.get(k), t); }, async getWithMetadata(k, t) { const e = m.get(k); return { value: out(e, t), metadata: e ? e.meta : null }; }, async put(k, v, o = {}) { m.set(k, { v: typeof v === "string" ? v : new TextDecoder().decode(v), meta: o.metadata || null }); }, async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: m.get(name).meta })), list_complete: true }; } }; }
const SHEET = JSON.stringify({ format: "worksheet", version: 1, regions: [{ type: "math", x: 1, y: 1, src: "a := 5" }] });
async function site() { const env = { DB: kv() }; await lib.putUser(env, { email: "a@x.org", name: "A", role: "user", lang: "en", disabled: false, sv: 0 }); await lib.putUser(env, { email: "b@x.org", name: "B", role: "user", lang: "en", disabled: false, sv: 0 }); await env.DB.put("site:/sheet/engine.js", "/* engine */", { metadata: { type: "text/javascript" } }); return env; }
// through the real middleware, as a program would call (no cookie, no browser headers)
async function call(env, method, path, { key, body, headers = {} } = {}) {
  const h = new Headers(headers); if (key) h.set("authorization", "Bearer " + key); if (body !== undefined) h.set("content-type", "application/octet-stream");
  const request = new Request("https://site.test" + path, { method, headers: h, body });
  const seg = path.replace(/^\/api\/v1\/?/, "").split("?")[0].split("/").filter(Boolean);
  return mw.onRequest({ request, env, data: {}, params: {}, waitUntil() {}, next: async () => (path.startsWith("/api/v1/") ? v1.onRequest({ request, env, params: { path: seg }, data: {} }) : new Response("static", { status: 200 })) });
}
test("a key is shown once, kept only as a hash, and listed without itself", async () => {
  const env = await site(); const r = await keys.makeKey(env, "a@x.org", "laptop <b>");
  assert.match(r.key, /^wsk_[A-Za-z0-9_-]{40,}$/); assert.equal(r.name, "laptop  b");
  assert.ok(![...env.DB.m.values()].some((e) => String(e.v).includes(r.key)), "the key itself is nowhere in the storage");
  const res = await keyRoute.onRequestGet({ env, data: { who: { email: "a@x.org" } } }); const j = await res.json(); assert.deepEqual(Object.keys(j.keys[0]).sort(), ["created", "id", "name"]);
  for (let i = 0; i < 9; i++) await keys.makeKey(env, "a@x.org", "k" + i); assert.match((await keys.makeKey(env, "a@x.org", "x")).error, /already 10/);
});
test("without a key, with a wrong key, with a cookie only: no way in", async () => {
  const env = await site();
  assert.equal((await call(env, "GET", "/api/v1/sheets")).status, 401);
  assert.equal((await call(env, "GET", "/api/v1/sheets", { key: "wsk_" + "x".repeat(43) })).status, 401);
  assert.equal((await call(env, "GET", "/api/v1/sheets", { headers: { cookie: "__Host-mc=whatever" } })).status, 401);
  assert.equal((await call(env, "PUT", "/api/v1/sheets/x", { body: SHEET })).status, 403, "a write without a key is still stopped as a cross-site write");
});
test("with a key: save, list, read, remove; only the owner's sheets; the key works nowhere else", async () => {
  const env = await site(); const a = (await keys.makeKey(env, "a@x.org", "a")).key, b = (await keys.makeKey(env, "b@x.org", "b")).key;
  const hello = await (await call(env, "GET", "/api/v1/", { key: a })).json(); assert.equal(hello.user, "a@x.org"); assert.equal(hello.store, "site");
  assert.deepEqual(await (await call(env, "PUT", "/api/v1/sheets/Beam%201", { key: a, body: SHEET })).json(), { ok: true, name: "Beam 1", new: true, store: "site" });
  assert.equal((await call(env, "PUT", "/api/v1/sheets/bad", { key: a, body: "nope" })).status, 400);
  assert.equal((await call(env, "PUT", "/api/v1/sheets/..%2Fx", { key: a, body: SHEET })).status, 400);
  assert.deepEqual((await (await call(env, "GET", "/api/v1/sheets", { key: a })).json()).sheets.map((f) => f.name), ["Beam 1"]);
  assert.equal(await (await call(env, "GET", "/api/v1/sheets/Beam%201.wsheet", { key: a })).text(), SHEET);
  assert.deepEqual((await (await call(env, "GET", "/api/v1/sheets", { key: b })).json()).sheets, []); assert.equal((await call(env, "GET", "/api/v1/sheets/Beam%201", { key: b })).status, 404);
  assert.equal(await (await call(env, "GET", "/api/v1/app/engine.js", { key: a })).text(), "/* engine */"); assert.equal((await call(env, "GET", "/api/v1/app/ui.js", { key: a })).status, 404);
  const other = await call(env, "GET", "/api/sheets", { key: a }); assert.equal(other.status, 401, "the key does not open the pages' own addresses"); assert.equal((await call(env, "GET", "/", { key: a })).status, 302);
  assert.equal((await call(env, "DELETE", "/api/v1/sheets/Beam%201", { key: a })).status, 200); assert.equal((await call(env, "DELETE", "/api/v1/sheets/Beam%201", { key: a })).status, 404);
});
test("a removed key, and the key of a disabled user, stop working at once", async () => {
  const env = await site(); const k = await keys.makeKey(env, "a@x.org", "a");
  assert.equal((await call(env, "GET", "/api/v1/", { key: k.key })).status, 200);
  const u = await lib.getUser(env, "a@x.org"); await lib.putUser(env, { ...u, disabled: true }); assert.equal((await call(env, "GET", "/api/v1/", { key: k.key })).status, 401); await lib.putUser(env, { ...u, disabled: false });
  assert.equal(await keys.removeKey(env, "b@x.org", k.id), false, "another user cannot remove it"); assert.equal(await keys.removeKey(env, "a@x.org", k.id), true);
  assert.equal((await call(env, "GET", "/api/v1/", { key: k.key })).status, 401);
});
