import type { NextRequest } from "next/server";
import { createTranslator } from "next-intl";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import en from "@/i18n/messages/en.json";
import fr from "@/i18n/messages/fr.json";
import { getRequestChurch } from "@/lib/tenant/request";
import { xlsxFile, type Cell } from "@/lib/xlsx";
import { ageOn } from "@/modules/members/age";
import { chosenColumns, databaseColumns, exportColumns, streetOf } from "@/modules/members/export-columns";
import { isMemberStatus, isWorkSituation, parseDirectoryQuery } from "@/modules/members/model";
import { createSupabaseServerClient } from "@/services/supabase/server";
import { lookupOrganization } from "@/services/supabase/lookups";

const refuse = (status: number, text: string) =>
  new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/**
 * The register as an Excel file: the filters and the columns come from the
 * address. The database function decides who may export and which local
 * churches, and writes the access log; this handler only formats the answer.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  // Not getTranslations: it reads the address of the page, which a file route has not.
  const t = createTranslator({ locale, messages: locale === "fr" ? fr : en, namespace: "members" });
  const [church, supabase] = await Promise.all([getRequestChurch(), createSupabaseServerClient()]);
  if (!church || !supabase) return refuse(503, "Not connected.");
  const { data: organizations } = await lookupOrganization(church.slug);
  const organizationId = organizations?.[0]?.id;
  if (!organizationId) return refuse(404, "Not found.");

  const search = request.nextUrl.searchParams;
  const query = parseDirectoryQuery(Object.fromEntries(search));
  const { data: definitions } = await supabase.from("person_field_definitions").select("key, label").eq("organization_id", organizationId).is("archived_at", null);
  const labels = new Map((definitions ?? []).map((row) => [row.key, row.label as Record<string, string> | null]));
  const columns = chosenColumns({ col: search.getAll("col") }, exportColumns([...labels.keys()]));
  if (columns.length === 0) return refuse(400, t("excel.none"));

  const { data, error } = await supabase.rpc("export_people", {
    p_organization_id: organizationId,
    p_columns: databaseColumns(columns, [...labels.keys()]),
    p_search: query.search || undefined,
    p_branch_id: query.branchId ?? undefined,
    p_status: query.status ?? undefined,
    p_joined_from: query.joinedFrom ?? undefined,
    p_joined_to: query.joinedTo ?? undefined,
    p_gender: query.gender ?? undefined,
    p_age_min: query.ageMin ?? undefined,
    p_age_max: query.ageMax ?? undefined,
    p_fields: Object.keys(query.fields).length > 0 ? query.fields : undefined,
  });
  if (error) {
    console.error("[export]", error.code, error.message);
    return error.code === "42501" ? refuse(403, t("excel.refused")) : refuse(500, t("excel.failed"));
  }

  const today = new Date().toISOString().slice(0, 10);
  const title = (key: string) => {
    if (!key.startsWith("f_")) return t(`excel.columns.${key as "phone"}`);
    const label = labels.get(key.slice(2));
    return label?.[locale] ?? label?.fr ?? t(`filters.fields.${key.slice(2) as "profession"}`);
  };
  const write = (row: Record<string, unknown>, key: string): Cell => {
    const value = row[key];
    if (key === "street") return streetOf(row.address, [row.f_quartier, row.f_commune, row.f_ville]);
    if (key === "age") return typeof row.date_of_birth === "string" ? ageOn(row.date_of_birth, today) : null;
    if (value === null || value === undefined) return null;
    if (key === "date_of_birth" || key === "joined_on" || key === "married_on") return { date: String(value) };
    if (key === "gender") return value === "male" || value === "female" ? t(`excel.${value}`) : null;
    if (key === "status") return isMemberStatus(value) ? t(`status.${value}`) : String(value);
    if (key === "f_situation_pro") return isWorkSituation(value) ? t(`work.situations.${value}`) : String(value);
    return typeof value === "number" ? value : Array.isArray(value) ? value.join(", ") : String(value);
  };
  const rows = (Array.isArray(data) ? data : []) as Record<string, unknown>[];
  const file = xlsxFile(t("title"), columns.map(title), rows.map((row) => columns.map((key) => write(row, key))));
  return new Response(file, {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${locale === "fr" ? "membres" : "members"}-${today}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
