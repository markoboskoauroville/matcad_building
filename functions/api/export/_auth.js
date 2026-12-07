// The export routes answer only with "Authorization: Bearer <EXPORT_SECRET>" (a Pages secret; a copy for the GitHub workflow
// is kept outside this repository). No secret configured = always refused.
export async function exportAllowed(env, request) {
  const want = env.EXPORT_SECRET, got = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!want || want.length < 32 || !got) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([want, got].map(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))));
  let r = 0; for (let i = 0; i < a.length; i++) r |= a[i] ^ b[i];
  return r === 0;
}
export const refuse = () => new Response(JSON.stringify({ error: "forbidden" }), { status: 403, headers: { "content-type": "application/json", "cache-control": "no-store" } });
