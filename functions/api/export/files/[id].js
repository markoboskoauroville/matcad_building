import { getFiles } from "../../files/_files.js";
import { exportAllowed, refuse } from "../_auth.js";
// GET /api/export/files/<id>: one attached file, for the puller.
export async function onRequestGet({ request, env, params }) {
  if (!(await exportAllowed(env, request))) return refuse();
  const f = (await getFiles(env))[params.id];
  if (!f || f.state !== "done") return new Response("not found", { status: 404 });
  let n = 0;
  const body = new ReadableStream({ async pull(c) {
    if (n >= f.chunks) return c.close();
    const b = await env.DB.get(`chunk:${f.id}:${n++}`, "arrayBuffer");
    if (!b) return c.error(new Error("missing part"));
    c.enqueue(new Uint8Array(b));
  } });
  return new Response(body, { headers: { "content-type": "application/octet-stream", "content-length": String(f.size), "cache-control": "no-store" } });
}
