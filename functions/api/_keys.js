// Access keys for programs (/api/v1/*). A key is shown once, when it is made; only its SHA-256 is kept:
//   "key:<sha256>"  -> {email, name, created}        "keys:<email>" -> [{id, name, created}]   (id = first 12 of the hash)
// A key acts as its owner and reaches only what /api/v1 offers. Removing it, or disabling the user, ends it at once.
import { sha256hex, getUser } from "../_lib.js";
export const MAX_KEYS = 10;
const list = async (env, email) => (await env.DB.get("keys:" + email, "json")) || [];
export async function listKeys(env, email) { return list(env, email); }
export async function makeKey(env, email, name) {
  const all = await list(env, email); if (all.length >= MAX_KEYS) return { error: `There are already ${MAX_KEYS} keys. Remove one first.` };
  const raw = "wsk_" + btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const h = await sha256hex(raw), rec = { id: h.slice(0, 12), name: String(name || "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 60) || "key", created: new Date().toISOString() };
  await env.DB.put("key:" + h, JSON.stringify({ email, name: rec.name, created: rec.created }));
  await env.DB.put("keys:" + email, JSON.stringify([...all, { ...rec, h }]));
  return { key: raw, ...rec };
}
export async function removeKey(env, email, id) {
  const all = await list(env, email), k = all.find((x) => x.id === id); if (!k) return false;
  await env.DB.delete("key:" + k.h); await env.DB.put("keys:" + email, JSON.stringify(all.filter((x) => x.id !== id))); return true;
}
// the user a request's key belongs to, or null
export async function keyUser(env, request) {
  const m = /^Bearer ([A-Za-z0-9_-]{30,80})$/.exec(request.headers.get("authorization") || ""); if (!m) return null;
  const rec = await env.DB.get("key:" + (await sha256hex(m[1])), "json"); if (!rec) return null;
  const u = await getUser(env, rec.email); if (!u || u.disabled) return null;
  return { email: u.email, role: u.role, name: u.name, key: rec.name };
}
