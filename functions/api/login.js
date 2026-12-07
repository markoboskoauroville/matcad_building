import { getUser, normEmail, checkPassword, loginResponse, json, throttled, failed, cleared, TOO_MANY, canPassword } from "../_lib.js";
// POST {email, password}; "email" is the sign-in name: an email address or a username. One answer for an unknown address, a wrong password, a disabled account or password sign-in switched off,
// and the same work (one PBKDF2) in every case, so the answer never tells whether an account exists.
const WRONG = "Wrong sign-in name or password.";
export async function onRequestPost({ request, env }) {
  const b = await request.json().catch(() => ({}));
  const email = normEmail(b.email).slice(0, 254), password = String(b.password || "");
  if (!email || !password || password.length > 200) return json({ error: "Please enter your email or username, and your password." }, 400);
  if (await throttled(env, request, email)) return json({ error: TOO_MANY }, 429);
  const u = await getUser(env, email);
  const ok = await checkPassword(u && canPassword(u) ? u : null, password);
  if (!ok || u.disabled) { await failed(env, request, email); return json({ error: WRONG }, 401); }
  await cleared(env, email);
  return loginResponse(env, request, u, "password", password);
}
