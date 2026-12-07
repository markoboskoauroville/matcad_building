import { json, getUser, putUser } from "../_lib.js";
// POST {lang: "en"|"hr"}: the language this user wants, kept on the account (and in a plain cookie for the login page).
export async function onRequestPost({ request, env, data }) {
  const { lang } = await request.json().catch(() => ({}));
  if (lang !== "en" && lang !== "hr") return json({ error: "bad language" }, 400);
  const u = await getUser(env, data.who.email);
  if (u && u.lang !== lang) { u.lang = lang; await putUser(env, u); }
  return json({ ok: true, lang }, 200, { "set-cookie": `lang=${lang}; Path=/; Secure; SameSite=Lax; Max-Age=31536000` });
}
