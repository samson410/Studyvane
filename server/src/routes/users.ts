import { Router } from "express";
import { z } from "zod";
import { handle } from "../async";
import { requireAuth, requireStaff } from "../auth";
import { db } from "../db";
import { PROFILE, present } from "../profile";

export const usersRouter = Router();
usersRouter.use(requireAuth);

usersRouter.get("/me", handle(async (_req, res) => {
  const { rows } = await db.query(`SELECT ${PROFILE} FROM users WHERE id=$1`, [res.locals.user.id]);
  res.json(present(rows[0]));
}));

usersRouter.patch("/me", handle(async (req, res) => {
  const data = z.object({
    fullName: z.string().trim().min(2).max(100).optional(),
    departmentId: z.number().int().positive().optional(),
    level: z.literal([100, 200, 300, 400, 500, 600]).optional(),
  }).parse(req.body);
  if (data.departmentId) {
    const ok = await db.query("SELECT 1 FROM departments WHERE id=$1 AND institution_id=$2", [data.departmentId, res.locals.user.institution_id]);
    if (!ok.rowCount) return res.status(400).json({ error: "Pick a department from the list" });
  }
  // class rep scope (staff_*) can only be changed by a super admin, never from the profile
  const { rows } = await db.query(
    `UPDATE users SET full_name=COALESCE($2,full_name), department_id=COALESCE($3,department_id), level=COALESCE($4,level)
     WHERE id=$1 RETURNING ${PROFILE}`,
    [res.locals.user.id, data.fullName, data.departmentId, data.level],
  );
  res.json(present(rows[0]));
}));

usersRouter.get("/audit", requireStaff("super_admin"), handle(async (_req, res) => {
  const { rows } = await db.query("SELECT id, at, actor_id, action, target_id, ip, detail FROM audit_log ORDER BY id DESC LIMIT 200");
  res.json(rows);
}));
