import { json, getUsers } from "../../_lib.js";
import { getFiles, pub } from "../files/_files.js";
import { exportAllowed, refuse } from "./_auth.js";
// GET /api/export: every questionnaire answer with its files (meta only), for the puller (tools/pull_answers.py).
export async function onRequestGet({ request, env }) {
  if (!(await exportAllowed(env, request))) return refuse();
  const idx = (await env.DB.get("ansidx", "json")) || {};
  const users = await getUsers(env), files = await getFiles(env);
  const out = [];
  for (const k of Object.keys(idx)) {
    const { q, email } = idx[k];
    const rec = await env.DB.get(`ans:${q}:${email}`, "json");
    if (!rec) continue;
    out.push({ ...rec, name: users[email] ? users[email].name : email,
      files: Object.values(files).filter((f) => f.state === "done" && f.owner === email && f.q === q).map(pub) });
  }
  return json({ at: new Date().toISOString(), answers: out });
}
