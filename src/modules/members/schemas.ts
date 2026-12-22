import { isPhoneEntry } from "@/modules/auth/phone";
import * as z from "zod";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { FIELD_TYPES, GENDERS, HOUSEHOLD_ROLES, MEMBER_STATUSES, RELATIONSHIP_KINDS, WORK_SITUATIONS } from "./model";

/** Error messages are keys under `cms.errors` (shared form vocabulary). */
const text = (max: number) => z.string().trim().max(max, "tooLong").default("");
const optional = (max: number) => text(max).transform((value) => value || null);
const required = (max: number) => text(max).pipe(z.string().min(1, "required"));

/** A calendar date typed in a date field, not in the future by more than a day (time zones). */
const date = z
  .string()
  .trim()
  .default("")
  .pipe(
    z.string().refine((value) => {
      if (value === "") return true;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const parsed = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    }, "dateInvalid"),
  )
  .transform((value) => value || null);

const uuid = z.string().refine((value) => UUID_SCHEMA.safeParse(value).success, "optionInvalid");
const personFields = {
  first_name: required(80),
  last_name: required(80),
  other_names: optional(80),
  gender: z
    .string()
    .default("")
    .pipe(z.union([z.literal(""), z.enum(GENDERS, "optionInvalid")]))
    .transform((value) => value || null),
  date_of_birth: date,
  married_on: date,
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
};

/** What a person may change on their own record (the database enforces the same list). */
export const myContactSchema = z.object({
  phone: personFields.phone,
  email: personFields.email,
  address: personFields.address,
  preferred_locale: personFields.preferred_locale,
});

/** Address an invitation is sent to: stored in lower case, as the database requires. */
export const inviteSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.string().min(1, "required"))
    // An e-mail address, or a telephone number for someone who has none.
    .pipe(z.string().refine((value) => isPhoneEntry(value) || z.email().safeParse(value).success, "contactInvalid")),
});

const memberDates = { joined_on: date, first_visit_on: date };

/** Work: the situation from the list, the trade, and the activity or business when the situation asks for it. */
const workFields = {
  situation_pro: z
    .string()
    .default("")
    .pipe(z.union([z.literal(""), z.enum(WORK_SITUATIONS, "optionInvalid")]))
    .transform((value) => value || null),
  profession: optional(120),
  activite: optional(200),
};

const datesInOrder = (values: { joined_on: string | null; first_visit_on: string | null }) =>
  !values.joined_on || !values.first_visit_on || values.first_visit_on <= values.joined_on;

export const registerMemberSchema = z
  .object({
    ...personFields,
    ...memberDates,
    ...workFields,
    branch_id: uuid,
    status: z.enum(MEMBER_STATUSES, "optionInvalid"),
    /** "on" once the user has seen the possible duplicates and wants a new record anyway. */
    confirm_new: z
      .string()
      .optional()
      .transform((value) => value === "on"),
  })
  .refine(datesInOrder, { message: "endBeforeStart", path: ["first_visit_on"] });

export const updateMemberSchema = z
  .object({ ...personFields, ...memberDates, ...workFields })
  .refine(datesInOrder, { message: "endBeforeStart", path: ["first_visit_on"] });

export const memberStatusSchema = z.object({
  status: z.enum(MEMBER_STATUSES, "optionInvalid"),
  reason: optional(300),
  effective_on: date,
});

export const memberTransferSchema = z.object({
  branch_id: uuid,
  reason: optional(300),
  effective_on: date,
});

export const convertPersonSchema = z.object({
  person_id: uuid,
  branch_id: uuid,
  status: z.enum(MEMBER_STATUSES, "optionInvalid"),
  joined_on: date,
});


const flag = z
  .string()
  .optional()
  .transform((value) => value === "on");

export const householdSchema = z.object({ name: required(120), address: optional(300), branch_id: uuid });
export const householdEditSchema = z.object({ name: required(120), address: optional(300) });
export const householdMemberSchema = z.object({ person_id: uuid, household_role: z.enum(HOUSEHOLD_ROLES, "optionInvalid") });

/** The other party is a person of the church (`related_person_id`) or a name, with a phone, for someone outside it. */
export const relationshipSchema = z
  .object({
    related_person_id: z
      .string()
      .default("")
      .pipe(z.string().refine((value) => value === "" || UUID_SCHEMA.safeParse(value).success, "optionInvalid"))
      .transform((value) => value || null),
    related_name: optional(160),
    related_phone: text(32)
      .pipe(z.string().regex(/^(\+?[0-9][0-9 ().-]{5,30})?$/, "phoneInvalid"))
      .transform((value) => value || null),
    kind: z.enum(RELATIONSHIP_KINDS, "optionInvalid"),
    is_emergency_contact: flag,
    is_authorized_guardian: flag,
    note: optional(300),
  })
  .refine((values) => Boolean(values.related_person_id) !== Boolean(values.related_name), { message: "required", path: ["related_name"] });

/** Increment D: baptism record, restoration, decision on an application. */
export const baptismSchema = z.object({
  baptized_on: date.refine((value) => value !== null, "required"),
  place: optional(160),
  officiant: optional(160),
  certificate_number: optional(60),
  note: optional(300),
});
export const restoreSchema = z.object({ reason: optional(300), effective_on: date });
export const decisionSchema = z.object({ note: optional(500) });

/** Increment F: an extra field of the church. Choices are typed one per line or separated by commas. */
export const fieldDefinitionSchema = z
  .object({
    label_fr: required(80),
    label_en: optional(80),
    field_type: z.enum(FIELD_TYPES, "optionInvalid"),
    options: text(600).transform((value) => [
      ...new Set(
        value
          .split(/[\n,;]/)
          .map((option) => option.trim().slice(0, 60))
          .filter(Boolean),
      ),
    ]),
  })
  .refine((values) => values.field_type !== "choice" || (values.options.length >= 1 && values.options.length <= 30), {
    message: "required",
    path: ["options"],
  });

export const importSchema = z.object({
  branch_id: uuid,
  csv: z.string().min(1, "required").max(400_000, "tooLong"),
});
