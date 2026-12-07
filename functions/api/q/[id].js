import { json } from "../../_lib.js";
import { questionnaire, questionIds } from "../files/_files.js";
// One questionnaire's answers of the signed-in user, kept in KV "ans:<q>:<email>"; the index "ansidx" lists who answered what and when.
// GET              {answers: {qid: {v, at}}, updated, sent: [dates]}
// PUT {qid, value, lang}   save one answer (an empty value clears it)
// POST ?send       "Send": the date is added to sent; the export picks it up
const MAX = 20000;
const key = (q, email) => `ans:${q}:${email}`;
export async function load(env, q, email) {
  return (await env.DB.get(key(q, email), "json")) || { q, email, created: new Date().toISOString(), answers: {}, sent: [], log: [] };
}
async function save(env, rec) {
  await env.DB.put(key(rec.q, rec.email), JSON.stringify(rec));
  const idx = (await env.DB.get("ansidx", "json")) || {};
  idx[`${rec.q}|${rec.email}`] = { q: rec.q, email: rec.email, updated: rec.updated, sent: rec.sent.at(-1) || null,
    answered: Object.keys(rec.answers).length, lang: rec.lang || null };
  await env.DB.put("ansidx", JSON.stringify(idx));
}
function clean(type, v) {
  if (v == null || v === "") return null;
  if (["text", "long", "link", "date", "choice"].includes(type)) { const s = String(v).slice(0, MAX); return s.trim() ? s : null; }
  if (type === "repeat") {   // [{field: text}, ...]
    if (!Array.isArray(v)) return null;
    const s = JSON.stringify(v.slice(0, 100)); return s.length > MAX * 5 ? null : JSON.parse(s);
  }
  if (type === "factcheck" || type === "photos" || type === "files" || type === "checklist") {   // {item: {...}} or {fileId: note}
    if (typeof v !== "object" || Array.isArray(v)) return null;
    const s = JSON.stringify(v); return s.length > MAX || s === "{}" ? null : JSON.parse(s);
  }
  return null;
}
export async function onRequestGet({ request, env, params, data }) {
  const def = await questionnaire(env, request, params.id); if (!def) return json({ error: "not found" }, 404);
  const r = await load(env, def.id, data.who.email);
  return json({ answers: r.answers, updated: r.updated || null, sent: r.sent, lang: r.lang || null });
}
export async function onRequestPut({ request, env, params, data }) {
  const def = await questionnaire(env, request, params.id); if (!def) return json({ error: "not found" }, 404);
  const b = await request.json().catch(() => ({}));
  const x = questionIds(def).get(String(b.qid || ""));
  if (!x) return json({ error: "no such question" }, 400);
  const r = await load(env, def.id, data.who.email), v = clean(x.type, b.value), now = new Date().toISOString();
  if (v === null) delete r.answers[x.id]; else r.answers[x.id] = { v, at: now };
  if (b.lang === "hr" || b.lang === "en") r.lang = b.lang;
  r.updated = now; r.log = [...(r.log || []), { at: now, qid: x.id, cleared: v === null }].slice(-500);
  await save(env, r);
  return json({ ok: true, at: now });
}
export async function onRequestPost({ request, env, params, data }) {
  const def = await questionnaire(env, request, params.id); if (!def) return json({ error: "not found" }, 404);
  if (new URL(request.url).searchParams.get("send") === null) return json({ error: "bad request" }, 400);
  const r = await load(env, def.id, data.who.email), now = new Date().toISOString();
  r.sent = [...(r.sent || []), now]; r.updated = r.updated || now; await save(env, r);
  return json({ ok: true, sent: r.sent });
}
