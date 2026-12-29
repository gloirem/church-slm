import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/config";
import { formatMoney, formatMonthYear, formatNumber, formatShortDate } from "@/lib/format";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { REPORT_PERIODS, type OpenExpense, type ReportPeriod, type Step, type Why } from "./book";
import { explainEntry } from "./detail-actions";
import { isRubric, RUBRICS } from "./model";

type Words = Awaited<ReturnType<typeof getTranslations<"finance">>>;

/** The name of a budget or report line, from its key. */
export function lineName(key: string, t: Words, projects: Map<string, string>): string {
  if (key.startsWith("cat:")) return key.slice(4);
  if (key.startsWith("pj:")) return t("detail.projectLine", { name: projects.get(key.slice(3)) ?? "—" });
  if (key === "proj" || key === "rec" || key === "act" || key === "project" || key === "oth" || key === "start" || key === "end" || key === "adjust" || key === "planned" || key === "actual") return t(`detail.lines.${key}`);
  return isRubric(key) ? t(`rubrics.${key}`) : key;
}

/** The sentence that explains a line of the report. */
export function whyText(why: Why, t: Words, locale: Locale, compared = true): string {
  const usd = (value: number) => formatMoney(value, "USD", locale);
  return [
    compared ? t(`report.why.${why.kind}`, { percent: why.percent, amount: usd(why.amount) }) : null,
    why.best ? t("report.why.best", { month: formatMonthYear(why.best.month, locale), amount: usd(why.best.usd) }) : null,
    why.tops.length > 0 ? t("report.why.tops", { list: why.tops.map((row) => `${row.label} (${usd(Number(row.usd))})`).join(", ") }) : null,
    why.unexplained ? t("report.why.unexplained", { count: why.unexplained.count, amount: usd(why.unexplained.usd) }) : null,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Bars that hang one after the other, from a first total to a last one. */
export function Waterfall({ steps, name, format, label }: { steps: Step[]; name: (key: string) => string; format: (value: number) => string; label: string }) {
  const points = steps.map((step, index) => {
    if (step.kind === "total") return { ...step, a: 0, b: step.value };
    const start = steps.slice(0, index).reduce((sum, row) => (row.kind === "total" ? row.value : sum + row.value), 0);
    return { ...step, a: start, b: start + step.value };
  });
  const low = Math.min(0, ...points.map((point) => Math.min(point.a, point.b)));
  const span = Math.max(1, ...points.map((point) => Math.max(point.a, point.b))) - low || 1;
  const colour = { total: "var(--chart-3)", up: "var(--chart-1)", down: "var(--chart-2)" };
  return (
    <ul aria-label={label} className="flex flex-col gap-1.5">
      {points.map((point, index) => (
        <li key={`${point.key}${index}`} className={`grid grid-cols-[minmax(6rem,34%)_1fr_5rem] items-center gap-2 text-body-sm ${point.kind === "total" ? "font-semibold" : ""}`}>
          <span className="min-w-0 leading-tight break-words text-neutral-900">{name(point.key)}</span>
          <span className="relative h-5 rounded bg-neutral-50">
            <span className="absolute inset-y-0 rounded" style={{ left: `${((Math.min(point.a, point.b) - low) / span) * 100}%`, width: `${Math.max(0.6, (Math.abs(point.b - point.a) / span) * 100)}%`, background: colour[point.kind] }} />
            {low < 0 && <span className="absolute inset-y-0 w-px bg-neutral-500" style={{ left: `${(-low / span) * 100}%` }} />}
          </span>
          <span className="text-right whitespace-nowrap tabular-nums">
            {point.kind === "total" ? "" : point.value >= 0 ? "+" : "−"}
            {format(point.kind === "total" ? point.value : Math.abs(point.value))}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function WaterfallKey({ names }: { names: [string, string, string] }) {
  return (
    <p className="flex flex-wrap gap-4 text-caption text-neutral-700">
      {(["var(--chart-3)", "var(--chart-1)", "var(--chart-2)"] as const).map((colour, index) => (
        <span key={colour} className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm" style={{ background: colour }} />
          {names[index]}
        </span>
      ))}
    </p>
  );
}

/** Links to the usual periods, and two dates for any other. */
export async function PeriodPicker({ path, period, from, to, today, periods = REPORT_PERIODS }: { path: string; period: ReportPeriod; from: string; to: string; today: string; periods?: readonly ReportPeriod[] }) {
  const t = await getTranslations("finance");
  return (
    <div className="flex flex-col gap-3 print:hidden">
      <nav aria-label={t("period.label")} className="flex flex-wrap gap-2">
        {periods.map((key) => (
          <Link key={key} href={`${path}?p=${key}${key === "custom" ? `&from=${from}&to=${to}` : ""}`} aria-current={key === period ? "page" : undefined} className={buttonClasses(key === period ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
            {t(`period.${key}`)}
          </Link>
        ))}
      </nav>
      {period === "custom" && (
        <form method="get" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="p" value="custom" />
          <Input id="from" name="from" type="date" label={t("reports.from")} defaultValue={from} max={today} required />
          <Input id="to" name="to" type="date" label={t("reports.to")} defaultValue={to} required />
          <button type="submit" className={buttonClasses("primary")}>
            {t("reports.show")}
          </button>
        </form>
      )}
    </div>
  );
}

/** Says what an expense without justification paid for. */
export async function ExplainForm({ id, rubric, labels }: { id: string; rubric: string | null; labels: ActionFormLabels }) {
  const t = await getTranslations("finance");
  return (
    <details>
      <summary className="cursor-pointer py-1 text-body-sm font-semibold text-link">{t("explain.open")}</summary>
      <div className="mt-2 max-w-md pb-2">
        <ActionForm action={explainEntry.bind(null, id)} labels={labels} submitLabel={t("explain.save")} connected quiet>
          <Select id={`er_${id}`} name="rubric" label={t("record.rubric")} defaultValue={rubric && rubric !== "autres" ? rubric : ""} required>
            <option value="" disabled>
              {t("requests.chooseRubric")}
            </option>
            {RUBRICS.map((key) => (
              <option key={key} value={key}>
                {t(`rubrics.${key}`)}
              </option>
            ))}
          </Select>
          <Textarea id={`ee_${id}`} name="explanation" rows={2} label={t("explain.what")} helper={t("explain.whatHelper")} maxLength={400} required />
          <Input id={`eb_${id}`} name="beneficiary" label={t("requests.beneficiary")} maxLength={120} autoComplete="off" />
        </ActionForm>
      </div>
    </details>
  );
}

/** Expenses still without justification over a period, and those explained since. */
export async function Unexplained({ open, explained, locale, canExplain, labels }: { open: OpenExpense[]; explained: { id: string; entry_date: string; rubric: string | null; explanation: string; currency: string; amount: number; usd: number }[]; locale: Locale; canExplain: boolean; labels: ActionFormLabels }) {
  const t = await getTranslations("finance");
  const sum = (rows: { usd: number }[]) => rows.reduce((total, row) => total + Number(row.usd), 0);
  const left = sum(open);
  const found = sum(explained);
  const money = (amount: number, currency: string) => formatMoney(Number(amount), currency === "CDF" ? "CDF" : "USD", locale);
  const months = [...new Set(open.map((row) => row.entry_date.slice(0, 7)))].sort();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body-sm text-neutral-700">
        {t("explain.left", { count: open.length, amount: formatMoney(left, "USD", locale) })}
        {explained.length > 0 && <strong className="text-success-ink"> {t("explain.found", { count: explained.length, amount: formatMoney(found, "USD", locale) })}</strong>}
      </p>
      <div className="h-2 overflow-hidden rounded-full bg-neutral-100" role="img" aria-label={t("explain.share", { percent: formatNumber(left + found > 0 ? Math.round((found * 100) / (left + found)) : 0, locale) })}>
        <div className="h-full rounded-full" style={{ width: `${left + found > 0 ? (found * 100) / (left + found) : 0}%`, background: "var(--chart-1)" }} />
      </div>
      {months.map((month) => {
        const rows = open.filter((row) => row.entry_date.startsWith(month));
        return (
          <details key={month}>
            <summary className="flex cursor-pointer flex-wrap justify-between gap-2 border-b border-neutral-200 py-2 text-body-sm font-semibold text-neutral-900">
              <span className="capitalize">{formatMonthYear(month, locale)}</span>
              <span className="tabular-nums">{t("explain.month", { count: rows.length, amount: formatMoney(sum(rows), "USD", locale) })}</span>
            </summary>
            <ul className="flex flex-col divide-y divide-neutral-200 pl-3">
              {rows.map((row) => (
                <li key={row.id} className="py-2">
                  <p className="flex flex-wrap justify-between gap-2 text-body-sm">
                    <span className="min-w-0 text-neutral-700">{[formatShortDate(row.entry_date, locale, "UTC"), row.note].filter(Boolean).join(" · ")}</span>
                    <strong className="tabular-nums">{money(row.amount, row.currency)}</strong>
                  </p>
                  {canExplain && <ExplainForm id={row.id} rubric={row.rubric} labels={labels} />}
                </li>
              ))}
            </ul>
          </details>
        );
      })}
      {explained.length > 0 && (
        <details>
          <summary className="cursor-pointer py-1 text-body-sm font-semibold text-link">{t("explain.done", { count: explained.length })}</summary>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {explained.map((row) => (
              <li key={row.id} className="flex flex-wrap justify-between gap-2 py-2 text-body-sm">
                <span className="min-w-0 text-neutral-700">
                  {formatShortDate(row.entry_date, locale, "UTC")} · {row.rubric && isRubric(row.rubric) ? t(`rubrics.${row.rubric}`) : ""} · {row.explanation}
                </span>
                <strong className="tabular-nums">{money(row.amount, row.currency)}</strong>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
