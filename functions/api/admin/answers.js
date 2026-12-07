import { json } from "../../_lib.js";
// GET: who answered which questionnaire, how many answers, last change, last "send".
export async function onRequestGet({ env }) {
  const idx = (await env.DB.get("ansidx", "json")) || {};
  return json({ answers: Object.values(idx).sort((a, b) => String(b.updated).localeCompare(String(a.updated))) });
}
// POST {q, email}: delete that user's answers to that questionnaire (for test answers).
export async function onRequestPost({ request, env }) {
  const b = await request.json().catch(() => ({}));
  const q = String(b.q || ""), email = String(b.email || "").toLowerCase();
  if (!q || !email) return json({ error: "q and email" }, 400);
  await env.DB.delete(`ans:${q}:${email}`);
  const idx = (await env.DB.get("ansidx", "json")) || {}; delete idx[`${q}|${email}`]; await env.DB.put("ansidx", JSON.stringify(idx));
  return json({ ok: true });
}
