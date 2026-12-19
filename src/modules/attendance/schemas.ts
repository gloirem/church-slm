import * as z from "zod";
import { UUID_SCHEMA } from "@/modules/cms/schemas";

export const SESSION_KINDS = ["service", "event", "ministry", "class", "other"] as const;
const uuid = z.string().refine((value) => UUID_SCHEMA.safeParse(value).success, "optionInvalid");
const count = z
  .string()
  .trim()
  .default("")
  .pipe(z.string().regex(/^\d{0,5}$/, "numberInvalid"))
  .transform((value) => (value === "" ? null : Number(value)));

export const sessionSchema = z.object({
  branch_id: uuid,
  title: z.string().trim().min(1, "required").max(120, "tooLong"),
  kind: z.enum(SESSION_KINDS, "optionInvalid"),
  held_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid"),
  starts_at: z
    .string()
    .trim()
    .default("")
    .pipe(z.string().regex(/^(\d{2}:\d{2})?$/, "timeInvalid"))
    .transform((value) => value || null),
});
export const countsSchema = z.object({ count_men: count, count_women: count, count_children: count, count_first_time: count });
export const correctionSchema = z.object({
  person_id: uuid,
  present: z.enum(["1", "0"], "optionInvalid").transform((value) => value === "1"),
  reason: z.string().trim().min(3, "required").max(300, "tooLong"),
});
