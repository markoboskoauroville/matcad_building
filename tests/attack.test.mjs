// The attack list, run against the real middleware and handlers with an in-memory KV.
// Each test is one attempt an attacker would make; it must fail in the way written.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, cpSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// the functions are ES modules in a folder without package.json: copy them where Node reads them as modules
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "functions");
const DIR = mkdtempSync(join(tmpdir(), "fn-"));
cpSync(SRC, DIR, { recursive: true });
writeFileSync(join(DIR, "package.json"), '{"type":"module"}');
const imp = (p) => import(join(DIR, p));
const mw = await imp("_middleware.js"), lib = await imp("_lib.js");
const R = {
  "/api/login": await imp("api/login.js"), "/api/google": await imp("api/google.js"), "/api/logout": await imp("api/logout.js"),
  "/api/me": await imp("api/me.js"), "/api/password": await imp("api/password.js"), "/api/sessions": await imp("api/sessions.js"),
  "/api/admin/users": await imp("api/admin/users.js"), "/api/admin/overview": await imp("api/admin/overview.js"),
  "/api/admin/answers": await imp("api/admin/answers.js"), "/api/files": await imp("api/files/index.js"), "/api/lang": await imp("api/lang.js"),
  "/api/files/:id": await imp("api/files/[id].js"), "/api/q/:id": await imp("api/q/[id].js"), "/api/tour": await imp("api/tour.js"),
};

// ---- an in-memory KV with the methods the site uses ----
function kv() {
  const m = new Map();
  const out = (e, type) => {
    if (!e) return null;
    const t = typeof type === "object" ? type.type : type;
    if (t === "json") return JSON.parse(typeof e.v === "string" ? e.v : new TextDecoder().decode(e.v));
    if (t === "arrayBuffer") return typeof e.v === "string" ? new TextEncoder().encode(e.v).buffer : e.v;
    if (t === "stream") return new Blob([e.v]).stream();
    return typeof e.v === "string" ? e.v : new TextDecoder().decode(e.v);
  };
  return { m,
    async get(k, type) { return out(m.get(k), type); },
    async getWithMetadata(k, type) { const e = m.get(k); return { value: out(e, type), metadata: e ? e.meta : null }; },
    async put(k, v, o = {}) { m.set(k, { v: v instanceof ArrayBuffer ? v : typeof v === "string" ? v : v.buffer || v, meta: o.metadata || null }); },
    async delete(k) { m.delete(k); } };
}

// ---- Google's keys and Pwned Passwords, answered locally ----
const gkey = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const evil = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", gkey.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
const b64u = (s) => Buffer.from(s).toString("base64url");
async function idToken(claims, key = gkey.privateKey, kid = "k1") {
  const h = b64u(JSON.stringify({ alg: "RS256", kid, typ: "JWT" })), p = b64u(JSON.stringify(claims));
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(h + "." + p)));
  return `${h}.${p}.${Buffer.from(sig).toString("base64url")}`;
}
const BREACHED_PW = "breached passphrase number one";
globalThis.fetch = async (url) => {
  url = String(url);
  if (url.startsWith("https://www.googleapis.com/oauth2/v3/certs")) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "cache-control": "max-age=3600" } });
  if (url.startsWith("https://api.pwnedpasswords.com/range/")) {
    const h = Buffer.from(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(BREACHED_PW))).toString("hex").toUpperCase();
    return new Response(url.endsWith(h.slice(0, 5)) ? `${h.slice(5)}:42\r\n0000000000000000000000000000000000A:0` : "");
  }
  throw new Error("no network in tests: " + url);
};

// ---- the site: middleware, then the route, then "static files" ----
const ORIGIN = "https://site.test";
function route(path) {
  if (R[path]) return [R[path], {}];
  let m = path.match(/^\/api\/files\/([^/]+)$/); if (m) return [R["/api/files/:id"], { id: m[1] }];
  m = path.match(/^\/api\/q\/([^/]+)$/); if (m) return [R["/api/q/:id"], { id: m[1] }];
  return [null, {}];
}
async function call(env, method, path, { body, cookie, headers = {}, raw } = {}) {
  const h = new Headers({ "sec-fetch-site": "same-origin", ...headers });
  if (cookie) h.set("cookie", cookie);
  let b;
  if (raw !== undefined) b = raw;
  else if (body !== undefined) { b = JSON.stringify(body); if (!h.has("content-type")) h.set("content-type", "application/json"); }
  if (b !== undefined && !h.has("content-length")) h.set("content-length", String(typeof b === "string" ? Buffer.byteLength(b) : b.byteLength));
  const request = new Request(ORIGIN + path, { method, headers: h, body: b });
  const data = {}, waits = [];
  const ctx = { request, env, data, waitUntil: (p) => waits.push(p), params: {},
    next: async () => {
      const [mod, params] = route(new URL(request.url).pathname);
      if (!mod) return new Response("<!doctype html>static", { headers: { "content-type": "text/html" } });
      const fn = mod["onRequest" + method[0] + method.slice(1).toLowerCase()] || mod.onRequest;
      if (!fn) return new Response("method", { status: 405 });
      return fn({ request, env, data, params, waitUntil: ctx.waitUntil });
    } };
  const res = await mw.onRequest(ctx);
  await Promise.all(waits);
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch (_) {}
  return { status: res.status, headers: res.headers, text, json, cookie: (res.headers.get("set-cookie") || "").split(";")[0] };
}

const ADMIN = "boss@site.test", USER = "user@site.test", OTHER = "other@site.test", GUSER = "g@site.test";
const PW = { [ADMIN]: "admin long passphrase one", [USER]: "user long passphrase two", [OTHER]: "other long passphrase three" };
async function site() {
  const env = { DB: kv(), CONTACT: "help@site.test" };
  const users = {};
  for (const [email, role] of [[ADMIN, "admin"], [USER, "user"], [OTHER, "user"]])
    users[email] = { email, name: email.split("@")[0], role, lang: "en", disabled: false, google: true, pwAllowed: true, sv: 0, created: "2026-01-01", ...(await lib.hashPw(PW[email])) };
  users[GUSER] = { email: GUSER, name: "g", role: "user", lang: "en", disabled: false, google: true, pwAllowed: false, sv: 0, created: "2026-01-01" };
  await env.DB.put("users", JSON.stringify(users));
  await env.DB.put("site:/index.html", "<!doctype html><p>private</p><script>window.T=1</script>", { metadata: { type: "text/html; charset=utf-8" } });
  await env.DB.put("site:/media/a.mp3", new Uint8Array(4000).buffer, { metadata: { type: "audio/mpeg" } });
  return env;
}
const login = async (env, email) => (await call(env, "POST", "/api/login", { body: { email, password: PW[email] } })).cookie;

test("forced browsing without a session: pages, scripts, media ranges, APIs", async () => {
  const env = await site();
  for (const p of ["/", "/hr/", "/calc/engine.js", "/media/a.mp3", "/admin/", "/account"]) {
    const r = await call(env, "GET", p, { headers: { range: "bytes=0-99" } });
    assert.equal(r.status, 302, p); assert.equal(r.headers.get("location"), ORIGIN + "/login", p);
    assert.ok(!r.text.includes("private"), p);
  }
  for (const p of ["/api/files", "/api/admin/users", "/api/admin/overview", "/api/me", "/api/sessions", "/api/q/first"])
    assert.equal((await call(env, "GET", p)).status, 401, p);
  const fake = await call(env, "GET", "/", { cookie: "__Host-mc=" + Buffer.from(ADMIN).toString("base64url") + "." + "A".repeat(43) });
  assert.equal(fake.status, 302, "a made-up token is not a session");
});

test("open redirect: the login page and the login answer never send anyone elsewhere", async () => {
  const env = await site();
  const r = await call(env, "GET", "/login?next=https://evil.test/");
  assert.equal(r.headers.get("location"), null);
  const l = await call(env, "POST", "/api/login?next=https://evil.test/", { body: { email: USER, password: PW[USER] } });
  assert.equal(l.status, 200); assert.equal(l.headers.get("location"), null); assert.ok(!l.text.includes("evil"));
  assert.equal((await call(env, "GET", "//evil.test/")).headers.get("location"), ORIGIN + "/login");
});

test("vertical escalation: a user cannot reach any admin route", async () => {
  const env = await site(), c = await login(env, USER);
  assert.equal((await call(env, "GET", "/api/admin/users", { cookie: c })).status, 403);
  assert.equal((await call(env, "GET", "/api/admin/overview", { cookie: c })).status, 403);
  assert.equal((await call(env, "POST", "/api/admin/users", { cookie: c, body: { action: "edit", email: USER, role: "admin" } })).status, 403);
  assert.equal((await call(env, "POST", "/api/admin/answers", { cookie: c, body: { q: "first", email: OTHER, confirm: OTHER } })).status, 403);
  assert.equal((await call(env, "GET", "/admin/", { cookie: c })).status, 403);
  const me = await call(env, "GET", "/api/me", { cookie: c }); assert.equal(me.json.role, "user");
});

test("horizontal escalation: a user cannot see, rename or delete another user's file", async () => {
  const env = await site(), c1 = await login(env, USER), c2 = await login(env, OTHER);
  const id = "a".repeat(24);
  await env.DB.put("files", JSON.stringify({ [id]: { id, name: "x.pdf", ext: "pdf", size: 5, owner: USER, created: "2026-01-01", state: "done", chunks: 1 } }));
  await env.DB.put(`chunk:${id}:0`, new TextEncoder().encode("%PDF-").buffer, { metadata: { len: 5 } });
  assert.equal((await call(env, "GET", "/api/files/" + id, { cookie: c2 })).status, 404);
  assert.equal((await call(env, "PATCH", "/api/files/" + id, { cookie: c2, body: { name: "mine" } })).status, 404);
  assert.equal((await call(env, "DELETE", "/api/files/" + id, { cookie: c2 })).status, 404);
  assert.equal((await call(env, "GET", "/api/files", { cookie: c2 })).json.files.length, 0);
  const d = await call(env, "GET", "/api/files/" + id, { cookie: c1 });
  assert.equal(d.status, 200); assert.match(d.headers.get("content-disposition"), /^attachment;/); assert.equal(d.headers.get("x-content-type-options"), "nosniff");
  const r = await call(env, "PATCH", "/api/files/" + id, { cookie: c1, body: { name: "../../evil.exe" } });
  assert.equal(r.json.file.name, ".._.._evil.pdf", "rename keeps the extension and strips paths");
});

test("CSRF: a write from another site, without origin, or as a form post is refused", async () => {
  const env = await site(), c = await login(env, ADMIN);
  const body = { action: "edit", email: USER, role: "admin" };
  assert.equal((await call(env, "POST", "/api/admin/users", { cookie: c, body, headers: { "sec-fetch-site": "cross-site", origin: "https://evil.test" } })).status, 403);
  const noHeaders = new Headers(); // an old client sending neither Sec-Fetch-Site nor Origin
  assert.equal((await call(env, "POST", "/api/admin/users", { cookie: c, body, headers: { "sec-fetch-site": "" } })).status, 403);
  assert.equal((await call(env, "POST", "/api/admin/users", { cookie: c, raw: "action=edit", headers: { "content-type": "application/x-www-form-urlencoded" } })).status, 403);
  assert.equal((await call(env, "POST", "/api/admin/users", { cookie: c, raw: JSON.stringify(body), headers: { "content-type": "text/plain" } })).status, 403);
  assert.equal((await call(env, "POST", "/api/admin/users", { cookie: c, body, headers: { "sec-fetch-site": "", origin: ORIGIN } })).status, 200, "same origin is fine");
  void noHeaders;
});

test("enumeration and timing: unknown address, wrong password, Google-only account answer the same", async () => {
  const env = await site();
  const a = await call(env, "POST", "/api/login", { body: { email: "nobody@site.test", password: "whatever long password" } });
  const b = await call(env, "POST", "/api/login", { body: { email: USER, password: "wrong long password here" } });
  const c = await call(env, "POST", "/api/login", { body: { email: GUSER, password: "whatever long password" } });
  assert.deepEqual([a.status, b.status, c.status], [401, 401, 401]); assert.equal(a.text, b.text); assert.equal(b.text, c.text);
});

test("brute force: the account is locked after 10 failures, even for the right password; the lock grows", async () => {
  const env = await site();
  for (let i = 0; i < 10; i++) await call(env, "POST", "/api/login", { body: { email: USER, password: "wrong long password " + i } });
  const r = await call(env, "POST", "/api/login", { body: { email: USER, password: PW[USER] } });
  assert.equal(r.status, 429);
  const rec = JSON.parse(env.DB.m.get("rl:em:" + USER).v);
  assert.equal(rec.n, 10); assert.ok(rec.until - Date.now() > 14 * 6e4);
  const { nextLock } = await imp("_users.mjs");
  assert.ok(nextLock({ n: 19 }, 0).until > nextLock({ n: 10 }, 0).until, "backoff grows");
  assert.equal(nextLock({ n: 500 }, 0).until, 864e5, "at most a day");
});

test("sessions: random, server-side; logout and password change end them; no fixation", async () => {
  const env = await site();
  const c = await login(env, USER), c2 = await login(env, USER);
  assert.notEqual(c, c2, "a new token at every sign-in");
  assert.match(c, /^__Host-mc=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
  const stored = JSON.stringify(JSON.parse(env.DB.m.get("users").v));
  assert.ok(!stored.includes(c.split(".")[1]), "the token itself is not stored");
  const set = (await call(env, "POST", "/api/login", { body: { email: USER, password: PW[USER] } })).headers.get("set-cookie");
  assert.match(set, /HttpOnly/); assert.match(set, /Secure/); assert.match(set, /SameSite=Lax/); assert.match(set, /Path=\//);
  // fixation: a cookie chosen before sign-in is never accepted
  assert.equal((await call(env, "GET", "/api/me", { cookie: "__Host-mc=" + Buffer.from(USER).toString("base64url") + "." + "B".repeat(43) })).status, 401);
  // logout ends that session on the server, even if the cookie is kept
  await call(env, "GET", "/api/logout", { cookie: c });
  assert.equal((await call(env, "GET", "/api/me", { cookie: c })).status, 401);
  assert.equal((await call(env, "GET", "/api/me", { cookie: c2 })).status, 200);
  // the admin sets a password: every session of that user ends
  const a = await login(env, ADMIN);
  assert.equal((await call(env, "POST", "/api/admin/users", { cookie: a, body: { action: "edit", email: USER, password: "brand new admin set passphrase" } })).status, 200);
  assert.equal((await call(env, "GET", "/api/me", { cookie: c2 })).status, 401);
  // role change and disable end sessions too
  const c3 = (await call(env, "POST", "/api/login", { body: { email: OTHER, password: PW[OTHER] } })).cookie;
  await call(env, "POST", "/api/admin/users", { cookie: a, body: { action: "edit", email: OTHER, disabled: true } });
  assert.equal((await call(env, "GET", "/api/me", { cookie: c3 })).status, 401);
  assert.equal((await call(env, "POST", "/api/login", { body: { email: OTHER, password: PW[OTHER] } })).status, 401, "disabled cannot sign in");
});

test("must change: held on the account page until changed, then free; other sessions end", async () => {
  const env = await site(), a = await login(env, ADMIN);
  await call(env, "POST", "/api/admin/users", { cookie: a, body: { action: "edit", email: USER, mustChange: true } });
  const l = await call(env, "POST", "/api/login", { body: { email: USER, password: PW[USER] } });
  assert.equal(l.json.mustChange, true);
  const c = l.cookie;
  assert.equal((await call(env, "GET", "/", { cookie: c })).headers.get("location"), ORIGIN + "/account");
  assert.equal((await call(env, "GET", "/api/files", { cookie: c })).status, 403);
  assert.equal((await call(env, "GET", "/account", { cookie: c })).status, 200);
  assert.equal((await call(env, "POST", "/api/password", { cookie: c, body: { current: PW[USER], password: BREACHED_PW } })).json.error, "breached");
  assert.equal((await call(env, "POST", "/api/password", { cookie: c, body: { current: PW[USER], password: "short" } })).json.error, "short");
  const ok = await call(env, "POST", "/api/password", { cookie: c, body: { current: PW[USER], password: "a much better passphrase now" } });
  assert.equal(ok.status, 200);
  assert.equal((await call(env, "GET", "/api/me", { cookie: c })).status, 401, "the old session ended");
  const me = await call(env, "GET", "/api/me", { cookie: ok.cookie });
  assert.equal(me.json.mustChange, false);
  assert.equal((await call(env, "GET", "/api/files", { cookie: ok.cookie })).status, 200);
});

test("admin rules on the server: last admin, one sign-in method, breached passwords, audit without passwords", async () => {
  const env = await site(), a = await login(env, ADMIN);
  const post = (body) => call(env, "POST", "/api/admin/users", { cookie: a, body });
  assert.equal((await post({ action: "edit", email: ADMIN, role: "user" })).status, 400);
  assert.equal((await post({ action: "edit", email: ADMIN, disabled: true })).status, 400);
  assert.equal((await post({ action: "delete", email: ADMIN, confirm: ADMIN })).status, 400);
  assert.equal((await post({ action: "edit", email: USER, google: false, pwAllowed: false })).status, 400);
  assert.equal((await post({ action: "add", email: "n@site.test", pwAllowed: true, password: BREACHED_PW })).status, 400);
  assert.equal((await post({ action: "edit", email: USER, newEmail: OTHER })).status, 400, "email must stay unique");
  const ok = await post({ action: "add", email: "n@site.test", name: "<img src=x onerror=alert(1)>", lang: "hr", pwAllowed: true, password: "a fine new passphrase here", mustChange: true });
  assert.equal(ok.status, 200); assert.equal(ok.json.user.lang, "hr"); assert.equal(ok.json.user.mustChange, true);
  assert.ok(!("hash" in ok.json.user) && !("salt" in ok.json.user) && !("sessions" in ok.json.user && ok.json.user.sessions.some((s) => "h" in s)));
  const log = (await call(env, "GET", "/api/admin/overview", { cookie: a })).json.audit;
  assert.ok(log.length >= 1); assert.ok(!JSON.stringify(log).includes("passphrase"), "no password in the audit");
  const list = (await call(env, "GET", "/api/admin/users", { cookie: a })).text;
  assert.ok(!/"hash"|"salt"|"h":/.test(list), "no hashes leave the server");
});

test("Google ID token: forged, wrong audience, expired, unverified email are refused; a good one signs in", async () => {
  const env = await site(), now = Math.floor(Date.now() / 1000);
  const good = { iss: "https://accounts.google.com", aud: lib.GOOGLE_CLIENT_ID, sub: "123", email: USER, email_verified: true, iat: now, exp: now + 3600 };
  const g = (credential) => call(env, "POST", "/api/google", { body: { credential } });
  assert.equal((await g(await idToken(good, evil.privateKey))).status, 401, "signed by someone else");
  assert.equal((await g(await idToken({ ...good, aud: "other" }))).status, 401, "other audience");
  assert.equal((await g(await idToken({ ...good, iss: "evil.test" }))).status, 401, "other issuer");
  assert.equal((await g(await idToken({ ...good, exp: now - 120 }))).status, 401, "expired");
  assert.equal((await g(await idToken({ ...good, email_verified: false }))).status, 401, "email not verified");
  assert.equal((await g("not.a.token")).status, 401);
  const none = b64u(JSON.stringify({ alg: "none" })) + "." + b64u(JSON.stringify(good)) + ".";
  assert.equal((await g(none)).status, 401, "alg none");
  assert.equal((await g(await idToken({ ...good, email: "nobody@site.test" }))).json.error, "notcreated");
  const ok = await g(await idToken(good)); assert.equal(ok.status, 200);
  assert.equal((await g(await idToken({ ...good, sub: "999" }))).status, 401, "another Google account with the same address");
  const a = await login(env, ADMIN);
  await call(env, "POST", "/api/admin/users", { cookie: a, body: { action: "edit", email: USER, google: false } });
  assert.equal((await g(await idToken(good))).json.error, "nogoogle", "Google switched off");
});

test("oversized bodies and path tricks", async () => {
  const env = await site(), c = await login(env, USER);
  const big = "x".repeat(300 * 1024);
  assert.equal((await call(env, "POST", "/api/sessions", { cookie: c, raw: JSON.stringify({ id: big }), headers: { "content-type": "application/json" } })).status, 413);
  for (const p of ["/%2e%2e/users", "/../users", "/site:/index.html", "/api/files/..%2f..%2fusers"]) {
    const r = await call(env, "GET", p, { cookie: c });
    assert.ok(!r.text.includes(PW[USER]) && !r.text.includes('"salt"'), p);
  }
});

test("security headers on every answer; inline script only by its hash", async () => {
  const env = await site(), c = await login(env, USER);
  const r = await call(env, "GET", "/", { cookie: c });
  assert.equal(r.status, 200);
  const csp = r.headers.get("content-security-policy");
  assert.match(csp, /script-src 'self' https:\/\/accounts\.google\.com\/gsi\/client 'sha256-[A-Za-z0-9+/=]+'/);
  assert.ok(!/script-src[^;]*'unsafe-inline'/.test(csp)); assert.match(csp, /frame-ancestors 'none'/); assert.match(csp, /object-src 'none'/);
  for (const [h, v] of [["x-frame-options", "DENY"], ["x-content-type-options", "nosniff"], ["referrer-policy", "strict-origin-when-cross-origin"]]) assert.equal(r.headers.get(h), v);
  assert.match(r.headers.get("strict-transport-security"), /max-age=63072000/);
  const l = await call(env, "GET", "/login"); assert.match(l.headers.get("content-security-policy"), /default-src 'self'/);
});

test("storage: one key per user; two saves at once keep both; the old single value is only read; a delete stays deleted", async () => {
  const env = await site(), a = await login(env, ADMIN);
  assert.ok(env.DB.m.has("u:" + ADMIN), "sign-in wrote the user's own key");
  const before = env.DB.m.get("users").v;
  await Promise.all([
    call(env, "POST", "/api/admin/users", { cookie: a, body: { action: "edit", email: USER, lang: "hr" } }),
    call(env, "POST", "/api/lang", { cookie: await login(env, OTHER), body: { lang: "hr" } }),
  ]);
  const users = await lib.getUsers(env);
  assert.equal(users[USER].lang, "hr"); assert.equal(users[OTHER].lang, "hr");
  assert.equal(env.DB.m.get("users").v, before, "the old value is never written");
  assert.equal((await call(env, "POST", "/api/admin/users", { cookie: a, body: { action: "delete", email: OTHER, confirm: OTHER } })).status, 200);
  assert.equal(await lib.getUser(env, OTHER), null, "not brought back from the old value");
  assert.equal((await call(env, "POST", "/api/login", { body: { email: OTHER, password: PW[OTHER] } })).status, 401);
  assert.deepEqual(JSON.parse(env.DB.m.get("uidx").v), [ADMIN, GUSER, USER].sort());
});

test("the film page: a signed-out request for the film, its subtitles or its page is refused; signed in it plays with byte ranges", async () => {
  const env = await site();
  const chunk = 1000, film = new Uint8Array(2500).map((_, i) => i % 251);
  for (let i = 0; i * chunk < film.length; i++) await env.DB.put(`site:/media/films/one/lesson-v6.en.mp4#${i}`, film.slice(i * chunk, (i + 1) * chunk).buffer);
  await env.DB.put("site:/media/films/one/lesson-v6.en.mp4", new ArrayBuffer(0), { metadata: { type: "video/mp4", parts: 3, size: film.length, chunk } });
  await env.DB.put("site:/media/films/one/lesson.en.vtt", "WEBVTT\n\n00:00.000 --> 00:01.000\nprivate line", { metadata: { type: "text/vtt; charset=utf-8" } });
  await env.DB.put("site:/film/one/index.html", "<!doctype html><p>private film page</p>", { metadata: { type: "text/html; charset=utf-8" } });
  for (const p of ["/media/films/one/lesson-v6.en.mp4", "/media/films/one/lesson.en.vtt", "/film/one/", "/hr/film/one/"]) {
    for (const range of ["bytes=0-99", "bytes=1500-", ""]) {
      const r = await call(env, "GET", p, { headers: range ? { range } : {} });
      assert.equal(r.status, 302, p + " " + range); assert.equal(r.headers.get("location"), ORIGIN + "/login", p);
      assert.ok(!r.text.includes("private"), p); assert.equal(r.headers.get("content-range"), null, p);
    }
    const head = await call(env, "HEAD", p);
    assert.equal(head.status, 302, "HEAD " + p);
  }
  const cookie = await login(env, USER);
  const r = await call(env, "GET", "/media/films/one/lesson-v6.en.mp4", { cookie, headers: { range: "bytes=900-1099" } });
  assert.equal(r.status, 206); assert.equal(r.headers.get("content-range"), "bytes 900-1099/2500"); assert.equal(r.headers.get("content-length"), "200");
  const page = await call(env, "GET", "/film/one/", { cookie }); assert.equal(page.status, 200); assert.ok(page.text.includes("private film page"));
});

test("the articles page: refused without a session in both languages; served with one", async () => {
  const env = await site();
  for (const p of ["/articles/", "/hr/articles/"]) await env.DB.put("site:" + p + "index.html", "<!doctype html><p>private articles</p>", { metadata: { type: "text/html; charset=utf-8" } });
  for (const p of ["/articles/", "/hr/articles/", "/articles/index.html"]) {
    const r = await call(env, "GET", p);
    assert.equal(r.status, 302, p); assert.equal(r.headers.get("location"), ORIGIN + "/login", p); assert.ok(!r.text.includes("private"), p);
  }
  const cookie = await login(env, USER);
  const r = await call(env, "GET", "/articles/", { cookie }); assert.equal(r.status, 200); assert.ok(r.text.includes("private articles"));
});

test("the compare pictures (the map-service view is licensed for the signed-in site only): refused without a session, every size", async () => {
  const env = await site();
  const keys = ["/img/above/earth_16x9_960_en.jpg", "/img/above/earth_16x9_2400_hr.jpg", "/img/above/earth_4x5_640_en.jpg", "/img/above/earth_4x5_1440_hr.jpg", "/img/above/photo_4x5_1080_en.jpg"];
  for (const k of keys) await env.DB.put("site:" + k, new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]).buffer, { metadata: { type: "image/jpeg" } });
  for (const k of keys) {
    for (const q of ["", "?v=1"]) {
      const r = await call(env, "GET", k + q, { headers: { range: "bytes=0-3" } });
      assert.equal(r.status, 302, k); assert.equal(r.headers.get("location"), ORIGIN + "/login", k); assert.equal(r.headers.get("content-type")?.startsWith("image/") ?? false, false, k);
    }
  }
  const cookie = await login(env, USER);
  const ok = await call(env, "GET", keys[0], { cookie }); assert.equal(ok.status, 200); assert.equal(ok.headers.get("content-type"), "image/jpeg");
});

test("the tour: its episode, voice, host pictures and the place API are refused without a session", async () => {
  const env = await site();
  const keys = [["/media/guide.en.json", "application/json"], ["/media/guide.hr.mp3", "audio/mpeg"], ["/img/host/b/talk.jpg", "image/jpeg"], ["/img/host/b/wave.jpg", "image/jpeg"]];
  for (const [k, t] of keys) await env.DB.put("site:" + k, "private tour", { metadata: { type: t } });
  for (const [k] of keys) for (const q of ["", "?v=1"]) {
    const r = await call(env, "GET", k + q, { headers: { range: "bytes=0-3" } });
    assert.equal(r.status, 302, k); assert.equal(r.headers.get("location"), ORIGIN + "/login", k); assert.ok(!r.text.includes("private"), k);
  }
  for (const m of ["GET", "POST"]) { const r = await call(env, m, "/api/tour", { body: m === "POST" ? { s: 3 } : undefined }); assert.ok(r.status === 401 || r.status === 302, m + " " + r.status); }
  const cookie = await login(env, USER);
  const ok = await call(env, "GET", "/media/guide.en.json", { cookie }); assert.equal(ok.status, 200);
});

test("the tour: the place is saved on the account (every device), the open-first switch persists, bad input and other sites refused", async () => {
  const env = await site();
  const a = await login(env, USER), b = await login(env, USER), o = await login(env, OTHER);
  let r = await call(env, "GET", "/api/tour", { cookie: a }); assert.equal(r.status, 200); assert.deepEqual(r.json, { pos: null, first: true });
  r = await call(env, "POST", "/api/tour", { cookie: a, body: { s: 7 } }); assert.equal(r.status, 200); assert.equal(r.json.pos.s, 7);
  r = await call(env, "GET", "/api/tour", { cookie: b }); assert.equal(r.json.pos.s, 7, "the second device continues at the same scene");
  r = await call(env, "GET", "/api/tour", { cookie: o }); assert.equal(r.json.pos, null, "another user has their own place");
  r = await call(env, "POST", "/api/tour", { cookie: a, body: { first: false } }); assert.equal(r.json.first, false);
  r = await call(env, "GET", "/api/tour", { cookie: b }); assert.equal(r.json.first, false); assert.equal(r.json.pos.s, 7);
  for (const bad of [{ s: -1 }, { s: 1.5 }, { s: "3" }, { s: 1e9 }, { first: "no" }, {}]) {
    r = await call(env, "POST", "/api/tour", { cookie: a, body: bad }); assert.equal(r.status, 400, JSON.stringify(bad));
  }
  r = await call(env, "POST", "/api/tour", { cookie: a, body: { s: 1 }, headers: { "sec-fetch-site": "cross-site", origin: "https://evil.test" } });
  assert.equal(r.status, 403); assert.equal((await call(env, "GET", "/api/tour", { cookie: a })).json.pos.s, 7);
  r = await call(env, "POST", "/api/tour", { cookie: a, body: { reset: true } }); assert.equal(r.json.pos, null); assert.equal(r.json.first, false);
  const u = JSON.parse(JSON.stringify(await lib.getUser(env, USER))); assert.ok(!JSON.stringify(u.tour || {}).includes("@"));
});

test("the tour: a question answered inside the tour is stored exactly like one answered on the questionnaire page", async () => {
  const env = await site();
  const def = { id: "first", title: "Q", sections: [{ id: "s", title: "S", questions: [{ id: "bio_facts", type: "long", label: "L" }] }] };
  await env.DB.put("site:/questionnaires/first.json", JSON.stringify(def), { metadata: { type: "application/json" } });
  const cookie = await login(env, USER);
  // the tour's question wait mounts the same form module (QForm) and saves with the same request as the page
  let r = await call(env, "PUT", "/api/q/first", { cookie, body: { qid: "bio_facts", value: "Answered in the tour", lang: "hr" } });
  assert.equal(r.status, 200);
  r = await call(env, "GET", "/api/q/first", { cookie }); assert.equal(r.json.answers.bio_facts.v, "Answered in the tour");
  const idx = await env.DB.get("ansidx", "json"); assert.equal(idx["first|" + USER].answered, 1);
});

test("the tour never plays sound before the first tap: no autoplay in the player, the start is a button", async () => {
  const fs = await import("node:fs");
  const js = fs.readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "public", "vendor", "pod-core.js"), "utf8");
  assert.ok(!/autoplay/i.test(js));
  const PJ = process.env.PODCAST_JS;
  if (PJ && fs.existsSync(PJ)) {
    const p = fs.readFileSync(PJ, "utf8");
    assert.ok(!/autoplay/i.test(p), "no autoplay attribute");
    assert.match(p, /<audio preload="metadata"/);
    // every play() of the guide's own voice is inside a handler (a tap, a key, Continue), never at load
    const calls = [...p.matchAll(/\bplay\(\)/g)].length; assert.ok(calls > 0);
    assert.ok(!/startCard\(\);\s*play\(\)/.test(p));
  }
});
