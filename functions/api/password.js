import { getUsers, putUsers, hashPw, verifyPw, json, newSession, throttled, failed, breached, BREACHED, TOO_MANY, canPassword } from "../_lib.js";
import { changeOwn } from "../_users.mjs";
// POST {current, password}: a signed-in user changes their own password. Every other session of the user ends; this one is renewed.
// The answer is a code (wrong, short, weak, same, breached), never the password.
export async function onRequestPost({ request, env, data }) {
  const b = await request.json().catch(() => ({}));
  if (await throttled(env, request, data.who.email)) return json({ error: "many", why: TOO_MANY }, 429);
  const users = await getUsers(env), u = users[data.who.email];
  if (!u) return json({ error: "login" }, 401);
  if (!canPassword(u)) return json({ error: "nopassword" }, 400);   // password sign-in is the admin's switch
  const r = await changeOwn(u, b.current, b.password, hashPw, verifyPw);
  if (r.error) { if (r.error === "wrong") await failed(env, request, data.who.email); return json({ error: r.error, why: r.why || null }, 400); }
  if (await breached(String(b.password))) return json({ error: "breached", why: BREACHED }, 400);
  const cookie = await newSession(r.user, request, "password");
  users[u.email] = r.user; await putUsers(env, users);
  return json({ ok: true }, 200, { "set-cookie": cookie });
}
