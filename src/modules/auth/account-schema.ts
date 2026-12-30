import * as z from "zod/mini";
import { loginPhone } from "./phone";

/** Error messages are translation keys under `auth.account.errors`. */
const name = z.string().check(z.trim(), z.minLength(2, "name"), z.maxLength(80, "name"), z.regex(/^[^<>0-9]+$/, "name"));
export const accountSchema = z.object({
  first_name: name,
  last_name: name,
  phone: z.string().check(z.trim(), z.refine((value) => loginPhone(value) !== null, "phone")),
});
export const ACCOUNT_FIELDS = ["first_name", "last_name", "phone"] as const;
