import { json, getUser, putUser } from "../_lib.js";
// The tour's place and its one switch, kept on the account so they follow the user to every device (7.12.2026).
// GET: {pos: {s: scene index, at: ms} | null, first: bool}. POST {s: n} saves the place; POST {first: bool} sets
// "open the tour first after sign-in"; POST {reset: true} forgets the place.
const out = (u) => ({ pos: u && u.tour && Number.isInteger(u.tour.s) ? { s: u.tour.s, at: u.tour.at || 0 } : null, first: !(u && u.tourFirst === false) });
export async function onRequestGet({ env, data }) {
  return json(out(await getUser(env, data.who.email)));
}
export async function onRequestPost({ request, env, data }) {
  const b = await request.json().catch(() => ({}));
  const u = await getUser(env, data.who.email);
  if (!u) return json({ error: "login" }, 401);
  if (b.reset === true) delete u.tour;
  else if (Number.isInteger(b.s) && b.s >= 0 && b.s < 10000) u.tour = { s: b.s, at: Date.now() };
  else if (typeof b.first === "boolean") u.tourFirst = b.first;
  else return json({ error: "bad request" }, 400);
  await putUser(env, u);
  return json(out(u));
}
