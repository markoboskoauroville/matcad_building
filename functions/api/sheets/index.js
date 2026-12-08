import { json } from "../../_lib.js";
import { store } from "./_store.js";
// GET: the signed-in user's sheets, {store: "github"|"site", sheets: [{name, size[, modified]}]}
export async function onRequestGet({ env, data }) {
  const s = store(env);
  try { const sheets = (await s.list(data.who.email)).sort((a, b) => a.name.localeCompare(b.name)); return json({ store: s.kind, sheets }); }
  catch (e) { return json({ error: "The storage could not be read. Try again in a moment.", store: s.kind }, 502); }
}
