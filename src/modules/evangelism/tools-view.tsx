import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatNumber } from "@/lib/format";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { PrintButton } from "@/modules/finance/print-button";
import { removeTeamMember, requestFunds, saveBudget, saveTeamMember, setStep } from "./actions";
import { ExportCsv } from "./export-csv";
import { BUDGET_LINES, REPORT_COLUMNS, share, TEAM_ROLES, type BudgetData, type ReportData } from "./model";
import type { loadEvangelismTools } from "./queries";
import { csv, nextStep, stageOf, STEPS, type Followed, type StepDone } from "./timetable";

type Tools = Awaited<ReturnType<typeof loadEvangelismTools>>;
type T = (key: string, values?: Record<string, string | number>) => string;
export interface ToolProps {
  tools: Tools;
  year: number;
  today: string;
  locale: "fr" | "en";
  formLabels: ActionFormLabels;
  t: T;
}
const head = "py-2 pr-3 font-medium";
const cell = "py-2 pr-3 tabular-nums";
const usd = (value: number, locale: "fr" | "en") => `${formatNumber(value, locale)}\u00a0USD`;

// What needs doing, on the overview ----------------------------------------------------------------

export function Alerts({ tools, locale, t }: Pick<ToolProps, "tools" | "locale" | "t">) {
  const rows = [
    ...(tools.report?.late_reports ?? []).map((row) => ({ id: `l${row.id}`, href: `/app/evangelism/${row.id}`, tone: "warning" as const, tag: t("tools.alerts.report"), title: row.title, body: t("tools.alerts.reportBody", { date: formatDayAndMonth(row.ends_on, locale) }) })),
    ...(tools.budget?.without_request ?? []).map((row) => ({ id: `b${row.id}`, href: `/app/evangelism/${row.id}`, tone: "info" as const, tag: t("tools.alerts.budget"), title: row.title, body: t("tools.alerts.budgetBody", { date: formatDayAndMonth(row.starts_on, locale), amount: usd(Number(row.budget_usd), locale) }) })),
  ];
  if (rows.length === 0) return null;
  return (
    <Panel title={t("tools.alerts.title")}>
      <ul className="flex flex-col divide-y divide-neutral-200">
        {rows.map((row) => <li key={row.id}><Link href={row.href} className="flex flex-wrap items-center gap-3 py-2.5 hover:bg-neutral-50"><Badge tone={row.tone}>{row.tag}</Badge><span className="min-w-0"><b className="block text-body-sm text-neutral-900">{row.title}</b><span className="text-caption text-neutral-600">{row.body}</span></span></Link></li>)}
      </ul>
    </Panel>
  );
}

// The timetable ------------------------------------------------------------------------------------

type Person = Followed & { full_name: string | null; reference: string; phone: string | null; worker_person_id: string | null };
export function Timetable({ people, done, workers, canTick, today, locale, formLabels, href, t }: { people: Person[]; done: StepDone[]; workers: Map<string, string>; canTick: (person: Person) => boolean; today: string; locale: "fr" | "en"; formLabels: ActionFormLabels; href: (id: string) => string; t: T }) {
  const list = people.flatMap((person) => { const next = nextStep(person, done, today); return next ? [{ person, next }] : []; }).sort((a, b) => a.next.due.localeCompare(b.next.due));
  const day = (value: string) => formatDayAndMonth(value, locale);
  return (
    <Panel title={t("tools.steps.title", { count: list.length })} description={t("tools.steps.body")}>
      {list.length === 0 ? (
        <p className="text-body-sm text-neutral-600">{t("tools.steps.none")}</p>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {STEPS.map(({ step }) => {
              const here = list.filter((row) => row.next.step === step);
              const late = here.filter((row) => row.next.late).length;
              return <li key={step} className="rounded-xl bg-neutral-50 p-3"><span className="block text-caption text-neutral-600">{t("tools.steps.toDo")}</span><b className="block text-body-sm text-neutral-900">{t(`tools.steps.names.${step}`)}</b><span className="text-h3 font-bold tabular-nums">{here.length}</span>{late > 0 && <span className="block text-caption font-semibold text-danger-ink">{t("tools.steps.late", { count: late })}</span>}</li>;
            })}
          </ul>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {list.slice(0, 60).map(({ person, next }) => (
              <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <Link href={href(person.id)} className="block text-body-sm font-semibold text-neutral-900 hover:underline">{person.full_name ?? person.reference}</Link>
                  <span className="text-caption text-neutral-600">{[t(`tools.steps.names.${next.step}`), person.phone, person.worker_person_id ? workers.get(person.worker_person_id) : t("tools.steps.noWorker")].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone={next.late ? "danger" : "neutral"}>{t("tools.steps.before", { date: day(next.due) })}</Badge>
                  {canTick(person) && <ActionForm action={setStep.bind(null, person.id, next.step)} labels={formLabels} submitLabel={t("tools.steps.tick")} variant="secondary" connected quiet><input type="hidden" name="done_on" value={today} /></ActionForm>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
/** The five dates of one person, each of which may be corrected or cleared. */
export function PersonSteps({ person, done, canTick, today, locale, formLabels, t }: { person: Person; done: StepDone[]; canTick: boolean; today: string; locale: "fr" | "en"; formLabels: ActionFormLabels; t: T }) {
  if (!person.consent_follow_up || person.consent_withdrawn_at) return null;
  const next = nextStep(person, done, today);
  const stage = stageOf(person.id, done);
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-body font-bold text-neutral-900">{t("tools.steps.path")}</h3>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {STEPS.map(({ step }, index) => {
          const mark = done.find((row) => row.response_id === person.id && row.step === step);
          return (
            <li key={step} className={cn("flex flex-col gap-2 rounded-xl border p-3", mark ? "border-success bg-success-soft" : next?.step === step ? "border-brand" : "border-neutral-200")}>
              <b className="text-body-sm text-neutral-900">{index + 1}. {t(`tools.steps.names.${step}`)}</b>
              <span className={cn("text-caption", next?.step === step && next.late ? "font-semibold text-danger-ink" : "text-neutral-700")}>{mark ? t("tools.steps.doneOn", { date: formatDayAndMonth(mark.done_on, locale) }) : next?.step === step ? t("tools.steps.before", { date: formatDayAndMonth(next.due, locale) }) : index < stage ? t("tools.steps.skipped") : "—"}</span>
              {canTick && (
                <details>
                  <summary className="cursor-pointer text-caption font-medium text-link">{mark ? t("tools.steps.correct") : t("tools.steps.enter")}</summary>
                  <ActionForm action={setStep.bind(null, person.id, step)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected quiet>
                    <Input id={`sp_${step}`} name="done_on" type="date" label={t("field.date")} helper={mark ? t("tools.steps.clear") : undefined} defaultValue={mark?.done_on ?? today} min={person.responded_on} max={today} />
                  </ActionForm>
                </details>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// The team -----------------------------------------------------------------------------------------

export function TeamView({ tools, year, formLabels, t, canManage, branches, personQuery }: ToolProps & { canManage: boolean; branches: { id: string; name: string }[]; personQuery: string }) {
  const known = new Set(tools.team.map((row) => row.person_id));
  const fields = (prefix: string, row: Tools["team"][number] | null, person?: { id: string; name: string }) => (
    <>
      <input type="hidden" name="person_id" value={row?.person_id ?? person?.id ?? ""} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {person || row?.person_id ? <input type="hidden" name="name" value={row?.name ?? person?.name ?? ""} /> : <Input id={`${prefix}_name`} name="name" label={t("tools.team.name")} minLength={2} maxLength={160} defaultValue={row?.name ?? ""} required />}
        <Select id={`${prefix}_role`} name="role" label={t("tools.team.role")} defaultValue={row?.role ?? "evangelist"}>{TEAM_ROLES.map((role) => <option key={role} value={role}>{t(`tools.team.roles.${role}`)}</option>)}</Select>
        <Input id={`${prefix}_phone`} name="phone" type="tel" label={t("field.phone")} maxLength={40} defaultValue={row?.phone ?? ""} />
        {branches.length > 1 ? <Select id={`${prefix}_branch`} name="branch_id" label={t("fields.branch")} defaultValue={row?.branch_id ?? branches[0]?.id}>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</Select> : <input type="hidden" name="branch_id" value={row?.branch_id ?? branches[0]?.id ?? ""} />}
      </div>
      <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="active" defaultChecked={row?.active ?? true} className="size-5" /> {t("tools.team.active")}</label>
    </>
  );
  return (
    <>
      <Panel title={t("tools.team.title", { count: tools.team.filter((row) => row.active).length })} description={t("tools.team.body")}>
        {tools.team.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("tools.team.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {tools.team.map((row) => {
              const count = tools.numbers.get(row.id);
              return (
                <li key={row.id} className="flex flex-col gap-2 py-3">
                  <p className="flex flex-wrap items-center justify-between gap-3">
                    <span className="min-w-0"><b className="block text-body text-neutral-900">{row.name}{!row.active && <span className="ml-2"><Badge>{t("tools.team.inactive")}</Badge></span>}</b><span className="text-body-sm text-neutral-600">{[t(`tools.team.roles.${row.role}`), row.phone].filter(Boolean).join(" · ")}</span></span>
                    <span className="text-body-sm text-neutral-700">{row.person_id ? `${t("tools.team.outings", { count: Number(count?.outings ?? 0), year })} · ${t("tools.team.followed", { count: Number(count?.followed ?? 0) })}` : t("tools.team.notMember")}</span>
                  </p>
                  {canManage && branches.some((branch) => branch.id === row.branch_id) && (
                    <details>
                      <summary className="cursor-pointer text-caption font-medium text-link">{t("campaign.edit")}</summary>
                      <ActionForm action={saveTeamMember.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>{fields(`tm_${row.id}`, row)}</ActionForm>
                      <ActionForm action={removeTeamMember.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" confirm={t("tools.team.removeConfirm", { name: row.name })} connected quiet />
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      {canManage && branches.length > 0 && (
        <Panel title={t("tools.team.add")} description={t("tools.team.addBody")}>
          <form method="get" className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="tab" value="team" />
            <div className="min-w-56 flex-1"><Input id="tq" name="q" label={t("campaign.findPerson")} defaultValue={personQuery} minLength={2} maxLength={60} /></div>
            <button type="submit" className={buttonClasses("secondary")}>{t("campaign.find")}</button>
          </form>
          {tools.found.filter((person) => !known.has(person.id)).map((person) => (
            <details key={person.id} className="rounded-xl border border-neutral-200 p-3">
              <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("tools.team.addPerson", { name: person.name })}</summary>
              <div className="mt-3"><ActionForm action={saveTeamMember.bind(null, null)} labels={formLabels} submitLabel={t("tools.team.submit")} connected>{fields(`tf_${person.id}`, null, person)}</ActionForm></div>
            </details>
          ))}
          <details>
            <summary className="cursor-pointer text-body-sm font-medium text-link">{t("tools.team.byHand")}</summary>
            <div className="mt-3"><ActionForm action={saveTeamMember.bind(null, null)} labels={formLabels} submitLabel={t("tools.team.submit")} connected resetOnSuccess>{fields("tn", null)}</ActionForm></div>
          </details>
        </Panel>
      )}
    </>
  );
}

// The budget ---------------------------------------------------------------------------------------

export const LineSelect = ({ id, t }: { id: string; t: T }) => <Select id={id} name="line" label={t("tools.budget.line")} defaultValue="transport">{BUDGET_LINES.map((line) => <option key={line} value={line}>{t(`tools.budget.lines.${line}`)}</option>)}</Select>;
export function BudgetView({ tools, year, today, locale, formLabels, t, canSet, branches }: ToolProps & { canSet: boolean; branches: { id: string; name: string }[] }) {
  const data: BudgetData = tools.budget ?? { lines: [], requests: [], without_request: [] };
  const total = data.lines.reduce((sum, row) => ({ planned: sum.planned + Number(row.planned), requested: sum.requested + Number(row.requested), paid: sum.paid + Number(row.paid) }), { planned: 0, requested: 0, paid: 0 });
  const tone: Record<string, "success" | "danger" | "info"> = { paid: "success", rejected: "danger" };
  return (
    <>
      <Panel title={t("tools.budget.title", { year })} description={t("tools.budget.body")}>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-body-sm">
            <thead><tr className="border-b border-neutral-300 text-neutral-600"><th className={head}>{t("tools.budget.line")}</th>{["planned", "requested", "paid", "left"].map((key) => <th key={key} className={`${head} text-right`}>{t(`tools.budget.columns.${key}`)}</th>)}<th className={`${head} w-40`}>{t("tools.budget.columns.used")}</th></tr></thead>
            <tbody>
              {data.lines.map((row) => {
                const left = Number(row.planned) - Number(row.requested);
                const used = Number(row.planned) > 0 ? Math.min(100, (Number(row.requested) / Number(row.planned)) * 100) : 0;
                return (
                  <tr key={row.line} className="border-b border-neutral-200">
                    <th scope="row" className={`${cell} font-medium text-neutral-900`}>{t(`tools.budget.lines.${row.line}`)}</th>
                    <td className={`${cell} text-right`}>{Number(row.planned) ? usd(Number(row.planned), locale) : "—"}</td>
                    <td className={`${cell} text-right`}>{Number(row.requested) ? usd(Number(row.requested), locale) : ""}</td>
                    <td className={`${cell} text-right`}>{Number(row.paid) ? usd(Number(row.paid), locale) : ""}</td>
                    <td className={cn(cell, "text-right font-semibold", left < 0 && "text-danger-ink")}>{Number(row.planned) || Number(row.requested) ? usd(left, locale) : ""}</td>
                    <td className={cell}>{Number(row.planned) > 0 && <span role="img" aria-label={`${Math.round((Number(row.requested) / Number(row.planned)) * 100)} %`} className="block h-2.5 overflow-hidden rounded-full bg-neutral-100"><span className={cn("block h-full rounded-full", left < 0 ? "bg-danger" : "bg-success")} style={{ width: `${used}%` }} /></span>}</td>
                  </tr>
                );
              })}
              <tr className="font-bold"><th scope="row" className={cell}>{t("tools.total")}</th><td className={`${cell} text-right`}>{usd(total.planned, locale)}</td><td className={`${cell} text-right`}>{usd(total.requested, locale)}</td><td className={`${cell} text-right`}>{usd(total.paid, locale)}</td><td className={`${cell} text-right`}>{usd(total.planned - total.requested, locale)}</td><td /></tr>
            </tbody>
          </table>
        </div>
        <p className="text-caption text-neutral-600">{t("tools.budget.francs")}</p>
        {canSet && (
          <details>
            <summary className="cursor-pointer text-body-sm font-medium text-link">{t("tools.budget.edit")}</summary>
            <div className="mt-3"><ActionForm action={saveBudget.bind(null, year)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{BUDGET_LINES.map((line) => <Input key={line} id={`bl_${line}`} name={line} inputMode="decimal" label={`${t(`tools.budget.lines.${line}`)} (USD)`} defaultValue={String(Number(data.lines.find((row) => row.line === line)?.planned ?? 0))} />)}</div>
            </ActionForm></div>
          </details>
        )}
      </Panel>
      {branches.length > 0 && (
        <Panel title={t("tools.budget.ask")} description={t("tools.budget.askBody")}>
          <ActionForm action={requestFunds} labels={formLabels} submitLabel={t("campaign.sendRequest")} confirm={t("campaign.sendRequestConfirm")} connected resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <LineSelect id="rf_line" t={t} />
              <Input id="rf_subject" name="subject" label={t("campaign.subject")} minLength={5} maxLength={120} required />
              <Input id="rf_amount" name="amount" inputMode="decimal" label={t("campaign.amount")} required />
              <Select id="rf_cur" name="currency" label={t("campaign.currency")} defaultValue="USD"><option value="USD">USD</option><option value="CDF">CDF</option></Select>
              <Input id="rf_benef" name="beneficiary" label={t("campaign.payee")} maxLength={160} />
              <Input id="rf_due" name="due_on" type="date" label={t("campaign.dueOn")} min={today} />
              {branches.length > 1 ? <Select id="rf_branch" name="branch_id" label={t("fields.branch")} defaultValue={branches[0].id}>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</Select> : <input type="hidden" name="branch_id" value={branches[0].id} />}
            </div>
            <Textarea id="rf_just" name="justification" label={t("campaign.justification")} minLength={15} maxLength={600} rows={2} required />
          </ActionForm>
        </Panel>
      )}
      <Panel title={t("tools.budget.sent", { count: data.requests.length })}>
        {data.requests.length === 0 ? <p className="text-body-sm text-neutral-600">{t("campaign.noRequests")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.requests.map((row, index) => (
              <li key={row.reference ?? index} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="min-w-0"><b className="block text-neutral-900">{row.subject}</b><span className="text-caption text-neutral-600">{[row.reference, t(`tools.budget.lines.${row.line}`), formatDayAndMonth(row.on, locale)].filter(Boolean).join(" · ")}</span></span>
                <span className="flex items-center gap-2 tabular-nums">{formatNumber(Number(row.amount), locale)}&nbsp;{row.currency} <Badge tone={tone[row.status] ?? "info"}>{t(`requestStatus.${row.status}`)}</Badge></span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

// The monthly report -------------------------------------------------------------------------------

export function ReportsView({ tools, year, locale, t, titles, categories, contacts }: ToolProps & { titles: Map<string, string>; categories: Map<string, string>; contacts: string | null }) {
  const data: ReportData = tools.report ?? { months: [], by_category: [], late_reports: [] };
  const total = Object.fromEntries(REPORT_COLUMNS.map((key) => [key, data.months.reduce((sum, row) => sum + Number(row[key]), 0)])) as Record<(typeof REPORT_COLUMNS)[number], number>;
  const month = (value: number) => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(year, value - 1, 1)));
  const show = (key: (typeof REPORT_COLUMNS)[number], value: number) => (key === "spent_usd" ? usd(value, locale) : formatNumber(value, locale));
  const kind = (id: string) => t(`categories.${categories.get(id) ?? "other"}`);
  const sheet = csv([
    [t("field.date"), t("tools.reports.outing"), t("fields.category"), t("field.reached"), t("field.decisions"), t("field.reconciliations"), t("field.tracts"), t("field.bibles"), t("field.prayers"), t("field.cost"), t("campaign.currency"), t("field.testimony"), t("campaign.by")],
    ...tools.activities.map((row) => [row.activity_on, titles.get(row.campaign_id) ?? "", kind(row.campaign_id), row.people_reached, row.decisions, row.reconciliations, row.tracts, row.bibles, row.prayers, row.cost === null ? "" : Number(row.cost), row.cost === null ? "" : row.cost_currency, row.testimony, row.reported_by_name]),
  ]);
  const testimonies = tools.activities.filter((row) => row.testimony);
  return (
    <>
      <div className="flex flex-wrap justify-end gap-2 print:hidden">
        <ExportCsv label={t("tools.reports.exportOutings")} name={`evangelisation-sorties-${year}.csv`} content={sheet} />
        {contacts && <ExportCsv label={t("tools.reports.exportContacts")} name={`evangelisation-contacts-${year}.csv`} content={contacts} />}
        <PrintButton label={t("tools.reports.print")} />
      </div>
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4 [&>*]:min-w-0">
        <Kpi label={t("tools.reports.columns.outings")} value={formatNumber(total.outings, locale)} />
        <Kpi label={t("tools.reports.columns.reached")} value={formatNumber(total.reached, locale)} note={t("tools.reports.literature", { count: total.literature })} />
        <Kpi label={t("tools.reports.followRate")} value={share(total.contacts, total.decisions) === null ? "—" : `${share(total.contacts, total.decisions)}\u00a0%`} note={t("tools.reports.followRateBody")} />
        <Kpi label={t("tools.reports.joinRate")} value={share(total.joined, total.contacts) === null ? "—" : `${share(total.joined, total.contacts)}\u00a0%`} note={t("tools.reports.joinRateBody")} />
      </dl>
      <Panel title={t("tools.reports.title", { year })}>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[60rem] text-left text-body-sm">
            <thead><tr className="border-b border-neutral-300 text-neutral-600"><th className={head}>{t("tools.reports.month")}</th>{REPORT_COLUMNS.map((key) => <th key={key} className={`${head} text-right`}>{t(`tools.reports.columns.${key}`)}</th>)}</tr></thead>
            <tbody>
              {data.months.map((row) => <tr key={row.month} className="border-b border-neutral-200"><th scope="row" className={`${cell} font-medium text-neutral-900 first-letter:uppercase`}>{month(row.month)}</th>{REPORT_COLUMNS.map((key) => <td key={key} className={`${cell} text-right`}>{Number(row[key]) ? show(key, Number(row[key])) : ""}</td>)}</tr>)}
              <tr className="font-bold"><th scope="row" className={cell}>{t("tools.total")}</th>{REPORT_COLUMNS.map((key) => <td key={key} className={`${cell} text-right`}>{show(key, total[key])}</td>)}</tr>
            </tbody>
          </table>
        </div>
      </Panel>
      {data.by_category.length > 0 && (
        <Panel title={t("tools.reports.byKind")}>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-body-sm">
              <thead><tr className="border-b border-neutral-300 text-neutral-600"><th className={head}>{t("fields.category")}</th>{["outings", "reached", "decisions"].map((key) => <th key={key} className={`${head} text-right`}>{t(`tools.reports.columns.${key}`)}</th>)}<th className={`${head} text-right`}>{t("tools.reports.perOuting")}</th></tr></thead>
              <tbody>{data.by_category.map((row) => <tr key={row.category} className="border-b border-neutral-200"><th scope="row" className={`${cell} font-medium text-neutral-900`}>{t(`categories.${row.category}`)}</th><td className={`${cell} text-right`}>{formatNumber(row.outings, locale)}</td><td className={`${cell} text-right`}>{formatNumber(row.reached, locale)}</td><td className={`${cell} text-right`}>{formatNumber(row.decisions, locale)}</td><td className={`${cell} text-right`}>{(row.decisions / row.outings).toLocaleString(locale, { maximumFractionDigits: 1 })}</td></tr>)}</tbody>
            </table>
          </div>
        </Panel>
      )}
      {testimonies.length > 0 && (
        <Panel title={t("field.testimony")}>
          <ul className="flex flex-col gap-4">{testimonies.map((row, index) => <li key={index} className="border-l-4 border-brand pl-4"><p className="whitespace-pre-line text-body text-neutral-900">{row.testimony}</p><p className="text-caption text-neutral-600">{[titles.get(row.campaign_id), formatDayAndMonth(row.activity_on, locale), row.reported_by_name].filter(Boolean).join(" · ")}</p></li>)}</ul>
        </Panel>
      )}
    </>
  );
}
