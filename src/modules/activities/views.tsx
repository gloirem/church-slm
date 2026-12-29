import { getTranslations } from "next-intl/server";
import { Badge, type Tone } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/config";
import { formatDateRange, formatMoney, formatNumber, formatWeekday } from "@/lib/format";
import { barIn, CATEGORIES, daysBetween, lengthOf, monthWeeks, stateOf, sumLines, type Activity, type ActivityState, type CalendarEntry, type FundRequest, type Line, type Speaker, type Task, fundsOf } from "./model";

export const STATE_TONES: Record<ActivityState, Tone> = { upcoming: "info", ongoing: "warning", ended: "warning", done: "success", cancelled: "neutral" };
export interface Parts { lines: Line[]; tasks: Task[]; requests: FundRequest[] }
interface Context { activities: Activity[]; parts: Parts; today: string; locale: Locale }

export const period = (activity: Pick<Activity, "starts_on" | "ends_on">, locale: Locale) => formatDateRange(activity.starts_on, activity.ends_on, locale, "UTC");
export const href = (id: string) => `/app/activities/${id}`;
export function Dot({ category }: { category: Activity["category"] }) {
  return <span aria-hidden="true" className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: CATEGORIES[category] }} />;
}
/** The activities as entries of a phone's calendar, with everything the sheet says. */
export function calendarEntries(activities: Activity[], parts: { lines: Line[]; speakers: Speaker[] }, t: Awaited<ReturnType<typeof getTranslations<"activities">>>, locale: Locale): CalendarEntry[] {
  return activities.map((activity) => {
    const names = parts.speakers.filter((speaker) => speaker.activity_id === activity.id).map((speaker) => speaker.name + (speaker.from_on && speaker.to_on ? ` (${period({ starts_on: speaker.from_on, ends_on: speaker.to_on }, locale)})` : ""));
    const budget = sumLines(parts.lines.filter((line) => line.activity_id === activity.id), "out");
    return {
      id: activity.id,
      title: activity.dates_to_confirm ? `${activity.title} (${t("toConfirm")})` : activity.title,
      from: activity.starts_on,
      to: activity.ends_on,
      place: activity.place,
      category: t(`categories.${activity.category}`),
      details: [
        activity.goal,
        activity.description,
        activity.theme && t("file.theme", { text: activity.theme }),
        names.length > 0 && t("file.speakers", { list: names.join(", ") }),
        activity.audience && t("file.audience", { text: activity.audience }),
        activity.lead && t("file.lead", { text: activity.lead }),
        budget > 0 && t("file.budget", { amount: formatMoney(budget, "USD", locale) }),
        activity.notes,
      ].filter(Boolean).join("\n"),
    };
  });
}
const monthNames = (year: number, locale: Locale, style: "narrow" | "short") => Array.from({ length: 12 }, (_, month) => new Intl.DateTimeFormat(locale, { month: style, timeZone: "UTC" }).format(new Date(Date.UTC(year, month, 1))));

/** The whole year at a glance: one bar for each activity, dashed while its dates are not confirmed. */
export async function YearView({ activities, today, locale, year }: Context & { year: number }) {
  const t = await getTranslations("activities");
  const short = monthNames(year, locale, "short");
  const narrow = monthNames(year, locale, "narrow");
  const lines = Array.from({ length: 11 }, (_, index) => barIn(year, `${year}-${String(index + 2).padStart(2, "0")}-01`, `${year}-12-31`).left);
  const now = today.startsWith(String(year)) ? barIn(year, today, today).left : null;
  return (
    <div className="flex flex-col">
      <div aria-hidden="true" className="sm:grid sm:grid-cols-[13rem_1fr] sm:gap-4">
        <span className="hidden sm:block" />
        <div className="relative h-6 text-caption text-neutral-600">
          {short.map((name, month) => (
            <span key={month} className="absolute top-0" style={{ left: `${month === 0 ? 0 : lines[month - 1]}%` }}>
              <span className="hidden md:inline">{name}</span>
              <span className="md:hidden">{narrow[month]}</span>
            </span>
          ))}
        </div>
      </div>
      <ul>
        {activities.map((activity) => {
          const bar = barIn(year, activity.starts_on, activity.ends_on);
          const colour = CATEGORIES[activity.category];
          const cancelled = activity.status === "cancelled";
          return (
            <li key={activity.id} className="border-t border-neutral-100">
              <Link href={href(activity.id)} className="flex flex-col gap-1.5 py-2.5 hover:bg-neutral-50 sm:grid sm:grid-cols-[13rem_1fr] sm:items-center sm:gap-4">
                <span className="min-w-0">
                  <span className={`block truncate text-body-sm font-semibold text-neutral-900 ${cancelled ? "line-through" : ""}`}>{activity.title}</span>
                  <span className="block truncate text-caption text-neutral-600">{period(activity, locale)}{activity.dates_to_confirm ? ` · ${t("toConfirm")}` : ""}</span>
                </span>
                <span className="relative block h-6">
                  <span aria-hidden="true" className="absolute inset-0 rounded-sm bg-neutral-50">
                    {lines.map((left) => <span key={left} className="absolute inset-y-0 w-px bg-neutral-200" style={{ left: `${left}%` }} />)}
                    {now !== null && <span className="absolute -inset-y-0.5 w-0.5 bg-danger" style={{ left: `${now}%` }} />}
                  </span>
                  <span
                    className="absolute inset-y-1 min-w-2.5 rounded-sm"
                    style={activity.dates_to_confirm || activity.proposed || cancelled ? { left: `${bar.left}%`, width: `${bar.width}%`, border: `1px dashed ${colour}`, background: `${colour}59`, opacity: cancelled ? 0.45 : 1 } : { left: `${bar.left}%`, width: `${bar.width}%`, background: colour }}
                  />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="pt-3 text-caption text-neutral-600">{now === null ? t("yearNote") : t("yearNoteToday")}</p>
    </div>
  );
}

/** One month as a wall calendar. On a phone the days show coloured marks and the names follow below. */
export async function MonthView({ activities, today, locale, month }: Context & { month: string }) {
  const t = await getTranslations("activities");
  const weeks = monthWeeks(month);
  const inMonth = activities.filter((activity) => activity.starts_on.slice(0, 7) <= month && activity.ends_on.slice(0, 7) >= month);
  return (
    <div className="flex flex-col gap-5">
      <div className="overflow-hidden rounded-md border border-neutral-200">
        <div aria-hidden="true" className="grid grid-cols-7 bg-neutral-50 text-center text-caption font-medium text-neutral-600">
          {[1, 2, 3, 4, 5, 6, 0].map((day) => <span key={day} className="py-1.5">{formatWeekday(day, locale).slice(0, 3)}</span>)}
        </div>
        {weeks.map((week) => (
          <div key={week[0]} className="grid grid-cols-7 border-t border-neutral-200">
            {week.map((day) => {
              const here = inMonth.filter((activity) => activity.starts_on <= day && day <= activity.ends_on && activity.status !== "cancelled");
              return (
                <div key={day} className={`flex min-h-14 min-w-0 flex-col gap-0.5 border-l border-neutral-100 py-1 first:border-l-0 sm:min-h-20 ${day.slice(0, 7) === month ? "" : "bg-neutral-50 opacity-60"}`}>
                  <span className={`mx-1 flex size-6 items-center justify-center self-start rounded-full text-caption tabular-nums ${day === today ? "bg-brand font-semibold text-on-brand" : "text-neutral-700"}`}>{Number(day.slice(8))}</span>
                  {here.map((activity) => (
                    <Link key={activity.id} href={href(activity.id)} title={activity.title} className="block h-1.5 min-w-0 overflow-hidden sm:h-auto" style={{ background: `${CATEGORIES[activity.category]}33`, borderLeft: `3px solid ${CATEGORIES[activity.category]}` }}>
                      <span className="hidden truncate px-1 text-caption text-neutral-900 sm:block">{activity.title}</span>
                    </Link>
                  ))}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {inMonth.length === 0 ? <p className="text-body-sm text-neutral-600">{t("monthEmpty")}</p> : <ActivityList activities={inMonth} today={today} locale={locale} parts={{ lines: [], tasks: [], requests: [] }} plain />}
    </div>
  );
}

export async function ActivityList({ activities, parts, today, locale, plain = false }: Context & { plain?: boolean }) {
  const t = await getTranslations("activities");
  return (
    <ul className="flex flex-col divide-y divide-neutral-200">
      {activities.map((activity) => {
        const state = stateOf(activity, today);
        const tasks = parts.tasks.filter((task) => task.activity_id === activity.id);
        const budget = sumLines(parts.lines.filter((line) => line.activity_id === activity.id), "out");
        const away = daysBetween(today, activity.starts_on);
        return (
          <li key={activity.id}>
            <Link href={href(activity.id)} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5 py-3 hover:bg-neutral-50">
              <span className="flex min-w-0 gap-2.5">
                <span className="pt-1.5"><Dot category={activity.category} /></span>
                <span className="min-w-0">
                  <span className="block text-body font-semibold text-neutral-900">{activity.title}</span>
                  <span className="block text-body-sm text-neutral-600">{period(activity, locale)} · {t("days", { count: lengthOf(activity) })}{state === "upcoming" ? ` · ${t("inDays", { count: away })}` : ""}</span>
                  {!plain && (budget > 0 || tasks.length > 0) && (
                    <span className="block text-body-sm text-neutral-600">
                      {[budget > 0 && t("budgetOf", { amount: `${formatNumber(Math.round(budget), locale)}\u00a0USD` }), tasks.length > 0 && t("tasksDone", { done: tasks.filter((task) => task.done_on).length, total: tasks.length })].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
              </span>
              <span className="flex flex-wrap gap-1.5 pl-5 sm:pl-0">
                {activity.proposed && <Badge tone="brand">{t("proposed")}</Badge>}
                {activity.dates_to_confirm && <Badge tone="warning">{t("toConfirm")}</Badge>}
                <Badge tone={STATE_TONES[state]}>{t(`states.${state}`)}</Badge>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Budget and progress of every activity of the year, with the totals. */
export async function TrackingTable({ activities, parts, today, locale, funds }: Context & { funds: boolean }) {
  const t = await getTranslations("activities");
  const amount = (value: number) => (value === 0 ? "—" : formatNumber(Math.round(value), locale));
  const rows = activities.filter((activity) => activity.status !== "cancelled").map((activity) => {
    const lines = parts.lines.filter((line) => line.activity_id === activity.id);
    const tasks = parts.tasks.filter((task) => task.activity_id === activity.id);
    return { activity, out: sumLines(lines, "out"), income: sumLines(lines, "in"), ...fundsOf(parts.requests.filter((request) => request.activity_id === activity.id)), done: tasks.filter((task) => task.done_on).length, total: tasks.length };
  });
  const sum = (field: "out" | "income" | "paid" | "engaged" | "done" | "total") => rows.reduce((total, row) => total + row[field], 0);
  const cell = "px-3 py-2.5 text-right whitespace-nowrap";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-body-sm tabular-nums">
        <thead>
          <tr className="border-b border-neutral-200 text-left text-caption text-neutral-600">
            <th className="py-2 pr-3 font-medium">{t("table.activity")}</th>
            <th className="px-3 py-2 text-right font-medium">{t("table.budget")}</th>
            <th className="px-3 py-2 text-right font-medium">{t("table.income")}</th>
            {funds && <th className="px-3 py-2 text-right font-medium">{t("table.paid")}</th>}
            {funds && <th className="px-3 py-2 text-right font-medium">{t("table.engaged")}</th>}
            <th className="px-3 py-2 text-right font-medium">{t("table.tasks")}</th>
            <th className="py-2 pl-3 font-medium">{t("table.state")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.activity.id} className="border-b border-neutral-200">
              <td className="py-2.5 pr-3">
                <Link href={href(row.activity.id)} className="font-medium text-neutral-900 underline-offset-2 hover:underline">{row.activity.title}</Link>
                <span className="block text-caption text-neutral-600">{period(row.activity, locale)}</span>
              </td>
              <td className={cell}>{amount(row.out)}</td>
              <td className={cell}>{amount(row.income)}</td>
              {funds && <td className={cell}>{amount(row.paid)}</td>}
              {funds && <td className={cell}>{amount(row.engaged)}</td>}
              <td className={cell}>{row.total === 0 ? "—" : `${row.done}/${row.total}`}</td>
              <td className="py-2.5 pl-3"><Badge tone={STATE_TONES[stateOf(row.activity, today)]}>{t(`states.${stateOf(row.activity, today)}`)}</Badge></td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td className="py-2.5 pr-3">{t("table.total")}</td>
            <td className={cell}>{amount(sum("out"))}</td>
            <td className={cell}>{amount(sum("income"))}</td>
            {funds && <td className={cell}>{amount(sum("paid"))}</td>}
            {funds && <td className={cell}>{amount(sum("engaged"))}</td>}
            <td className={cell}>{sum("total") === 0 ? "—" : `${sum("done")}/${sum("total")}`}</td>
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export async function LogList({ rows, locale, timeZone }: { rows: { id: string; actor_name: string; action: string; detail: string; created_at: string }[]; locale: Locale; timeZone: string }) {
  const t = await getTranslations("activities");
  const when = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone });
  if (rows.length === 0) return <p className="text-body-sm text-neutral-600">{t("log.none")}</p>;
  return (
    <ul className="flex flex-col divide-y divide-neutral-200">
      {rows.map((row) => (
        <li key={row.id} className="py-2.5 text-body-sm">
          <p className="text-neutral-900"><strong className="font-semibold">{t(`log.actions.${row.action}` as "log.actions.added")}</strong> · {row.detail}</p>
          <p className="text-caption text-neutral-600">{row.actor_name} · {when.format(new Date(row.created_at))}</p>
        </li>
      ))}
    </ul>
  );
}
