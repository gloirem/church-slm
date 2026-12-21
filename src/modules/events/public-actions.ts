"use server";

import * as z from "zod";
import { getRequestChurch } from "@/lib/tenant/request";
import { createSupabasePublicClient } from "@/services/supabase/public";
import { TICKET_CODE } from "./model";

export type RegisterError = "closed" | "invalid" | "email" | "phone" | "contact" | "consent" | "guests" | "full" | "rateLimited" | "network" | "notConnected";
export type RegisterResult = { ok: true; status: "registered" | "waitlisted" | "already"; ticket: string | null } | { ok: false; error: RegisterError };

const blank = z.string().trim().max(300).default("");
const schema = z.object({
  event_slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(120),
  first_name: blank,
  last_name: blank,
  phone: blank,
  email: blank,
  guests: z.coerce.number().int().min(0).max(10).default(0),
  consent: z.boolean().default(false),
  website: z.string().default(""),
});

/** A visitor registers for a public event, as the anonymous visitor. */
export async function registerPublic(values: unknown): Promise<RegisterResult> {
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const v = parsed.data;
  if (!v.consent) return { ok: false, error: "consent" };
  if (!v.email && !v.phone) return { ok: false, error: "contact" };
  const [church, supabase] = [await getRequestChurch(), createSupabasePublicClient()];
  if (!church || !supabase) return { ok: false, error: "notConnected" };
  try {
    const { data, error } = await supabase.rpc("ev_register_public", {
      p_slug: church.slug, p_event_slug: v.event_slug, p_first_name: v.first_name, p_last_name: v.last_name, p_phone: v.phone || null, p_email: v.email || null,
      p_guests: v.guests, p_consent: v.consent, p_trap: v.website || null,
    });
    if (error) {
      const map: Record<string, RegisterError> = {
        invalid_name: "invalid", invalid_email: "email", invalid_phone: "phone", give_contact: "contact", consent_required: "consent", too_many_guests: "guests", full: "full", too_many: "rateLimited",
      };
      return { ok: false, error: map[error.message] ?? (error.code === "22023" ? "invalid" : "network") };
    }
    const answer = (data ?? {}) as { status?: string; ticket?: string };
    if (answer.status === "closed") return { ok: false, error: "closed" };
    if (answer.status === "registered" || answer.status === "waitlisted" || answer.status === "already") {
      return { ok: true, status: answer.status, ticket: answer.ticket && TICKET_CODE.test(answer.ticket) ? answer.ticket : null };
    }
    return { ok: false, error: "network" };
  } catch {
    return { ok: false, error: "network" };
  }
}

/** The ticket holder cancels. Answers "done", "too_late", "not_found" or "network". */
export async function cancelTicket(code: string): Promise<"done" | "too_late" | "not_found" | "network"> {
  if (!TICKET_CODE.test(code)) return "not_found";
  const supabase = createSupabasePublicClient();
  if (!supabase) return "network";
  try {
    const { data, error } = await supabase.rpc("ev_cancel_ticket", { p_code: code });
    if (error) return "network";
    return data === "done" || data === "too_late" ? data : "not_found";
  } catch {
    return "network";
  }
}

/** The ticket holder rates the event once it has started. */
export async function rateTicket(code: string, rating: number, comment: string): Promise<"done" | "already" | "not_yet" | "invalid" | "network"> {
  if (!TICKET_CODE.test(code) || !Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length > 1000) return "invalid";
  const supabase = createSupabasePublicClient();
  if (!supabase) return "network";
  try {
    const { data, error } = await supabase.rpc("ev_rate", { p_code: code, p_rating: rating, p_comment: comment.trim() || null });
    if (error) return error.code === "22023" ? "invalid" : "network";
    return data === "done" || data === "already" || data === "not_yet" ? data : "invalid";
  } catch {
    return "network";
  }
}
