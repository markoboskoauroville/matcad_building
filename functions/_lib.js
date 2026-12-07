// Users, passwords, sessions, Google, rate limit. Everything lives in the KV binding DB.
// KV keys: "users" = {email: user}; "files" = {id: file meta}; "chunk:<id>:<n>" = upload bytes; "rl:<what>" = failed-login counters;
// "site:<path>" = the pages and media shown after login (written by the content push, never in this repository).
// A user: {email, name, role: "admin"|"user", lang, disabled, salt, hash, iter, sv, created, lastLogin, lastVia}.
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

export async function getUsers(env) { return (await env.DB.get("users", "json")) || {}; }
export async function putUsers(env, u) { await env.DB.put("users", JSON.stringify(u)); }
export const publicUser = (u) => ({ email: u.email, name: u.name, role: u.role, lang: u.lang || null, disabled: !!u.disabled, hasPassword: !!u.hash,
  created: u.created || null, lastLogin: u.lastLogin || null, lastVia: u.lastVia || null });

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

// ---- session: "<email>.<expiry>.<sv>.<hmac>" in an HttpOnly Secure cookie; sv changes on password reset, so old cookies die ----
async function hmac(env, text) {
  const key = await crypto.subtle.importKey("raw", enc.encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
}
const DAYS = 14;
export async function makeSession(env, user) {
  const body = `${encodeURIComponent(user.email).replace(/\./g, "%2E")}.${Date.now() + DAYS * 864e5}.${user.sv || 0}`;
  return `${body}.${await hmac(env, body)}`;
}
export async function readSession(env, request) {
  if (!env.SESSION_SECRET) return null;
  const m = (request.headers.get("cookie") || "").match(/(?:^|;\s*)__Host-mc=([^;]+)/);
  if (!m) return null;
  const p = m[1].split(".");
  if (p.length !== 4) return null;
  if (!same(await hmac(env, p.slice(0, 3).join(".")), p[3]) || Number(p[1]) < Date.now()) return null;
  const email = decodeURIComponent(p[0]);
  const u = (await getUsers(env))[email];
  if (!u || u.disabled || String(u.sv || 0) !== p[2]) return null;
  return { email, name: u.name, role: u.role, lang: u.lang || null };
}
export const cookieFor = (v, maxAge) => `__Host-mc=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
export async function loginResponse(env, users, user, via) {
  user.lastLogin = new Date().toISOString(); user.lastVia = via; users[user.email] = user; await putUsers(env, users);
  return json({ ok: true, name: user.name, role: user.role }, 200, { "set-cookie": cookieFor(await makeSession(env, user), DAYS * 86400) });
}

// ---- Google: the access token from the GIS token client is checked with Google itself (gmail-login.md) ----
export async function googleEmail(token) {
  if (!/^[\w.\-~+/]{20,4096}=*$/.test(token || "")) return null;
  const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`);
  if (!r.ok) return null;
  const t = await r.json();
  if (t.aud !== GOOGLE_CLIENT_ID && t.azp !== GOOGLE_CLIENT_ID) return null;
  if (String(t.email_verified) !== "true" || !t.email || Number(t.expires_in) <= 0) return null;
  return normEmail(t.email);
}

// ---- rate limit: 5 failures per address and 20 per IP in 15 minutes, then 429 until the window ends ----
const WINDOW = 900;
export async function limited(env, keys) {
  for (const [k, max] of keys) { const n = Number(await env.DB.get("rl:" + k)) || 0; if (n >= max) return true; }
  return false;
}
export async function fail(env, keys) {
  for (const [k] of keys) { const n = Number(await env.DB.get("rl:" + k)) || 0; await env.DB.put("rl:" + k, String(n + 1), { expirationTtl: WINDOW }); }
}
export const rlKeys = (request, email) => [["ip:" + (request.headers.get("cf-connecting-ip") || "x"), 20], ["em:" + email, 5]];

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
