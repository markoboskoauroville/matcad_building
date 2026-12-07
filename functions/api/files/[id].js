import { json, NOSTORE, audit } from "../../_lib.js";
import { CHUNK, fileConfig, getFiles, putFiles, canSee, pub, sniff, deleteFile } from "./_files.js";
// PUT ?n=k   one chunk (k from 0) of a pending upload, owner only
// POST       finish: every chunk there with the right size, then the file is listed
// GET        download (owner or admin), streamed chunk by chunk
// PATCH {name} rename (owner or admin; the extension stays, so the kind of file cannot change)
// DELETE     remove (owner or admin)
const idOk = (id) => /^[0-9a-f]{24}$/.test(id);
async function load(env, params, who) {
  if (!idOk(params.id)) return [null, null, json({ error: "not found" }, 404)];
  const files = await getFiles(env), f = files[params.id];
  if (!f || !canSee(who, f)) return [null, null, json({ error: "not found" }, 404)];
  return [files, f, null];
}
export async function onRequestPut({ request, env, params, data }) {
  const [, f, err] = await load(env, params, data.who); if (err) return err;
  if (f.owner !== data.who.email || f.state !== "pending") return json({ error: "not open" }, 409);
  const n = Number(new URL(request.url).searchParams.get("n"));
  if (!Number.isInteger(n) || n < 0 || n >= f.chunks) return json({ error: "bad chunk" }, 400);
  const want = n < f.chunks - 1 ? CHUNK : f.size - CHUNK * (f.chunks - 1);
  const len = Number(request.headers.get("content-length"));
  if (len && len !== want) return json({ error: "wrong chunk size" }, 400);
  const buf = await request.arrayBuffer();
  if (buf.byteLength !== want) return json({ error: "wrong chunk size" }, 400);
  if (n === 0 && !sniff(((await fileConfig(env)).ext[f.ext] || [])[1], buf)) return json({ error: `This does not look like a .${f.ext} file.`, code: "sniff" }, 415);
  await env.DB.put(`chunk:${f.id}:${n}`, buf, { metadata: { len: buf.byteLength } });
  return json({ ok: true, n });
}
export async function onRequestPost({ env, params, data }) {
  const [files, f, err] = await load(env, params, data.who); if (err) return err;
  if (f.owner !== data.who.email || f.state !== "pending") return json({ error: "not open" }, 409);
  let total = 0;
  for (let n = 0; n < f.chunks; n++) {
    const r = await env.DB.getWithMetadata(`chunk:${f.id}:${n}`, { type: "stream" });
    if (!r || r.value === null) return json({ error: `part ${n + 1} is missing` }, 409);
    r.value.cancel(); total += (r.metadata && r.metadata.len) || 0;
  }
  if (total !== f.size) return json({ error: "size does not match" }, 409);
  f.state = "done"; f.done = new Date().toISOString(); await putFiles(env, files);
  return json({ ok: true, file: pub(f) });
}
export async function onRequestGet({ env, params, data }) {
  const [, f, err] = await load(env, params, data.who); if (err) return err;
  if (f.state !== "done") return json({ error: "not found" }, 404);
  let n = 0;
  const body = new ReadableStream({
    async pull(c) {
      if (n >= f.chunks) return c.close();
      const b = await env.DB.get(`chunk:${f.id}:${n++}`, "arrayBuffer");
      if (!b) return c.error(new Error("missing part"));
      c.enqueue(new Uint8Array(b));
    },
  });
  return new Response(body, { headers: { "content-type": ((await fileConfig(env)).ext[f.ext] || [])[0] || "application/octet-stream", "content-length": String(f.size),
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, ...NOSTORE } });
}
export async function onRequestPatch({ request, env, params, data }) {
  const [files, f, err] = await load(env, params, data.who); if (err) return err;
  if (f.state !== "done") return json({ error: "not found" }, 404);
  const b = await request.json().catch(() => ({}));
  let base = String(b.name || "").replace(/[\u0000-\u001f\\/<>:"|?*]/g, "_").trim().replace(/\.[a-z0-9]+$/i, "").slice(0, 170);
  if (!base) return json({ error: "Enter a name." }, 400);
  const old = f.name; f.name = `${base}.${f.ext}`; await putFiles(env, files);
  if (f.owner !== data.who.email) await audit(env, data.who.email, `renamed a file of ${f.owner}: ${old} → ${f.name}`);
  return json({ ok: true, file: pub(f) });
}
export async function onRequestDelete({ env, params, data }) {
  const [files, f, err] = await load(env, params, data.who); if (err) return err;
  await deleteFile(env, files, f.id); await putFiles(env, files);
  if (f.owner !== data.who.email) await audit(env, data.who.email, `deleted a file of ${f.owner}: ${f.name}`);
  return json({ ok: true });
}
