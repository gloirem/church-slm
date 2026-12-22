/**
 * Telephone numbers as a way to sign in. Same rules as `app.login_phone` in the
 * database: digits with the country code; a national number is Congolese.
 */
export function loginPhone(value: string | null | undefined): string | null {
  const digits = (value ?? "").split("/")[0].replace(/\D/g, "");
  if (/^00[1-9]\d{8,12}$/.test(digits)) return digits.slice(2);
  if (/^0\d{9}$/.test(digits)) return `243${digits.slice(1)}`;
  if (/^[1-9]\d{8}$/.test(digits)) return `243${digits}`;
  if (/^2430\d{9}$/.test(digits)) return `243${digits.slice(4)}`;
  return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
}

/** "243817000111" as people write it: +243 817 000 111. */
export function showPhone(phone: string): string {
  return phone.startsWith("243") && phone.length === 12 ? `+243 ${phone.slice(3, 6)} ${phone.slice(6, 9)} ${phone.slice(9)}` : `+${phone}`;
}

/** Address of an account created without an e-mail: never shown, receives nothing. */
export const isInternalEmail = (email: string | null | undefined) => Boolean(email?.endsWith("@tel.church-platform-slm.netlify.app"));

/** An address contains an @; anything else must be a number. */
export const isPhoneEntry = (value: string) => !value.includes("@") && loginPhone(value) !== null;

/** Ready WhatsApp message; without a number, WhatsApp asks who to send it to. */
export const whatsappLink = (phone: string | null, text: string) => `https://wa.me/${phone ?? ""}?text=${encodeURIComponent(text)}`;
