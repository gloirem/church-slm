"use server";

import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import type { Json } from "@/services/supabase/types";
import { fieldsFrom, type SendResult, type ServiceField } from "./model";

const validId = (id: unknown) => UUID_SCHEMA.safeParse(id).success;
const payloadSchema = z.object({
  clientRef: z.string().refine(validId),
  ministryId: z.string().refine(validId),
  reportId: z.string().refine(validId).nullable(),
  heldOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  occasion: z.string().max(120).nullable(),
  answers: z.record(z.string(), z.unknown()),
  note: z.string().max(1000).nullable(),
  witness: z.string().max(120).nullable(),
});

/** Sends one report. The database checks the department, the answers and the amounts again. */
export async function sendServiceReport(input: unknown): Promise<SendResult> {
  const parsed = payloadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const context = await staffContext();
  if (!context.ok) return { ok: false, error: context.result.error === "signedOut" ? "signedOut" : "notAllowed" };
  const value = parsed.data;
  const { error } = await context.supabase.rpc("service_send", {
    p_ministry: value.ministryId,
    p_held_on: value.heldOn,
    p_occasion: value.occasion,
    p_answers: value.answers as Json,
    p_note: value.note,
    p_witness: value.witness,
    p_client_ref: value.clientRef,
    p_report: value.reportId,
  });
  if (error) {
    console.error("[service]", error.code, error.message);
    const known = { "23505": "duplicate", "23514": "invalid", "42501": "notAllowed", P0001: "monthClosed", P0002: "noAccount", P0003: "closed", P0005: "referenceUsed" } as const;
    return { ok: false, error: known[error.code as keyof typeof known] ?? "failed" };
  }
  refresh();
  return { ok: true };
}

export async function decideServiceReport(reportId: string, decision: "approved" | "returned", formData: FormData): Promise<ActionResult> {
  if (!validId(reportId)) return fail("invalid");
  const note = (readForm(formData).note ?? "").trim().slice(0, 500);
  if (decision === "returned" && !note) return fail("invalid", { note: "required" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("service_decide", { p_report: reportId, p_decision: decision, p_note: note || null });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: reportId };
}

/** Saves a department's questions; `reset` brings back the ready-made form. */
export async function saveServiceForm(ministryId: string, previous: ServiceField[], reset: boolean, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  const form = readForm(formData);
  const fields = reset ? null : fieldsFrom(form, previous);
  if (fields && fields.length === 0) return fail("invalid", { label_0: "required" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("service_form_save", { p_ministry: ministryId, p_fields: fields as unknown as Json, p_who: form.who === "leaders" ? "leaders" : "all" });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: ministryId };
}
