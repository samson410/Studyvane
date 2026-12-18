// Run against a throwaway database: it creates (and first deletes) @example.com users.
import assert from "node:assert";
import { after, before, test } from "node:test";
import { authenticator } from "otplib";
import { app } from "../src/app";
import { db } from "../src/db";
import { cleanup, client, lookup, PW } from "./helpers";

const server = app.listen(0);
const call = client(`http://localhost:${(server.address() as { port: number }).port}/api`);
before(cleanup);
after(async () => { server.close(); await db.end(); });

const stamp = Date.now();
const mail = (n: string) => `${n}${stamp}@example.com`;
const resetStep = (email: string) => db.query("UPDATE users SET totp_last_step=NULL WHERE email=$1", [email]);
let institutionId: number, departmentId: number;
const user = (email: string, extra = {}) => ({ email, password: PW, fullName: "Test Person", institutionId, departmentId, level: 200, ...extra });
const lecturerForm = { requestedRole: "lecturer", phone: "08031234567", departmentId: 0, title: "Dr.", courses: "CSC 101", consent: true };

test("departments list and password rules", async () => {
  const l = await lookup(call);
  institutionId = l.institutionId;
  departmentId = l.dept("Computer Science");
  assert.equal(l.faculties.length, 10);
  assert.equal(l.faculties.flatMap((f: any) => f.departments).length, 73);

  const weak = ["Short1a", "alllowercase123", "ALLUPPERCASE123", "NoNumbersHere", "Password1", "P@ssw0rd123", "Qwerty123", "Iloveyou1"];
  for (const password of weak) {
    assert.equal((await call("/auth/signup", "POST", { ...user(mail("w")), password })).status, 400, `${password} should be rejected`);
  }
  const personal = await call("/auth/signup", "POST", { ...user(mail("w")), email: `kestrel@${stamp}.example.com`, password: "Kestrel4Lantern" });
  assert.equal(personal.status, 400);
  assert.equal((await call("/auth/signup", "POST", { ...user(mail("w")), departmentId: 999999 })).status, 400);
  assert.equal((await call("/auth/signup", "POST", user(mail("ok")))).status, 201);
});

test("sign-up, login, wrong-password lockout", async () => {
  const email = mail("a");
  const signed = await call("/auth/signup", "POST", { ...user(email), role: "super_admin", requestedRole: "lecturer" });
  assert.equal(signed.status, 201);
  const me = (await call("/users/me", "GET", undefined, signed.body.accessToken)).body;
  assert.equal(me.role, "student");
  assert.equal(me.has_pending_request, false);
  assert.equal((await call("/auth/signup", "POST", user(email))).status, 409);
  assert.equal((await call("/auth/login", "POST", { email, password: PW })).status, 200);
  assert.equal((await call("/users/me")).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await call("/auth/login", "POST", { email, password: "Wrong-pass1" })).status, 401);
  assert.equal((await call("/auth/login", "POST", { email, password: PW })).status, 429);
  await db.query("UPDATE login_attempts SET locked_until = now() - interval '1 second' WHERE key LIKE $1", [email + "|%"]);
  assert.equal((await call("/auth/login", "POST", { email, password: PW })).status, 200);
});

test("staff protection (two-step login ON): enrolment, step-up approval, replay, recovery codes", async () => {
  const adminEmail = mail("admin");
  const signed = await call("/auth/signup", "POST", user(adminEmail));
  await db.query("UPDATE users SET role='super_admin' WHERE email=$1", [adminEmail]);
  const early = signed.body.accessToken;

  let r = await call("/access-requests", "GET", undefined, early);
  assert.equal(r.status, 403);
  assert.equal(r.body.code, "2FA_REQUIRED");

  assert.equal((await call("/auth/2fa/setup", "POST", { password: "Wrong-pass1" }, early)).status, 401);
  const setup = await call("/auth/2fa/setup", "POST", { password: PW }, early);
  assert.equal(setup.status, 200);
  const secret = setup.body.secret;
  assert.equal((await call("/auth/2fa/enable", "POST", { code: "000000" }, early)).status, 401);
  const enabled = await call("/auth/2fa/enable", "POST", { code: authenticator.generate(secret) }, early);
  assert.equal(enabled.status, 200);
  const recovery: string[] = enabled.body.recoveryCodes;
  assert.equal(recovery.length, 8);
  const stored = (await db.query("SELECT totp_secret_enc FROM users WHERE email=$1", [adminEmail])).rows[0].totp_secret_enc;
  assert.ok(!stored.includes(secret), "secret must be encrypted at rest");

  assert.equal((await call("/access-requests", "GET", undefined, early)).status, 403);
  assert.equal((await call("/auth/refresh", "POST", undefined, undefined, signed.cookie)).status, 401);

  const login = await call("/auth/login", "POST", { email: adminEmail, password: PW });
  assert.equal(login.body.mfaRequired, true);
  assert.equal(login.body.accessToken, undefined);
  assert.equal((await call("/users/me", "GET", undefined, login.body.mfaToken)).status, 401, "challenge token is not an access token");
  assert.equal((await call("/auth/login/2fa", "POST", { mfaToken: login.body.mfaToken, code: authenticator.generate(secret) })).status, 401, "replay");
  await resetStep(adminEmail);
  const full = await call("/auth/login/2fa", "POST", { mfaToken: login.body.mfaToken, code: authenticator.generate(secret) });
  assert.equal(full.status, 200);
  const admin = full.body.accessToken;
  assert.equal((await call("/access-requests", "GET", undefined, admin)).status, 200);
  const refreshed = await call("/auth/refresh", "POST", undefined, undefined, full.cookie);
  assert.equal((await call("/access-requests", "GET", undefined, refreshed.body.accessToken)).status, 200);

  // an applicant asks for lecturer access; approving needs a fresh code every time
  const applicantEmail = mail("lect");
  const applicant = await call("/auth/signup", "POST", user(applicantEmail));
  const sent = await call("/access-requests", "POST", { ...lecturerForm, departmentId }, applicant.body.accessToken);
  assert.equal(sent.status, 201);
  const reviewUrl = `/access-requests/${sent.body.id}/review`;
  assert.equal((await call(reviewUrl, "POST", { approve: true }, admin)).status, 401);
  assert.equal((await call(reviewUrl, "POST", { approve: true, code: "000000" }, admin)).status, 401);
  await resetStep(adminEmail);
  const approved = await call(reviewUrl, "POST", { approve: true, code: authenticator.generate(secret) }, admin);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.role, "lecturer");
  assert.equal((await call("/auth/refresh", "POST", undefined, undefined, applicant.cookie)).status, 401, "approved user's sessions end");
  const lect = await call("/auth/login", "POST", { email: applicantEmail, password: PW });
  assert.equal((await call("/access-requests", "GET", undefined, lect.body.accessToken)).status, 403);

  const log = (await call("/users/audit", "GET", undefined, admin)).body.map((e: any) => e.action);
  for (const a of ["signup", "2fa_enabled", "login_2fa", "access_requested", "access_approved", "stepup_failed"]) assert.ok(log.includes(a), `audit has ${a}`);

  const viaRecovery = async (code: string) => {
    const l = await call("/auth/login", "POST", { email: adminEmail, password: PW });
    return call("/auth/login/2fa", "POST", { mfaToken: l.body.mfaToken, code });
  };
  assert.equal((await viaRecovery(recovery[0])).status, 200);
  assert.equal((await viaRecovery(recovery[0])).status, 401);
  assert.equal((await viaRecovery(recovery[1])).status, 200);

  const l = await call("/auth/login", "POST", { email: adminEmail, password: PW });
  for (let i = 0; i < 5; i++) assert.equal((await call("/auth/login/2fa", "POST", { mfaToken: l.body.mfaToken, code: "000000" })).status, 401);
  assert.equal((await call("/auth/login/2fa", "POST", { mfaToken: l.body.mfaToken, code: recovery[2] })).status, 429);
});
