import { json, audit } from "../_lib.js";
import { listKeys, makeKey, removeKey } from "./_keys.js";
// The signed-in user's access keys for programs.
// GET            the keys (never the key itself: only id, name, date)
// POST {name}    make one; the answer carries the key ONCE
// DELETE ?id=    remove one
const pub = (k) => ({ id: k.id, name: k.name, created: k.created });
export async function onRequestGet({ env, data }) { return json({ keys: (await listKeys(env, data.who.email)).map(pub) }); }
export async function onRequestPost({ request, env, data }) {
  const b = await request.json().catch(() => ({})); const r = await makeKey(env, data.who.email, b.name);
  if (r.error) return json({ error: r.error }, 409);
  await audit(env, data.who.email, `made an access key "${r.name}"`);
  return json({ ok: true, key: r.key, id: r.id, name: r.name, created: r.created });
}
export async function onRequestDelete({ request, env, data }) {
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!(await removeKey(env, data.who.email, id))) return json({ error: "not found" }, 404);
  await audit(env, data.who.email, `removed an access key ${id}`);
  return json({ ok: true });
}
