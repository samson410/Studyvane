import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { authenticator } from "otplib";
import { PoolClient } from "pg";
import { config } from "./config";
import { db } from "./db";

authenticator.options = { window: 1 };
function key(): Buffer {
  if (!config.totpKey) throw Object.assign(new Error("Two-step login is not configured"), { status: 503 });
  return config.totpKey;
}
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

// The authenticator secret must be readable by the server, so it is encrypted (AES-256-GCM), unlike passwords which are hashed.
export function encrypt(text: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

export function decrypt(b64: string): string {
  const raw = Buffer.from(b64, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

/** Returns the 30-second step the code belongs to, or null if invalid. */
export function codeStep(secret: string, code: string): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const delta = authenticator.checkDelta(code, secret);
  return delta === null || delta === undefined ? null : Math.floor(Date.now() / 30000) + delta;
}

/** Checks a TOTP code for an enrolled user. Each code works once (replay protection). */
export async function verifyTotp(userId: number, code: string): Promise<boolean> {
  const { rows } = await db.query("SELECT totp_secret_enc FROM users WHERE id=$1 AND totp_enabled", [userId]);
  if (!rows[0]) return false;
  const step = codeStep(decrypt(rows[0].totp_secret_enc), code);
  if (step === null) return false;
  const r = await db.query(
    "UPDATE users SET totp_last_step=$2 WHERE id=$1 AND (totp_last_step IS NULL OR totp_last_step < $2)",
    [userId, step],
  );
  return r.rowCount === 1;
}

const normalise = (code: string) => code.toLowerCase().replace(/[^a-z0-9]/g, "");

export async function verifyRecovery(userId: number, code: string): Promise<boolean> {
  const r = await db.query(
    "UPDATE recovery_codes SET used_at=now() WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL",
    [userId, sha(normalise(code))],
  );
  return r.rowCount === 1;
}

export const verifyLoginCode = (userId: number, code: string) =>
  /^\d{6}$/.test(code) ? verifyTotp(userId, code) : verifyRecovery(userId, code);

export async function createRecoveryCodes(client: PoolClient, userId: number): Promise<string[]> {
  await client.query("DELETE FROM recovery_codes WHERE user_id=$1", [userId]);
  const codes: string[] = [];
  for (let i = 0; i < 8; i++) {
    const raw = randomBytes(5).toString("hex");
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
    await client.query("INSERT INTO recovery_codes (user_id, code_hash) VALUES ($1,$2)", [userId, sha(raw)]);
  }
  return codes;
}
