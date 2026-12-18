/** Nigerian numbers only for now. Accepts 0803 123 4567, +234 803 123 4567, 2348031234567. Returns +2348031234567, or null. */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, "");
  let national: string | null = null;
  if (/^0\d{10}$/.test(digits)) national = digits.slice(1);
  else if (/^\+?234\d{10}$/.test(digits)) national = digits.replace(/^\+?234/, "");
  if (!national || !/^[789]\d{9}$/.test(national)) return null;
  return `+234${national}`;
}
