"use server";

import type { Json } from "@/services/supabase/types";
import { getRequestChurch } from "@/lib/tenant/request";
import { fieldErrors } from "@/modules/cms/schemas";
import { createSupabasePublicClient } from "@/services/supabase/public";
import { coherenceProblems, joinPhones } from "./coherence";
import { readForm } from "./context";
import { childProblems, recordProblems } from "./record-fields";
import { loadPublicForm } from "./public-form";
import { requestDetails } from "./request-form";
import { registerMemberSchema } from "./schemas";
import { withStreet } from "./street";

export type RequestResult = { ok: true } | { ok: false; error: "invalid" | "tooMany" | "failed"; fields?: Record<string, string> };

/** The member form sent from the church's website: checked like the app's own, then kept for the office. It creates nobody. */
export async function sendMemberForm(formData: FormData): Promise<RequestResult> {
  const [church, supabase] = [await getRequestChurch(), createSupabasePublicClient()];
  if (!church?.joinForm || !supabase) return { ok: false, error: "failed" };
  const { form: typed, problems: phones } = joinPhones(readForm(formData));
  const form = withStreet(typed);
  const parsed = registerMemberSchema.safeParse({ ...form, status: "active" });
  const shown = await loadPublicForm(church.slug, church.defaultLocale);
  if (!shown) return { ok: false, error: "failed" };
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const problems: Record<string, string> = {
    ...recordProblems(form, shown.fields, tomorrow),
    ...coherenceProblems(form, tomorrow, shown.fields.some((row) => row.key === "etat_civil")),
    ...(parsed.success ? {} : fieldErrors(parsed.error)),
    ...phones,
    ...(form.phone?.trim() ? {} : { phone: "required" }),
    ...childProblems(form),
    ...(form.consent === "on" ? {} : { consent: "required" }),
  };
  if (Object.keys(problems).length > 0 || !parsed.success) return { ok: false, error: "invalid", fields: problems };
  const values = parsed.data;
  const { error } = await supabase.rpc("submit_membership_request", {
    p_organization_slug: church.slug,
    p: { first_name: values.first_name, last_name: values.last_name, phone: values.phone, email: values.email ?? "", branch: values.branch_id, details: requestDetails(form, shown.fields.map((row) => row.key), shown.departments.map((row) => row.id)) } as Json,
  });
  if (!error) return { ok: true };
  if (error.code === "54000") return { ok: false, error: "tooMany" };
  console.error("[membership request]", error.code, error.message);
  return { ok: false, error: "failed" };
}
