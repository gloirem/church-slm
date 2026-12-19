// zod/mini keeps the public pages' JavaScript small (same validation engine).
import * as z from "zod/mini";

export const INQUIRY_KINDS = ["contact", "visit"] as const;
export type InquiryKind = (typeof INQUIRY_KINDS)[number];

/** Same pattern as the database function, so the form and the server agree. */
const PHONE = /^\+?[0-9][0-9 ().-]{5,30}$/;

const trimmed = (max: number, tooLong: string) => z.string().check(z.trim(), z.maxLength(max, tooLong));

/**
 * Contact and visit form. Error messages are translation keys under
 * `forms.inquiry.errors`. The database validates again and has the last word.
 */
export const inquirySchema = z
  .object({
    kind: z.enum(INQUIRY_KINDS),
    name: trimmed(120, "nameTooLong").check(z.minLength(1, "nameRequired")),
    email: z.union([z.literal(""), trimmed(254, "emailInvalid").check(z.email("emailInvalid"))]),
    phone: z.union([z.literal(""), z.string().check(z.trim(), z.regex(PHONE, "phoneInvalid"))]),
    message: trimmed(4000, "messageTooLong"),
    consent: z.boolean().check(z.refine((value) => value, "consentRequired")),
  })
  .check(
    z.refine((values) => values.email !== "" || values.phone !== "", { error: "contactRequired", path: ["phone"] }),
    z.refine((values) => values.kind === "visit" || values.message !== "", {
      error: "messageRequired",
      path: ["message"],
    }),
  );

export type InquiryValues = z.infer<typeof inquirySchema>;
export type InquiryFieldError =
  | "nameRequired"
  | "nameTooLong"
  | "emailInvalid"
  | "phoneInvalid"
  | "contactRequired"
  | "messageRequired"
  | "messageTooLong"
  | "consentRequired";

export type InquiryError = "notConnected" | "invalid" | "rateLimited" | "network";
export type InquiryResult = { ok: true } | { ok: false; error: InquiryError };

/** Maps a database error (SQLSTATE and message key) to what the visitor is told. */
export function inquiryErrorFrom(error: { code?: string; message?: string }): InquiryError {
  if (error.code === "PT429" || error.message === "too_many_requests") return "rateLimited";
  return error.code === "22023" ? "invalid" : "network";
}
