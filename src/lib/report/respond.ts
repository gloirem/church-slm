import "server-only";
import type { NextRequest } from "next/server";
import type { Locale } from "@/i18n/config";
import type { Church } from "@/lib/tenant/types";
import { fullLook } from "@/modules/appearance/model";
import { getAppearance } from "@/modules/appearance/queries";
import type { MembersAccess } from "@/modules/members/access";
import type { Brand, Report } from "./model";

export const refuse = (status: number, text: string) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
export const isFormat = (value: string | null): value is "pdf" | "pptx" => value === "pdf" || value === "pptx";
const TYPES = { pdf: "application/pdf", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } as const;

/** A name any phone or computer accepts, with the full one beside it. */
export function attachment(file: Uint8Array<ArrayBuffer>, name: string, type: keyof typeof TYPES): Response {
  const plain = name.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\/:*?<>|]/g, " ").replace(/\s+/g, " ").trim();
  return new Response(file, {
    headers: { "content-type": TYPES[type], "content-disposition": `attachment; filename="${plain}.${type}"; filename*=UTF-8''${encodeURIComponent(`${name}.${type}`)}`, "cache-control": "no-store" },
  });
}

async function picture(address: string | undefined, origin: string): Promise<string | null> {
  if (!address || !/\.(png|jpe?g)$/.test(address)) return null;
  try {
    const answer = await fetch(new URL(address, origin), { signal: AbortSignal.timeout(4000) });
    const type = (answer.headers.get("content-type") ?? "").split(";")[0];
    return answer.ok && /^image\/(png|jpeg)$/.test(type) ? `data:${type};base64,${Buffer.from(await answer.arrayBuffer()).toString("base64")}` : null;
  } catch {
    // The report is made without the picture.
    return null;
  }
}
/** The church's own logo and colours, as saved in Apparence or as delivered. */
async function brandOf(church: Church, locale: Locale, origin: string, kind: "finance" | "activities", format: "pdf" | "pptx"): Promise<Brand> {
  const look = await getAppearance(church.slug);
  const saved = look.logo && /^data:image\/(png|jpe?g);base64,/.test(look.logo) ? look.logo : null;
  const colours = fullLook(look.settings, church.staff?.theme);
  const [logo, photo] = await Promise.all([saved ?? picture(church.staff?.logo, origin), picture(church.staff?.reports?.[kind], origin)]);
  const own = format === "pdf" ? church.staff?.brochure?.[kind] : undefined;
  const photos = own
    ? await Promise.all([own.cover, own.contents, own.column, own.last, ...own.panels].map((address) => picture(address, origin))).then(([cover, contents, column, last, ...panels]) => ({ cover, contents, column, last, panels: panels.filter((data): data is string => data !== null) }))
    : undefined;
  return { main: church.staff ? "#1D3A5F" : "#143D2F", accent: "#C9A24A", logo, photo, photos, contact: { tagline: church.location?.[locale], lines: church.memberCard?.contact ?? [], site: church.externalSite }, gradient: { from: colours.primary, to: colours.heroTo, deep: colours.heroFrom, accent: colours.accent } };
}

export async function reportFile(request: NextRequest, church: Church, kind: "finance" | "activities", report: Report, format: "pdf" | "pptx", name: string, money: (value: number) => string, locale: Locale): Promise<Response> {
  const brand = await brandOf(church, locale, request.nextUrl.origin, kind, format);
  // Loaded only when a file is asked for: the two libraries are large.
  const file = format === "pdf" ? (await import("./pdf")).pdfFile(report, brand, money) : await (await import("./pptx")).pptxFile(report, brand, money);
  return attachment(file, name, format);
}

/** Writes in the access history who took the file, when and what it holds. Without that line, no file. */
export async function logExport(access: MembersAccess, what: "finance_report" | "activities_report" | "backup", detail: Record<string, string | number>): Promise<boolean> {
  if (!access.supabase || !access.organizationId) return false;
  const { error } = await access.supabase.rpc("log_export", { p_organization_id: access.organizationId, p_what: what, p_detail: detail });
  if (error) console.error("[export]", what, error.code, error.message);
  return !error;
}
