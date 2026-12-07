import { json, contentJson } from "../../_lib.js";
// GET /api/q: every questionnaire published for this user, with its state: new, open (answers not sent or changed since), sent.
export async function onRequestGet({ env, data }) {
  const list = (await contentJson(env, "/questionnaires/index.json")) || [];
  const idx = (await env.DB.get("ansidx", "json")) || {};
  return json({ questionnaires: list.map((q) => {
    const a = idx[`${q.id}|${data.who.email}`];
    const state = !a || !a.answered ? (a && a.sent ? "sent" : "new") : a.sent && a.sent >= a.updated ? "sent" : "open";
    return { ...q, state, answered: a ? a.answered : 0, updated: a ? a.updated : null, sent: a ? a.sent : null };
  }) });
}
