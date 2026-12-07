import { cookieFor } from "../_lib.js";
export async function onRequest({ request }) {
  return new Response(null, { status: 302, headers: { location: new URL(request.url).origin + "/login", "set-cookie": cookieFor("", 0), "cache-control": "no-store" } });
}
