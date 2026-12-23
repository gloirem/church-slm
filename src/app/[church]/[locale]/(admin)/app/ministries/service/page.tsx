import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatLongDate, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";
import { decideServiceReport } from "@/modules/service/actions";
import { AnswerList } from "@/modules/service/answers";
import { addDays, isDay, STATE_TONE, weekStart } from "@/modules/service/model";
import { loadServiceWeek } from "@/modules/service/queries";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("service.week");
  return { title: t("title") };
}

/** What the departments sent this week from "Mon service", and which ones are missing. */
export default async function ServiceWeekPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, f, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("service"), getTranslations("service.form"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("week.preview")}</Notice>;
  await connection();
  const thisWeek = weekStart(todayIn(church.timeZone));
  const from = isDay(query.from) ? weekStart(query.from) : thisWeek;
  const data = await loadServiceWeek(access, from);
  if (!data) return <NoAccess />;
  const all = data.flatMap((row) => row.reports);
  const waiting = all.filter((row) => row.state === "sent").length;
  const reported = data.filter((row) => row.reports.length > 0);
  const missing = data.filter((row) => row.reports.length === 0);
  const number = (value: number) => formatNumber(value, locale);
  const answerLabels = { yes: f("yes"), no: f("no"), total: f("total") };
  const week = (day: string) => `/app/ministries/service?from=${day}`;
  return (
    <>
      <PageHeader title={t("week.title")} description={t("week.description")} actions={<Link href="/app/ministries" className={buttonClasses("secondary")}>{t("week.back")}</Link>} />
      <nav aria-label={t("week.choose")} className="flex flex-wrap items-center gap-2">
        <Link href={week(addDays(from, -7))} className={buttonClasses("secondary")}>← {t("week.previous")}</Link>
        <p className="px-2 text-body font-semibold text-neutral-900">{t("week.range", { from: formatDayAndMonth(from, locale), to: formatDayAndMonth(addDays(from, 6), locale) })}</p>
        {from < thisWeek && <Link href={week(addDays(from, 7))} className={buttonClasses("secondary")}>{t("week.next")} →</Link>}
      </nav>
      {data.length === 0 ? (
        <EmptyState title={t("week.empty")} />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
            <Kpi label={t("week.kpiReported")} value={`${number(reported.length)}/${number(data.length)}`} icon="check" />
            <Kpi label={t("week.kpiReports")} value={number(all.length)} icon="file" />
            <Kpi label={t("week.kpiWaiting")} value={number(waiting)} tone={waiting ? "warn" : "neutral"} />
            <Kpi label={t("week.kpiMissing")} value={number(missing.length)} tone={missing.length ? "warn" : "good"} />
          </dl>
          {reported.map((row) => (
            <Panel key={row.id} title={row.name}>
              <ul className="flex flex-col divide-y divide-neutral-200">
                {row.reports.map((report) => (
                  <li key={report.id} className="grid gap-4 py-4 first:pt-0 last:pb-0 md:grid-cols-2 [&>*]:min-w-0">
                    <div className="flex flex-col items-start gap-2">
                      <p className="text-body font-semibold text-neutral-900">{[formatLongDate(report.held_on, locale, "UTC"), report.occasion].filter(Boolean).join(" · ")}</p>
                      <p className="text-body-sm text-neutral-600">{t("week.by", { name: report.sent_by_name })} · {report.branch_name}</p>
                      <Badge tone={STATE_TONE[report.state]}>{t(`states.${report.state}`)}</Badge>
                      {report.decision_note && <p className="text-body-sm text-neutral-700">{t("toCorrect")} {report.decision_note}</p>}
                      {row.target === "offering" && report.answers && report.state === "sent" && <Link href="/app/finance/entries" className={buttonClasses("primary")}>{t("week.openFinance")}</Link>}
                    </div>
                    <div className="flex flex-col gap-4">
                      {report.answers ? <AnswerList fields={report.form} answers={report.answers} target={row.target} locale={locale} labels={answerLabels} /> : <p className="text-body-sm text-neutral-600">{t("week.financeOnly")}</p>}
                      {report.note && <p className="rounded-lg bg-neutral-100 px-3 py-2 text-body-sm whitespace-pre-line text-neutral-900">{report.note}</p>}
                      {report.can_decide && (
                        <div className="flex flex-col gap-3">
                          <ActionForm action={decideServiceReport.bind(null, report.id, "approved")} labels={formLabels} submitLabel={t("week.approve")} connected quiet />
                          <details>
                            <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("week.sendBack")}</summary>
                            <ActionForm action={decideServiceReport.bind(null, report.id, "returned")} labels={formLabels} submitLabel={t("week.sendBack")} variant="secondary" connected quiet className="mt-3 flex flex-col gap-3">
                              <Input id={`note_${report.id}`} name="note" label={t("week.reason")} maxLength={500} required />
                            </ActionForm>
                          </details>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          ))}
          {missing.length > 0 && (
            <Panel title={t("week.missingTitle")} description={t("week.missingBody")}>
              <ul className="flex flex-col divide-y divide-neutral-200">
                {missing.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                    <span className="text-body font-medium text-neutral-900">{row.name}</span>
                    <span className="flex flex-wrap items-center gap-3 text-body-sm text-neutral-600">
                      {row.people === 0 ? t("week.nobody") : row.logins === 0 ? <Badge tone="warning">{t("week.noLogin", { count: row.people })}</Badge> : t("week.logins", { logins: row.logins, people: row.people })}
                      <Link href={`/app/ministries/${row.id}`} className="font-semibold text-link">{t("week.open")}</Link>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {data.some((row) => row.can_edit) && (
            <Panel title={t("week.formsTitle")} description={t("week.formsBody")}>
              <ul className="flex flex-wrap gap-2">
                {data.filter((row) => row.can_edit).map((row) => <li key={row.id}><Link href={`/app/ministries/service/${row.id}`} className={buttonClasses("secondary")}>{row.name}</Link></li>)}
              </ul>
            </Panel>
          )}
        </>
      )}
    </>
  );
}
