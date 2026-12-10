// Everything is behind the login except the login page. /admin and /api/admin/* only for an admin.
// After login, pages and media come from KV ("site:<path>"); the static files of this repository are only the login, admin and scripts.
import { readSession, json, NOSTORE, content, partsBody, countWrites } from "./_lib.js";
import { mustChangeAllows, writeAllowed } from "./_users.mjs";
const OPEN = new Set(["/login", "/login.html", "/api/login", "/api/google", "/style.css", "/login.js", "/favicon.svg", "/robots.txt"]);
const OPEN_PREFIX = ["/api/export"];   // these check their own secret
// Content Security Policy: scripts only from this site and Google's sign-in library; no inline script except the exact ones the
// private pages carry, allowed by their SHA-256 (computed below when such a page is served); no plugins, no framing, no foreign forms.
const GSI = "https://accounts.google.com/gsi/";
export const csp = (hashes = []) => [
  "default-src 'self'", `script-src 'self' ${GSI}client${hashes.map((h) => ` 'sha256-${h}'`).join("")}`,
  `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com ${GSI}style`, "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://*.googleusercontent.com", "media-src 'self' blob:", `connect-src 'self' ${GSI}`, `frame-src ${GSI}`,
  "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");
const SEC = {
  "content-security-policy": csp(), "x-frame-options": "DENY", "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin",   // Google sign-in checks the origin from the Referer: only the origin leaves, never the path
  "strict-transport-security": "max-age=63072000; includeSubDomains", "x-robots-tag": "noindex, nofollow",
  "cross-origin-opener-policy": "same-origin-allow-popups", "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
};
const withSec = (res, extra = {}) => { const out = new Response(res.body, res); for (const [k, v] of Object.entries({ ...SEC, ...extra })) out.headers.set(k, v); return out; };
const MAX_BODY = 256 * 1024;   // a JSON request; upload parts (PUT /api/files/<id>) have their own exact size check
async function inlineHashes(buf) {
  const html = new TextDecoder().decode(buf), out = [];
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)) {
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(m[1])));
    out.push(btoa(String.fromCharCode(...d)));
  }
  return out;
}
// counts the site's own KV writes: the binding is wrapped once per isolate (the next handlers see the same env object);
// at the end of a request that wrote, the pending count is added to "kvw:<day>" (one more write). If the binding cannot be wrapped,
// nothing is counted and the admin page says so.
let pending = 0;
// The language of a signed-in user who has not chosen one yet: the plain "lang" cookie (set by /api/lang), else the browser's first language.
function langOf(request) {
  const m = /(?:^|;\s*)lang=(en|hr)\b/.exec(request.headers.get("cookie") || "");
  if (m) return m[1];
  return /^\s*hr\b/i.test(request.headers.get("accept-language") || "") ? "hr" : "en";
}
function wrap(env) {
  if (!env.DB || env.DB.__counted) return;
  const db = env.DB;
  try {
    env.DB = new Proxy(db, { get(t, k) { if (k === "__counted") return true; if (k === "__raw") return t; const f = t[k]; if (typeof f !== "function") return f;
      return k === "put" || k === "delete" ? (...a) => { pending++; return f.apply(t, a); } : f.bind(t); } });
  } catch (_) { /* read-only env */ }
}
export async function onRequest(ctx) {
  wrap(ctx.env);
  const res = await handle(ctx);
  if (pending && ctx.waitUntil) { const n = pending; pending = 0; ctx.waitUntil(countWrites(ctx.env, n).catch(() => {})); }
  return res;
}
async function handle(ctx) {
  const { request, env } = ctx;
  const url = new URL(request.url);
  const p = url.pathname;
  // /api/v1/*: for programs. Signed by an access key in the Authorization header, which no other site can make a browser send,
  // so the same-site rule for writes does not apply to it; the handler checks the key itself and takes no cookie.
  const keyed = p.startsWith("/api/v1/") && /^Bearer [A-Za-z0-9_-]{30,80}$/.test(request.headers.get("authorization") || "");
  const bad = keyed ? null : writeAllowed(request.method, request.headers, url.origin);   // CSRF: every write from this site's own pages only
  if (bad) return withSec(json({ error: bad === "origin" ? "This request did not come from this site." : "Wrong request type." }, 403));
  if (!["GET", "HEAD", "OPTIONS", "DELETE"].includes(request.method) && !(request.method === "PUT" && /^\/api\/files\/[0-9a-f]{24}$/.test(p))) {
    const len = Number(request.headers.get("content-length"));
    if (len > MAX_BODY) return withSec(json({ error: "Too large." }, 413));
  }
  if (p.startsWith("/api/v1/")) return keyed ? withSec(await ctx.next(), NOSTORE) : withSec(json({ error: "This address is for programs: send your access key as  Authorization: Bearer <key>." }, 401));
  if (OPEN.has(p) || OPEN_PREFIX.some((x) => p === x || p.startsWith(x + "/"))) return withSec(await ctx.next(), NOSTORE);
  const who = await readSession(env, request, ctx);
  if (!who) {
    if (p.startsWith("/api/") || p === "/say") return withSec(json({ error: "login" }, 401));
    return withSec(new Response(null, { status: 302, headers: { location: `${url.origin}/login`, ...NOSTORE } }));
  }
  if (who.mustChange && !mustChangeAllows(p)) {   // a password change is due: nothing else until it is done
    if (p.startsWith("/api/") || p === "/say") return withSec(json({ error: "mustchange" }, 403));
    return withSec(new Response(null, { status: 302, headers: { location: `${url.origin}/account`, ...NOSTORE } }));
  }
  const adminArea = p === "/admin" || p.startsWith("/admin/") || p.startsWith("/api/admin/");
  if (adminArea && who.role !== "admin")
    return withSec(p.startsWith("/api/") ? json({ error: "admin only" }, 403) : new Response("Forbidden", { status: 403, headers: NOSTORE }));
  ctx.data.who = who;
  if ((request.method === "GET" || request.method === "HEAD") && !p.startsWith("/api/") && !adminArea && p !== "/account" && p !== "/account.html") {
    // pages in the user's language: /x/ (English) and /hr/x/ (Croatian)
    const isPage = p.endsWith("/") || !/\.[a-z0-9]+$/i.test(p);
    if (isPage) {
      const want = who.lang || langOf(request), isHr = p === "/hr" || p.startsWith("/hr/");
      if (want === "hr" && !isHr) return withSec(Response.redirect(`${url.origin}/hr${p === "/" ? "/" : p}${url.search}`, 302), NOSTORE);
      if (want === "en" && isHr) return withSec(Response.redirect(`${url.origin}${p.slice(3) || "/"}${url.search}`, 302), NOSTORE);
    }
    const path = isPage ? (p.endsWith("/") ? p : p + "/") + "index.html" : p;
    const c = await content(env, path);
    if (c && c.parts) return withSec(await rangedParts(env, c, request), {});
    if (c) {
      const res = new Response(request.method === "HEAD" ? null : c.body, { headers: { "content-type": c.type, "content-length": String(c.body.byteLength) } });
      if (/^(audio|video)\//.test(c.type)) return withSec(ranged(c.body, c.type, request.headers.get("range")));
      if (/^text\/html/.test(c.type)) return withSec(res, { ...NOSTORE, "content-security-policy": csp(await inlineHashes(c.body)) });
      return withSec(res, NOSTORE);
    }
  }
  return withSec(await ctx.next(), NOSTORE);
}

// Audio and video must answer byte ranges or the browser cannot seek.
function ranged(buf, type, range) {
  const h = new Headers({ "content-type": type, "accept-ranges": "bytes", "cache-control": "private, max-age=3600" });
  const size = buf.byteLength, m = /^bytes=(\d*)-(\d*)$/.exec(range || "");
  if (!m) { h.set("content-length", String(size)); return new Response(buf, { status: 200, headers: h }); }
  let start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  let end = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) { h.set("content-range", `bytes */${size}`); return new Response(null, { status: 416, headers: h }); }
  h.set("content-range", `bytes ${start}-${end}/${size}`); h.set("content-length", String(end - start + 1));
  return new Response(new Uint8Array(buf, start, end - start + 1), { status: 206, headers: h });
}

async function rangedParts(env, c, request) {
  const h = new Headers({ "content-type": c.type, "accept-ranges": "bytes", "cache-control": "private, max-age=3600" });
  const size = c.size, m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (!m) { h.set("content-length", String(size)); return new Response(request.method === "HEAD" ? null : await partsBody(env, c, 0, size - 1), { status: 200, headers: h }); }
  let start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  let end = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), size - 1) : size - 1;
  end = Math.min(end, start + 8 * 1024 * 1024 - 1);   // at most 8 MB per answer; the player asks for the rest
  if (start >= size || start > end) { h.set("content-range", `bytes */${size}`); return new Response(null, { status: 416, headers: h }); }
  h.set("content-range", `bytes ${start}-${end}/${size}`); h.set("content-length", String(end - start + 1));
  return new Response(await partsBody(env, c, start, end), { status: 206, headers: h });
}
