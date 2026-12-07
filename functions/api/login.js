import { getUsers, normEmail, checkPassword, loginResponse, json, limited, fail, rlKeys } from "../_lib.js";
export async function onRequestPost({ request, env }) {
  const b = await request.json().catch(() => ({}));
  const email = normEmail(b.email), password = String(b.password || "");
  if (!email || !password || password.length > 200) return json({ error: "Please enter your email and password." }, 400);
  const keys = rlKeys(request, email);
  if (await limited(env, keys)) return json({ error: "Too many tries. Please wait 15 minutes and try again." }, 429);
  const users = await getUsers(env), u = users[email];
  const ok = await checkPassword(u, password);
  if (!ok || u.disabled) { await fail(env, keys); return json({ error: "Wrong email or password." }, 401); }
  return loginResponse(env, users, u, "password");
}
