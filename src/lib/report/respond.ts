import "server-only";
import type { NextRequest } from "next/server";
import type { Church } from "@/lib/tenant/types";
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

/** The church's own logo and colours, as saved in Apparence or as delivered. */
async function brandOf(church: Church, origin: string): Promise<Brand> {
  const look = await getAppearance(church.slug);
  let logo = look.logo && /^data:image\/(png|jpe?g);base64,/.test(look.logo) ? look.logo : null;
  if (!logo && church.staff?.logo && /\.(png|jpe?g)$/.test(church.staff.logo)) {
    try {
      const answer = await fetch(new URL(church.staff.logo, origin), { signal: AbortSignal.timeout(4000) });
      const type = answer.headers.get("content-type") ?? "";
      if (answer.ok && /^image\/(png|jpeg)/.test(type)) logo = `data:${type.split(";")[0]};base64,${Buffer.from(await answer.arrayBuffer()).toString("base64")}`;
    } catch {
      // The report is made without the logo.
    }
  }
  return { main: church.staff ? "#1D3A5F" : "#143D2F", accent: "#C9A24A", logo };
}

export async function reportFile(request: NextRequest, church: Church, report: Report, format: "pdf" | "pptx", name: string, money: (value: number) => string): Promise<Response> {
  const brand = await brandOf(church, request.nextUrl.origin);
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
