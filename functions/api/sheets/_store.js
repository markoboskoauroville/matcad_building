// Sheets of the signed-in user. Two places to keep them, one interface:
//   GitHub: when the settings GH_TOKEN (a token that may write the contents of one private repository) and GH_REPO ("owner/name")
//           are present: <GH_DIR or "worksheets">/<user>/<name>.wsheet, one commit per save;
//   site:   otherwise, in the KV binding DB under "sheet:<user>:<name>".
// A user only ever reaches the folder of their own address.
export const EXT = ".wsheet", MAX = 250 * 1024, MAX_COUNT = 300;
export const nameOk = (n) => typeof n === "string" && n.length >= 1 && n.length <= 80 && /^[\p{L}\p{N} _.()-]+$/u.test(n) && !/^[ .]|[ .]$/.test(n) && !n.includes("..");
export const userDir = (email) => String(email).toLowerCase().replace(/[^a-z0-9@._-]/g, "_").replace(/\.{2,}/g, "_").replace(/^\./, "_") || "_";
export const useGit = (env) => !!(env.GH_TOKEN && env.GH_REPO && /^[\w.-]+\/[\w.-]+$/.test(env.GH_REPO));
const enc = (s) => s.split("/").map(encodeURIComponent).join("/");
const b64 = (s) => { const b = new TextEncoder().encode(s); let o = ""; for (let i = 0; i < b.length; i += 0x8000) o += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(o); };
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(String(s).replace(/\s/g, "")), (c) => c.charCodeAt(0)));

// the text must be a sheet in our format; returns an error sentence or null
export function check(text) {
  if (typeof text !== "string" || !text.length) return "The sheet is empty.";
  if (new TextEncoder().encode(text).length > MAX) return `The sheet is larger than ${MAX / 1024} KB.`;
  let d; try { d = JSON.parse(text); } catch (_) { return "This is not a worksheet file."; }
  if (!d || d.format !== "worksheet" || !Array.isArray(d.regions) || d.regions.length > 5000) return "This is not a worksheet file.";
  return null;
}

function git(env, fetcher) {
  const dir = String(env.GH_DIR || "worksheets").replace(/^\/+|\/+$/g, ""), ref = env.GH_BRANCH ? `?ref=${encodeURIComponent(env.GH_BRANCH)}` : "";
  const call = (path, init = {}) => fetcher(`https://api.github.com/repos/${env.GH_REPO}/contents/${enc(path)}${init.method ? "" : ref}`, { ...init,
    headers: { authorization: `Bearer ${env.GH_TOKEN}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "sheets", ...(init.body ? { "content-type": "application/json" } : {}) } });
  const fail = async (r) => { throw new Error(`storage answered ${r.status}`); };
  const file = (u, n) => `${dir}/${userDir(u)}/${n}${EXT}`;
  const head = async (u, n) => { const r = await call(file(u, n)); if (r.status === 404) return null; if (!r.ok) await fail(r); return r.json(); };
  const body = (o) => JSON.stringify(env.GH_BRANCH ? { ...o, branch: env.GH_BRANCH } : o);
  return {
    kind: "github",
    async list(u) { const r = await call(`${dir}/${userDir(u)}`); if (r.status === 404) return []; if (!r.ok) await fail(r); const a = await r.json();
      return (Array.isArray(a) ? a : []).filter((f) => f.type === "file" && f.name.endsWith(EXT)).map((f) => ({ name: f.name.slice(0, -EXT.length), size: f.size })); },
    async get(u, n) { const f = await head(u, n); if (!f) return null; if (f.content && f.encoding === "base64") return unb64(f.content);
      const r = await fetcher(f.git_url, { headers: { authorization: `Bearer ${env.GH_TOKEN}`, accept: "application/vnd.github+json", "user-agent": "sheets" } }); if (!r.ok) await fail(r); return unb64((await r.json()).content); },
    async put(u, n, text) { const f = await head(u, n);
      const r = await call(file(u, n), { method: "PUT", body: body({ message: `${f ? "update" : "add"} ${n}`, content: b64(text), ...(f ? { sha: f.sha } : {}) }) }); if (!r.ok) await fail(r); return !f; },
    async del(u, n) { const f = await head(u, n); if (!f) return false;
      const r = await call(file(u, n), { method: "DELETE", body: body({ message: `remove ${n}`, sha: f.sha }) }); if (!r.ok) await fail(r); return true; },
  };
}
function kv(env) {
  const pre = (u) => `sheet:${userDir(u)}:`;
  return {
    kind: "site",
    async list(u) { const out = []; let cursor; do { const r = await env.DB.list({ prefix: pre(u), cursor }); for (const k of r.keys) out.push({ name: k.name.slice(pre(u).length), size: (k.metadata && k.metadata.size) || 0, modified: (k.metadata && k.metadata.modified) || null }); cursor = r.list_complete ? null : r.cursor; } while (cursor); return out; },
    async get(u, n) { return env.DB.get(pre(u) + n); },
    async put(u, n, text) { const had = (await env.DB.get(pre(u) + n)) !== null; await env.DB.put(pre(u) + n, text, { metadata: { size: text.length, modified: new Date().toISOString() } }); return !had; },
    async del(u, n) { if ((await env.DB.get(pre(u) + n)) === null) return false; await env.DB.delete(pre(u) + n); return true; },
  };
}
export const store = (env, fetcher = fetch) => (useGit(env) ? git(env, fetcher) : kv(env));
