import bcrypt from "bcryptjs";
import { db } from "../db";
import { checkPassword } from "../password";

async function main() {
  const email = process.env.ADMIN_EMAIL?.toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD in .env");
  const problems = checkPassword(password, [email.split("@")[0]]);
  if (password.length < 8) problems.push("Admin passwords need at least 8 characters");
  if (problems.length) throw new Error(problems.join("; "));
  const inst = await db.query("SELECT id FROM institutions ORDER BY id LIMIT 1");
  if (!inst.rows[0]) throw new Error("Run npm run seed first (it creates your institution)");
  // the first super admin made on the server is the owner: other super admins can never remove or change them
  const hasOwner = (await db.query("SELECT 1 FROM users WHERE is_owner")).rowCount! > 0;
  await db.query(
    `INSERT INTO users (institution_id, email, password_hash, full_name, role, is_owner)
     VALUES ($1, $2, $3, $4, 'super_admin', $5)`,
    [inst.rows[0].id, email, await bcrypt.hash(password, 12), process.env.ADMIN_NAME?.trim() || "Super Admin", !hasOwner],
  );
  console.log(hasOwner ? "Created as a super admin." : "Created as the OWNER super admin.");
  console.log("Super admin created:", email, "\nLog in, then turn on two-step login (required before admin features work).");
  await db.end();
}

main().catch((e) => { console.error(e.message); process.exit(1); });
