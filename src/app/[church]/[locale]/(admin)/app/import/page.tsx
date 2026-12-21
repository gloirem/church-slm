import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NoAccess, Panel } from "@/modules/cms/ui";
import { type ImporterLabels, V75Importer } from "@/modules/import/importer";
import { createSupabaseServerClient } from "@/services/supabase/server";
import { lookupOrganization, myPermissions } from "@/services/supabase/lookups";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("import");
  return { title: t("title") };
}

/** Bring SLM App v7.5's data into Church OS: the copy is unlocked in the browser, then kept and applied. */
export default async function ImportPage() {
  const [church, locale, t] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("import")]);
  await connection();
  const supabase = await createSupabaseServerClient();
  if (!supabase) return <Notice tone="info">{t("preview")}</Notice>;
  const { data: organizations } = await lookupOrganization(church.slug);
  const organization = organizations?.[0];
  if (!organization) return <NoAccess />;
  const { data: grants } = await myPermissions(organization.id);
  if (!(grants ?? []).some((grant) => grant.permission_code === "data.import" && grant.scope_type === "organization")) return <NoAccess />;

  const { data: kept } = await supabase.rpc("v75_summary", { p_organization_id: organization.id });
  const labels = t.raw("client") as ImporterLabels;

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />

      <Panel title={t("howTitle")}>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-body-sm text-neutral-700">
          <li>{t("how1")}</li>
          <li>{t("how2")}</li>
          <li>{t("how3")}</li>
          <li>{t("how4")}</li>
        </ol>
      </Panel>

      <Panel title={t("importTitle")}>
        <V75Importer labels={labels} locale={locale} />
      </Panel>

      {(kept ?? []).length > 0 && (
        <Panel title={t("keptTitle")} description={t("keptBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {(kept ?? []).map((row) => (
              <li key={row.collection} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-medium text-neutral-900">{labels.collections[row.collection] ?? row.collection}</span>
                <span className="text-neutral-700">{t("keptRow", { kept: formatNumber(Number(row.kept), locale), applied: formatNumber(Number(row.applied), locale) })}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
