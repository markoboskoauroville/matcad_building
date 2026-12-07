import { cookieFor, endSession } from "../_lib.js";
// GET from our own pages (the menu link) or POST: the session ends on the server, the cookie is cleared.
// A GET started by another site does nothing but go to the login page.
export async function onRequest({ request, env }) {
  const sfs = request.headers.get("sec-fetch-site");
  if (request.method === "POST" || !sfs || sfs === "same-origin" || sfs === "none") await endSession(env, request);
  return new Response(null, { status: 302, headers: { location: new URL(request.url).origin + "/login", "set-cookie": cookieFor("", 0), "cache-control": "no-store", "clear-site-data": '"cache"' } });
}
