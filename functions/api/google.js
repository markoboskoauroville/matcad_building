import { getUsers, googleIdToken, loginResponse, json, contact, throttled, failed, TOO_MANY, canGoogle } from "../_lib.js";
// POST {credential}: the ID token from Sign in with Google. Google signs in ONLY an address that already is a user here,
// with Google sign-in switched on. The Google account id (sub) is remembered at the first sign-in and must match afterwards.
export async function onRequestPost({ request, env }) {
  const { credential = "" } = await request.json().catch(() => ({}));
  if (await throttled(env, request, "google")) return json({ error: TOO_MANY }, 429);
  const g = await googleIdToken(credential);
  if (!g) { await failed(env, request, "google"); return json({ error: "Google sign-in failed." }, 401); }
  const users = await getUsers(env), u = users[g.email];
  if (!u || u.disabled) return json({ error: "notcreated", contact: contact(env), email: g.email }, 403);
  if (!canGoogle(u)) return json({ error: "nogoogle" }, 403);
  if (u.googleSub && u.googleSub !== g.sub) return json({ error: "Google sign-in failed." }, 401);
  u.googleSub = g.sub;
  return loginResponse(env, request, users, u, "google");
}
