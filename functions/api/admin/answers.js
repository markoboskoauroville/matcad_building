import { json, audit } from "../../_lib.js";
// GET: who answered which questionnaire, how many answers, last change, last "send".
export async function onRequestGet({ env }) {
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
