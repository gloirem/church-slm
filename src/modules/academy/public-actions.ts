"use server";

import * as z from "zod";
import { getRequestChurch } from "@/lib/tenant/request";
import { createSupabasePublicClient } from "@/services/supabase/public";

export type ApplyResult = { ok: true } | { ok: false; error: "closed" | "invalid" | "email" | "phone" | "choose" | "rateLimited" | "network" | "notConnected" };

const blank = z.string().trim().max(2000).default("");
const schema = z.object({
  first_name: blank,
  last_name: blank,
  phone: blank,
  email: blank,
  city: blank,
  choice: z.string().regex(/^(programme|course):[0-9a-f-]{36}$/).or(z.literal("")),
  motivation: blank,
  background: blank,
  website: z.string().default(""),
});

/** A visitor applies to the Academy, as the anonymous visitor. Staff decide; nothing is admitted automatically. */
export async function submitApplication(values: unknown): Promise<ApplyResult> {
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const v = parsed.data;
  if (!v.choice) return { ok: false, error: "choose" };
  const [kind, id] = v.choice.split(":");
  const [church, supabase] = [await getRequestChurch(), createSupabasePublicClient()];
  if (!church || !supabase) return { ok: false, error: "notConnected" };
  try {
    const { error } = await supabase.rpc("submit_academy_application", {
      p_slug: church.slug,
      p_first_name: v.first_name,
      p_last_name: v.last_name,
      p_phone: v.phone || null,
      p_email: v.email || null,
      p_city: v.city || null,
      p_programme: kind === "programme" ? id : null,
      p_course: kind === "course" ? id : null,
      p_motivation: v.motivation || null,
      p_background: v.background || null,
      p_trap: v.website || null,
    });
    if (!error) return { ok: true };
    const map: Record<string, Exclude<ApplyResult, { ok: true }>["error"]> = { form_closed: "closed", too_many: "rateLimited", invalid_email: "email", invalid_phone: "phone", choose_one: "choose", invalid_choice: "choose" };
    return { ok: false, error: map[error.message] ?? (error.code === "22023" ? "invalid" : "network") };
  } catch {
    return { ok: false, error: "network" };
  }
}
