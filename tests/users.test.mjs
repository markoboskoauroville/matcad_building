// The user rules: last admin, at least one way in, must-change flow, no password echoed.
import test from "node:test";
import assert from "node:assert/strict";
import { addUser, editUser, deleteUser, changeOwn, mustChangeAllows, publicUser, canGoogle, canPassword } from "../functions/_users.mjs";
const hash = async (p) => ({ salt: "s", iter: 1, hash: "h:" + p });
const verify = async (u, p) => u.hash === "h:" + p;
const base = () => ({
  "a@x.org": { email: "a@x.org", name: "A", role: "admin", lang: "en", disabled: false, sv: 0 },                 // old record: no switches
  "u@x.org": { email: "u@x.org", name: "U", role: "user", lang: "en", disabled: false, sv: 0, salt: "s", hash: "h:old pass phrase here" },
});

test("old records keep working: Google on, password on only with a hash", () => {
  const u = base();
  assert.equal(canGoogle(u["a@x.org"]), true); assert.equal(canPassword(u["a@x.org"]), false);
  assert.equal(canPassword(u["u@x.org"]), true);
  const p = publicUser(u["u@x.org"]); assert.equal(p.hash, undefined); assert.equal(p.salt, undefined);
});

test("last active admin cannot lose the role, be disabled or deleted", async () => {
  assert.match((await editUser(base(), "a@x.org", "a@x.org", { role: "user" }, hash)).error, /active admin/);
  assert.match((await editUser(base(), "a@x.org", "a@x.org", { disabled: true }, hash)).error, /yourself/);
  assert.match(deleteUser(base(), "a@x.org", "a@x.org", "a@x.org").error, /yourself/);
  const two = (await editUser(base(), "a@x.org", "u@x.org", { role: "admin" }, hash)).users;
  assert.equal((await editUser(two, "u@x.org", "a@x.org", { role: "user" }, hash)).error, undefined, "with a second admin it is allowed");
});

test("at least one way to sign in, and password on needs a password", async () => {
  assert.match((await editUser(base(), "a@x.org", "a@x.org", { google: false }, hash)).error, /At least one/);
  assert.match((await editUser(base(), "a@x.org", "u@x.org", { google: false, pwAllowed: false }, hash)).error, /At least one/);
  assert.match((await editUser(base(), "a@x.org", "a@x.org", { pwAllowed: true }, hash)).error, /no password yet/);
  const r = await editUser(base(), "a@x.org", "a@x.org", { pwAllowed: true, password: "long enough phrase ok", google: false }, hash);
  assert.equal(r.error, undefined); assert.equal(canPassword(r.users["a@x.org"]), true); assert.equal(canGoogle(r.users["a@x.org"]), false);
  assert.match((await editUser(base(), "a@x.org", "u@x.org", { password: "short" }, hash)).error, /at least 15/);
  assert.match((await addUser(base(), "a@x.org", { email: "n@x.org", google: false }, hash, "t")).error, /At least one/);
});

test("edit every field: email (unique), name, role, language, status; sessions die when they must", async () => {
  const u = base();
  assert.match((await editUser(u, "a@x.org", "u@x.org", { newEmail: "a@x.org" }, hash)).error, /Another user/);
  const r = await editUser(u, "a@x.org", "u@x.org", { newEmail: "U2@X.org", name: "Ana", lang: "hr", disabled: true }, hash);
  const n = r.users["u2@x.org"];
  assert.ok(n && !r.users["u@x.org"]); assert.equal(n.name, "Ana"); assert.equal(n.lang, "hr"); assert.equal(n.disabled, true);
  assert.equal(n.sv, 1, "session version bumped once");
  const l = await editUser(u, "a@x.org", "u@x.org", { lang: "hr" }, hash);
  assert.equal(l.users["u@x.org"].sv, 0, "a language change keeps the sessions");
  assert.ok(!/old pass phrase|long enough/.test(JSON.stringify([r.audit, l.audit])), "no password in the audit");
});

test("must change: set by admin alone, the user is held, the flag clears after the change", async () => {
  const r = await editUser(base(), "a@x.org", "u@x.org", { mustChange: true }, hash);
  const u = r.users["u@x.org"]; assert.equal(u.mustChange, true); assert.equal(u.hash, "h:old pass phrase here", "password unchanged");
  assert.equal(mustChangeAllows("/"), false); assert.equal(mustChangeAllows("/calc/"), false); assert.equal(mustChangeAllows("/api/files"), false);
  assert.equal(mustChangeAllows("/account"), true); assert.equal(mustChangeAllows("/api/password"), true);
  assert.equal((await changeOwn(u, "wrong", "new pass phrase there", hash, verify)).error, "wrong");
  assert.equal((await changeOwn(u, "old pass phrase here", "old pass phrase here", hash, verify)).error, "same");
  assert.equal((await changeOwn(u, "old pass phrase here", "short", hash, verify)).error, "short");
  const c = await changeOwn(u, "old pass phrase here", "new pass phrase there", hash, verify);
  assert.equal(c.user.mustChange, false); assert.equal(c.user.hash, "h:new pass phrase there"); assert.equal(c.user.sv, 1);
  assert.match((await editUser(base(), "a@x.org", "a@x.org", { mustChange: true }, hash)).error, /needs password/);
});

test("delete asks for the typed email", () => {
  assert.match(deleteUser(base(), "a@x.org", "u@x.org", "u@x").error, /Type/);
  assert.equal(deleteUser(base(), "a@x.org", "u@x.org", "U@x.org ").users["u@x.org"], undefined);
});
