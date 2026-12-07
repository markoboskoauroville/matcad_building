import { getUsers, saveUsers, publicUser, hashPw, audit, json, breached, BREACHED } from "../../_lib.js";
import { addUser, editUser, deleteUser, publicSessions, dropSession, norm } from "../../_users.mjs";
// GET: every user (with their active sessions). POST {action: add | edit | delete | endsession, ...}.
// Only an admin reaches this: the middleware checks the role from the server's own record on every request.
export async function onRequestGet({ env, data }) {
  const u = await getUsers(env), now = Date.now();
  return json({ me: data.who.email, users: Object.values(u).map((x) => ({ ...publicUser(x), sessions: publicSessions(x, now, data.who.sid) }))
    .sort((a, b) => a.email.localeCompare(b.email)) });
}
export async function onRequestPost({ request, env, data }) {
  const b = await request.json().catch(() => ({}));
  const actor = data.who.email, users = await getUsers(env);
  if (b.password && (await breached(String(b.password)))) return json({ error: BREACHED }, 400);
  let r;
  if (b.action === "add") r = await addUser(users, actor, b, hashPw, new Date().toISOString());
  else if (b.action === "edit") r = await editUser(users, actor, b.email, b, hashPw);
  else if (b.action === "delete") r = deleteUser(users, actor, b.email, b.confirm);
  else if (b.action === "endsession") {
    const u = users[norm(b.email)];
    if (!u || typeof b.id !== "string") return json({ error: "No such session." }, 400);
    r = { users: { ...users, [u.email]: dropSession({ ...u }, b.id) }, key: u.email, audit: `ended one session of ${u.email}` };
  } else return json({ error: "Unknown action." }, 400);
  if (r.error) return json({ error: r.error }, 400);
  await saveUsers(env, users, r.users);
  await audit(env, actor, r.audit);
  const out = r.key ? { ...publicUser(r.users[r.key]), sessions: publicSessions(r.users[r.key], Date.now(), data.who.sid) } : null;
  return json({ ok: true, user: out, relogin: !!(r.self && r.bump) });
}
