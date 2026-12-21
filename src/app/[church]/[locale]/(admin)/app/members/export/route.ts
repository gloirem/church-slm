import type { NextRequest } from "next/server";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import { getRequestChurch } from "@/lib/tenant/request";
import { csvCell } from "@/modules/members/csv";
import { parseDirectoryQuery } from "@/modules/members/model";
import { createSupabaseServerClient } from "@/services/supabase/server";
import { lookupOrganization } from "@/services/supabase/lookups";

const HEADERS = {
  fr: ["Numéro", "Statut", "Église locale", "Nom", "Prénom", "Postnom", "Sexe", "Date de naissance", "Téléphone", "E-mail", "Adresse", "Date d’adhésion"],
  en: ["Number", "Status", "Local church", "Last name", "First name", "Other names", "Gender", "Date of birth", "Phone", "E-mail", "Address", "Date joined"],
};
const refuse = (status: number, text: string) =>
  new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/**
 * The register as a CSV file, with the filters of the address. The database
 * function decides who may export and which branches, and writes the access
 * log; this handler only formats what it returns.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const [church, supabase] = await Promise.all([getRequestChurch(), createSupabaseServerClient()]);
  if (!church || !supabase) return refuse(503, "Not connected.");
  const { data: organizations } = await lookupOrganization(church.slug);
  const organizationId = organizations?.[0]?.id;
  if (!organizationId) return refuse(404, "Not found.");

  const query = parseDirectoryQuery(Object.fromEntries(request.nextUrl.searchParams));
  const { data, error } = await supabase.rpc("export_members", {
    p_organization_id: organizationId,
    p_search: query.search || undefined,
    p_branch_id: query.branchId ?? undefined,
    p_status: query.status ?? undefined,
    p_joined_from: query.joinedFrom ?? undefined,
    p_joined_to: query.joinedTo ?? undefined,
  });
  if (error) {
    console.error("[export]", error.code, error.message);
    return error.code === "42501"
      ? refuse(403, locale === "fr" ? "Votre rôle ne permet pas d’exporter le registre." : "Your role does not allow exporting the register.")
      : refuse(500, locale === "fr" ? "L’export a échoué." : "The export failed.");
  }

  // Semicolons open cleanly in a spreadsheet set to French; the BOM keeps the accents.
  const separator = locale === "fr" ? ";" : ",";
  const lines = [HEADERS[locale], ...(data ?? []).map((row) => [
    row.member_number, row.status, row.branch_name, row.last_name, row.first_name, row.other_names,
    row.gender, row.date_of_birth, row.phone, row.email, row.address, row.joined_on,
  ])].map((cells) => cells.map((cell) => csvCell(cell, separator)).join(separator));
  const name = `${locale === "fr" ? "membres" : "members"}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response(`\uFEFF${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}
