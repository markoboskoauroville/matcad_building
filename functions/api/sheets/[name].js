import { json, NOSTORE } from "../../_lib.js";
import { store, nameOk, check, MAX_COUNT } from "./_store.js";
// GET     the sheet's file (text)
// PUT     save it: the body is the .wsheet text, sent as application/octet-stream
// DELETE  remove it
// Always the signed-in user's own sheets; the name is the title without the extension.
const nameOf = (params) => { let n; try { n = decodeURIComponent(String(params.name || "")).normalize("NFC"); } catch (_) { return null; } return nameOk(n) ? n : null; };
const down = (s) => json({ error: "The storage did not answer. Nothing was changed; try again in a moment.", store: s.kind }, 502);
export async function onRequestGet({ env, params, data }) {
  const n = nameOf(params); if (!n) return json({ error: "not found" }, 404);
  const s = store(env); let t; try { t = await s.get(data.who.email, n); } catch (e) { return down(s); }
  if (t === null) return json({ error: "not found" }, 404);
  return new Response(t, { headers: { "content-type": "application/json; charset=utf-8", ...NOSTORE } });
}
export async function onRequestPut({ request, env, params, data }) {
  const n = nameOf(params); if (!n) return json({ error: "Use letters, digits, spaces and . _ - ( ) in the name, at most 80." }, 400);
  const text = await request.text(); const bad = check(text); if (bad) return json({ error: bad }, 400);
  const s = store(env);
  try {
    const list = await s.list(data.who.email);
    if (list.length >= MAX_COUNT && !list.some((f) => f.name === n)) return json({ error: `There are already ${MAX_COUNT} sheets in this account. Remove one first.` }, 507);
    const isNew = await s.put(data.who.email, n, text);
    return json({ ok: true, name: n, new: isNew, store: s.kind });
  } catch (e) { return down(s); }
}
export async function onRequestDelete({ env, params, data }) {
  const n = nameOf(params); if (!n) return json({ error: "not found" }, 404);
  const s = store(env);
  try { return (await s.del(data.who.email, n)) ? json({ ok: true }) : json({ error: "not found" }, 404); } catch (e) { return down(s); }
}
