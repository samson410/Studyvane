import { Router } from "express";
import { z } from "zod";
import { audit } from "../audit";
import { handle } from "../async";
import { requireAuth, requireStaff } from "../auth";
import { config } from "../config";
import { db } from "../db";
import { clearFailures, lockedSeconds, lockMessage, recordFailure } from "../lockout";
import { verifyTotp } from "../mfa";
import { normalizePhone } from "../phone";
import { intakeYearFor } from "../session";

export const accessRouter = Router();
accessRouter.use(requireAuth);

const MAX_REQUESTS_PER_DAY = 3;
const level = z.literal([100, 200, 300, 400, 500, 600]);
const phone = z.string().trim().refine((p) => normalizePhone(p) !== null, "Enter a valid Nigerian phone number");
const text = (max: number) => z.string().trim().min(2).max(max);

const submit = z.discriminatedUnion("requestedRole", [
  z.object({
    requestedRole: z.literal("course_rep"),
    phone,
    consent: z.literal(true),
    departmentId: z.number().int().positive(),
    level,
    position: z.enum(["rep", "assistant"]),
    appointedBy: text(200), // who appointed or elected you
    referee: text(200), // a lecturer who can confirm: name and phone
  }),
  z.object({
    requestedRole: z.literal("lecturer"),
    phone,
    consent: z.literal(true),
    departmentId: z.number().int().positive(),
    title: text(50),
    courses: text(300), // courses you teach
    staffEmail: z.string().trim().toLowerCase().email().optional(), // university staff email, if you have one
  }),
]);

// A student asks for lecturer / class rep access
accessRouter.post("/", handle(async (req, res) => {
  const user = res.locals.user;
  if (user.role !== "student") return res.status(409).json({ error: "You already have staff access" });
  const { requestedRole, phone: rawPhone, consent: _consent, ...answers } = submit.parse(req.body);

  const dept = await db.query("SELECT 1 FROM departments WHERE id=$1 AND institution_id=$2", [answers.departmentId, user.institution_id]);
  if (!dept.rowCount) return res.status(400).json({ error: "Pick a department from the list" });

  const recent = await db.query(
    "SELECT count(*)::int AS n FROM access_requests WHERE user_id=$1 AND created_at > now() - interval '24 hours'",
    [user.id],
  );
  if (recent.rows[0].n >= MAX_REQUESTS_PER_DAY) {
    return res.status(429).json({ error: "You've sent several requests today. Please try again tomorrow." });
  }

  try {
    const { rows } = await db.query(
      `INSERT INTO access_requests (user_id, requested_role, phone, answers) VALUES ($1,$2,$3,$4) RETURNING id, status`,
      [user.id, requestedRole, normalizePhone(rawPhone), JSON.stringify(answers)],
    );
    await audit(user.id, "access_requested", req.ip, null, { requestedRole });
    return res.status(201).json(rows[0]);
  } catch (e: any) {
    if (e.code === "23505") return res.status(409).json({ error: "You already have a request waiting for review" });
    throw e;
  }
}));

// My own requests and their outcome
accessRouter.get("/mine", handle(async (_req, res) => {
  const { rows } = await db.query(
    "SELECT id, requested_role, status, review_note, created_at, reviewed_at FROM access_requests WHERE user_id=$1 ORDER BY id DESC LIMIT 10",
    [res.locals.user.id],
  );
  res.json(rows);
}));

// Super admin: the review queue
accessRouter.get("/", requireStaff("super_admin"), handle(async (req, res) => {
  const status = z.enum(["pending", "approved", "rejected"]).default("pending").parse(req.query.status);
  const { rows } = await db.query(
    `SELECT r.id, r.status, r.requested_role, r.phone, r.answers, r.review_note, r.created_at, r.reviewed_at,
            'https://wa.me/' || regexp_replace(r.phone, '\\D', '', 'g') AS whatsapp_link,
            u.id AS user_id, u.full_name, u.email, u.level AS profile_level, d.name AS profile_department
     FROM access_requests r
     JOIN users u ON u.id = r.user_id
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE r.status = $1 ORDER BY r.created_at`,
    [status],
  );
  res.json(rows);
}));

const review = z.object({
  approve: z.boolean(),
  note: z.string().trim().max(500).optional(),
  // for class reps and lecturers: override what they wrote on the form
  departmentId: z.number().int().positive().optional(),
  level: level.optional(),
  position: z.enum(["rep", "assistant"]).optional(),
  code: z.string().trim().optional(), // authenticator code, only when REQUIRE_STAFF_2FA is on
});

accessRouter.post("/:id/review", requireStaff("super_admin"), handle(async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  const b = review.parse(req.body);
  const admin = res.locals.user;

  if (config.requireStaff2fa) {
    const key = `2fa|${admin.id}`;
    const locked = await lockedSeconds(key);
    if (locked) return res.status(429).json({ error: lockMessage(locked) });
    if (!b.code || !(await verifyTotp(admin.id, b.code))) {
      await recordFailure(key);
      await audit(admin.id, "stepup_failed", req.ip, null, { requestId: id });
      return res.status(401).json({ error: "Wrong or missing code. Wait for the next code from your app." });
    }
    await clearFailures(key);
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT * FROM access_requests WHERE id=$1 AND status='pending' FOR UPDATE", [id]);
    const r = found.rows[0];
    if (!r) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "No pending request with that id" });
    }

    if (!b.approve) {
      await client.query(
        "UPDATE access_requests SET status='rejected', reviewed_by=$2, review_note=$3, reviewed_at=now() WHERE id=$1",
        [id, admin.id, b.note ?? null],
      );
      await client.query("COMMIT");
      await audit(admin.id, "access_rejected", req.ip, r.user_id, { requestId: id });
      return res.json({ id, status: "rejected" });
    }

    const departmentId = b.departmentId ?? r.answers.departmentId;
    const dept = await client.query(
      "SELECT 1 FROM departments d JOIN users u ON u.institution_id = d.institution_id WHERE d.id=$1 AND u.id=$2",
      [departmentId, r.user_id],
    );
    if (!dept.rowCount) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "That department doesn't belong to this person's institution" });
    }
    const isRep = r.requested_role === "course_rep";
    const position = isRep ? (b.position ?? r.answers.position) : null;
    const intakeYear = isRep ? intakeYearFor(b.level ?? r.answers.level) : null;

    const upd = await client.query(
      `UPDATE users SET role=$2, phone=$3, staff_department_id=$4, staff_intake_year=$5, staff_position=$6
       WHERE id=$1 AND role='student' RETURNING id`,
      [r.user_id, r.requested_role, r.phone, departmentId, intakeYear, position],
    );
    if (!upd.rowCount) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "This person is no longer a student account" });
    }
    await client.query(
      "UPDATE access_requests SET status='approved', reviewed_by=$2, review_note=$3, reviewed_at=now() WHERE id=$1",
      [id, admin.id, b.note ?? null],
    );
    // their sessions end, so the next login starts clean under the new role
    await client.query("DELETE FROM refresh_tokens WHERE user_id=$1", [r.user_id]);
    await client.query("COMMIT");
    await audit(admin.id, "access_approved", req.ip, r.user_id, { requestId: id, role: r.requested_role, departmentId, position, intakeYear });
    res.json({ id, status: "approved", role: r.requested_role, departmentId, position, intakeYear });
  } catch (e: any) {
    await client.query("ROLLBACK").catch(() => {});
    if (e.code === "23505") {
      return res.status(409).json({ error: "That class already has this position filled. Remove the current person first." });
    }
    throw e;
  } finally {
    client.release();
  }
}));
