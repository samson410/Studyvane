import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

// Staff two-step login. Off for the MVP (set REQUIRE_STAFF_2FA=false); anything but "false" means ON.
const requireStaff2fa = process.env.REQUIRE_STAFF_2FA !== "false";
const totpKeyHex = process.env.TOTP_ENCRYPTION_KEY;
if (requireStaff2fa && !totpKeyHex) throw new Error("Missing environment variable TOTP_ENCRYPTION_KEY");
const totpKey = totpKeyHex ? Buffer.from(totpKeyHex, "hex") : null;
if (totpKey && totpKey.length !== 32) throw new Error("TOTP_ENCRYPTION_KEY must be 64 hex characters (32 bytes)");

export const config = {
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),
  totpKey,
  requireStaff2fa,
  clientOrigin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173",
  port: Number(process.env.PORT ?? 4000),
};
