// Users, passwords, sessions, Google, rate limit. Everything lives in the KV binding DB.
// KV keys: "users" = {email: user}; "files" = {id: file meta}; "chunk:<id>:<n>" = upload bytes; "rl:<what>" = failed-login counters;
// "site:<path>" = the pages and media shown after login (written by the content push, never in this repository).
// A user: {email, name, role: "admin"|"user", lang, disabled, google, pwAllowed, mustChange, salt, hash, iter, sv, created, lastLogin, lastVia}
// (the rules for changing them are in _users.mjs).
// Passwords: PBKDF2-SHA256, 100000 iterations (the Workers maximum), 16-byte random salt; the plain password is never stored or logged.
export const GOOGLE_CLIENT_ID = "260195292447-iucr95n1oc2burmm9o598ilh43vhompd.apps.googleusercontent.com"; // "Mantra pages" (gmail-login.md)
export const contact = (env) => env.CONTACT || "";   // the address shown to a Google account that has no user here
export const ITER = 100000;
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (h) => new Uint8Array((h.match(/../g) || []).map((x) => parseInt(x, 16)));
export const NOSTORE = { "cache-control": "private, no-store" };
export const json = (d, status = 200, h = {}) =>
  new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", ...NOSTORE, ...h } });
export const normEmail = (e) => String(e || "").trim().toLowerCase();
export const validEmail = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e);

// One KV key per user ("u:<email>") and an index "uidx" = [emails], so two saves of different users never overwrite each other.
// Before the first save in this scheme everything lived in one value "users"; it is still read as a fallback and never written again.
const ukey = (e) => "u:" + e;
async function legacy(env) { return (await env.DB.get("users", "json")) || {}; }
async function index(env) {
  const i = await env.DB.get("uidx", "json");
  return i || Object.keys(await legacy(env));
}
export async function getUser(env, email) {
  if (!email) return null;
  const u = await env.DB.get(ukey(email), "json");
  if (u) return u;
  const i = await env.DB.get("uidx", "json");
  if (i && !i.includes(email)) return null;   // deleted after the move
  return (await legacy(env))[email] || null;
}
export async function getUsers(env) {
  const list = await Promise.all((await index(env)).map((e) => getUser(env, e)));
  return Object.fromEntries(list.filter(Boolean).map((u) => [u.email, u]));
}
export async function putUser(env, u) { await env.DB.put(ukey(u.email), JSON.stringify(u)); }
// write only what changed between two maps of users (rules work on the whole map: last admin, unique email)
export async function saveUsers(env, before, after) {
  for (const [e, u] of Object.entries(after)) if (JSON.stringify(before[e]) !== JSON.stringify(u)) await putUser(env, u);
  const gone = Object.keys(before).filter((e) => !after[e]);
  for (const e of gone) await env.DB.delete(ukey(e));
  const keys = Object.keys(after).sort();
  const old = await env.DB.get("uidx", "json");
  if (!old || gone.length || keys.some((e) => !old.includes(e))) await env.DB.put("uidx", JSON.stringify(keys));
}
import { addSession, findSession, dropSession, isLocked, nextLock, ABS, canPassword as canPw } from "./_users.mjs";
export { publicUser, canGoogle, canPassword } from "./_users.mjs";
// the hashing the user rules are given: a new salt each time, never the password itself
export async function hashPw(password) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, iter: ITER, hash: await pbkdf2(password, salt, ITER) };
}
export const verifyPw = (u, p) => checkPassword(u, p);
// audit: the last 200 admin actions in KV "audit" (who, what, when; never a password)
export async function audit(env, who, what) {   // append-only: no route removes or edits a line
  if (!what) return;
  const a = (await env.DB.get("audit", "json")) || [];
  a.push({ t: new Date().toISOString(), who, what }); await env.DB.put("audit", JSON.stringify(a.slice(-200)));
}

export async function pbkdf2(password, saltHex, iter = ITER) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(saltHex), iterations: iter }, key, 256));
}
export async function setPassword(user, password) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  user.salt = salt; user.iter = ITER; user.hash = await pbkdf2(password, salt, ITER); user.sv = (user.sv || 0) + 1;
}
const same = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
export async function checkPassword(user, password) {
  if (!user || !user.hash || !user.salt) { await pbkdf2(password || "x", "00".repeat(16)); return false; } // same time either way
  return same(await pbkdf2(password, user.salt, user.iter || ITER), user.hash);
}

// ---- sessions (OWASP Session Management): cookie "__Host-mc=<email in base64url>.<256-bit random token>", HttpOnly, Secure,
// SameSite=Lax, Path=/; the server keeps only SHA-256(token) on the user (u.sessions), with absolute and idle limits (_users.mjs).
// A new token at every sign-in; all of a user's sessions end on a password, role or email change, on disable and on "sign out everywhere".
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => { try { return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))); } catch (_) { return null; } };
export const sha256hex = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
export const cookieFor = (v, maxAge) => `__Host-mc=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const cookieToken = (request) => {
  const m = (request.headers.get("cookie") || "").match(/(?:^|;\s*)__Host-mc=([A-Za-z0-9_-]{2,400})\.([A-Za-z0-9_-]{43})(?:;|$)/);
  return m ? { email: unb64u(m[1]), token: m[2] } : null;
};
export async function newSession(user, request, via) {
  const token = b64u(crypto.getRandomValues(new Uint8Array(32)));
  addSession(user, await sha256hex(token), Date.now(), request.headers.get("user-agent"), via);
  return cookieFor(`${b64u(enc.encode(user.email))}.${token}`, Math.round(ABS / 1000));
}
// who is signed in, or null. ctx.waitUntil gets the "seen" write when it is due.
export async function readSession(env, request, ctx) {
  const c = cookieToken(request); if (!c || !c.email) return null;
  const u = await getUser(env, c.email);
  const h = await sha256hex(c.token), f = findSession(u, h, Date.now());
  if (!f) return null;
  if (f.touch && ctx && ctx.waitUntil) { f.s.s = Date.now(); ctx.waitUntil(putUser(env, u)); }
  return { email: u.email, name: u.name, role: u.role, lang: u.lang || null, mustChange: !!u.mustChange, pw: canPw(u), sid: h };
}
export async function endSession(env, request) {
  const c = cookieToken(request); if (!c || !c.email) return;
  const u = await getUser(env, c.email); if (!u) return;
  const h = await sha256hex(c.token);
  if ((u.sessions || []).some((s) => s.h === h)) { dropSession(u, h); await putUser(env, u); }
}
export async function loginResponse(env, request, user, via, password) {
  if (password && (user.iter || 0) < ITER) Object.assign(user, await hashPw(password));   // older, weaker hashes are renewed at sign-in
  user.lastLogin = new Date().toISOString(); user.lastVia = via;
  const cookie = await newSession(user, request, via);
  await putUser(env, user);
  return json({ ok: true, name: user.name, role: user.role, mustChange: !!user.mustChange }, 200, { "set-cookie": cookie });
}

// ---- Google: the ID token (JWT) from Sign in with Google is checked here: RS256 signature against Google's keys, iss, aud, exp,
// email_verified (Google, "Verify the Google ID token on your server side"). Google's key set is cached as its Cache-Control says.
let JWKS = { at: 0, keys: [] };
async function googleKeys(force) {
  if (!force && JWKS.keys.length && Date.now() < JWKS.at) return JWKS.keys;
  const r = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!r.ok) return JWKS.keys;
  const age = Number(((r.headers.get("cache-control") || "").match(/max-age=(\d+)/) || [])[1]) || 3600;
  JWKS = { at: Date.now() + age * 1000, keys: (await r.json()).keys || [] };
  return JWKS.keys;
}
export async function googleIdToken(jwt, clientId = GOOGLE_CLIENT_ID) {
  const parts = String(jwt || "").split(".");
  if (parts.length !== 3 || jwt.length > 4096) return null;
  let head, claims;
  try { head = JSON.parse(unb64u(parts[0])); claims = JSON.parse(unb64u(parts[1])); } catch (_) { return null; }
  if (!head || head.alg !== "RS256" || !claims) return null;
  let jwk = (await googleKeys()).find((k) => k.kid === head.kid);
  if (!jwk) jwk = (await googleKeys(true)).find((k) => k.kid === head.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const sig = Uint8Array.from(atob(parts[2].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, enc.encode(parts[0] + "." + parts[1])))) return null;
  const now = Date.now() / 1000;
  if (!["accounts.google.com", "https://accounts.google.com"].includes(claims.iss)) return null;
  if (claims.aud !== clientId) return null;
  if (!(claims.exp > now - 30) || (claims.iat && claims.iat > now + 300)) return null;
  if (claims.email_verified !== true && claims.email_verified !== "true") return null;
  if (!claims.email || !claims.sub) return null;
  return { email: normEmail(claims.email), sub: String(claims.sub) };
}

// ---- passwords that appeared in breaches: Pwned Passwords range API, k-anonymity (only 5 hex characters of the SHA-1 leave,
// with Add-Padding). If the service does not answer in 3 s the check is skipped (the length and common-word rules still hold).
export async function breached(password) {
  try {
    const h = hex(await crypto.subtle.digest("SHA-1", enc.encode(password))).toUpperCase();
    const r = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { "add-padding": "true" }, signal: AbortSignal.timeout(3000) });
    if (!r.ok) return false;
    const rest = h.slice(5);
    return (await r.text()).split("\n").some((l) => { const [s, n] = l.trim().split(":"); return s === rest && Number(n) > 0; });
  } catch (_) { return false; }
}
export const BREACHED = "This password appears in known data breaches. Please choose another.";

// ---- throttling (OWASP Authentication): per account and per IP; the answer never says whether the account exists ----
const ipOf = (request) => request.headers.get("cf-connecting-ip") || "x";
export async function throttled(env, request, email) {
  const now = Date.now();
  const [a, b] = await Promise.all([env.DB.get("rl:em:" + email, "json"), env.DB.get("rl:ip:" + ipOf(request), "json")]);
  return isLocked(a, now) || isLocked(b, now, 30);
}
export async function failed(env, request, email) {
  const now = Date.now();
  for (const k of ["rl:em:" + email, "rl:ip:" + ipOf(request)]) {
    const r = nextLock(await env.DB.get(k, "json"), now);
    await env.DB.put(k, JSON.stringify(r), { expirationTtl: Math.max(900, Math.ceil((r.until - now) / 1000) + 60) });
  }
}
export const cleared = async (env, email) => { if (await env.DB.get("rl:em:" + email)) await env.DB.delete("rl:em:" + email); };
export const TOO_MANY = "Too many tries. Please wait and try again later, or sign in with Google.";

// ---- a small count of the site's own KV writes per UTC day, for the admin page (Cloudflare's free tier: 1000 a day) ----
export async function countWrites(env, n) {
  if (!n) return;
  const k = "kvw:" + new Date().toISOString().slice(0, 10);
  const db = env.DB.__raw || env.DB;   // the raw binding: this write is counted in the number itself
  await db.put(k, String((Number(await db.get(k)) || 0) + n + 1), { expirationTtl: 3 * 86400 });
}

// ---- the private content: "site:<path>" in KV, value = the file, metadata {type} ----
// a file bigger than one KV value is stored in parts "site:<path>#<i>"; its head carries {type, parts, size, chunk}
export async function content(env, path) {
  const r = await env.DB.getWithMetadata("site:" + path, "arrayBuffer");
  if (!r || r.value === null) return null;
  const m = r.metadata || {};
  if (m.parts) return { type: m.type, parts: m.parts, size: m.size, chunk: m.chunk, path };
  return { body: r.value, type: m.type || "application/octet-stream" };
}
export async function partsBody(env, c, start, end) {   // bytes start..end (inclusive) of a file kept in parts
  let i = Math.floor(start / c.chunk);
  const last = Math.floor(end / c.chunk);
  return new ReadableStream({ async pull(ctl) {
    if (i > last) return ctl.close();
    const b = new Uint8Array(await env.DB.get(`site:${c.path}#${i}`, "arrayBuffer"));
    const s = i === Math.floor(start / c.chunk) ? start - i * c.chunk : 0, e = i === last ? end - i * c.chunk + 1 : b.length;
    ctl.enqueue(b.subarray(s, e)); i++;
  } });
}
export async function contentJson(env, path) {
  const c = await content(env, path); if (!c) return null;
  try { return JSON.parse(new TextDecoder().decode(c.body)); } catch (_) { return null; }
}
