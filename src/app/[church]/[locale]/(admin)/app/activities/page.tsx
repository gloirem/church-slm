import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatMonthYear, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { closePast, copyYear, setTaskDone, validateYear } from "@/modules/activities/actions";
import { CalendarDownload } from "@/modules/activities/client";
import { addDays, calendarFile, CATEGORY_KEYS, daysBetween, defaultYear, fundsOf, isCategory, isView, lengthOf, shiftMonth, stateOf, sumLines, taskState, VIEWS, yearOf, type Category } from "@/modules/activities/model";
import { editsCalendar, loadActivities, loadActivityLog, loadActivityParts, seesCalendar, seesFunds, yearsOf } from "@/modules/activities/queries";
import { TaskLine } from "@/modules/activities/task-line";
import { ActivityList, Dot, LogList, MonthView, period, TrackingTable, YearView } from "@/modules/activities/views";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { PrintButton } from "@/modules/finance/print-button";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("activities");
  return { title: t("title") };
}

/** The church's year: what is planned, what it costs, what still has to be done. */
export default async function ActivitiesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("activities"), getFormLabels()]);
  await connection();
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  if (!seesCalendar(access)) return <NoAccess />;
  const today = todayIn(church.timeZone);
  const all = await loadActivities(access);
  const years = yearsOf(all);
  const asked = Number(typeof query.year === "string" ? query.year : "");
  const year = Number.isInteger(asked) && asked >= 2000 && asked <= 2100 ? asked : defaultYear(today, years);
  const view = isView(query.view) ? query.view : "year";
  const category: Category | null = isCategory(query.cat) ? query.cat : null;
  const inYear = all.filter((activity) => yearOf(activity) === year);
  const askedMonth = typeof query.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month) ? query.month : null;
  const firstMonth = inYear.find((activity) => activity.ends_on >= today)?.starts_on.slice(0, 7);
  const month = askedMonth ?? (today.startsWith(String(year)) ? today.slice(0, 7) : (firstMonth ?? `${year}-01`));
  const [parts, log] = await Promise.all([loadActivityParts(access, inYear.map((activity) => activity.id)), loadActivityLog(access)]);
  const canEdit = editsCalendar(access);
  const funds = seesFunds(access);

  const live = inYear.filter((activity) => activity.status !== "cancelled");
  const liveIds = new Set(live.map((activity) => activity.id));
  const lines = parts.lines.filter((line) => liveIds.has(line.activity_id));
  const tasks = parts.tasks.filter((task) => liveIds.has(task.activity_id));
  const late = tasks.filter((task) => taskState(task, today).state === "late");
  const out = sumLines(lines, "out");
  const income = sumLines(lines, "in");
  const { paid, engaged } = fundsOf(parts.requests.filter((request) => liveIds.has(request.activity_id)));
  const proposed = live.filter((activity) => activity.proposed);
  const toConfirm = live.filter((activity) => activity.dates_to_confirm).length;
  const ended = live.filter((activity) => stateOf(activity, today) === "ended");
  const upcoming = all.filter((activity) => activity.status === "planned" && activity.starts_on >= today).slice(0, 3);
  const next = live.find((activity) => activity.status === "planned" && activity.starts_on >= today);
  const week = tasks.filter((task) => !task.done_on && task.due_on !== null && task.due_on <= addDays(today, 7));
  const byId = new Map(inYear.map((activity) => [activity.id, activity]));
  const canCopy = canEdit && inYear.length === 0 && all.some((activity) => yearOf(activity) === year - 1 && activity.status !== "cancelled");
  const shown = category ? (view === "month" ? all : inYear).filter((activity) => activity.category === category) : view === "month" ? all : inYear;
  const usd = (value: number) => `${formatNumber(Math.round(value), locale)}\u00a0USD`;
  const link = (change: Record<string, string | null>) => {
    const values: Record<string, string | null> = { year: String(year), view, cat: category, month: view === "month" ? month : null, ...change };
    return `/app/activities?${new URLSearchParams(Object.entries(values).filter((entry): entry is [string, string] => entry[1] !== null))}`;
  };
  const choices = [...new Set([...years, Number(today.slice(0, 4)), Number(today.slice(0, 4)) + 1, year])].sort();
  const file = calendarFile(
    t("fileName", { church: church.name, year }),
    live.map((activity) => ({
      id: activity.id, title: activity.dates_to_confirm ? `${activity.title} (${t("toConfirm")})` : activity.title, from: activity.starts_on, to: activity.ends_on, place: activity.place, category: t(`categories.${activity.category}`),
      details: [activity.theme, activity.goal, activity.description, parts.speakers.filter((speaker) => speaker.activity_id === activity.id).map((speaker) => speaker.name).join(", ")].filter(Boolean).join("\n"),
    })),
    today,
  );
  const weekLine = (task: (typeof week)[number]) => (
    <TaskLine
      key={task.id}
      task={task}
      activity={byId.get(task.activity_id)}
      today={today}
      locale={locale}
      done={canEdit ? <ActionForm action={setTaskDone.bind(null, task.id, true)} labels={formLabels} submitLabel={t("tasks.tick")} icon="check" iconOnly variant="secondary" connected quiet /> : null}
    />
  );
  const tab = (current: boolean) => buttonClasses(current ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm");

  return (
    <>
      <PageHeader
        title={t("yearTitle", { year })}
        description={t("body")}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            {canEdit && <Link href="/app/activities/new" className={buttonClasses("primary")}>{t("new")}</Link>}
            {live.length > 0 && <CalendarDownload label={t("download")} name={`activites-${year}.ics`} content={file} />}
            {live.length > 0 && <PrintButton label={t("print")} />}
          </div>
        }
      />
      <nav aria-label={t("yearLabel")} className="flex flex-wrap gap-2 print:hidden">
        {choices.map((value) => (
          <Link key={value} href={link({ year: String(value), month: null })} aria-current={value === year ? "page" : undefined} className={tab(value === year)}>{value}</Link>
        ))}
      </nav>

      {proposed.length > 0 && (
        <Notice tone="pending" title={t("proposal.title", { count: proposed.length })}>
          <p>{access.can("events.approve") ? t("proposal.body") : t("proposal.wait")}</p>
          {access.can("events.approve") && (
            <div className="pt-3 print:hidden">
              <ActionForm action={validateYear.bind(null, year)} labels={formLabels} submitLabel={t("proposal.validate", { year })} connected quiet confirm={t("proposal.confirm", { year, count: proposed.length })} />
            </div>
          )}
        </Notice>
      )}
      {ended.length > 0 && canEdit && (
        <Notice tone="info" title={t("ended.title", { count: ended.length })}>
          <p>{t("ended.body")}</p>
          <div className="pt-3 print:hidden">
            <ActionForm action={closePast.bind(null, year)} labels={formLabels} submitLabel={t("ended.close")} variant="secondary" connected quiet confirm={t("ended.confirm", { count: ended.length })} />
          </div>
        </Notice>
      )}

      {inYear.length === 0 ? (
        <Panel title={t("empty.title", { year })} description={canCopy ? t("empty.copyBody", { last: year - 1 }) : t("empty.body")}>
          {canCopy && <ActionForm action={copyYear.bind(null, year)} labels={formLabels} submitLabel={t("empty.copy", { last: year - 1 })} connected quiet />}
        </Panel>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Kpi label={t("kpi.activities")} value={formatNumber(live.length, locale)} note={t("days", { count: live.reduce((sum, activity) => sum + lengthOf(activity), 0) })} />
            <Kpi label={t("kpi.budget")} value={usd(out)} note={income > 0 ? t("kpi.net", { income: usd(income), net: usd(out - income) }) : undefined} />
            <Kpi label={t("kpi.tasks")} value={`${tasks.filter((task) => task.done_on).length}/${tasks.length}`} note={late.length > 0 ? t("kpi.late", { count: late.length }) : t("kpi.noLate")} tone={late.length > 0 ? "bad" : "good"} />
            {funds ? <Kpi label={t("kpi.paid")} value={usd(paid)} note={t("kpi.engaged", { amount: usd(engaged) })} /> : <Kpi label={t("kpi.toConfirm")} value={String(toConfirm)} />}
          </dl>
          {next && (
            <p className="text-body-sm text-neutral-700">
              {t("nextUp")} <Link href={`/app/activities/${next.id}`} className="font-semibold text-link">{next.title}</Link>, {period(next, locale)} ({t("inDays", { count: daysBetween(today, next.starts_on) })}). {toConfirm > 0 && t("datesToConfirm", { count: toConfirm })}
            </p>
          )}

          <Panel>
            <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div role="group" aria-label={t("viewLabel")} className="flex flex-wrap gap-2">
                {VIEWS.map((value) => <Link key={value} href={link({ view: value, month: value === "month" ? month : null })} aria-current={value === view ? "page" : undefined} className={tab(value === view)}>{t(`views.${value}`)}</Link>)}
              </div>
              {view === "month" && (
                <div className="flex items-center gap-2">
                  <Link href={link({ month: shiftMonth(month, -1) })} aria-label={t("previousMonth")} className={buttonClasses("secondary", "size-11 px-0")}>‹</Link>
                  <span className="min-w-36 text-center text-body font-semibold text-neutral-900 first-letter:uppercase">{formatMonthYear(month, locale)}</span>
                  <Link href={link({ month: shiftMonth(month, 1) })} aria-label={t("nextMonth")} className={buttonClasses("secondary", "size-11 px-0")}>›</Link>
                </div>
              )}
            </div>
            <div role="group" aria-label={t("categoryLabel")} className="flex flex-wrap gap-x-4 gap-y-1 text-body-sm">
              <Link href={link({ cat: null })} aria-current={category === null ? "true" : undefined} className={`inline-flex min-h-9 items-center ${category === null ? "font-semibold text-neutral-900 underline underline-offset-4" : "text-neutral-700"}`}>{t("allCategories")}</Link>
              {CATEGORY_KEYS.filter((key) => key === category || inYear.some((activity) => activity.category === key)).map((key) => (
                <Link key={key} href={link({ cat: key === category ? null : key })} aria-current={key === category ? "true" : undefined} className={`inline-flex min-h-9 items-center gap-1.5 ${key === category ? "font-semibold text-neutral-900 underline underline-offset-4" : "text-neutral-700"}`}>
                  <Dot category={key} />
                  {t(`categories.${key}`)}
                </Link>
              ))}
            </div>
            {view === "year" ? (
              <YearView activities={shown} parts={parts} today={today} locale={locale} year={year} />
            ) : view === "month" ? (
              <MonthView activities={shown} parts={parts} today={today} locale={locale} month={month} />
            ) : (
              <ActivityList activities={shown} parts={parts} today={today} locale={locale} />
            )}
          </Panel>

          <div className="grid gap-6 xl:grid-cols-[3fr_2fr] [&>*]:min-w-0">
            <Panel title={t("week.title")} description={t("week.body")}>
              {week.length === 0 ? (
                <p className="text-body-sm text-neutral-600">{t("week.none")}</p>
              ) : (
                <>
                  <ul className="flex flex-col divide-y divide-neutral-200">{week.slice(0, 6).map(weekLine)}</ul>
                  {week.length > 6 && (
                    <details>
                      <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{t("week.more", { count: week.length - 6 })}</summary>
                      <ul className="flex flex-col divide-y divide-neutral-200">{week.slice(6).map(weekLine)}</ul>
                    </details>
                  )}
                </>
              )}
            </Panel>
            <Panel title={t("upcoming")}>
              {upcoming.length === 0 ? <p className="text-body-sm text-neutral-600">{t("upcomingNone")}</p> : <ActivityList activities={upcoming} parts={parts} today={today} locale={locale} />}
            </Panel>
          </div>

          <Panel title={t("table.title")} description={t("table.body")}>
            <TrackingTable activities={inYear} parts={parts} today={today} locale={locale} funds={funds} />
          </Panel>
        </>
      )}
      <details className="print:hidden">
        <summary className="cursor-pointer py-2 text-body-sm font-semibold text-link">{t("log.title")}</summary>
        <Panel className="mt-2"><LogList rows={log} locale={locale} timeZone={church.timeZone} /></Panel>
      </details>
    </>
  );
}
