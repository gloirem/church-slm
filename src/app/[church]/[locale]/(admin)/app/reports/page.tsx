import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { isPeriod, periodRange } from "@/modules/governance/model";
import { loadDashboard } from "@/modules/governance/queries";
import { OverviewView, type GovContext } from "@/modules/governance/views";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("governance");
  return { title: t("title") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);

/** Division 12: the leadership dashboard. The governance tools are under /app/governance. */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("governance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!access.userId) return <NoAccess />;
  const today = todayIn(church.timeZone);
  const context: GovContext = { access, locale, timeZone: church.timeZone, today, formLabels };

  const period = isPeriod(query.period) ? query.period : "12m";
  const branch = one(query.branch);
  const branchId = branch && UUID.test(branch) ? branch : null;
  const range = periodRange(period, today);
  const data = await loadDashboard(access, branchId, range.from, range.to);
  const body = data ? await OverviewView({ context, data, period, branchId }) : <Notice tone="error">{t("failed")}</Notice>;

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {body}
    </>
  );
}
