import bcrypt from "bcryptjs";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { authenticator } from "otplib";
import QRCode from "qrcode";
import { z } from "zod";
import { audit } from "../audit";
import { handle } from "../async";
import { COOKIE, cookieOptions, hashToken, mfaChallengeToken, readMfaChallenge, requireAuth, startSession } from "../auth";
import { db } from "../db";
import { clearFailures, lockedSeconds, lockMessage, recordFailure } from "../lockout";
import { codeStep, createRecoveryCodes, decrypt, encrypt, verifyLoginCode } from "../mfa";
import { checkPassword } from "../password";

export const authRouter = Router();
authRouter.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 100 }));

const email = z.string().trim().toLowerCase().email();
const signup = z
  .object({
    email,
    password: z.string().max(200),
    fullName: z.string().trim().min(2).max(100),
    institutionId: z.number().int().positive(),
    departmentId: z.number().int().positive(),
    level: z.literal([100, 200, 300, 400, 500, 600]),
  })
  .superRefine((d, ctx) => {
    const personal = [d.email.split("@")[0], ...d.fullName.split(/\s+/)];
    for (const message of checkPassword(d.password, personal)) ctx.addIssue({ code: "custom", path: ["password"], message });
  });

authRouter.post("/signup", handle(async (req, res) => {
  const data = signup.parse(req.body);
  // everyone signs up as a student; staff access is requested later and approved by a super admin
  const dept = await db.query("SELECT 1 FROM departments WHERE id=$1 AND institution_id=$2", [data.departmentId, data.institutionId]);
  if (!dept.rowCount) return res.status(400).json({ error: "Pick a department from the list" });
  const hash = await bcrypt.hash(data.password, 12);
  const { rows } = await db.query(
    `INSERT INTO users (institution_id, email, password_hash, full_name, department_id, level)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [data.institutionId, data.email, hash, data.fullName, data.departmentId, data.level],
  );
  await audit(rows[0].id, "signup", req.ip);
  res.status(201).json({ accessToken: await startSession(res, rows[0].id, false) });
}));

const DUMMY_HASH = "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidi";

authRouter.post("/login", handle(async (req, res) => {
  const data = z.object({ email, password: z.string().max(200) }).parse(req.body);
  // Keyed by email + IP, so a stranger can't lock the real owner out of their account
  const key = `${data.email}|${req.ip}`;
  const locked = await lockedSeconds(key);
  if (locked) {
    res.set("Retry-After", String(locked));
    return res.status(429).json({ error: lockMessage(locked) });
  }

  const { rows } = await db.query("SELECT id, password_hash, totp_enabled FROM users WHERE email=$1", [data.email]);
  // compare even for unknown emails so response time doesn't reveal which emails exist
  const ok = await bcrypt.compare(data.password, rows[0]?.password_hash ?? DUMMY_HASH);
  if (!ok || !rows[0]) {
    await recordFailure(key);
    await audit(rows[0]?.id ?? null, "login_failed", req.ip, null, { email: data.email });
    return res.status(401).json({ error: "Wrong email or password" });
  }

  await clearFailures(key);
  if (rows[0].totp_enabled) {
    return res.json({ mfaRequired: true, mfaToken: mfaChallengeToken(rows[0].id) });
  }
  await audit(rows[0].id, "login", req.ip);
  res.json({ accessToken: await startSession(res, rows[0].id, false) });
}));

// Second step: a 6-digit app code, or a one-time recovery code
authRouter.post("/login/2fa", handle(async (req, res) => {
  const data = z.object({ mfaToken: z.string(), code: z.string().trim().min(6).max(20) }).parse(req.body);
  const userId = readMfaChallenge(data.mfaToken);
  if (!userId) return res.status(401).json({ error: "Please log in again" });

  // per account (not per IP): attackers must already know the password, and guessing codes from many IPs shouldn't help
  const key = `2fa|${userId}`;
  const locked = await lockedSeconds(key);
  if (locked) {
    res.set("Retry-After", String(locked));
    return res.status(429).json({ error: lockMessage(locked) });
  }
  if (!(await verifyLoginCode(userId, data.code))) {
    await recordFailure(key);
    await audit(userId, "2fa_failed", req.ip);
    return res.status(401).json({ error: "Wrong or already used code" });
  }
  await clearFailures(key);
  await audit(userId, "login_2fa", req.ip);
  res.json({ accessToken: await startSession(res, userId, true) });
}));

// Turning on two-step login: password first, then prove the app works with a code
authRouter.post("/2fa/setup", requireAuth, handle(async (req, res) => {
  const { password } = z.object({ password: z.string().max(200) }).parse(req.body);
  const user = res.locals.user;
  const key = `setup|${user.id}`;
  const locked = await lockedSeconds(key);
  if (locked) return res.status(429).json({ error: lockMessage(locked) });
  if (user.totp_enabled) return res.status(409).json({ error: "Two-step login is already on" });

  const { rows } = await db.query("SELECT email, password_hash FROM users WHERE id=$1", [user.id]);
  if (!(await bcrypt.compare(password, rows[0].password_hash))) {
    await recordFailure(key);
    return res.status(401).json({ error: "Wrong password" });
  }
  const secret = authenticator.generateSecret();
  await db.query("UPDATE users SET totp_pending_enc=$2 WHERE id=$1", [user.id, encrypt(secret)]);
  const otpauthUrl = authenticator.keyuri(rows[0].email, "Studyvane", secret);
  res.json({ otpauthUrl, secret, qrDataUrl: await QRCode.toDataURL(otpauthUrl) });
}));

authRouter.post("/2fa/enable", requireAuth, handle(async (req, res) => {
  const { code } = z.object({ code: z.string().trim().length(6) }).parse(req.body);
  const user = res.locals.user;
  const key = `2fa|${user.id}`;
  const locked = await lockedSeconds(key);
  if (locked) return res.status(429).json({ error: lockMessage(locked) });

  const { rows } = await db.query("SELECT totp_pending_enc FROM users WHERE id=$1 AND NOT totp_enabled", [user.id]);
  const step = rows[0]?.totp_pending_enc ? codeStep(decrypt(rows[0].totp_pending_enc), code) : null;
  if (step === null) {
    await recordFailure(key);
    return res.status(401).json({ error: "Wrong code, or setup not started" });
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE users SET totp_secret_enc=totp_pending_enc, totp_pending_enc=NULL, totp_enabled=true, totp_last_step=$2 WHERE id=$1`,
      [user.id, step],
    );
    const recoveryCodes = await createRecoveryCodes(client, user.id);
    // every existing session ends, so a stolen session can't ride along into staff access
    await client.query("DELETE FROM refresh_tokens WHERE user_id=$1", [user.id]);
    await client.query("COMMIT");
    await clearFailures(key);
    await audit(user.id, "2fa_enabled", req.ip);
    res.clearCookie(COOKIE, cookieOptions).json({
      recoveryCodes,
      message: "Two-step login is on. Save these recovery codes somewhere safe; each works once. Now log in again.",
    });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));

authRouter.post("/refresh", handle(async (req, res) => {
  const token = req.cookies[COOKIE];
  const { rows } = await db.query(
    "DELETE FROM refresh_tokens WHERE token_hash=$1 AND expires_at > now() RETURNING user_id, mfa",
    [hashToken(token ?? "")],
  );
  if (!rows[0]) return res.status(401).json({ error: "Please log in" });
  res.json({ accessToken: await startSession(res, rows[0].user_id, rows[0].mfa) });
}));

authRouter.post("/logout", handle(async (req, res) => {
  await db.query("DELETE FROM refresh_tokens WHERE token_hash=$1", [hashToken(req.cookies[COOKIE] ?? "")]);
  res.clearCookie(COOKIE, cookieOptions).status(204).end();
}));
