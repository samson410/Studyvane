import { levelFor } from "./session";

export const PROFILE = `id, email, full_name, department_id, level, role, institution_id, totp_enabled, phone, is_owner,
  staff_department_id, staff_intake_year, staff_position,
  EXISTS (SELECT 1 FROM access_requests r WHERE r.user_id = users.id AND r.status = 'pending') AS has_pending_request`;

export const present = (u: any) => ({ ...u, staff_level: u.staff_intake_year ? levelFor(u.staff_intake_year) : null });
