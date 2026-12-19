"use server";

import { isLocale } from "@/i18n/config";
import { getRequestChurch } from "@/lib/tenant/request";
import { createSupabasePublicClient } from "@/services/supabase/public";
import { inquiryErrorFrom, inquirySchema, type InquiryResult } from "./contact-schema";

/**
 * Sends a contact or visit request through `submit_contact_inquiry`, as the
 * anonymous visitor. Reports success only when the database confirmed the insert.
 */
export async function submitInquiry(locale: string, values: unknown): Promise<InquiryResult> {
  const parsed = inquirySchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid" };

  const [church, supabase] = [await getRequestChurch(), createSupabasePublicClient()];
  if (!church || !supabase) return { ok: false, error: "notConnected" };

  const { kind, name, email, phone, message } = parsed.data;
  try {
    const { error } = await supabase.rpc("submit_contact_inquiry", {
      org_slug: church.slug,
      kind,
      name,
      email: email || undefined,
      phone: phone || undefined,
      message: message || undefined,
      locale: isLocale(locale) ? locale : undefined,
      consent: true,
    });
    return error ? { ok: false, error: inquiryErrorFrom(error) } : { ok: true };
  } catch {
    return { ok: false, error: "network" };
  }
}
