import * as z from "zod";
import { toI18n } from "@/lib/i18n-text";

/** Error messages are keys under `cms.errors`. */
const text = (max: number) => z.string().trim().max(max, "tooLong").default("");
const optional = (max: number) => text(max).transform((value) => value || null);
const checkbox = z
  .string()
  .optional()
  .transform((value) => value === "on");
const hexColour = text(7)
  .pipe(z.string().regex(/^(#[0-9a-fA-F]{6})?$/, "colourInvalid"))
  .transform((value) => value || null);

export const UUID_SCHEMA = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

const mediaId = text(36)
  .pipe(z.string().refine((value) => value === "" || UUID_SCHEMA.safeParse(value).success, "optionInvalid"))
  .transform((value) => value || null);

export const serviceTimeSchema = z
  .object({
    weekday: z.coerce.number("optionInvalid").int().min(0, "optionInvalid").max(6, "optionInvalid"),
    start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "timeInvalid"),
    /** Optional; when given it must be later the same day (the database checks it too). */
    end_time: z
      .string()
      .trim()
      .regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/, "timeInvalid")
      .default("")
      .transform((value) => value || null),
    label_fr: text(80),
    label_en: text(80),
    is_active: checkbox,
  })
  .refine((values) => values.end_time === null || values.end_time > values.start_time, {
    message: "endBeforeStart",
    path: ["end_time"],
  })
  .transform(({ label_fr, label_en, ...rest }) => ({ ...rest, label: toI18n(label_fr, label_en) }));

/** Same rule as the database: a site path, or an https / mailto / tel link. */
export const NAV_HREF = /^(\/[^/\\\s][^\s]*|\/|https:\/\/[^\s]+|mailto:[^\s]+|tel:[^\s]+)$/;

export const navItemSchema = z
  .object({
    location: z.enum(["header", "footer"], "optionInvalid"),
    label_fr: text(60).pipe(z.string().min(1, "frRequired")),
    label_en: text(60),
    href: text(500).pipe(z.string().regex(NAV_HREF, "hrefInvalid")),
    is_visible: checkbox,
  })
  .transform(({ label_fr, label_en, ...rest }) => ({ ...rest, label: toI18n(label_fr, label_en)! }));

const SOCIAL_FIELDS = ["facebook", "youtube", "instagram", "whatsapp_channel"] as const;
const socialLink = text(300).pipe(z.string().regex(/^(https:\/\/\S+)?$/, "urlInvalid"));

export const profileSchema = z
  .object({
    welcome_headline_fr: text(120),
    welcome_headline_en: text(120),
    welcome_message_fr: text(400),
    welcome_message_en: text(400),
    pastor_name_fr: text(120),
    pastor_name_en: text(120),
    pastor_title_fr: text(120),
    pastor_title_en: text(120),
    pastor_message_fr: text(1200),
    pastor_message_en: text(1200),
    address_fr: text(300),
    address_en: text(300),
    landmark_fr: text(200),
    landmark_en: text(200),
    phone: text(32)
      .pipe(z.string().regex(/^(\+?[0-9][0-9 ().-]{5,30})?$/, "phoneInvalid"))
      .transform((value) => value || null),
    whatsapp: optional(120),
    email: text(254)
      .pipe(z.union([z.literal(""), z.email("emailInvalid")]))
      .transform((value) => value || null),
    facebook: socialLink,
    youtube: socialLink,
    instagram: socialLink,
    whatsapp_channel: socialLink,
    brand_primary: hexColour,
    brand_accent: hexColour,
    logo_media_id: mediaId,
    hero_media_id: mediaId,
  })
  .transform((values) => ({
    welcome_headline: toI18n(values.welcome_headline_fr, values.welcome_headline_en),
    welcome_message: toI18n(values.welcome_message_fr, values.welcome_message_en),
    // The plain-text columns keep one value (French first) for anything that
    // reads them without a language; the bilingual columns are what the site shows.
    pastor_name: values.pastor_name_fr || values.pastor_name_en || null,
    pastor_name_i18n: toI18n(values.pastor_name_fr, values.pastor_name_en),
    pastor_title: toI18n(values.pastor_title_fr, values.pastor_title_en),
    pastor_message: toI18n(values.pastor_message_fr, values.pastor_message_en),
    address: values.address_fr || values.address_en || null,
    address_i18n: toI18n(values.address_fr, values.address_en),
    landmark: toI18n(values.landmark_fr, values.landmark_en),
    phone: values.phone,
    whatsapp: values.whatsapp,
    email: values.email,
    social: Object.fromEntries(SOCIAL_FIELDS.flatMap((key) => (values[key] ? [[key, values[key]]] : []))),
    brand_primary: values.brand_primary,
    brand_accent: values.brand_accent,
    logo_media_id: values.logo_media_id,
    hero_media_id: values.hero_media_id,
  }));

export const inquiryUpdateSchema = z.object({
  status: z.enum(["new", "in_progress", "closed"], "optionInvalid"),
  assign: z.enum(["me", "none", "keep"], "optionInvalid").default("keep"),
});

/** Types the public bucket accepts (images only); the proposed size limit is 5 MB per upload. */
export const MEDIA_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
};
export const MEDIA_MAX_BYTES = 5 * 1024 * 1024;

const dimension = z.coerce.number().int().positive().max(20_000).optional().catch(undefined);

export const mediaSchema = z.object({
  file: z
    .instanceof(File, { message: "fileRequired" })
    .refine((file) => file.size > 0, "fileRequired")
    .refine((file) => file.size <= MEDIA_MAX_BYTES, "fileTooLarge")
    .refine((file) => file.type in MEDIA_TYPES, "fileType"),
  alt_fr: text(200),
  alt_en: text(200),
  width: dimension,
  height: dimension,
});

/** First error key per field, for display next to the form. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  return Object.fromEntries(error.issues.map((issue) => [String(issue.path[0] ?? "form"), issue.message]).reverse());
}
