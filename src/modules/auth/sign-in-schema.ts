// zod/mini keeps the sign-in page's JavaScript small (same validation engine).
import * as z from "zod/mini";

/** Error messages are translation keys under `auth.errors`. */
export const signInSchema = z.object({
  email: z.pipe(z.string().check(z.trim(), z.minLength(1, "emailRequired")), z.email("emailInvalid")),
  password: z.string().check(z.minLength(1, "passwordRequired")),
});

export type SignInValues = z.infer<typeof signInSchema>;
export type SignInFieldError = "emailRequired" | "emailInvalid" | "passwordRequired";
