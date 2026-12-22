"use server";

import { updateTag } from "next/cache";
import { getRequestChurch } from "@/lib/tenant/request";
import type { ActionResult } from "@/modules/cms/actions";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { cleanSettings } from "./model";
import { appearanceTag } from "./queries";

const LOGO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

/** Saves the church's look (Administration → Apparence). The database checks the right and the values. */
export async function saveAppearance(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  let raw: unknown;
  try {
    raw = JSON.parse(form.settings ?? "{}");
  } catch {
    return fail("invalid");
  }
  const settings = cleanSettings(raw);
  const logo = form.logo ?? "";
  const mode = form.logo_mode === "set" || form.logo_mode === "remove" ? form.logo_mode : "keep";
  if (mode === "set" && (logo.length > 400_000 || !LOGO.test(logo))) return fail("invalid", { logo: "fileType" });
  const [context, church] = await Promise.all([staffContext(), getRequestChurch()]);
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("save_appearance", {
    p_organization_id: context.organizationId,
    p_settings: settings as never,
    p_logo: mode === "set" ? logo : undefined,
    p_logo_mode: mode,
  });
  if (error) return failure(error);
  if (church) updateTag(appearanceTag(church.slug));
  return { ok: true, id: "saved" };
}
