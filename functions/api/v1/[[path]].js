import { json, content, NOSTORE } from "../../_lib.js";
import { keyUser } from "../_keys.js";
import { store, nameOk, check, MAX_COUNT, EXT } from "../sheets/_store.js";
// The address for programs. Every request carries  Authorization: Bearer <access key>  (made on the worksheet's help page).
//   GET    /api/v1/                 who the key belongs to, and this list
//   GET    /api/v1/sheets           the user's sheets
//   GET    /api/v1/sheets/<name>    one sheet (.wsheet text)
//   PUT    /api/v1/sheets/<name>    save it (body: the .wsheet text)
//   DELETE /api/v1/sheets/<name>    remove it
//   GET    /api/v1/app/<file>       the worksheet's own program files, to calculate away from the browser
const APP = new Set(["engine.js", "file.js", "xmcd.js", "examples.js", "ai.txt", "FORMAT.txt", "worksheet.py", "calc.js"]);
const LIST = ["GET /api/v1/", "GET /api/v1/sheets", "GET|PUT|DELETE /api/v1/sheets/<name>", "GET /api/v1/app/<file>"];
export async function onRequest({ request, env, params }) {
  const who = await keyUser(env, request); if (!who) return json({ error: "This access key is not known (or was removed)." }, 401);
  const path = (Array.isArray(params.path) ? params.path : params.path ? [params.path] : []).map((x) => { try { return decodeURIComponent(x).normalize("NFC"); } catch (_) { return "\u0000"; } });
  const m = request.method;
  if (!path.length) return m === "GET" ? json({ ok: true, user: who.email, key: who.key, store: store(env).kind, format: "worksheet 1 (" + EXT + ")", endpoints: LIST }) : json({ error: "method" }, 405);
  if (path[0] === "app" && path.length === 2 && m === "GET") {
    if (!APP.has(path[1])) return json({ error: "not found" }, 404);
    const c = await content(env, "/sheet/" + path[1]); if (!c || !c.body) return json({ error: "not found" }, 404);
    return new Response(c.body, { headers: { "content-type": c.type, ...NOSTORE } });
  }
  if (path[0] !== "sheets" || path.length > 2) return json({ error: "not found", endpoints: LIST }, 404);
  const s = store(env), down = () => json({ error: "The storage did not answer. Nothing was changed; try again in a moment.", store: s.kind }, 502);
  try {
    if (path.length === 1) return m === "GET" ? json({ store: s.kind, sheets: (await s.list(who.email)).sort((a, b) => a.name.localeCompare(b.name)) }) : json({ error: "method" }, 405);
    const n = path[1].endsWith(EXT) ? path[1].slice(0, -EXT.length) : path[1];
    if (!nameOk(n)) return json({ error: "Use letters, digits, spaces and . _ - ( ) in the name, at most 80." }, 400);
    if (m === "GET") { const t = await s.get(who.email, n); return t === null ? json({ error: "not found" }, 404) : new Response(t, { headers: { "content-type": "application/json; charset=utf-8", ...NOSTORE } }); }
    if (m === "PUT") {
      const text = await request.text(), bad = check(text); if (bad) return json({ error: bad }, 400);
      const list = await s.list(who.email);
      if (list.length >= MAX_COUNT && !list.some((f) => f.name === n)) return json({ error: `There are already ${MAX_COUNT} sheets in this account. Remove one first.` }, 507);
      return json({ ok: true, name: n, new: await s.put(who.email, n, text), store: s.kind });
    }
    if (m === "DELETE") return (await s.del(who.email, n)) ? json({ ok: true }) : json({ error: "not found" }, 404);
    return json({ error: "method" }, 405);
  } catch (e) { return down(); }
}
