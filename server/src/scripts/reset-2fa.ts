// Run on the server only, for a staff member who lost their phone AND recovery codes: npm run reset-2fa -- person@example.com
import { db } from "../db";

async function main() {
  const email = process.argv[2]?.toLowerCase();
  if (!email) throw new Error("Usage: npm run reset-2fa -- email");
  const { rows } = await db.query(
    `UPDATE users SET totp_secret_enc=NULL, totp_pending_enc=NULL, totp_enabled=false, totp_last_step=NULL WHERE email=$1 RETURNING id`,
    [email],
  );
  if (!rows[0]) throw new Error("No such user");
  await db.query("DELETE FROM recovery_codes WHERE user_id=$1", [rows[0].id]);
  await db.query("DELETE FROM refresh_tokens WHERE user_id=$1", [rows[0].id]);
  await db.query("INSERT INTO audit_log (action, target_id, detail) VALUES ('2fa_reset_by_server_owner', $1, $2)", [rows[0].id, JSON.stringify({ email })]);
  console.log("Two-step login reset for", email, "- they must enrol again.");
  await db.end();
}

main().catch((e) => { console.error(e.message); process.exit(1); });
