import * as z from "zod";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { GENDERS } from "@/modules/members/model";
import { CONTACT_KINDS, OUTCOMES } from "./model";

/** Error messages are keys under `cms.errors`. */
const text = (max: number) => z.string().trim().max(max, "tooLong").default("");
const optional = (max: number) => text(max).transform((value) => value || null);
const required = (max: number) => text(max).pipe(z.string().min(1, "required"));
const uuid = z.string().refine((value) => UUID_SCHEMA.safeParse(value).success, "optionInvalid");
const optionalUuid = z
  .string()
  .default("")
  .pipe(z.string().refine((value) => value === "" || UUID_SCHEMA.safeParse(value).success, "optionInvalid"))
  .transform((value) => value || null);
const date = z
  .string()
  .trim()
  .default("")
  .pipe(
    z.string().refine((value) => {
      if (value === "") return true;
      const parsed = new Date(`${value}T00:00:00Z`);
      return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    }, "dateInvalid"),
  )
  .transform((value) => value || null);

export const registerVisitorSchema = z.object({
  first_name: required(80),
  last_name: required(80),
  other_names: optional(80),
  gender: z
    .string()
    .default("")
    .pipe(z.union([z.literal(""), z.enum(GENDERS, "optionInvalid")]))
    .transform((value) => value || null),
  phone: text(32)
    .pipe(z.string().regex(/^(\+?[0-9][0-9 ().-]{5,30})?$/, "phoneInvalid"))
    .transform((value) => value || null),
  email: text(254)
    .pipe(z.union([z.literal(""), z.email("emailInvalid")]))
    .transform((value) => value || null),
  address: optional(300),
  preferred_locale: z
    .string()
    .default("")
    .pipe(z.union([z.literal(""), z.enum(["fr", "en"], "optionInvalid")]))
    .transform((value) => value || null),
  branch_id: uuid,
  first_visit_on: date,
  source: optional(120),
  assigned_profile_id: optionalUuid,
  confirm_new: z
    .string()
    .optional()
    .transform((value) => value === "on"),
});

export const contactSchema = z.object({
  kind: z.enum(CONTACT_KINDS, "optionInvalid"),
  note: optional(1000),
  contacted_on: date,
});
export const stageSchema = z.object({ stage_id: uuid, note: optional(1000) });
export const assignSchema = z.object({ profile_id: optionalUuid });
export const closeSchema = z.object({ outcome: z.enum(OUTCOMES, "optionInvalid"), note: optional(1000) });
export const becomeMemberSchema = z.object({ joined_on: date });
