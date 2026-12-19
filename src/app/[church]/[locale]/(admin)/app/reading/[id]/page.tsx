import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { StatTile } from "@/components/ui/stat-tile";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { addPlanDays, removeLastDay, sendWord, setPlanStatus } from "@/modules/reading/actions";
import { dayDate, isPlanStatus, todayIn } from "@/modules/reading/model";
import { loadPlan } from "@/modules/reading/queries";

type Props = PageProps<"/[church]/[locale]/app/reading/[id]">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reading");
  return { title: t("title") };
}

/**
 * One plan for leaders. Readers appear in alphabetical order, never ranked;
 * only those who share their progress are named; reflections are not here at all.
 */
export default async function ReadingPlanPage({ params }: Props) {
  const [{ id }, church, locale, t, formLabels] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("reading"), getFormLabels()]);
  if (!UUID_SCHEMA.safeParse(id).success) notFound();
  const access = await getMembersAccess(church.slug);
  if (!access.can("reading.view") && !access.can("reading.manage")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const record = await loadPlan(access, id, todayIn(church.timeZone));
  if (!record) notFound();
  const { plan, days, overview, readers, log } = record;
  const status = isPlanStatus(plan.status) ? plan.status : "draft";
  const manage = access.can("reading.manage");
  const encourage = access.can("reading.encourage");
  const view = access.can("reading.view");
  const celebrate = readers.filter((reader) => reader.milestone);
  const quiet = readers.filter((reader) => reader.quietDays !== null);
  const number = (value: number | undefined) => (value === undefined ? null : formatNumber(Number(value), locale));

  return (
    <>
      <PageHeader
        eyebrow={t("plans.starts", { date: formatLongDate(plan.starts_on, locale, "UTC") })}
        title={plan.title}
        description={plan.description ?? undefined}
        actions={
          <Link href="/app/reading" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        }
      />
      <div>
        <Badge tone={status === "published" ? "success" : status === "draft" ? "info" : "neutral"}>{t(`status.${status}`)}</Badge>
      </div>

      {view && status !== "draft" && (
        <>
          <Panel title={t("overview.title")} description={t("overview.body")}>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4">
              <StatTile label={t("overview.enrolled")} value={number(overview?.enrolled)} noDataLabel={t("noData")} />
              <StatTile label={t("overview.active")} value={number(overview?.active_7d)} noDataLabel={t("noData")} />
              <StatTile label={t("overview.today")} value={number(overview?.read_today)} noDataLabel={t("noData")} />
              <StatTile label={t("overview.sharing")} value={number(overview?.sharing)} noDataLabel={t("noData")} />
            </dl>
          </Panel>

          <Panel title={t("celebrate.title")}>
            {celebrate.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("celebrate.none")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {celebrate.map((reader) => (
                  <li key={reader.personId} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
                    <p className="text-body font-medium text-neutral-900">
                      {reader.name} · {t(`milestones.${reader.milestone ?? "p25"}`)}
                    </p>
                    {encourage && (
                      <details className="rounded-md border border-neutral-200 p-3">
                        <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">{t("celebrate.action")}</summary>
                        <div className="mt-3">
                          <ActionForm action={sendWord.bind(null, plan.id, reader.personId, reader.milestone)} labels={formLabels} submitLabel={t("word.send")} connected quiet>
                            <Textarea id={`c_${reader.personId}`} name="body" rows={2} label={t("word.label")} defaultValue={t("celebrate.template")} maxLength={500} required />
                          </ActionForm>
                        </div>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title={t("quiet.title")} description={t("quiet.body")}>
            {quiet.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("quiet.none")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {quiet.map((reader) => (
                  <li key={reader.personId} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
                    <p className="text-body font-medium text-neutral-900">
                      {reader.name}
                      <span className="font-normal text-neutral-600">
                        {" · "}
                        {reader.lastReadOn ? t("quiet.last", { days: reader.quietDays ?? 0 }) : t("quiet.notStarted")}
                      </span>
                    </p>
                    {encourage && (
                      <details className="rounded-md border border-neutral-200 p-3">
                        <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">{t("quiet.action")}</summary>
                        <div className="mt-3">
                          <ActionForm action={sendWord.bind(null, plan.id, reader.personId, null)} labels={formLabels} submitLabel={t("word.send")} connected quiet resetOnSuccess>
                            <Textarea id={`q_${reader.personId}`} name="body" rows={2} label={t("word.label")} helper={t("word.helper")} maxLength={500} required />
                          </ActionForm>
                        </div>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title={t("log.title")}>
            {log.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("log.none")}</p>
            ) : (
              <ol className="flex flex-col divide-y divide-neutral-200">
                {log.map((word) => (
                  <li key={word.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                    <p className="text-body-sm text-neutral-600">
                      {formatLongDate(word.created_at.slice(0, 10), locale, "UTC")} · {word.name ?? t("log.reader")}
                    </p>
                    <p className="text-body text-neutral-900">{word.body}</p>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </>
      )}

      <Panel title={t("days.title", { count: days.length })} description={status === "draft" ? t("days.draftBody") : undefined}>
        {days.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("days.none")}</p>
        ) : (
          <ol className="flex max-h-96 flex-col divide-y divide-neutral-200 overflow-y-auto">
            {days.map((day) => (
              <li key={day.id} className="flex flex-col gap-1 py-2">
                <p className="text-body text-neutral-900">
                  <span className="text-neutral-600 tabular-nums">{t("days.day", { number: day.day_number })} · {formatLongDate(dayDate(plan.starts_on, day.day_number), locale, "UTC")}</span>
                  <br />
                  <span className="font-medium">{day.reference}</span>
                </p>
                {day.note && <p className="text-body-sm text-neutral-600">{day.note}</p>}
              </li>
            ))}
          </ol>
        )}
        {manage && status !== "archived" && (
          <ActionForm action={addPlanDays.bind(null, plan.id)} labels={formLabels} submitLabel={t("days.add")} connected resetOnSuccess>
            <Textarea id="lines" name="lines" rows={6} label={t("days.lines")} helper={t("days.linesHelper")} spellCheck={false} required />
          </ActionForm>
        )}
        {manage && status === "draft" && days.length > 0 && (
          <ActionForm action={removeLastDay.bind(null, plan.id)} labels={formLabels} submitLabel={t("days.removeLast")} variant="ghost" connected quiet />
        )}
      </Panel>

      {manage && (
        <Panel title={t("publish.title")} description={t(`publish.${status}`)}>
          {status === "draft" && (
            <ActionForm action={setPlanStatus.bind(null, plan.id, "published")} labels={formLabels} submitLabel={t("publish.submit")} confirm={t("publish.confirm")} connected allowed={days.length > 0} />
          )}
          {status === "published" && (
            <ActionForm action={setPlanStatus.bind(null, plan.id, "archived")} labels={formLabels} submitLabel={t("publish.archive")} variant="secondary" confirm={t("publish.archiveConfirm")} connected />
          )}
          {status === "archived" && (
            <ActionForm action={setPlanStatus.bind(null, plan.id, "published")} labels={formLabels} submitLabel={t("publish.reopen")} variant="secondary" connected />
          )}
        </Panel>
      )}
    </>
  );
}
