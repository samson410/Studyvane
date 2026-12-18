import { test as isCommon } from "fxa-common-password-list";

const LEET: Record<string, string> = { "@": "a", "4": "a", "0": "o", "1": "l", "3": "e", "$": "s", "5": "s", "7": "t", "!": "i" };

/** Forms an attacker would try first: "P@ssw0rd123!" should be caught as "password". */
function variants(password: string): string[] {
  const lower = password.toLowerCase();
  const stripped = lower.replace(/[^a-z]+$/, "");
  const leet = lower.replace(/[@4013$57!]/g, (c) => LEET[c]);
  const leetStripped = leet.replace(/[^a-z]+$/, "");
  return [...new Set([lower, stripped, leet, leetStripped])].filter((v) => v.length >= 3);
}

export function checkPassword(password: string, personal: string[] = []): string[] {
  const problems: string[] = [];
  if (password.length < 8) problems.push("Use at least 8 characters");
  if (Buffer.byteLength(password) > 72) problems.push("Use at most 72 bytes");
  if (!/[a-z]/.test(password)) problems.push("Include a lowercase letter");
  if (!/[A-Z]/.test(password)) problems.push("Include an uppercase letter");
  if (!/\d/.test(password)) problems.push("Include a number");
  if (variants(password).some((v) => isCommon(v))) problems.push("This password is too common");
  const lower = password.toLowerCase();
  if (personal.some((p) => p.length >= 4 && lower.includes(p.toLowerCase()))) {
    problems.push("Don't include your name or email in your password");
  }
  return problems;
}
