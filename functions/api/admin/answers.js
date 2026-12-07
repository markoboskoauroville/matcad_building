import { json, audit, getUsers, contentJson } from "../../_lib.js";
import { getFiles, pub } from "../files/_files.js";
// GET ?q=<questionnaire>&email=<user>: the report of one person's answers: the questionnaire itself (sections, questions),
//   every answer with its time, the files of each question and the additional documents.
// GET: who answered which questionnaire, how many answers, last change, last "send".
export async function onRequestGet({ request, env }) {
  const u = new URL(request.url), q = u.searchParams.get("q"), email = (u.searchParams.get("email") || "").toLowerCase();
  if (q || email) {
    if (!/^[a-z0-9-]{1,40}$/.test(q || "") || !email) return json({ error: "q and email" }, 400);
    const [def, rec, files, users, facts] = await Promise.all([contentJson(env, `/questionnaires/${q}.json`), env.DB.get(`ans:${q}:${email}`, "json"), getFiles(env), getUsers(env),
      contentJson(env, "/questionnaires/facts.json").catch(() => null)]);
    if (!def) return json({ error: "not found" }, 404);
    return json({ def, facts: facts || null, name: users[email] ? users[email].name : email, email,
      answers: rec ? rec.answers : {}, updated: rec ? rec.updated || null : null, sent: rec ? rec.sent : [], lang: rec ? rec.lang || null : null,
      files: Object.values(files).filter((f) => f.state === "done" && f.owner === email && f.q === q).map(pub) });
  }
  const idx = (await env.DB.get("ansidx", "json")) || {};
  return json({ answers: Object.values(idx).sort((a, b) => String(b.updated).localeCompare(String(a.updated))) });
}
// POST {q, email, confirm}: delete that user's answers to that questionnaire (for test answers); confirm = the email typed again.
export async function onRequestPost({ request, env, data }) {
  const b = await request.json().catch(() => ({}));
  const q = String(b.q || ""), email = String(b.email || "").toLowerCase();
  if (!/^[a-z0-9-]{1,40}$/.test(q) || !email) return json({ error: "q and email" }, 400);
  if (String(b.confirm || "").trim().toLowerCase() !== email) return json({ error: "Type the user's email to confirm." }, 400);
  await env.DB.delete(`ans:${q}:${email}`);
  const idx = (await env.DB.get("ansidx", "json")) || {}; delete idx[`${q}|${email}`]; await env.DB.put("ansidx", JSON.stringify(idx));
  await audit(env, data.who.email, `deleted the answers of ${email} to ${q}`);
  return json({ ok: true });
}
