import { getUsers, putUsers, json } from "../_lib.js";
import { publicSessions, dropSession } from "../_users.mjs";
// GET: my active sessions (device, started, last seen, how). POST {id} ends one; POST {all: true} ends every other one.
export async function onRequestGet({ env, data }) {
  const u = (await getUsers(env))[data.who.email];
  return json({ sessions: u ? publicSessions(u, Date.now(), data.who.sid) : [] });
}
export async function onRequestPost({ request, env, data }) {
  const b = await request.json().catch(() => ({}));
  const users = await getUsers(env), u = users[data.who.email];
  if (!u) return json({ error: "login" }, 401);
  if (b.all) u.sessions = (u.sessions || []).filter((s) => s.h === data.who.sid);
  else if (typeof b.id === "string" && /^[0-9a-f]{12}$/.test(b.id)) dropSession(u, b.id);
  else return json({ error: "bad request" }, 400);
  await putUsers(env, users);
  return json({ ok: true, sessions: publicSessions(u, Date.now(), data.who.sid) });
}
