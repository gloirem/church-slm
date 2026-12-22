// zod/mini keeps the sign-in page's JavaScript small (same validation engine).
import * as z from "zod/mini";
import { isPhoneEntry } from "./phone";

/** Error messages are translation keys under `auth.errors`. */
export const signInSchema = z.object({
  /** An e-mail address or a telephone number. */
  login: z.pipe(
    z.string().check(z.trim(), z.minLength(1, "loginRequired")),
    z.string().check(z.refine((value) => isPhoneEntry(value) || z.email().safeParse(value).success, "loginInvalid")),
  ),
  password: z.string().check(z.minLength(1, "passwordRequired")),
});

export type SignInValues = z.infer<typeof signInSchema>;
export type SignInFieldError = "loginRequired" | "loginInvalid" | "passwordRequired";
