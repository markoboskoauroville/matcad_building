import { content } from "./_lib.js";
// The paragraph reader (reader.js, unchanged) asks POST <its folder>/say {text, voice}. The answer is a clip made in advance:
// "site:/media/read/<lang>/<hash>.json" = {text, sents, url}, the same shape the voice server gives. voice "hr" = Croatian, else English.
export async function onRequestPost({ request, env }) {
  const b = await request.json().catch(() => ({}));
  const lang = b.voice === "hr" ? "hr" : "en";
  const text = String(b.text || "").replace(/\s+/g, " ").trim();
  const d = new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(lang + "|" + text)));
  const h = [...d].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 16);
  const c = await content(env, `/media/read/${lang}/${h}.json`);
  if (!c) return new Response(JSON.stringify({ error: "no audio for this text" }), { status: 404, headers: { "content-type": "application/json" } });
  return new Response(c.body, { headers: { "content-type": "application/json", "cache-control": "private, no-store" } });
}
