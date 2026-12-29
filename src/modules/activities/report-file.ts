import "server-only";
import type { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { formatDateRange, formatMoney, formatNumber, formatShortDate } from "@/lib/format";
import type { Report, Slide, TableRow } from "@/lib/report/model";
import { addDays, barIn, CATEGORIES, lengthOf, fundsOf, stateOf, sumLines, taskState, type Activity } from "./model";
import type { loadActivityParts } from "./queries";

export type ActivityWords = Awaited<ReturnType<typeof getTranslations<"activities">>>;
interface Source {
  activities: Activity[];
  parts: Awaited<ReturnType<typeof loadActivityParts>>;
  /** Only the sheet of one activity. */
  single: boolean;
  /** Whether what finance has paid may be shown. */
  funds: boolean;
  year: number;
  today: string;
  church: string;
}

/** The year's activities as slides or pages: overview, budgets, next actions, then a sheet for each. */
export function activitiesReportFile({ activities, parts, single, funds, year, today, church }: Source, t: ActivityWords, locale: Locale): Report {
  const usd = (value: number) => formatMoney(value, "USD", locale);
  const day = (date: string) => formatShortDate(date, locale, "UTC");
  const dates = (from: string, to: string) => (from === to ? day(from) : `${day(from)} – ${day(to)}`);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const sheets = activities.map((activity) => {
    const own = <T extends { activity_id: string }>(rows: T[]) => rows.filter((row) => row.activity_id === activity.id);
    const lines = own(parts.lines);
    const tasks = own(parts.tasks);
    const requests = own(parts.requests);
    return { activity, lines, tasks, speakers: own(parts.speakers), requests, out: sumLines(lines, "out"), income: sumLines(lines, "in"), done: tasks.filter((task) => task.done_on).length, late: tasks.filter((task) => taskState(task, today).state === "late"), money: fundsOf(requests) };
  });
  type Sheet = (typeof sheets)[number];
  const out = sum(sheets.map((row) => row.out));
  const income = sum(sheets.map((row) => row.income));
  const done = sum(sheets.map((row) => row.done));
  const tasks = sum(sheets.map((row) => row.tasks.length));
  const due = sheets
    .flatMap((row) => row.tasks.filter((task) => !task.done_on && task.due_on !== null && task.due_on <= addDays(today, 30) && row.activity.status === "planned").map((task) => ({ task, title: row.activity.title, late: task.due_on! < today })))
    .sort((a, b) => a.task.due_on!.localeCompare(b.task.due_on!));

  const costly = [...sheets].sort((a, b) => b.out - a.out)[0];
  const compact = (value: number) => `${formatNumber(Math.round(value), locale)}\u00a0USD`;
  const months = Array.from({ length: 12 }, (_, index) => new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(year, index, 1))));
  const colour = (activity: Activity) => CATEGORIES[activity.category] ?? CATEGORIES.culte;
  /** « 16–19 » and « février 2027 »; two months are written short. */
  const card = (activity: Activity) => {
    const [from, to] = [activity.starts_on, activity.ends_on].map((date) => new Date(`${date}T00:00:00Z`));
    const say = (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...options }).format(date);
    const same = activity.starts_on.slice(0, 7) === activity.ends_on.slice(0, 7);
    const days = t("days", { count: lengthOf(activity) });
    return {
      big: activity.starts_on === activity.ends_on ? String(from.getUTCDate()) : same ? `${from.getUTCDate()}–${to.getUTCDate()}` : `${say(from, { day: "numeric", month: "short" })} – ${say(to, { day: "numeric", month: "short" })}`,
      small: `${same ? say(from, { month: "long", year: "numeric" }) : say(to, { year: "numeric" })} · ${days}`,
      color: colour(activity),
      category: t(`categories.${activity.category}`),
    };
  };
  const shown = [...new Set(activities.map((activity) => activity.category))].map((category) => ({ label: t(`categories.${category}`), color: CATEGORIES[category] ?? CATEGORIES.culte }));
  const groups = Array.from({ length: Math.ceil(activities.length / 14) }, (_, index) => activities.slice(index * 14, index * 14 + 14));

  const byCategory = shown.map(({ label }, index) => ({ label, value: sheets.filter((row) => row.activity.category === [...new Set(activities.map((activity) => activity.category))][index]).reduce((total, row) => total + row.out, 0) }));
  const byMonth = months.map((_, index) => sheets.filter((row) => Number(row.activity.starts_on.slice(5, 7)) === index + 1));
  const owners = [...sheets.flatMap((row) => row.tasks).filter((task) => !task.done_on).reduce((counts, task) => counts.set(task.owner ?? "—", (counts.get(task.owner ?? "—") ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).slice(0, 9);
  const [biggest] = [...byCategory].sort((a, b) => b.value - a.value);
  const heavy = byMonth.map((rows, index) => ({ index, out: rows.reduce((total, row) => total + row.out, 0) })).sort((a, b) => b.out - a.out)[0];

  const overview: Slide[] = [
    { title: t("file.contents"), picture: true, slideOnly: true, rows: [{ height: 2, parts: [{ type: "text", text: "" }] }, { parts: [{ type: "contents", items: (["year", "money", "work", "sheets"] as const).map((key) => ({ title: t(`file.parts.${key}`), text: t(`file.parts.${key}Body`) })) }] }] },
    ...groups.map((group, index) => ({
      title: t("file.year") + (groups.length > 1 ? ` (${index + 1}/${groups.length})` : ""),
      headline: t("file.say.year", { count: activities.length, days: activities.reduce((total, activity) => total + lengthOf(activity), 0) }),
      rows: [{ parts: [{ type: "timeline" as const, months, rows: group.map((activity) => ({ label: activity.title, note: formatDateRange(activity.starts_on, activity.ends_on, locale, "UTC").replace(` ${year}`, ""), color: colour(activity), ...barIn(year, activity.starts_on, activity.ends_on) })), key: shown }] }],
    })),
    ...(out > 0
      ? [
          { title: t("file.byCategory"), headline: t("file.say.category", { name: biggest.label, share: Math.round((biggest.value * 100) / out) }), slideOnly: true, rows: [{ parts: [{ type: "donut" as const, items: byCategory, centre: { value: compact(out), label: t("table.budget") }, other: t("file.others") }] }] },
          { title: t("file.byMonth"), headline: t("file.say.month", { month: new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(year, heavy.index, 1))).replace(/^./, (letter) => letter.toUpperCase()), amount: compact(heavy.out) }), slideOnly: true, rows: [{ parts: [{ type: "bars" as const, labels: months, series: [{ name: t("table.budget"), values: byMonth.map((rows) => rows.reduce((total, row) => total + row.out, 0)), tone: "out" as const }, { name: t("table.income"), values: byMonth.map((rows) => rows.reduce((total, row) => total + row.income, 0)), tone: "in" as const }] }] }] },
        ]
      : []),
    {
      title: t("file.follow"),
      headline: t("file.say.budget", { out: compact(out), net: compact(out - income) }),
      rows: [
        {
          parts: [
            {
              type: "table",
              head: [t("table.activity"), t("file.dates"), t("table.budget"), t("table.income"), t("file.net"), t("table.tasks"), ...(funds ? [t("table.paid")] : [])],
              widths: [2.9, 2.35, 1.5, 1.75, 1.5, 1.6, ...(funds ? [1.2] : [])],
              align: ["left", "left", "right", "right", "right", "left", ...(funds ? ["right" as const] : [])],
              rows: [
                ...sheets.map(({ activity, ...row }) => ({
                  cells: [
                    activity.title,
                    dates(activity.starts_on, activity.ends_on) + (activity.dates_to_confirm ? ` (${t("toConfirm")})` : ""),
                    usd(row.out),
                    row.income ? usd(row.income) : "—",
                    usd(row.out - row.income),
                    row.tasks.length > 0 ? `${row.done}/${row.tasks.length}${row.late.length > 0 ? ` (${t("kpi.late", { count: row.late.length })})` : ""}` : "—",
                    ...(funds ? [row.requests.length > 0 ? usd(row.money.paid) : "—"] : []),
                  ],
                  ...(row.late.length > 0 ? { red: [5] } : {}),
                })),
                { cells: [t("table.total"), "", usd(out), usd(income), usd(out - income), `${done}/${tasks}`, ...(funds ? [usd(sum(sheets.map((row) => row.money.paid)))] : [])], style: "total" },
              ],
            },
          ],
        },
      ],
    },
    {
      title: t("file.budgets"),
      ...(costly && costly.out > 0 ? { headline: t("file.say.costly", { title: costly.activity.title, amount: compact(costly.out) }) } : {}),
      subtitle: t("file.budgetsBody"),
      rows: [{ parts: [{ type: "bars", horizontal: true, stacked: true, labels: sheets.map((row) => row.activity.title), series: [{ name: t("file.toFund"), values: sheets.map((row) => Math.max(0, row.out - row.income)), tone: "in" }, { name: t("file.covered"), values: sheets.map((row) => Math.min(row.out, row.income)), tone: "accent" }] }] }],
    },
    ...(tasks > 0
      ? [
          {
            title: t("file.progress"),
            headline: t("file.say.left", { count: tasks - done }),
            slideOnly: true,
            rows: [
              {
                parts: [
                  { type: "ring" as const, percent: (done * 100) / tasks, good: true, label: t("kpi.tasks"), note: t("file.done", { done, total: tasks }) },
                  { heading: t("file.byOwner"), width: 1.9, type: "bars" as const, horizontal: true, labels: owners.map(([owner]) => owner), series: [{ name: t("table.tasks"), values: owners.map(([, count]) => count), tone: "out" as const }] },
                ],
              },
            ],
          },
        ]
      : []),
    ...(due.length > 0
      ? [
          {
            title: t("file.next"),
            subtitle: `${t("file.actions", { count: due.length })} · ${t("kpi.late", { count: due.filter((row) => row.late).length })}`,
            rows: [
              {
                parts: [
                  {
                    type: "table" as const,
                    head: [t("tasks.due"), t("tasks.label"), t("one"), t("tasks.owner")],
                    widths: [2.1, 4.8, 2.7, 2.9],
                    align: ["left" as const, "left" as const, "left" as const, "left" as const],
                    rows: due.map(({ task, title, late }): TableRow => ({ cells: [day(task.due_on!) + (late ? ` (${t("file.late")})` : ""), task.label, title, task.owner ?? "—"], ...(late ? { style: "late" as const } : {}) })),
                  },
                ],
              },
            ],
          },
        ]
      : []),
  ];

  const sheet = ({ activity, ...row }: Sheet): Slide[] => {
    const next = row.tasks.find((task) => !task.done_on && task.due_on !== null && task.due_on >= today);
    const left = row.out - row.money.paid - row.money.engaged;
    const review = [
      activity.result_participants === null ? "" : `${t("results.participants")} : ${formatNumber(activity.result_participants, locale)}`,
      activity.result_new ? `${t("results.new")} : ${formatNumber(activity.result_new, locale)}` : "",
      activity.result_cost === null ? "" : `${t("file.cost")} : ${usd(Number(activity.result_cost))}`,
      activity.result_good ? `${t("results.good")} : ${activity.result_good}` : "",
      activity.result_improve ? `${t("results.improve")} : ${activity.result_improve}` : "",
    ].filter(Boolean);
    const info: { label: string; value: string | null; alert?: boolean; card?: boolean }[] = [
      { label: t("form.goal"), value: activity.goal },
      { label: t("form.description"), value: activity.description },
      { label: t("form.theme"), value: activity.theme },
      { label: t("form.place"), value: activity.place, card: true },
      { label: t("form.audience"), value: activity.audience, card: true },
      { label: t("form.expected"), value: activity.expected === null ? null : formatNumber(activity.expected, locale), card: true },
      { label: t("form.lead"), value: activity.lead, card: true },
      { label: t("form.speakers"), value: row.speakers.map((speaker) => speaker.name + (speaker.from_on && speaker.to_on ? ` (${dates(speaker.from_on, speaker.to_on)})` : "")).join(" ; ") },
      { label: t("form.notes"), value: activity.notes },
      { label: t("table.tasks"), value: row.tasks.length === 0 ? null : [t("tasksDone", { done: row.done, total: row.tasks.length }), row.late.length > 0 ? t("kpi.late", { count: row.late.length }) : "", next ? t("file.nextOne", { label: next.label, date: day(next.due_on!) }) : ""].filter(Boolean).join(" · "), alert: row.late.length > 0 },
      { label: t("file.finance"), value: funds && row.requests.length > 0 ? [`${t("funds.paid")} ${usd(row.money.paid)}`, `${t("table.engaged")} ${usd(row.money.engaged)}`, left >= 0 ? `${t("funds.left")} ${usd(left)}` : `${t("funds.over")} ${usd(-left)}`, t("file.requests", { count: row.requests.length })].join(" · ") : null },
      { label: t("results.title"), value: review.length > 0 ? review.join(" · ") : activity.status === "done" ? t("file.noReview") : null },
    ];
    const state = t(`states.${stateOf(activity, today)}`);
    return [
      {
        title: activity.title,
        subtitle: [dates(activity.starts_on, activity.ends_on), t(`categories.${activity.category}`), state, activity.proposed ? t("proposed") : "", activity.dates_to_confirm ? t("toConfirm") : ""].filter(Boolean).join(" · "),
        card: { ...card(activity), ...(row.tasks.length > 0 ? { progress: { done: row.done, total: row.tasks.length, label: t("tasksDone", { done: row.done, total: row.tasks.length }) } } : {}) },
        rows: [
          {
            parts: [
              { type: "pairs", items: info.filter((item): item is { label: string; value: string; alert?: boolean; card?: boolean } => Boolean(item.value)) },
              {
                type: "table",
                head: [t("lines.label"), t("file.amount")],
                widths: [2.9, 1.9],
                align: ["left", "right"],
                rows: [
                  ...row.lines.filter((line) => line.direction === "out").map((line) => ({ cells: [line.label, usd(line.amount)] })),
                  { cells: [t("file.totalOut"), usd(row.out)], style: "total" },
                  ...(row.income > 0 ? [{ cells: [t("lines.in"), `−${usd(row.income)}`] }, { cells: [t("file.toFund"), usd(row.out - row.income)], style: "result" as const }] : []),
                ],
              },
            ],
          },
        ],
      },
      ...(row.tasks.length > 0
        ? [
            {
              title: `${activity.title} · ${t("table.tasks").toLowerCase()}`,
              subtitle: t("tasksDone", { done: row.done, total: row.tasks.length }),
              rows: [
                {
                  parts: [
                    {
                      type: "table" as const,
                      head: [t("table.state"), t("tasks.label"), t("tasks.owner"), t("tasks.due")],
                      widths: [2, 5.7, 2.9, 1.7],
                      align: ["left" as const, "left" as const, "left" as const, "left" as const],
                      rows: row.tasks.map((task): TableRow => {
                        const { state: now, days } = taskState(task, today);
                        return { cells: [t(`tasks.states.${now}`, { count: days }), task.label, task.owner ?? "—", task.due_on ? day(task.due_on) : "—"], ...(now === "late" ? { style: "late" as const } : {}) };
                      }),
                    },
                  ],
                },
              ],
            },
          ]
        : []),
    ];
  };

  const title = t("yearTitle", { year });
  return {
    title: single ? activities[0].title : title,
    subtitle: single ? title : t("file.done", { done, total: tasks }) + (activities.some((activity) => activity.proposed) ? ` · ${t("file.proposal")}` : ""),
    lines: [t("file.made", { date: day(today) })],
    ...(single ? {} : { facts: [{ value: formatNumber(activities.length, locale), label: t("kpi.activities") }, { value: compact(out), label: t("table.budget") }, { value: compact(income), label: t("table.income") }, { value: compact(out - income), label: t("file.toFund") }] }),
    church,
    footer: `${church} · ${title}`,
    cover: !single,
    ...(single ? {} : { contents: t("file.contents"), end: t("file.end"), verses: (["plans", "together"] as const).map((key) => ({ text: t(`file.verses.${key}`), from: t(`file.verses.${key}From`) })) }),
    slides: [...(single ? [] : overview), ...sheets.flatMap(sheet)],
  };
}
