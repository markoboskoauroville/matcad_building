import { json } from "../../_lib.js";
import { CHUNK, MAX_FILE, QUOTA, fileConfig, extOf, getFiles, putFiles, canSee, pub, deleteFile, questionnaire, questionIds } from "./_files.js";
// GET [?q=<questionnaire>]: the files this user may see (an admin sees all).
// POST {name, size[, q, qid]}: start an upload, answer {id, chunk, chunks}. With q/qid the file belongs to that question
// (qid "_extra" = the questionnaire's additional documents).
export async function onRequestGet({ request, env, data }) {
  const q = new URL(request.url).searchParams.get("q");
  const files = await getFiles(env);
  const list = Object.values(files).filter((f) => f.state === "done" && canSee(data.who, f) && (!q || f.q === q)).map(pub)
    .sort((a, b) => b.created.localeCompare(a.created));
  return json({ files: list, limits: { maxFile: MAX_FILE, chunk: CHUNK } });
}
export async function onRequestPost({ request, env, data }) {
  const b = await request.json().catch(() => ({}));
  const name = String(b.name || "").replace(/[\u0000-\u001f\\/]/g, "_").trim().slice(0, 180), size = Number(b.size);
  const ext = extOf(name);
  let q = null, qid = null;
  if (b.q) {
    // a question with files; "<question>:<line>" for a line of a checklist or a block of a repeat
    const [base, sub] = String(b.qid || "").split(":");
    const def = await questionnaire(env, request, String(b.q)), x = def && questionIds(def).get(base);
    const ok = x && (["files", "photos"].includes(x.type) && sub === undefined
      || x.type === "checklist" && (x.items || []).some((i) => i.id === sub)
      || x.type === "repeat" && /^\d{1,3}$/.test(sub || ""));
    const extra = def && base === "_extra" && sub === undefined;   // "Additional documents" at the end of every questionnaire
    if (!ok && !extra) return json({ error: "No such question.", code: "question" }, 400);
    q = def.id; qid = extra ? "_extra" : sub === undefined ? x.id : `${x.id}:${sub}`;
  }
  const cfg = await fileConfig(env);
  if (!name || !cfg.ext[ext] || (!q && !cfg.main.includes(ext))) return json({ error: "This kind of file cannot be uploaded here.", code: "type" }, 415);
  if (!Number.isInteger(size) || size <= 0) return json({ error: "The file is empty.", code: "empty" }, 400);
  if (size > MAX_FILE) return json({ error: `The file is larger than ${MAX_FILE / 1048576} MB.`, code: "big" }, 413);
  const files = await getFiles(env);
  const day = Date.now() - 864e5;   // uploads left unfinished for a day are cleared
  for (const f of Object.values(files)) if (f.state !== "done" && Date.parse(f.created) < day) await deleteFile(env, files, f.id);
  const used = Object.values(files).reduce((n, f) => n + (f.size || 0), 0);
  if (used + size > QUOTA) return json({ error: "The storage is full.", code: "full" }, 507);
  const id = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, "0")).join("");
  files[id] = { id, name, ext, size, owner: data.who.email, created: new Date().toISOString(), state: "pending", chunks: Math.ceil(size / CHUNK), q, qid };
  await putFiles(env, files);
  return json({ id, chunk: CHUNK, chunks: files[id].chunks });
}
