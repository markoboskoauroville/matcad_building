// The rules for users, kept pure (no storage, no network) so the tests can run them.
// The sign-in name ("email" in the record and everywhere as the key) is an email address OR a username without "@"
// (Marko, 7.12.2026: "log in with username and password without email"): a username account has no Google sign-in.
// A user: {email, name, role, lang, disabled, google, pwAllowed, mustChange, salt, hash, iter, sv, created, lastLogin, lastVia}.
// hash(password) -> {salt, hash, iter} and verify(user, password) -> bool are passed in.
// NIST SP 800-63B-4: 15 characters for a password that is the only factor, at least 64 allowed, no composition rules,
// no periodic change, a blocklist of common and breached passwords (the breached check runs in _lib.js, Pwned Passwords k-anonymity).
export const MIN_PW = 15, MAX_PW = 200;
export const norm = (e) => String(e || "").trim().toLowerCase();
export const valid = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e);
// what a user may sign in with; older records have no switches: Google on, password on when one is set
// a username: 3 to 32 of a-z 0-9 . _ - , starting with a letter or digit; always lower case, so unique without regard to case
export const isUsername = (e) => !String(e || "").includes("@");
export const validName = (e) => /^[a-z0-9][a-z0-9._-]{2,31}$/.test(e);
export const validId = (e) => (isUsername(e) ? validName(e) : valid(e));
const BAD_ID = "Type an email address, or a username of 3 to 32 letters, digits, dots or dashes.";
export const canGoogle = (u) => u.google !== false && !isUsername(u.email);
export const canPassword = (u) => (u.pwAllowed === undefined ? !!u.hash : !!u.pwAllowed && !!u.hash);
const activeAdmins = (users) => Object.values(users).filter((u) => u.role === "admin" && !u.disabled).length;
const bool = (v, d) => (v === undefined || v === null ? d : !!v);
const COMMON = ["password", "passwort", "lozinka", "qwerty", "123456", "111111", "abc123", "iloveyou", "letmein", "welcome", "admin", "zagreb", "hrvatska", "volimte"];
// why a password is refused, in plain words; null = fine
export function pwError(p, email = "", name = "") {
  p = String(p || "");
  if ([...p].length < MIN_PW) return `A password needs at least ${MIN_PW} characters (a few words with spaces are fine).`;
  if (p.length > MAX_PW) return "That password is too long.";
  const low = p.toLowerCase().replace(/[\s._-]/g, "");
  if (new Set(low).size < 4) return "That password repeats the same few characters.";
  if (/^(0123456789|1234567890|abcdefghij|qwertyuiop)+/.test(low) || COMMON.some((w) => low.replace(/\d+$/, "").replace(/^\d+/, "") === w || low === w.repeat(Math.ceil(low.length / w.length)).slice(0, low.length)))
    return "That password is too common.";
  const local = norm(email).split("@")[0];
  if ((local.length >= 4 && low.includes(local.replace(/[._-]/g, ""))) || (name && String(name).length >= 4 && low.includes(String(name).toLowerCase().replace(/[\s._-]/g, ""))))
    return "A password must not contain the user's email or name.";
  return null;
}

function finalCheck(u, users, actor, target) {
  if (isUsername(u.email) && u.google) return "Google sign-in needs an email address; this account has a username.";
  if (!u.google && !u.pwAllowed) return "At least one way to sign in must stay on: Google or password.";
  if (u.pwAllowed && !u.hash) return "Password sign-in is on but there is no password yet: type one.";
  if (u.mustChange && !u.pwAllowed) return "\"Must change password\" needs password sign-in on.";
  if (target === actor && u.disabled) return "You cannot disable yourself.";
  if (activeAdmins(users) < 1) return "There must stay at least one active admin.";
  return null;
}

export async function addUser(users, actor, d, hash, now) {
  const email = norm(d.email);
  if (!validId(email)) return { error: BAD_ID };
  if (users[email]) return { error: "This user exists already." };
  const pw = d.password ? String(d.password) : "";
  if (pw && pwError(pw, email, d.name)) return { error: pwError(pw, email, d.name) };
  const u = { email, name: String(d.name || email.split("@")[0]).trim().slice(0, 80), role: d.role === "admin" ? "admin" : "user", lang: d.lang === "hr" ? "hr" : "en",
    disabled: false, google: isUsername(email) ? false : bool(d.google, true), pwAllowed: bool(d.pwAllowed, !!pw), mustChange: !!d.mustChange, sv: 0, created: now };
  if (pw) Object.assign(u, await hash(pw));
  const next = { ...users, [email]: u };
  const err = finalCheck(u, next, actor, email);
  if (err) return { error: err };
  return { users: next, key: email, audit: `added ${email} (${u.role}, ${u.lang}, google ${u.google ? "on" : "off"}, password ${u.pwAllowed ? "on" : "off"}${u.mustChange ? ", must change" : ""})` };
}

export async function editUser(users, actor, target, ch, hash) {
  target = norm(target);
  const old = users[target];
  if (!old) return { error: "No such user." };
  const u = { ...old, google: canGoogle(old), pwAllowed: old.pwAllowed === undefined ? !!old.hash : !!old.pwAllowed, mustChange: !!old.mustChange };
  const what = []; let bump = false;
  let key = target;
  if (ch.newEmail != null && norm(ch.newEmail) !== target) {
    const e = norm(ch.newEmail);
    if (!validId(e)) return { error: BAD_ID };
    if (users[e]) return { error: "Another user has that sign-in name already." };
    u.email = e; key = e; if (isUsername(e) && ch.google == null) u.google = false; what.push(`email ${target} → ${e}`); bump = true;
  }
  if (ch.name != null) { const n = String(ch.name).trim().slice(0, 80); if (n && n !== u.name) { u.name = n; what.push("name"); } }
  if (ch.role != null) { const r = ch.role === "admin" ? "admin" : "user"; if (r !== u.role) { u.role = r; what.push(`role ${r}`); bump = true; } }
  if (ch.lang != null) { const l = ch.lang === "hr" ? "hr" : "en"; if (l !== u.lang) { u.lang = l; what.push(`language ${l}`); } }
  if (ch.google != null && !!ch.google !== u.google) { u.google = !!ch.google; what.push(`google ${u.google ? "on" : "off"}`); if (!u.google) bump = true; }
  if (ch.pwAllowed != null && !!ch.pwAllowed !== u.pwAllowed) { u.pwAllowed = !!ch.pwAllowed; what.push(`password sign-in ${u.pwAllowed ? "on" : "off"}`); if (!u.pwAllowed) bump = true; }
  if (ch.disabled != null && !!ch.disabled !== !!u.disabled) { u.disabled = !!ch.disabled; what.push(u.disabled ? "disabled" : "enabled"); if (u.disabled) bump = true; }
  if (ch.password) {
    const p = String(ch.password); const pe = pwError(p, u.email, u.name); if (pe) return { error: pe };
    Object.assign(u, await hash(p)); what.push("password set"); bump = true;
  }
  if (ch.mustChange != null && !!ch.mustChange !== u.mustChange) { u.mustChange = !!ch.mustChange; what.push(`must change ${u.mustChange ? "on" : "off"}`); }
  if (ch.revoke) { what.push("signed out everywhere"); bump = true; }
  if (bump) { u.sv = (u.sv || 0) + 1; u.sessions = []; }
  const next = { ...users }; delete next[target]; next[key] = u;
  const err = finalCheck(u, next, norm(actor), target);
  if (err) return { error: err };
  return { users: next, key, audit: what.length ? `edited ${target}: ${what.join(", ")}` : null, self: norm(actor) === target, bump };
}

export function deleteUser(users, actor, target, confirm) {
  target = norm(target);
  if (!users[target]) return { error: "No such user." };
  if (norm(confirm) !== target) return { error: "Type the user's email or username to confirm." };
  if (target === norm(actor)) return { error: "You cannot delete yourself." };
  const next = { ...users }; delete next[target];
  if (activeAdmins(next) < 1) return { error: "There must stay at least one active admin." };
  return { users: next, audit: `deleted ${target}` };
}

// the user changes their own password: the current one is asked when there is one
export async function changeOwn(user, current, next, hash, verify) {
  if (user.hash && !(await verify(user, String(current || "")))) return { error: "wrong" };
  const p = String(next || ""); const e = pwError(p, user.email, user.name); if (e) return { error: [...p].length < MIN_PW ? "short" : "weak", why: e };
  if (user.hash && (await verify(user, p))) return { error: "same" };
  const u = { ...user, ...(await hash(p)), mustChange: false, sv: (user.sv || 0) + 1, sessions: [] };
  if (u.pwAllowed === undefined) u.pwAllowed = true;
  return { user: u };
}

// while a password change is due, only these paths are open
export const MUST_OPEN = ["/account", "/account.html", "/api/password", "/api/logout", "/api/me", "/api/sessions", "/style.css", "/account.js", "/favicon.svg"];
export const mustChangeAllows = (path) => MUST_OPEN.some((p) => path === p || path === p + "/" || path.startsWith(p + "?"));

export const publicUser = (u) => ({ email: u.email, username: isUsername(u.email), name: u.name, role: u.role, lang: u.lang || "en", disabled: !!u.disabled,
  google: canGoogle(u), password: canPassword(u), hasPassword: !!u.hash, mustChange: !!u.mustChange,
  created: u.created || null, lastLogin: u.lastLogin || null, lastVia: u.lastVia || null });

// ---- sessions: a random 256-bit token in the cookie, only its SHA-256 kept on the user (u.sessions) ----
// absolute lifetime 14 days (NIST AAL1 allows 30), idle 3 days; "seen" is written at most every 6 hours (KV writes are few)
export const ABS = 14 * 864e5, IDLE = 3 * 864e5, TOUCH = 6 * 36e5, MAX_SESSIONS = 10;
export const liveSessions = (u, now) => (u.sessions || []).filter((s) => now - s.c < ABS && now - s.s < IDLE);
export function addSession(u, h, now, ua, via) {
  const keep = liveSessions(u, now).sort((a, b) => b.s - a.s).slice(0, MAX_SESSIONS - 1);
  u.sessions = [{ h, id: h.slice(0, 12), c: now, s: now, ua: String(ua || "").slice(0, 160), via }, ...keep];
  return u;
}
// the session of this token hash, or null; touch = "seen" should be written
export function findSession(u, h, now) {
  if (!u || u.disabled) return null;
  const s = liveSessions(u, now).find((x) => x.h === h);
  return s ? { s, touch: now - s.s > TOUCH } : null;
}
export const publicSessions = (u, now, cur) => liveSessions(u, now).map((s) => ({ id: s.id, created: new Date(s.c).toISOString(),
  seen: new Date(s.s).toISOString(), device: s.ua, via: s.via, current: s.h === cur }));
export function dropSession(u, id) { u.sessions = (u.sessions || []).filter((s) => s.id !== id && s.h !== id); return u; }

// ---- login throttling: per account and per IP; after 10 failures the account waits 15 min, doubling each further 5, at most 24 h ----
export function nextLock(rec, now) {
  const n = (rec && rec.n || 0) + 1;
  const until = n < 10 ? 0 : now + Math.min(864e5, 15 * 6e4 * 2 ** Math.floor((n - 10) / 5));
  return { n, until };
}
export const isLocked = (rec, now, max) => !!rec && ((rec.until && rec.until > now) || (max && rec.n >= max));

// ---- CSRF and body rules for every request that changes something ----
// Sec-Fetch-Site same-origin, or (older browsers) Origin equal to ours; a missing or foreign origin is refused.
// The body type must not be one a plain HTML form can send (form posts skip the CORS preflight).
export function writeAllowed(method, headers, origin) {
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return null;
  const sfs = headers.get("sec-fetch-site"), o = headers.get("origin");
  if (sfs ? sfs !== "same-origin" : o !== origin) return "origin";
  const ct = (headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (["application/x-www-form-urlencoded", "multipart/form-data", "text/plain"].includes(ct)) return "type";
  if (method !== "DELETE" && !["application/json", "application/octet-stream"].includes(ct)) return "type";
  return null;
}
