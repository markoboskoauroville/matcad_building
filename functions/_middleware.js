// Everything is behind the login except the login page. /admin and /api/admin/* only for an admin.
// After login, pages and media come from KV ("site:<path>"); the static files of this repository are only the login, admin and scripts.
import { readSession, json, NOSTORE, content, partsBody } from "./_lib.js";
const OPEN = new Set(["/login", "/login.html", "/api/login", "/api/google", "/style.css", "/login.js", "/favicon.svg", "/robots.txt"]);
const OPEN_PREFIX = ["/api/export"];   // these check their own secret
const SEC = {
  "x-frame-options": "SAMEORIGIN", "x-content-type-options": "nosniff", "referrer-policy": "same-origin",
  "strict-transport-security": "max-age=31536000", "x-robots-tag": "noindex, nofollow",
};
const withSec = (res, extra = {}) => { const out = new Response(res.body, res); for (const [k, v] of Object.entries({ ...SEC, ...extra })) out.headers.set(k, v); return out; };
const langOf = (request) => {
  const c = (request.headers.get("cookie") || "").match(/(?:^|;\s*)lang=(en|hr)/);
  if (c) return c[1];
  return /^(hr|bs|sr|sh)\b/i.test(request.headers.get("accept-language") || "") ? "hr" : "en";
};

export async function onRequest(ctx) {
  const { request, env } = ctx;
  const url = new URL(request.url);
  const p = url.pathname;
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {   // a write must come from this site's own pages
    const o = request.headers.get("origin");
    if (o && o !== url.origin) return withSec(json({ error: "origin" }, 403));
  }
  if (OPEN.has(p) || OPEN_PREFIX.some((x) => p === x || p.startsWith(x + "/"))) return withSec(await ctx.next(), NOSTORE);
  const who = await readSession(env, request);
  if (!who) {
    if (p.startsWith("/api/") || p === "/say") return withSec(json({ error: "login" }, 401));
    return withSec(new Response(null, { status: 302, headers: { location: `${url.origin}/login`, ...NOSTORE } }));
  }
  const adminArea = p === "/admin" || p.startsWith("/admin/") || p.startsWith("/api/admin/");
  if (adminArea && who.role !== "admin")
    return withSec(p.startsWith("/api/") ? json({ error: "admin only" }, 403) : new Response("Forbidden", { status: 403, headers: NOSTORE }));
  ctx.data.who = who;
  if ((request.method === "GET" || request.method === "HEAD") && !p.startsWith("/api/") && !adminArea) {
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
