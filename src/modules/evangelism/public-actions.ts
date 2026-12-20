"use server";

import * as z from "zod";
import { getRequestChurch } from "@/lib/tenant/request";
import { createSupabasePublicClient } from "@/services/supabase/public";
import { AGE_BANDS, CHANNELS, LANGUAGES, REFERRAL_SOURCES, REQUESTS } from "./model";

export type PublicResponseResult = { ok: true } | { ok: false; error: "closed" | "invalid" | "contactRequired" | "rateLimited" | "network" | "notConnected" };

const blank = z.string().trim().default("").transform((value) => value || null);
const choice = <T extends string>(values: readonly T[]) => z.union([z.enum(values as unknown as [T, ...T[]]), z.literal("")]).default("").transform((value) => value || null);
const schema = z.object({
  requests: z.array(z.enum(REQUESTS)).min(1).max(4),
  name: blank.pipe(z.string().max(120).nullable()),
  age_band: z.enum(AGE_BANDS).default("unknown"),
  consent: z.boolean().default(false),
  phone: blank.pipe(z.string().max(40).nullable()),
  email: blank.pipe(z.string().max(200).nullable()),
  channel: choice(CHANNELS),
  language: choice(LANGUAGES),
  prayer: blank.pipe(z.string().max(1000).nullable()),
  referral: choice(REFERRAL_SOURCES),
  website: z.string().default(""),
});

/**
 * A visitor's answer to an online campaign form, sent as the anonymous visitor.
 * The database keeps contact details only with consent, never for a minor, and refuses floods.
 */
export async function submitPublicResponse(code: string, values: unknown): Promise<PublicResponseResult> {
  if (!/^[a-z0-9]{8}$/.test(code)) return { ok: false, error: "closed" };
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const v = parsed.data;
  if (v.consent && v.age_band !== "minor" && !v.phone && !v.email) return { ok: false, error: "contactRequired" };
  const [church, supabase] = [await getRequestChurch(), createSupabasePublicClient()];
  if (!church || !supabase) return { ok: false, error: "notConnected" };
  try {
    const { error } = await supabase.rpc("submit_gospel_response", {
      p_slug: church.slug,
      p_code: code,
      p_name: v.name,
      p_requests: v.requests,
      p_consent: v.consent,
      p_phone: v.phone,
      p_email: v.email,
      p_channel: v.channel,
      p_language: v.language,
      p_age_band: v.age_band,
      p_prayer: v.prayer,
      p_referral: v.referral,
      p_trap: v.website || null,
    });
    if (!error) return { ok: true };
    if (error.code === "PT429" || error.message === "too_many_requests") return { ok: false, error: "rateLimited" };
    if (error.message === "form_closed") return { ok: false, error: "closed" };
    if (error.message === "contact_required") return { ok: false, error: "contactRequired" };
    return { ok: false, error: error.code === "22023" ? "invalid" : "network" };
  } catch {
    return { ok: false, error: "network" };
  }
}
