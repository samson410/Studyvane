import { createHash, randomBytes } from "crypto";
import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "./config";
import { db } from "./db";

const REFRESH_DAYS = 30;
export const COOKIE = "refresh_token";
export const cookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/api/auth",
};

export const STAFF_ROLES = ["course_rep", "lecturer", "department_admin", "super_admin"];
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** mfa = true only when the session was opened with a second-step code. */
export async function startSession(res: Response, userId: number, mfa: boolean) {
  const token = randomBytes(48).toString("hex");
  await db.query(
    `INSERT INTO refresh_tokens (token_hash, user_id, expires_at, mfa) VALUES ($1, $2, now() + make_interval(days => $3), $4)`,
    [hashToken(token), userId, REFRESH_DAYS, mfa],
  );
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: REFRESH_DAYS * 86400000 });
  return jwt.sign({ mfa }, config.jwtSecret, { subject: String(userId), expiresIn: "15m" });
}

export const mfaChallengeToken = (userId: number) =>
  jwt.sign({ purpose: "mfa" }, config.jwtSecret, { subject: String(userId), expiresIn: "5m" });

export function readMfaChallenge(token: string): number | null {
  try {
    const p = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] }) as jwt.JwtPayload;
    return p.purpose === "mfa" ? Number(p.sub) : null;
  } catch {
    return null;
  }
}

export type AuthUser = { id: number; role: string; institution_id: number; totp_enabled: boolean; mfa: boolean };

/** Checks the access token, then reads the role from the database so changes apply at once. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  let id: number;
  let mfa = false;
  try {
    const token = req.headers.authorization?.replace(/^Bearer /, "") ?? "";
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] }) as jwt.JwtPayload;
    if (payload.purpose) throw new Error("not an access token");
    id = Number(payload.sub);
    mfa = payload.mfa === true;
  } catch {
    return res.status(401).json({ error: "Please log in" });
  }
  try {
    const { rows } = await db.query("SELECT id, role, institution_id, totp_enabled FROM users WHERE id=$1", [id]);
    if (!rows[0]) return res.status(401).json({ error: "Please log in" });
    res.locals.user = { ...rows[0], mfa } as AuthUser;
    next();
  } catch (e) {
    next(e);
  }
}

/** Staff-only routes: right role, plus (when REQUIRE_STAFF_2FA is on) two-step login enrolled and passed this session. */
export const requireStaff = (...roles: string[]) =>
  (_req: Request, res: Response, next: NextFunction) => {
    const u = res.locals.user as AuthUser;
    if (!(roles.length ? roles : STAFF_ROLES).includes(u.role)) return res.status(403).json({ error: "Not allowed" });
    if (config.requireStaff2fa && (!u.totp_enabled || !u.mfa)) {
      return res.status(403).json({ error: "Two-step login is required for staff accounts", code: "2FA_REQUIRED" });
    }
    next();
  };
