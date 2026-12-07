import { json, getUsers, contentJson } from "../../_lib.js";
import { getFiles, pub } from "../files/_files.js";
// The admin home in one call: users, answers per user and questionnaire, uploads, the last 50 audit lines, KV writes today.
export async function onRequestGet({ env }) {
  const day = new Date().toISOString().slice(0, 10);
  const [users, files, idx, audit, writes, qs] = await Promise.all([getUsers(env), getFiles(env), env.DB.get("ansidx", "json"),
    env.DB.get("audit", "json"), env.DB.get("kvw:" + day), contentJson(env, "/questionnaires/index.json")]);
  const done = Object.values(files).filter((f) => f.state === "done");
  return json({
    users: Object.keys(users).length, active: Object.values(users).filter((u) => !u.disabled).length,
    answers: Object.values(idx || {}), questionnaires: await Promise.all((qs || []).map(async (q) => { const d = await contentJson(env, `/questionnaires/${q.id}.json`);
      return { id: q.id, title: q.title, questions: d ? d.sections.reduce((n, s) => n + s.questions.length, 0) : null }; })),
    files: done.map(pub).sort((a, b) => b.created.localeCompare(a.created)), bytes: done.reduce((n, f) => n + f.size, 0),
    audit: (audit || []).slice(-50).reverse(), writes: Number(writes) || 0, writeLimit: 1000000 / 30, day });   // Workers Paid: 1 million writes a month included
}
