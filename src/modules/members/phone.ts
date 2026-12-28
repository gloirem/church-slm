import { DIAL, MAIN_COUNTRY, PHONE_RULES } from "./places";

/** A telephone number split into its country and the national number, as the member form shows it. */
export function splitPhone(value: string | null | undefined, country = "CD"): { country: string; national: string } {
  const digits = (value ?? "").replace(/[^\d+]/g, "");
  if (digits.startsWith("+") || digits.startsWith("00")) {
    const rest = digits.replace(/^\+|^00/, "");
    for (const length of [3, 2, 1]) {
      const code = rest.slice(0, length);
      const found = Object.keys(DIAL).filter((key) => DIAL[key] === code);
      if (found.length > 0) return { country: found.includes(country) ? country : (MAIN_COUNTRY[code] ?? found[0]!), national: rest.slice(length) };
    }
  }
  return { country, national: digits.replace(/\D/g, "") };
}

/** The national number without spaces, a repeated country code, or the first zero. */
function nationalDigits(country: string, typed: string): string {
  const rule = PHONE_RULES[country];
  const code = DIAL[country] ?? "243";
  let digits = typed.replace(/\D/g, "");
  if (digits.startsWith(`00${code}`)) digits = digits.slice(2 + code.length);
  else if (digits.length > (rule ? 11 : 12) && digits.startsWith(code)) digits = digits.slice(code.length);
  else if (typed.trim().startsWith("+") && digits.startsWith(code)) digits = digits.slice(code.length);
  return rule?.keepZero ? digits : digits.replace(/^0+/, "");
}

/** Checks a number for its country. Empty is accepted. `value` is the number to keep: "+243 97 123 45 67". */
export function checkPhone(country: string, typed: string): { ok: boolean; value: string } {
  const digits = nationalDigits(country, typed);
  if (!digits) return { ok: !typed.trim(), value: "" };
  const rule = PHONE_RULES[country];
  if (!(rule ? rule.pattern.test(digits) : /^\d{6,12}$/.test(digits))) return { ok: false, value: "" };
  const parts: string[] = [];
  let at = 0;
  for (const size of rule?.groups ?? [3, 3, 3, 3]) {
    if (at >= digits.length) break;
    parts.push(digits.slice(at, at + size));
    at += size;
  }
  if (at < digits.length) parts.push(digits.slice(at));
  return { ok: true, value: `+${DIAL[country] ?? "243"} ${parts.join(" ")}` };
}
