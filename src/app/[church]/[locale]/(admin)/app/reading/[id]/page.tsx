import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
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
import { addPlanDays, addReadingFollowup, closeReadingFollowup, removeLastDay, runNudges, saveDayContent, sendWord, setPlanStatus } from "@/modules/reading/actions";
import { dayDate, isPlanKind, isPlanStatus, todayIn } from "@/modules/reading/model";
import { loadPlan } from "@/modules/reading/queries";
import { DeleteRecord } from "@/modules/recycle/delete-record";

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
export default async function ReadingPlanPage({ params, searchParams }: Props) {
  const [{ id }, query, church, locale, t, formLabels] = await Promise.all([params, searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("reading"), getFormLabels()]);
  if (!UUID_SCHEMA.safeParse(id).success) notFound();
  const access = await getMembersAccess(church.slug);
  if (!access.can("reading.view") && !access.can("reading.manage")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const pick = (value: string | string[] | undefined) => (typeof value === "string" && UUID_SCHEMA.safeParse(value).success ? value : undefined);
  const filter = { branchId: pick(query.branch), groupId: pick(query.group) };
  const today = todayIn(church.timeZone);
  const record = await loadPlan(access, id, today, filter);
  if (!record) notFound();
  const { plan, days, overview, readers, log, followups, groups } = record;
  const branches = access.branchesFor("reading.view");
  const openFollowups = followups.filter((row) => row.status === "open");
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
        <p className="mt-2 text-body-sm text-neutral-600">
          {t(`kinds.${isPlanKind(plan.kind) ? plan.kind : "custom"}`)}
          {plan.translation && ` · ${plan.translation}`}
          {plan.branch_id && ` · ${access.branches.find((branch) => branch.id === plan.branch_id)?.name ?? t("plans.oneBranch")}`}
        </p>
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

          <Panel title={t("monitor.title")} description={t("monitor.body")}>
            <form method="get" className="flex flex-wrap items-end gap-3">
              <Select id="branch" name="branch" label={t("monitor.branch")} defaultValue={filter.branchId ?? ""}>
                <option value="">{t("monitor.all")}</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </Select>
              <Select id="group" name="group" label={t("monitor.group")} defaultValue={filter.groupId ?? ""}>
                <option value="">{t("monitor.all")}</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </Select>
              <button type="submit" className={buttonClasses("secondary")}>
                {t("monitor.apply")}
              </button>
            </form>
            {readers.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("monitor.none")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {readers.map((reader) => (
                  <li key={reader.personId} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <p className="text-body font-medium text-neutral-900">{reader.name}</p>
                      <p className="text-body-sm text-neutral-600 tabular-nums">{t("monitor.line", { percent: reader.percent, week: reader.done7, month: reader.done30 })}</p>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-200" role="img" aria-label={t("monitor.progress", { percent: reader.percent })}>
                      <div className="h-full rounded-full bg-brand" style={{ width: `${reader.percent}%` }} />
                    </div>
                    <p className="text-body-sm text-neutral-600">
                      {reader.lastReadOn ? t("monitor.last", { date: formatLongDate(reader.lastReadOn, locale, "UTC") }) : t("quiet.notStarted")}
                    </p>
                    {encourage && (
                      <details className="rounded-md border border-neutral-200 p-3">
                        <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">{t("followup.plan")}</summary>
                        <div className="mt-3 flex flex-col gap-4">
                          <ActionForm action={sendWord.bind(null, plan.id, reader.personId, null)} labels={formLabels} submitLabel={t("word.send")} connected quiet resetOnSuccess>
                            <Textarea id={`m_${reader.personId}`} name="body" rows={2} label={t("word.label")} helper={t("word.helper")} maxLength={500} required />
                          </ActionForm>
                          <ActionForm action={addReadingFollowup.bind(null, plan.id, reader.personId)} labels={formLabels} submitLabel={t("followup.add")} variant="secondary" connected quiet resetOnSuccess>
                            <Input id={`fd_${reader.personId}`} name="due_on" type="date" label={t("followup.due")} defaultValue={today} required />
                            <Input id={`fn_${reader.personId}`} name="note" label={t("followup.note")} helper={t("followup.noteHelper")} optionalLabel={t("optional")} maxLength={300} autoComplete="off" />
                          </ActionForm>
                        </div>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {encourage && (
            <Panel title={t("followup.title")} description={t("followup.body")}>
              {openFollowups.length === 0 ? (
                <p className="text-body-sm text-neutral-600">{t("followup.none")}</p>
              ) : (
                <ul className="flex flex-col divide-y divide-neutral-200">
                  {openFollowups.map((row) => (
                    <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="flex min-w-0 flex-col gap-1">
                        <p className="text-body font-medium text-neutral-900">{row.name ?? t("log.reader")}</p>
                        <p className="text-body-sm text-neutral-600">
                          {formatLongDate(row.due_on, locale, "UTC")}
                          {row.note && ` · ${row.note}`}
                        </p>
                      </div>
                      <ActionForm action={closeReadingFollowup.bind(null, row.id)} labels={formLabels} submitLabel={t("followup.done")} variant="secondary" connected quiet />
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-body-sm text-neutral-600">{t("followup.doneCount", { count: followups.length - openFollowups.length })}</p>
            </Panel>
          )}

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
            {encourage && status === "published" && (
              <div className="flex flex-col gap-2">
                <ActionForm action={runNudges.bind(null, plan.id)} labels={formLabels} submitLabel={t("quiet.run")} variant="secondary" connected />
                <p className="text-body-sm text-neutral-600">{t("quiet.runHelper")}</p>
              </div>
            )}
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
                      {formatLongDate(word.created_at.slice(0, 10), locale, "UTC")} · {word.name ?? t("log.reader")} · {word.sender_profile_id ? t("log.personal") : t("log.automatic")}
                      {word.read_at && ` · ${t("log.read")}`}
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
                {(day.reflection_question || day.prayer_point || day.devotional) && <p className="text-caption text-neutral-600">{t("days.enriched")}</p>}
              </li>
            ))}
          </ol>
        )}
        {manage && status !== "archived" && (
          <ActionForm action={addPlanDays.bind(null, plan.id)} labels={formLabels} submitLabel={t("days.add")} connected resetOnSuccess>
            <Textarea id="lines" name="lines" rows={6} label={t("days.lines")} helper={t("days.linesHelper")} spellCheck={false} required />
          </ActionForm>
        )}
        {manage && status !== "archived" && days.length > 0 && (
          <details className="rounded-md border border-neutral-200 p-3">
            <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">{t("days.content")}</summary>
            <div className="mt-3">
              <ActionForm action={saveDayContent.bind(null, plan.id)} labels={formLabels} submitLabel={t("days.contentSave")} connected>
                <Input id="day_number" name="day_number" type="number" min={1} max={days.length} label={t("days.contentDay")} helper={t("days.contentDayHelper", { count: days.length })} required />
                <Textarea id="reflection_question" name="reflection_question" rows={2} label={t("days.question")} optionalLabel={t("optional")} maxLength={600} />
                <Textarea id="prayer_point" name="prayer_point" rows={2} label={t("days.prayer")} optionalLabel={t("optional")} maxLength={600} />
                <Textarea id="devotional" name="devotional" rows={5} label={t("days.devotional")} helper={t("days.devotionalHelper")} optionalLabel={t("optional")} maxLength={4000} />
              </ActionForm>
            </div>
          </details>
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
      <DeleteRecord kind="reading_plan" id={plan.id} allowed={access.can("reading.manage")} redirectTo="/app/reading" />
    </>
  );
}
