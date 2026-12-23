import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/status-chip";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { MAIN_INCOME } from "@/modules/finance/model";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";
import { AnswerList } from "@/modules/service/answers";
import { getReportLabels } from "@/modules/service/labels";
import { likelyDay, STATE_TONE } from "@/modules/service/model";
import { loadMyService } from "@/modules/service/queries";
import { ReportForm, ServiceOutbox } from "@/modules/service/report-form";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("service");
  return { title: t("title") };
}

/** "Mon service": the short report of the department(s) the reader serves in, and what became of the last ones. */
export default async function MyServicePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, labels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("service"), getReportLabels()]);
  await connection();
  const data = await loadMyService(await getMembersAccess(church.slug));
  if (!data || data.departments.length === 0) {
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState title={t("none")} description={t("noneBody", { church: church.name })} />
      </>
    );
  }
  const correcting = data.reports.find((report) => report.id === query.r && report.state === "returned") ?? null;
  const current = data.departments.find((row) => row.id === (correcting?.ministry_id ?? query.d)) ?? data.departments[0];
  const today = todayIn(church.timeZone);
  const reports = data.reports.filter((report) => report.ministry_id === current.id).slice(0, 8);
  return (
    <>
      <PageHeader title={t("title")} description={data.departments.length > 1 ? t("choose") : current.name} />
      <ServiceOutbox waiting={labels.waiting} errors={labels.errors} />
      {data.departments.length > 1 && (
        <nav aria-label={t("departments")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {data.departments.map((row) => (
            <Link key={row.id} href={`/me/service?d=${row.id}`} aria-current={row.id === current.id ? "page" : undefined} className="service-chip">{row.name}</Link>
          ))}
        </nav>
      )}
      {correcting?.decision_note && (
        <p role="note" className="rounded-2xl bg-warning-soft px-4 py-3 text-body text-warning-ink"><b>{t("toCorrect")}</b> {correcting.decision_note}</p>
      )}
      <ReportForm key={`${current.id}-${correcting?.id ?? data.reports.length}`} department={current} services={data.services} day={likelyDay(today, data.services)} today={today} categories={MAIN_INCOME} operators={data.operators ?? []} initial={correcting} labels={labels} locale={locale} />
      {reports.length > 0 && (
        <section aria-labelledby="last" className="flex flex-col gap-3">
          <h2 id="last" className="text-h3 font-extrabold tracking-tight text-neutral-900">{t("last")}</h2>
          <ul className="member-rows">
            {reports.map((report) => (
              <li key={report.id}>
                <details>
                  <summary className="member-row">
                    <span className="min-w-0 flex-1">
                      <span className="block">{formatLongDate(report.held_on, locale, "UTC")}</span>
                      {report.occasion && <span className="block text-body-sm font-normal text-neutral-600">{report.occasion}</span>}
                    </span>
                    <Badge tone={STATE_TONE[report.state]}>{t(`states.${report.state}`)}</Badge>
                  </summary>
                  <div className="flex flex-col gap-3 px-4 pb-4">
                    {report.decision_note && <p className="text-body-sm text-neutral-900"><b>{t("toCorrect")}</b> {report.decision_note}</p>}
                    <AnswerList fields={current.form.fields} answers={report.answers} target={report.target} locale={locale} labels={labels} />
                    {report.note && <p className="text-body-sm whitespace-pre-line text-neutral-700">{report.note}</p>}
                    {report.state === "returned" && <Link href={`/me/service?r=${report.id}`} className={buttonClasses("primary", "w-full")}>{t("correct")}</Link>}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
