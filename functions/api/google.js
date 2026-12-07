import { getUsers, googleEmail, loginResponse, json, contact, limited, fail, rlKeys } from "../_lib.js";
// Google logs in ONLY an address that already is a user here.
export async function onRequestPost({ request, env }) {
  const { access_token = "" } = await request.json().catch(() => ({}));
  const keys = rlKeys(request, "google");
  if (await limited(env, keys.slice(0, 1))) return json({ error: "Too many tries. Please wait 15 minutes and try again." }, 429);
  const email = await googleEmail(access_token);
  if (!email) { await fail(env, keys.slice(0, 1)); return json({ error: "Google sign-in failed." }, 401); }
  const users = await getUsers(env), u = users[email];
  if (!u || u.disabled)
    return json({ error: "notcreated", contact: contact(env), email }, 403);
  return loginResponse(env, users, u, "google");
}
