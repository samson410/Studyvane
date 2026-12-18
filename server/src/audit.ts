import { db } from "./db";

export function audit(actorId: number | null, action: string, ip?: string, targetId?: number | null, detail?: object) {
  return db
    .query("INSERT INTO audit_log (actor_id, action, target_id, ip, detail) VALUES ($1,$2,$3,$4,$5)", [
      actorId, action, targetId ?? null, ip ?? null, detail ? JSON.stringify(detail) : null,
    ])
    .catch((e) => console.error("audit log failed", e));
}
