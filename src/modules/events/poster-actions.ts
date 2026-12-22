"use server";

import { refresh } from "next/cache";
import { getRequestChurch } from "@/lib/tenant/request";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { getMembersAccess } from "@/modules/members/access";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { posterReadingProvider, readPosterWithAi, type PosterReading } from "./poster-reading";
import { POSTER, siteInfoSchema, writeSiteInfo } from "./site-info";

/** Saves the poster and website details from the event page. */
export async function saveSiteInfo(eventId: string, formData: FormData): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(eventId).success) return fail("invalid");
  const parsed = siteInfoSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const error = await writeSiteInfo(context, eventId, parsed.data);
  if (error) return failure(error);
  refresh();
  return { ok: true, id: eventId };
}

export type PosterReadResult = { ok: true; reading: PosterReading } | { ok: false; error: "noKey" | "notAllowed" | "failed" | "invalid" };

/** "Remplir depuis l'affiche": reads the poster with the church's AI key and returns what it found. Nothing is saved. */
export async function readPoster(dataUrl: string): Promise<PosterReadResult> {
  if (typeof dataUrl !== "string" || dataUrl.length > 700_000 || !POSTER.test(dataUrl)) return { ok: false, error: "invalid" };
  const church = await getRequestChurch();
  if (!church) return { ok: false, error: "notAllowed" };
  const access = await getMembersAccess(church.slug);
  if (!access.userId || !(access.can("events.manage") || access.can("events.view"))) return { ok: false, error: "notAllowed" };
  if (!posterReadingProvider()) return { ok: false, error: "noKey" };
  try {
    const reading = await readPosterWithAi(dataUrl, church.name);
    return reading ? { ok: true, reading } : { ok: false, error: "failed" };
  } catch (error) {
    console.error("[poster]", error instanceof Error ? error.message : error);
    return { ok: false, error: "failed" };
  }
}
