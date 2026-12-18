// Run with REQUIRE_STAFF_2FA=false (the MVP setup). Uses a throwaway database: it deletes @example.com users first.
import assert from "node:assert";
import { after, before, test } from "node:test";
import { app } from "../src/app";
import { db } from "../src/db";
import { intakeYearFor } from "../src/session";
import { cleanup, client, lookup, PW } from "./helpers";

const server = app.listen(0);
const call = client(`http://localhost:${(server.address() as { port: number }).port}/api`);
before(cleanup);
after(async () => { server.close(); await db.end(); });

const stamp = Date.now();
let n = 0;
let institutionId: number, cs: number, se: number;

async function student(extra = {}) {
  const email = `s${++n}x${stamp}@example.com`;
  const r = await call("/auth/signup", "POST", { email, password: PW, fullName: "Test Person", institutionId, departmentId: cs, level: 300, ...extra });
  assert.equal(r.status, 201);
  return { email, token: r.body.accessToken as string, cookie: r.cookie };
}
const repForm = (extra = {}) => ({
  requestedRole: "course_rep", phone: "0803 123 4567", consent: true, departmentId: cs, level: 300, position: "rep",
  appointedBy: "Elected by the class", referee: "Dr Ade, 08030000000", ...extra,
});

test("MVP access requests", async () => {
  const l = await lookup(call);
  institutionId = l.institutionId; cs = l.dept("Computer Science"); se = l.dept("Software Engineering");

  // the super admin is made on the server; here, straight in the database
  const boss = await student();
  await db.query("UPDATE users SET role='super_admin' WHERE email=$1", [boss.email]);
  const admin = boss.token;
  const review = (id: number, body: object, token = admin) => call(`/access-requests/${id}/review`, "POST", body, token);

  // students can't promote themselves, whatever they send
  const liar = await student({ role: "super_admin", requestedRole: "lecturer" });
  assert.equal((await call("/users/me", "GET", undefined, liar.token)).body.role, "student");
  assert.equal((await call("/access-requests", "GET", undefined, liar.token)).status, 403);
  assert.equal((await call("/access-requests/1/review", "POST", { approve: true }, liar.token)).status, 403);
  assert.equal((await call("/access-requests", "POST", repForm())).status, 401);

  // validation
  assert.equal((await call("/access-requests", "POST", repForm({ phone: "12345" }), liar.token)).status, 400);
  assert.equal((await call("/access-requests", "POST", repForm({ consent: false }), liar.token)).status, 400);
  assert.equal((await call("/access-requests", "POST", repForm({ departmentId: 999999 }), liar.token)).status, 400);
  assert.equal((await call("/access-requests", "POST", { ...repForm(), referee: undefined }, liar.token)).status, 400);

  // one pending request; phone is normalised; admin sees a WhatsApp link
  const a = await student();
  const sentA = await call("/access-requests", "POST", repForm(), a.token);
  assert.equal(sentA.status, 201);
  assert.equal((await call("/access-requests", "POST", repForm(), a.token)).status, 409);
  assert.equal((await call("/users/me", "GET", undefined, a.token)).body.has_pending_request, true);
  const queue = (await call("/access-requests", "GET", undefined, admin)).body;
  const row = queue.find((q: any) => q.id === sentA.body.id);
  assert.equal(row.phone, "+2348031234567");
  assert.equal(row.whatsapp_link, "https://wa.me/2348031234567");
  assert.equal(row.answers.position, "rep");

  // approve as class rep: scope is set by the admin, sessions end, role is class rep
  const ok = await review(sentA.body.id, { approve: true });
  assert.equal(ok.status, 200);
  const meA = (await call("/auth/login", "POST", { email: a.email, password: PW })).body.accessToken;
  const profile = (await call("/users/me", "GET", undefined, meA)).body;
  assert.equal(profile.role, "course_rep");
  assert.equal(profile.staff_department_id, cs);
  assert.equal(profile.staff_intake_year, intakeYearFor(300));
  assert.equal(profile.staff_level, 300);
  assert.equal(profile.staff_position, "rep");
  assert.equal((await call("/auth/refresh", "POST", undefined, undefined, a.cookie)).status, 401);
  assert.equal((await call("/access-requests", "GET", undefined, meA)).status, 403, "a class rep can't review requests");
  assert.equal((await call("/access-requests", "POST", repForm(), meA)).status, 409, "staff can't request again");
  assert.equal((await call("/users/me", "PATCH", { level: 100 }, meA)).body.staff_level, 300, "profile edits don't change class rep scope");

  // one rep and one assistant per department and class
  const b = await student();
  const sentB = await call("/access-requests", "POST", repForm(), b.token);
  assert.equal((await review(sentB.body.id, { approve: true })).status, 409, "second rep for the same class");
  assert.equal((await review(sentB.body.id, { approve: true, position: "assistant" })).status, 200);
  const c = await student();
  const sentC = await call("/access-requests", "POST", repForm({ position: "assistant" }), c.token);
  assert.equal((await review(sentC.body.id, { approve: true })).status, 409, "second assistant for the same class");
  assert.equal((await review(sentC.body.id, { approve: true, level: 400 })).status, 200, "another level has its own slots");
  const d = await student();
  const sentD = await call("/access-requests", "POST", repForm({ departmentId: se }), d.token);
  assert.equal((await review(sentD.body.id, { approve: true })).status, 200, "another department has its own slots");

  // lecturers: no slot limit; they can be approved with a department
  const lecturerForm = { requestedRole: "lecturer", phone: "07031234567", consent: true, departmentId: cs, title: "Dr.", courses: "CSC 301, CSC 305" };
  for (let i = 0; i < 2; i++) {
    const lect = await student();
    const sent = await call("/access-requests", "POST", lecturerForm, lect.token);
    const done = await review(sent.body.id, { approve: true });
    assert.equal(done.status, 200);
    assert.equal(done.body.role, "lecturer");
  }

  // rejection with a reason; they see it, and may apply again
  const e = await student();
  const sentE = await call("/access-requests", "POST", lecturerForm, e.token);
  assert.equal((await review(sentE.body.id, { approve: false, note: "Could not confirm with the department" })).status, 200);
  assert.equal((await review(sentE.body.id, { approve: false })).status, 404, "already decided");
  const mine = (await call("/access-requests/mine", "GET", undefined, e.token)).body;
  assert.equal(mine[0].status, "rejected");
  assert.equal(mine[0].review_note, "Could not confirm with the department");
  assert.equal((await call("/users/me", "GET", undefined, e.token)).body.has_pending_request, false);
  assert.equal((await call("/access-requests", "POST", lecturerForm, e.token)).status, 201, "reapply after rejection");

  // spam limit: 3 requests per person per day
  const f = await student();
  for (let i = 0; i < 3; i++) {
    const sent = await call("/access-requests", "POST", lecturerForm, f.token);
    assert.equal(sent.status, 201);
    await review(sent.body.id, { approve: false });
  }
  assert.equal((await call("/access-requests", "POST", lecturerForm, f.token)).status, 429);

  const log = (await call("/users/audit", "GET", undefined, admin)).body.map((x: any) => x.action);
  for (const action of ["access_requested", "access_approved", "access_rejected"]) assert.ok(log.includes(action));
});
