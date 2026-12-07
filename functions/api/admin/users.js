import { getUsers, putUsers, publicUser, normEmail, validEmail, setPassword, json } from "../../_lib.js";
// GET: every user. POST {action, email, ...}: add | password | disable | enable | name | delete. Only an admin reaches this (middleware).
export async function onRequestGet({ env }) {
  const u = await getUsers(env);
  return json({ users: Object.values(u).map(publicUser).sort((a, b) => a.email.localeCompare(b.email)) });
}
export async function onRequestPost({ request, env, data }) {
  const b = await request.json().catch(() => ({}));
  const email = normEmail(b.email), action = String(b.action || "");
  if (!validEmail(email)) return json({ error: "That is not an email address." }, 400);
  const users = await getUsers(env);
  const pw = b.password == null ? "" : String(b.password);
  if (pw && (pw.length < 10 || pw.length > 200)) return json({ error: "A password needs at least 10 characters." }, 400);
  if (action === "add") {
    if (users[email]) return json({ error: "This user exists already." }, 409);
    const u = { email, name: String(b.name || email.split("@")[0]).slice(0, 80), role: b.role === "admin" ? "admin" : "user", lang: b.lang === "hr" ? "hr" : "en",
      disabled: false, sv: 0, created: new Date().toISOString() };
    if (pw) await setPassword(u, pw);
    users[email] = u;
  } else {
    const u = users[email];
    if (!u) return json({ error: "No such user." }, 404);
    if (action === "password") { if (!pw) return json({ error: "Enter the new password." }, 400); await setPassword(u, pw); }
    else if (action === "disable") {
      if (email === data.who.email) return json({ error: "You cannot disable yourself." }, 400);
      u.disabled = true; u.sv = (u.sv || 0) + 1;
    } else if (action === "enable") u.disabled = false;
    else if (action === "name") u.name = String(b.name || "").slice(0, 80) || u.name;
    else if (action === "delete") { if (email === data.who.email) return json({ error: "You cannot delete yourself." }, 400); delete users[email]; await putUsers(env, users); return json({ ok: true }); }
    else return json({ error: "Unknown action." }, 400);
  }
  await putUsers(env, users);
  return json({ ok: true, user: publicUser(users[email]) });
}
