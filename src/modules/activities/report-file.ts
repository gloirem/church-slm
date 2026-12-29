import "server-only";
import type { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { formatMoney, formatNumber, formatShortDate } from "@/lib/format";
import type { Report, Slide, TableRow } from "@/lib/report/model";
import { addDays, CATEGORIES, fundsOf, stateOf, sumLines, taskState, type Activity } from "./model";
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

  const overview: Slide[] = [
    {
      title: t("yearTitle", { year }),
      subtitle: t("table.body"),
      rows: [
        {
          parts: [
            {
              type: "table",
              head: [t("table.activity"), t("file.dates"), t("table.budget"), t("table.income"), t("file.net"), t("table.tasks"), ...(funds ? [t("table.paid")] : [])],
              widths: [3, 2, 1.65, 1.65, 1.65, 1.5, ...(funds ? [1.45] : [])],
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
      subtitle: t("file.budgetsBody"),
      rows: [{ parts: [{ type: "bars", horizontal: true, stacked: true, labels: sheets.map((row) => row.activity.title), series: [{ name: t("file.toFund"), values: sheets.map((row) => Math.max(0, row.out - row.income)), tone: "in" }, { name: t("file.covered"), values: sheets.map((row) => Math.min(row.out, row.income)), tone: "accent" }] }] }],
    },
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
                    widths: [1.9, 5, 3.2, 2.2],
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
    const info: { label: string; value: string | null; alert?: boolean }[] = [
      { label: t("form.goal"), value: activity.goal },
      { label: t("form.description"), value: activity.description },
      { label: t("form.theme"), value: activity.theme },
      { label: t("form.place"), value: activity.place },
      { label: t("form.audience"), value: activity.audience },
      { label: t("form.expected"), value: activity.expected === null ? null : formatNumber(activity.expected, locale) },
      { label: t("form.lead"), value: activity.lead },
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
        color: CATEGORIES[activity.category] ?? CATEGORIES.culte,
        rows: [
          {
            parts: [
              { type: "pairs", items: info.filter((item): item is { label: string; value: string; alert?: boolean } => Boolean(item.value)) },
              {
                type: "table",
                head: [t("lines.label"), t("file.amount")],
                widths: [3.6, 1.7],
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
              color: CATEGORIES[activity.category] ?? CATEGORIES.culte,
              rows: [
                {
                  parts: [
                    {
                      type: "table" as const,
                      head: [t("table.state"), t("tasks.label"), t("tasks.owner"), t("tasks.due")],
                      widths: [2.1, 6.1, 2.4, 1.7],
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
    subtitle: single ? title : t("file.sum", { count: activities.length, budget: usd(out), income: usd(income), net: usd(out - income) }),
    lines: [t("file.done", { done, total: tasks }) + (activities.some((activity) => activity.proposed) ? ` · ${t("file.proposal")}` : ""), t("file.made", { date: day(today) })],
    church,
    footer: `${church} · ${title}`,
    cover: !single,
    slides: [...(single ? [] : overview), ...sheets.flatMap(sheet)],
  };
}
