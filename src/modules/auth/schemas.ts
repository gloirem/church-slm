import * as z from "zod/mini";

/** Error messages are translation keys under `auth.errors`. */
const email = z.pipe(z.string().check(z.trim(), z.minLength(1, "emailRequired")), z.email("emailInvalid"));

/** bcrypt, used by the authentication service, reads at most 72 bytes. */
export const PASSWORD_MIN = 10;
const password = z.string().check(z.minLength(PASSWORD_MIN, "passwordShort"), z.maxLength(72, "passwordLong"));
const same = (values: { password: string; confirm: string }) => values.password === values.confirm;
const mismatch = { error: "passwordMismatch", path: ["confirm"] };

export const forgotSchema = z.object({ email });
export const resetSchema = z.object({ password, confirm: z.string() }).check(z.refine(same, mismatch));
export const signUpSchema = z.object({ email, password, confirm: z.string() }).check(z.refine(same, mismatch));

/** `phone`: account opened from an invitation sent to a telephone number. `link`: new password from a link given by the church office. */
export const AUTH_SCHEMAS = { forgot: forgotSchema, reset: resetSchema, signUp: signUpSchema, phone: resetSchema, link: resetSchema } as const;
export type AuthFormKind = keyof typeof AUTH_SCHEMAS;
export const AUTH_FIELDS: Record<AuthFormKind, readonly ("email" | "password" | "confirm")[]> = {
  forgot: ["email"],
  reset: ["password", "confirm"],
  signUp: ["email", "password", "confirm"],
  phone: ["password", "confirm"],
  link: ["password", "confirm"],
};

export const AUTH_FIELD_ERRORS = [
  "emailRequired",
  "emailInvalid",
  "passwordShort",
  "passwordLong",
  "passwordMismatch",
] as const;
export const AUTH_FORM_ERRORS = [
  "notConfigured",
  "invalid",
  "network",
  "tooMany",
  "emailNotSent",
  "passwordWeak",
  "samePassword",
  "linkExpired",
  "invitationInvalid",
  "invitationUsed",
  "failed",
] as const;
export type AuthFormError = (typeof AUTH_FORM_ERRORS)[number];
export const AUTH_NOTICES = ["sent", "checkEmail"] as const;
export type AuthNotice = (typeof AUTH_NOTICES)[number];
/** `undefined` means the action redirected. */
export type AuthFormResult = { error: AuthFormError } | { notice: AuthNotice } | undefined;
