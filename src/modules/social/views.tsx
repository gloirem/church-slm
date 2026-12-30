import type { ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { HBars, Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { PrintButton } from "@/modules/finance/print-button";
import { fdate } from "@/modules/interviews/model";
import { addRegisterEntry, auditRegisters, recordDisbursement, reviewRegisterEntry, saveOncall, saveSocialReport, signStatement } from "./actions";
import { EXIT_REASONS, HEADINGS, MODES, REGISTERS, type socialAbilities, type SocialDashboard } from "./model";
import type { loadSocialExtra } from "./queries";
import { addDays, budgetByHeading, lastDay, MANUAL, monday, monthlyDates, occurrences, REPORT_TEXTS, shiftMonth, type Recurring, type SocialEvent } from "./schedule";
import { PaidToFields } from "./payment";
import { DeleteRecord } from "@/modules/recycle/delete-record";

/** Screens carried over from the church's "Social SLM" tool. Their wording is the tool's own. */

export interface ViewProps {
  extra: Awaited<ReturnType<typeof loadSocialExtra>>;
  board: SocialDashboard;
  can: ReturnType<typeof socialAbilities>;
  people: { id: string; full_name: string; number: string; archived_at: string | null }[];
  year: number;
  month: string;
  today: string;
  /** Pastors and the team see names here; the page already keeps everyone else out. */
  formLabels: ActionFormLabels;
  t: (key: string, values?: Record<string, string | number>) => string;
  link: (tab: string, params?: Record<string, string>) => string;
}

export const cash = (value: number, currency: string) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: currency === "CDF" ? 0 : 2 }).format(value)}\u00a0${currency === "USD" ? "$" : "FC"}`;
const monthName = (month: string) => new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T12:00:00Z`));
const longDay = (day: string) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
const head = "py-2 pr-3 font-medium";
const line = "py-2 pr-3 tabular-nums";

function MonthNav({ tab, month, link, extra = {} }: { tab: string; month: string; link: ViewProps["link"]; extra?: Record<string, string> }) {
  return (
    <nav aria-label="Mois" className="flex items-center gap-2 print:hidden">
      <Link href={link(tab, { ...extra, month: shiftMonth(month, -1) })} aria-label="Mois précédent" className={buttonClasses("secondary", "px-4")}>‹</Link>
      <b className="min-w-40 flex-1 text-center text-body first-letter:uppercase sm:flex-none">{monthName(month)}</b>
      <Link href={link(tab, { ...extra, month: shiftMonth(month, 1) })} aria-label="Mois suivant" className={buttonClasses("secondary", "px-4")}>›</Link>
    </nav>
  );
}

// Budget -----------------------------------------------------------------------------------

export function BudgetTable({ extra, board, t, rate }: Pick<ViewProps, "extra" | "board" | "t"> & { rate: number }) {
  const rows = budgetByHeading(extra.recurring, (board.budget?.envelopes ?? {}) as Record<string, number>, rate);
  const total = HEADINGS.reduce((sum, key) => ({ scheduled: sum.scheduled + rows[key].scheduled, onNeed: sum.onNeed + rows[key].onNeed, spent: sum.spent + (board.spent[key]?.usd ?? 0) }), { scheduled: 0, onNeed: 0, spent: 0 });
  const numbers = (scheduled: number, onNeed: number, spent: number) => (
    <>
      <td className={`${line} text-right`}>{cash(scheduled, "USD")}</td>
      <td className={`${line} text-right`}>{cash(onNeed, "USD")}</td>
      <td className={`${line} text-right font-semibold`}>{cash(scheduled + onNeed, "USD")}</td>
      <td className={`${line} text-right`}>{cash(spent, "USD")}</td>
      <td className={cn(line, "text-right font-semibold", scheduled + onNeed - spent < -0.005 && "text-danger-ink")}>{cash(scheduled + onNeed - spent, "USD")}</td>
    </>
  );
  const left = Number(board.budget?.total_usd ?? 0) - total.scheduled - total.onNeed;
  return (
    <>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[42rem] text-left text-body-sm">
          <thead><tr className="border-b border-neutral-300 text-neutral-600"><th className={head}>Poste</th>{["Programmé", "En cas de besoin", "Budget", "Dépensé", "Reste"].map((name) => <th key={name} className={`${head} text-right`}>{name}</th>)}</tr></thead>
          <tbody>
            {HEADINGS.map((key) => <tr key={key} className="border-b border-neutral-200"><th scope="row" className={`${line} font-medium text-neutral-900`}>{t(`headings.${key}`)}</th>{numbers(rows[key].scheduled, rows[key].onNeed, board.spent[key]?.usd ?? 0)}</tr>)}
            <tr className="font-bold"><th scope="row" className={line}>Total</th>{numbers(total.scheduled, total.onNeed, total.spent)}</tr>
          </tbody>
        </table>
      </div>
      <p className="text-caption text-neutral-600">
        Montants en dollars (1 $ = {rate.toLocaleString("fr-FR")} FC). Le « programmé » se paie à date fixe ; le reste seulement sur décision, quand un besoin se présente.
        {Math.abs(left) > 0.5 ? ` Reste à répartir : ${cash(left, "USD")}.` : ""}
      </p>
    </>
  );
}

/** Each due date of the year's recurring needs, month by month, with its payment. */
export function ScheduleView({ extra, board, can, people, year, month, today, formLabels, t, link }: ViewProps) {
  const shown = month.startsWith(String(year)) ? month : `${year}-01`;
  const list = occurrences(year, extra.recurring).filter((row) => row.on.startsWith(shown));
  const nameOf = new Map(people.map((row) => [row.id, row.full_name]));
  const paid = (need: Recurring, on: string) => extra.dueAids.find((aid) => aid.recurring_id === need.id && aid.due_on === on && !["refused", "cancelled"].includes(aid.status));
  return (
    <Panel title="Échéancier des besoins programmés" description="Le trésorier paie à la date prévue ; un responsable contresigne ensuite.">
      <div className="flex flex-wrap gap-1.5">
        {Array.from({ length: 12 }, (_, index) => {
          const key = `${year}-${String(index + 1).padStart(2, "0")}`;
          const rows = occurrences(year, extra.recurring).filter((row) => row.on.startsWith(key));
          const late = rows.some((row) => row.on < today && !paid(row.need, row.on));
          return (
            <Link key={key} href={link("budget", { month: key })} aria-current={key === shown ? "true" : undefined} className={buttonClasses(key === shown ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
              {new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(new Date(`${key}-01T12:00:00Z`))} · {rows.length}{late ? " !" : ""}
            </Link>
          );
        })}
      </div>
      {list.length === 0 ? (
        <p className="text-body text-neutral-600">Aucun paiement programmé en {monthName(shown)}.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-neutral-200">
          {list.map(({ need, on }) => {
            const aid = paid(need, on);
            const names = need.beneficiary_ids.map((id) => nameOf.get(id)).filter(Boolean);
            return (
              <li key={`${need.id}${on}`} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0">
                    <span className="block font-semibold text-neutral-900">{need.label}</span>
                    <span className="text-body-sm text-neutral-600 first-letter:uppercase">{longDay(on)} · {t(`headings.${need.heading}`)}{need.heading === "operations" ? "" : ` · Bénéficiaires : ${names.join(", ") || "à désigner"}`}</span>
                  </p>
                  <span className="flex items-center gap-2">
                    <b className="tabular-nums">{cash(Number(need.amount), need.currency)}</b>
                    <Badge tone={aid ? (aid.status === "countersigned" ? "success" : "warning") : on < today ? "danger" : "neutral"}>{aid ? (aid.status === "countersigned" ? "Payé" : "Payé, à contresigner") : on < today ? "En retard" : "Programmé"}</Badge>
                  </span>
                </div>
                {!aid && can.treasurer && on <= addDays(today, 2) && (
                  board.settings.fund_account_id ? (
                    <details>
                      <summary className="cursor-pointer text-body-sm font-semibold text-link">Payer cette échéance</summary>
                      <ActionForm action={recordDisbursement} labels={formLabels} submitLabel="Enregistrer le paiement" connected>
                        <input type="hidden" name="recurring_id" value={need.id} />
                        <input type="hidden" name="due_on" value={on} />
                        <input type="hidden" name="heading" value={need.heading} />
                        <input type="hidden" name="amount" value={String(need.amount)} />
                        <input type="hidden" name="currency" value={need.currency} />
                        <div className="grid gap-3 md:grid-cols-4">
                          <Select id={`sc_b_${need.id}${on}`} name="beneficiary_id" label="Bénéficiaire" defaultValue={need.beneficiary_ids[0] ?? ""} required>
                            <option value="">—</option>
                            {people.filter((row) => !row.archived_at).map((row) => <option key={row.id} value={row.id}>{row.full_name}</option>)}
                          </Select>
                          <Input id={`sc_d_${need.id}${on}`} name="paid_on" type="date" label="Payé le" defaultValue={today} max={today} required />
                          <Select id={`sc_m_${need.id}${on}`} name="mode" label="Mode" defaultValue="cash">{MODES.filter((mode) => mode !== "in_kind").map((mode) => <option key={mode} value={mode}>{t(`modes.${mode}`)}</option>)}</Select>
                          <Input id={`sc_r_${need.id}${on}`} name="receipt" label="Pièce ou reçu" maxLength={120} />
                          <PaidToFields id={`sc_${need.id}${on}`} t={t} />
                        </div>
                        <Input id={`sc_o_${need.id}${on}`} name="description" label="Objet" defaultValue={`${need.label}, ${monthName(on.slice(0, 7))}`} minLength={10} maxLength={600} required />
                      </ActionForm>
                    </details>
                  ) : null
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

// Registers ----------------------------------------------------------------------------------

const Criteria = ({ register, chosen = [] }: { register: string; chosen?: number[] }) => (
  <fieldset className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-3.5">
    <legend className="px-1 text-body-sm font-semibold text-neutral-900">Critères remplis (un au moins)</legend>
    {((MANUAL.criteria as Record<string, string[]>)[register] ?? []).map((text, index) => (
      <label key={text} className="flex items-start gap-2.5 text-body-sm"><input type="checkbox" name="criterion" value={index} defaultChecked={chosen.includes(index)} className="mt-0.5 size-4 shrink-0" /> {text}</label>
    ))}
  </fieldset>
);
const Period = ({ id, register }: { id: string; register: string }) => (
  <Select id={id} name="months" label="Période d’accompagnement" defaultValue={String((MANUAL.months as Record<string, number>)[register] ?? 3)}>
    {[1, 3, 6, 12, 24].map((count) => <option key={count} value={count}>{count} mois</option>)}
  </Select>
);

export function RegistersView({ extra, can, people, month, today, formLabels, t, link, register }: ViewProps & { register: string }) {
  const nameOf = new Map(people.map((row) => [row.id, row.full_name]));
  const active = extra.registers.filter((row) => !row.ended_on);
  const audit = extra.audits.find((row) => row.month.startsWith(month));
  const end = lastDay(month);
  const due = active.filter((row) => row.review_on && row.review_on <= end);
  const selected = (REGISTERS as readonly string[]).includes(register) ? register : "";
  const entry = (row: (typeof extra.registers)[number]) => {
    const criteria = (MANUAL.criteria as Record<string, string[]>)[row.register] ?? [];
    const history = extra.reviews.filter((review) => review.entry_id === row.id);
    return (
      <li key={row.id} className="flex flex-col gap-1.5 py-3">
        <p className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-neutral-900">{nameOf.get(row.beneficiary_id) ?? "—"}{selected ? "" : ` · ${t(`registers.names.${row.register}`)}`}</span>
          <Badge tone={row.ended_on ? "neutral" : !row.review_on ? "warning" : row.review_on <= today ? "danger" : row.review_on <= end ? "warning" : "success"}>
            {row.ended_on ? `Retiré : ${t(`exitReasons.${row.exit_reason ?? "other"}`)}` : !row.review_on ? "Sans date de réévaluation" : row.review_on <= today ? "À réévaluer maintenant" : row.review_on <= end ? "À réévaluer ce mois" : "Actif"}
          </Badge>
        </p>
        <p className="text-body-sm text-neutral-600">
          Depuis le {fdate(row.started_on)}{row.ended_on ? `, jusqu’au ${fdate(row.ended_on)}` : row.review_on ? `, réévaluation le ${fdate(row.review_on)}` : ""} · critères remplis : {row.criteria.length} sur {criteria.length}
        </p>
        {row.notes && <p className="text-body-sm text-neutral-800">{row.notes}</p>}
        {history.length > 0 && <p className="text-caption text-neutral-600">Dernière réévaluation le {fdate(history[0].created_at.slice(0, 10))} par {history[0].reviewed_by_name ?? "—"}{history[0].note ? ` : ${history[0].note}` : ""}</p>}
        {!row.ended_on && can.desk && (
          <details>
            <summary className="cursor-pointer text-body-sm font-semibold text-link">Réévaluer</summary>
            <ActionForm action={reviewRegisterEntry.bind(null, row.id)} labels={formLabels} submitLabel="Enregistrer la réévaluation" variant="secondary" connected>
              <Criteria register={row.register} chosen={row.criteria} />
              <div className="grid gap-3 md:grid-cols-3">
                <Select id={`rv_o_${row.id}`} name="outcome" label="Conclusion" defaultValue="keep"><option value="keep">Remplit les critères : prolonger</option><option value="leave">Ne les remplit plus : retirer</option></Select>
                <Period id={`rv_p_${row.id}`} register={row.register} />
                <Select id={`rv_r_${row.id}`} name="exit_reason" label="Motif (si retiré)" defaultValue="improved">{EXIT_REASONS.map((reason) => <option key={reason} value={reason}>{t(`exitReasons.${reason}`)}</option>)}</Select>
              </div>
              <Textarea id={`rv_n_${row.id}`} name="note" label="Observation" rows={2} maxLength={1000} />
            </ActionForm>
          </details>
        )}
        <DeleteRecord kind="register_entry" id={row.id} allowed={can.lead} />
      </li>
    );
  };
  const rows = selected ? extra.registers.filter((row) => row.register === selected) : [];
  return (
    <>
      <Panel title="Audit mensuel du registre" description="Chaque mois, l’équipe vérifie que chaque personne remplit encore les critères de sa catégorie.">
        <MonthNav tab="registers" month={month} link={link} extra={selected ? { reg: selected } : {}} />
        <p className="text-body text-neutral-900">
          {active.length} inscription{active.length > 1 ? "s" : ""} active{active.length > 1 ? "s" : ""}, <b>{due.length}</b> à réévaluer d’ici la fin de {monthName(month)}.
          {audit ? ` Audit fait le ${fdate(audit.created_at.slice(0, 10))} par ${audit.done_by_name ?? "—"}.` : ""}
        </p>
        {due.length > 0 && <ul className="flex flex-col divide-y divide-neutral-200">{due.map(entry)}</ul>}
        {!audit && can.desk && month <= today.slice(0, 7) && due.length === 0 && (
          <ActionForm action={auditRegisters.bind(null, month)} labels={formLabels} submitLabel={`Signer l’audit de ${monthName(month)}`} variant="secondary" connected quiet />
        )}
      </Panel>
      <Panel title="Catégories d’assistance" description="Chaque catégorie a ses critères. Touchez-en une pour voir ses inscrits et y inscrire une personne.">
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {REGISTERS.map((key) => {
            const count = active.filter((row) => row.register === key).length;
            const toReview = due.filter((row) => row.register === key).length;
            return (
              <li key={key}>
                <Link href={link("registers", { reg: selected === key ? "" : key, month })} aria-current={selected === key ? "true" : undefined} className={cn("chosen flex h-full items-center justify-between gap-3 rounded-xl border p-4 hover:bg-neutral-50", selected === key ? "border-brand border-[1.5px]" : "border-neutral-200")}>
                  <span><b className="block text-body text-neutral-900">{t(`registers.names.${key}`)}</b>{toReview > 0 && <span className="text-caption text-danger-ink">{toReview} à réévaluer</span>}</span>
                  <span className="text-h3 font-bold text-neutral-900 tabular-nums">{count}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Panel>
      {selected && (
        <Panel title={t(`registers.names.${selected}`)} description={`Accompagnement proposé : ${(MANUAL.months as Record<string, number>)[selected]} mois, puis réévaluation.`}>
          {can.desk && (
            <details open={rows.length === 0}>
              <summary className="cursor-pointer text-body font-semibold text-link">Inscrire une personne</summary>
              <ActionForm action={addRegisterEntry} labels={formLabels} submitLabel="Inscrire" connected resetOnSuccess>
                <input type="hidden" name="register" value={selected} />
                <Criteria register={selected} />
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  <Select id="rg_ben" name="beneficiary_id" label="Personne déjà enregistrée" defaultValue=""><option value="">— Nouvelle personne —</option>{people.filter((row) => !row.archived_at).map((row) => <option key={row.id} value={row.id}>{row.full_name} ({row.number})</option>)}</Select>
                  <Input id="rg_new" name="new_name" label="Ou nom de la nouvelle personne" maxLength={160} />
                  <Input id="rg_start" name="started_on" type="date" label="Début" defaultValue={today} required />
                  <Period id="rg_period" register={selected} />
                </div>
                <Textarea id="rg_notes" name="notes" label="Situation et motif de l’inscription" rows={2} minLength={5} maxLength={1000} required />
              </ActionForm>
            </details>
          )}
          {!can.desk && <ul className="list-disc pl-5 text-body-sm">{((MANUAL.criteria as Record<string, string[]>)[selected] ?? []).map((text) => <li key={text}>{text}</li>)}</ul>}
          {rows.length === 0 ? <p className="text-body text-neutral-600">Personne n’est encore inscrit dans cette catégorie.</p> : <ul className="flex flex-col divide-y divide-neutral-200">{[...rows].sort((a, b) => Number(Boolean(a.ended_on)) - Number(Boolean(b.ended_on)) || (a.review_on ?? "").localeCompare(b.review_on ?? "")).map(entry)}</ul>}
        </Panel>
      )}
    </>
  );
}

// Monthly statement ----------------------------------------------------------------------------

export function StatementView({ extra, board, can, month, today, formLabels, t, link }: ViewProps) {
  const data = extra.statement as Record<"USD" | "CDF", { opening: number; closing: number; in: Record<string, number>; out: Record<string, number> }> | null;
  const signed = extra.signature;
  if (!data) return <Panel title="État mensuel du fonds social"><p className="text-body text-neutral-700">L’état se calcule depuis la caisse du fonds social. Choisissez cette caisse dans l’onglet Paramètres.</p></Panel>;
  const column = (currency: "USD" | "CDF") => {
    const side = data[currency];
    const counted = currency === "USD" ? signed?.counted_usd : signed?.counted_cdf;
    const row = (label: string, value: number, strong = false) => <tr key={label} className={cn("border-b border-neutral-200", strong && "font-bold")}><th scope="row" className={cn(line, strong ? "font-bold" : "font-medium")}>{label}</th><td className={`${line} text-right`}>{cash(value, currency)}</td></tr>;
    return (
      <table className="w-full text-left text-body-sm">
        <caption className="pb-1 text-left text-body font-bold text-neutral-900">{currency === "USD" ? "Dollars" : "Francs"}</caption>
        <tbody>
          {row("Solde d’ouverture", Number(side.opening))}
          {Object.entries(side.in).map(([label, value]) => row(`+ ${label}`, Number(value)))}
          {Object.entries(side.out).map(([key, value]) => row(`− ${key === "journal" ? "Autres sorties du journal" : t(`headings.${key}`)}`, Number(value)))}
          {row("Solde de clôture", Number(side.closing), true)}
          {counted !== null && counted !== undefined && row("Compté en caisse et banque", Number(counted))}
          {counted !== null && counted !== undefined && row("Écart", Number(counted) - Number(side.closing), true)}
        </tbody>
      </table>
    );
  };
  return (
    <Panel title="État mensuel du fonds social" description={`Formulaire 12. Caisse : ${board.fund_account ?? "—"}`}>
      <div className="flex flex-wrap items-center justify-between gap-3"><MonthNav tab="statement" month={month} link={link} /><PrintButton label="Imprimer" /></div>
      <div className="grid gap-8 md:grid-cols-2">{column("USD")}{column("CDF")}</div>
      <dl className="grid gap-3 text-body-sm sm:grid-cols-2">
        <div><dt className="text-neutral-600">Signé par le trésorier social</dt><dd className="font-semibold">{signed?.treasurer_at ? `${signed.treasurer_name}, le ${fdate(signed.treasurer_at.slice(0, 10))}` : "Pas encore"}</dd></div>
        <div><dt className="text-neutral-600">Signé par le responsable</dt><dd className="font-semibold">{signed?.lead_at ? `${signed.lead_name}, le ${fdate(signed.lead_at.slice(0, 10))}` : "Pas encore"}</dd></div>
      </dl>
      {month <= today.slice(0, 7) && !signed?.lead_at && (
        <div className="flex flex-col gap-4 print:hidden">
          {can.treasurer && (
            <ActionForm action={signStatement.bind(null, month, "treasurer")} labels={formLabels} submitLabel="Enregistrer le comptage et signer" connected>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input id="st_usd" name="counted_usd" inputMode="decimal" label="Compté en dollars" defaultValue={signed?.counted_usd != null ? String(signed.counted_usd) : ""} required />
                <Input id="st_cdf" name="counted_cdf" inputMode="decimal" label="Compté en francs" defaultValue={signed?.counted_cdf != null ? String(signed.counted_cdf) : ""} required />
              </div>
            </ActionForm>
          )}
          {can.lead && signed?.treasurer_at && <ActionForm action={signStatement.bind(null, month, "lead")} labels={formLabels} submitLabel="Signer comme responsable" variant="secondary" connected quiet />}
        </div>
      )}
    </Panel>
  );
}

// Calendar -------------------------------------------------------------------------------------

export function socialEvents({ extra, people, t }: Pick<ViewProps, "extra" | "people" | "t">, from: string, to: string): SocialEvent[] {
  const nameOf = new Map(people.map((row) => [row.id, row.full_name]));
  const out: SocialEvent[] = [];
  for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = shiftMonth(month, 1)) out.push(...monthlyDates(month));
  for (const { need, on } of occurrences(Number(from.slice(0, 4)), extra.recurring).concat(from.slice(0, 4) === to.slice(0, 4) ? [] : occurrences(Number(to.slice(0, 4)), extra.nextRecurring)))
    out.push({ on, kind: "Paiement programmé", label: `${need.label} · ${cash(Number(need.amount), need.currency)}`, tone: "due" });
  for (const row of extra.registers) if (!row.ended_on && row.review_on) out.push({ on: row.review_on, kind: "Réévaluation", label: `${nameOf.get(row.beneficiary_id) ?? "—"} · ${t(`registers.names.${row.register}`)}`, tone: "visit" });
  for (const visit of extra.visits) out.push({ on: visit.due_on, kind: "Visite de suivi", label: extra.caseNames.get(visit.case_id) ?? "", href: `/app/social/${visit.case_id}`, tone: "visit" });
  for (const row of extra.openCases) {
    if (row.respond_by && ["registered", "assessed", "in_decision", "deferred"].includes(row.status)) out.push({ on: row.respond_by, kind: "Réponse attendue", label: `${nameOf.get(row.beneficiary_id) ?? "—"} · ${row.number}`, href: `/app/social/${row.id}`, tone: "due" });
    const died = (row.details as Record<string, string> | null)?.died_on;
    if (row.type === "bereavement" && died) for (const [days, name] of [[7, "J+7"], [30, "J+30"], [90, "J+90"], [365, "premier anniversaire"]] as const) out.push({ on: addDays(died, days), kind: "Visite de deuil", label: `${nameOf.get(row.beneficiary_id) ?? "—"} · ${name}`, href: `/app/social/${row.id}`, tone: "visit" });
  }
  return out.filter((event) => event.on >= from && event.on <= to).sort((a, b) => a.on.localeCompare(b.on));
}
export const EventList = ({ events, today }: { events: SocialEvent[]; today: string }) => (
  <ul className="flex flex-col divide-y divide-neutral-200">
    {events.map((event, index) => (
      <li key={`${event.on}${index}`} className="flex items-center gap-3.5 py-2.5">
        <span className={cn("flex size-12 shrink-0 flex-col items-center justify-center rounded-xl", event.on === today ? "bg-brand-soft text-link" : "bg-neutral-100 text-neutral-800")}>
          <b className="text-body leading-none tabular-nums">{Number(event.on.slice(8))}</b>
          <small className="text-[0.7rem]">{new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(new Date(`${event.on}T12:00:00Z`))}</small>
        </span>
        <span className="min-w-0">
          <span className="block text-body-sm font-semibold text-neutral-900">{event.href ? <Link href={event.href} className="hover:underline">{event.label}</Link> : event.label}</span>
          <span className="text-caption text-neutral-600">{event.kind}</span>
        </span>
      </li>
    ))}
  </ul>
);
export function CalendarView(props: ViewProps) {
  const events = socialEvents(props, `${props.month}-01`, lastDay(props.month));
  return (
    <Panel title="Calendrier du département" description="Paiements programmés, réponses attendues, visites, réévaluations et programme de l’année.">
      <MonthNav tab="calendar" month={props.month} link={props.link} />
      <EventList events={events} today={props.today} />
    </Panel>
  );
}

// On call ----------------------------------------------------------------------------------------

export function OncallView({ extra, can, today, formLabels }: ViewProps) {
  const first = monday(today);
  return (
    <Panel title="Planning de permanence" description="La personne de permanence est joignable jour et nuit, week-end compris : elle reçoit les urgences (décès, hospitalisation, expulsion), prévient le responsable et le pasteur, et fait lancer l’aide si c’est vital.">
      <ul className="flex flex-col divide-y divide-neutral-200">
        {Array.from({ length: 8 }, (_, index) => addDays(first, 7 * index)).map((week) => {
          const row = extra.oncall.find((entry) => entry.week_start === week);
          return (
            <li key={week} className="flex flex-col gap-2 py-3 md:flex-row md:items-start md:justify-between">
              <p className="text-body-sm text-neutral-700">Semaine du <b className="text-neutral-900">{fdate(week)}</b>{week === first ? " (cette semaine)" : ""}<span className="block text-body font-semibold text-neutral-900">{row ? [row.name, row.phone].filter(Boolean).join(" · ") : "À désigner"}</span></p>
              {can.lead && (
                <details className="md:w-96">
                  <summary className="cursor-pointer text-body-sm font-semibold text-link">{row ? "Changer" : "Désigner quelqu’un"}</summary>
                <ActionForm action={saveOncall.bind(null, week)} labels={formLabels} submitLabel="Enregistrer" variant="secondary" connected quiet>
                  <Input id={`oc_n_${week}`} name="name" label="Nom" list="social-team" defaultValue={row?.name ?? ""} maxLength={160} />
                  <Input id={`oc_p_${week}`} name="phone" type="tel" label="Téléphone" defaultValue={row?.phone ?? ""} maxLength={40} />
                </ActionForm>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      <datalist id="social-team">{extra.team.map((name) => <option key={name} value={name} />)}</datalist>
    </Panel>
  );
}

// Yearly report ------------------------------------------------------------------------------------

const REPORT_LABELS: Record<(typeof REPORT_TEXTS)[number], [string, string]> = {
  mot: ["Mot du responsable", "Quelques lignes sur l’année, les faits marquants, la reconnaissance envers Dieu et les serviteurs."],
  equipe: ["Réunions, formations, permanence", "Réunions mensuelles tenues, formations suivies, organisation de la permanence."],
  temoins: ["Témoignages et impact", "Témoignages recueillis avec le consentement écrit des personnes."],
  diff: ["Difficultés rencontrées et leçons apprises", "Ce qui a freiné le travail et ce que l’équipe en retient."],
  persp: ["Perspectives et budget prévisionnel", "Objectifs de l’année suivante et budget social proposé au Conseil."],
};
export function ReportView({ extra, board, can, people, year, formLabels, t }: ViewProps) {
  const texts = (extra.report?.texts ?? {}) as Record<string, string | null>;
  const spent = HEADINGS.map((key) => ({ key, usd: board.spent[key]?.usd ?? 0, n: board.spent[key]?.n ?? 0 }));
  const total = spent.reduce((sum, row) => sum + row.usd, 0);
  const count = spent.reduce((sum, row) => sum + row.n, 0);
  const budget = Number(board.budget?.total_usd ?? 0);
  const cases = extra.yearCases;
  const given = (status: string) => ["granted", "paid", "follow_up", "long_term", "closed"].includes(status);
  const helped = new Set(cases.filter((row) => given(row.status)).map((row) => row.beneficiary_id));
  const category = new Map(extra.categories.map((row) => [row.id, row.category]));
  const days = (rows: { opened_on: string; on: string }[]) => (rows.length ? rows.reduce((sum, row) => sum + (Date.parse(row.on) - Date.parse(row.opened_on)) / 86_400_000, 0) / rows.length : null);
  const firstVisit = (id: string) => extra.yearVisits.filter((row) => row.case_id === id && row.visited_on).map((row) => row.visited_on as string).sort()[0];
  const vital = days(cases.filter((row) => row.priority === "P1" && firstVisit(row.id)).map((row) => ({ opened_on: row.opened_on, on: firstVisit(row.id) })));
  const decided = days(cases.filter((row) => row.priority !== "P1").flatMap((row) => { const aid = extra.yearAids.find((entry) => entry.case_id === row.id); return aid ? [{ opened_on: row.opened_on, on: aid.created_at.slice(0, 10) }] : []; }));
  const mourning = cases.filter((row) => row.type === "bereavement");
  const visited = mourning.filter((row) => { const visit = firstVisit(row.id); return visit && Date.parse(visit) - Date.parse(row.opened_on) <= 86_400_000; }).length;
  const orphans = extra.registers.filter((row) => row.register === "orphan" && !row.ended_on);
  const atSchool = orphans.filter((row) => extra.categories.find((person) => person.id === row.beneficiary_id)?.school).length;
  const oneDay = (value: number | null) => (value === null ? null : `${value.toFixed(1).replace(".", ",")} jour${value >= 2 ? "s" : ""}`);
  const indicators = ([
    ["Délai de première visite aux urgences vitales", "1 jour au plus", oneDay(vital), vital !== null && vital > 1],
    ["Délai de décision pour une demande ordinaire", "14 jours au plus", oneDay(decided), decided !== null && decided > 14],
    ["Familles endeuillées visitées dans les 24 heures", "Toutes", mourning.length ? `${visited} sur ${mourning.length}` : null, visited < mourning.length],
    ["Orphelins suivis scolarisés", "Tous", orphans.length ? `${atSchool} sur ${orphans.length}` : null, atSchool < orphans.length],
    ["Audits mensuels du registre", "12", String(extra.audits.filter((row) => row.month.startsWith(String(year))).length), false],
    ["États mensuels signés par les deux", "12", String(extra.signedMonths), false],
  ] as [string, string, string | null, boolean][]).filter((row) => row[2] !== null);
  const types = [...new Set(cases.map((row) => row.type))];
  const table = (heads: string[], rows: ReactNode[][]) => (
    <div className="relative overflow-x-auto"><table className="w-full text-left text-body-sm"><thead><tr className="border-b border-neutral-300 text-neutral-600">{heads.map((name, index) => <th key={name} className={cn(head, index > 0 && "text-right")}>{name}</th>)}</tr></thead><tbody>{rows.map((row, key) => <tr key={key} className="border-b border-neutral-200">{row.map((value, index) => <td key={index} className={cn(line, index > 0 && "text-right")}>{value}</td>)}</tr>)}</tbody></table></div>
  );
  const words = (key: (typeof REPORT_TEXTS)[number]) => <div><h3 className="text-body font-bold text-neutral-900">{REPORT_LABELS[key][0]}</h3><p className="text-body whitespace-pre-line text-neutral-800">{texts[key] || "À rédiger."}</p></div>;
  return (
    <>
      <div className="flex justify-end"><PrintButton label="Imprimer le rapport" /></div>
      <Panel title={`Rapport annuel du Département Social · ${year}`}>
        <p className="text-body text-neutral-900">
          {count ? `En ${year}, le département a versé ${cash(total, "USD")} en ${count} aide${count > 1 ? "s" : ""}${budget ? `, soit ${Math.round((total / budget) * 100)} % du budget de ${cash(budget, "USD")}` : ""}. ` : `Aucune aide versée en ${year} pour l’instant${budget ? ` ; le budget voté est de ${cash(budget, "USD")}` : ""}. `}
          {cases.length} demande{cases.length > 1 ? "s" : ""} reçue{cases.length > 1 ? "s" : ""}, {helped.size} personne{helped.size > 1 ? "s" : ""} aidée{helped.size > 1 ? "s" : ""}.
        </p>
        {words("mot")}
        {words("equipe")}
      </Panel>
      <Panel title="Activités et bénéficiaires">
        {count > 0 && table(["Poste", "Aides", "Montant", "Part"], spent.filter((row) => row.n).map((row) => [t(`headings.${row.key}`), row.n, cash(row.usd, "USD"), `${Math.round((row.usd / (total || 1)) * 100)} %`]))}
        {types.length > 0 && table(["Type de demande", "Reçues", "Accordées", "Refusées"], types.map((type) => { const rows = cases.filter((row) => row.type === type); return [t(`types.${type}`), rows.length, rows.filter((row) => given(row.status)).length, rows.filter((row) => row.status === "refused").length]; }))}
        <p className="text-body-sm text-neutral-700">Personnes aidées : {(["A", "B", "C"] as const).map((key) => `${t(`categories.${key}`)} ${[...helped].filter((id) => category.get(id) === key).length}`).join(" ; ")}. Registres : {REGISTERS.map((key) => `${t(`registers.names.${key}`)} ${board.registers[key] ?? 0}`).join(", ")}. {people.length} personne{people.length > 1 ? "s" : ""} dans la base.</p>
      </Panel>
      <Panel title="Indicateurs">
        {table(["Indicateur", "Cible", "Résultat"], indicators.map(([label, target, value, bad]) => [label, target, <b key="v" className={bad ? "text-danger-ink" : undefined}>{value}</b>]))}
      </Panel>
      <Panel title="Impact, difficultés, perspectives">{words("temoins")}{words("diff")}{words("persp")}</Panel>
      {can.desk && (
        <Panel title="Rédiger les textes du rapport" className="print:hidden">
          <ActionForm action={saveSocialReport.bind(null, year)} labels={formLabels} submitLabel="Enregistrer les textes" connected warnOnLeave>
            {REPORT_TEXTS.map((key) => <Textarea key={key} id={`rp_${key}`} name={key} label={REPORT_LABELS[key][0]} helper={REPORT_LABELS[key][1]} rows={4} maxLength={6000} defaultValue={texts[key] ?? ""} />)}
          </ActionForm>
        </Panel>
      )}
    </>
  );
}

// Written procedures -----------------------------------------------------------------------------------

const MARK: Record<string, string> = { "●": "Prioritaire", "◐": "Sous conditions", "○": "Exceptionnel", "—": "Orientation" };
const DUTY_HEADS = ["Responsable", "Adjoint", "Secrétaire", "Trésorier", "Visiteur", "Pasteur", "Conseil"];
const DUTY: Record<string, string> = { E: "Fait", V: "Vérifie", A: "Décide", C: "Consulté", I: "Informé", "·": "" };
export function GuideView({ board, t }: Pick<ViewProps, "board" | "t">) {
  const s = board.settings;
  const shown = Object.entries(MANUAL.procedures).filter(([key]) => !["in_kind", "schooling", "livelihood", "disaster"].includes(key));
  const eligibility = Object.entries(MANUAL.eligibility).filter(([key]) => key !== "disaster");
  const table = (heads: string[], rows: ReactNode[][]) => (
    <div className="relative overflow-x-auto"><table className="w-full min-w-[40rem] text-left text-body-sm"><thead><tr className="border-b border-neutral-300 text-neutral-600">{heads.map((name) => <th key={name} className={head}>{name}</th>)}</tr></thead><tbody>{rows.map((row, key) => <tr key={key} className="border-b border-neutral-200 align-top">{row.map((value, index) => <td key={index} className="py-2 pr-3">{value}</td>)}</tr>)}</tbody></table></div>
  );
  return (
    <>
      <Panel title="Qui décide" description="Les montants se changent dans Paramètres.">
        <ul className="flex flex-col gap-2 text-body text-neutral-900">
          <li>Jusqu’à <b>{cash(s.threshold_usd, "USD")}</b> ou <b>{cash(s.threshold_cdf, "CDF")}</b> : le responsable ou l’adjoint décide seul.</li>
          <li>Au-delà, ou pour un serviteur du département : le pasteur principal approuve aussi.</li>
          <li>Celui qui évalue ne décide pas, celui qui décide ne paie pas, et une autre personne contresigne.</li>
        </ul>
        <dl className="grid gap-3 text-body-sm md:grid-cols-3">{Object.entries(MANUAL.categories).map(([key, row]) => <div key={key}><dt className="font-bold text-neutral-900">{key} · {row.label}</dt><dd className="text-neutral-700">{row.body}</dd></div>)}</dl>
        <dl className="grid gap-3 text-body-sm md:grid-cols-2">{Object.entries(MANUAL.priorities).map(([key, text]) => <div key={key}><dt className="font-bold text-neutral-900">{t(`priorities.${key}`)}</dt><dd className="text-neutral-700">{text}</dd></div>)}</dl>
      </Panel>
      <Panel title="Qui peut recevoir quelle aide">
        {table(["Type d’aide", "A", "B", "C", "Règle"], eligibility.map(([key, row]) => [<b key="t">{t(`types.${key}`)}</b>, ...[...row.marks].map((mark) => MARK[mark] ?? mark), row.note]))}
      </Panel>
      <Panel title="Réponse selon la grille d’évaluation">
        {table(["Score sur 27", "Niveau", "Réponse recommandée", "Part des soins prise en charge"], MANUAL.levels.map((row) => [`${row.from} à ${row.to}`, <b key="l">{row.label}</b>, row.answer, `${row.share} %`]))}
      </Panel>
      <Panel title="Procédures">
        {shown.map(([key, row]) => (
          <details key={key} className="rounded-xl border border-neutral-200 p-4">
            <summary className="cursor-pointer text-body font-bold text-neutral-900">{row.title}</summary>
            <div className="mt-3 flex flex-col gap-3 text-body-sm">
              <p className="text-neutral-700">{row.aim}</p>
              <ol className="flex list-decimal flex-col gap-1.5 pl-5">{row.steps.map((step) => <li key={step.label}><b>{step.label}</b> : {step.who}{step.days === null ? "" : typeof step.days === "number" ? (step.days ? `, sous ${step.days} jour${step.days > 1 ? "s" : ""}` : ", immédiat") : ", selon la priorité"}</li>)}</ol>
              <Notice tone="info">{row.care}</Notice>
            </div>
          </details>
        ))}
      </Panel>
      <Panel title="Qui fait quoi">
        {table(["Action", ...DUTY_HEADS], MANUAL.duties.map((row) => [<b key="a">{row.label}</b>, ...row.codes.map((code) => DUTY[code] ?? code)]))}
      </Panel>
      <Panel title="Programme de l’année">
        <dl className="grid gap-3 text-body-sm md:grid-cols-2">{Object.entries(MANUAL.yearly).map(([key, text]) => <div key={key}><dt className="font-bold text-neutral-900 first-letter:uppercase">{new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2027, Number(key) - 1, 1)))}</dt><dd className="text-neutral-700">{text}</dd></div>)}</dl>
      </Panel>
      <Panel title="Code de conduite des serviteurs">
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-body text-neutral-900">
          {["Servir avec amour, humilité et impartialité.", "Respecter la confidentialité, y compris après la fin du service.", "Ne jamais accepter de cadeau, d’argent ou de faveur d’un bénéficiaire.", "Ne jamais promettre une aide avant la décision.", "Visites en binôme, jamais seul avec un enfant ou une personne vulnérable.", "Rendre compte de toute somme ou de tout bien reçu ou remis.", "Signaler sans délai toute situation de danger, d’abus ou d’irrégularité."].map((text) => <li key={text}>{text}</li>)}
        </ul>
      </Panel>
    </>
  );
}

// On the dashboard: the budget, who is on call, and what comes next -------------------------------------

export function OverviewExtras(props: ViewProps & { rate: number }) {
  const { extra, board, today, year, t, rate } = props;
  const rows = budgetByHeading(extra.recurring, (board.budget?.envelopes ?? {}) as Record<string, number>, rate);
  const spent = Object.values(board.spent).reduce((sum, row) => sum + (row?.usd ?? 0), 0);
  const total = Number(board.budget?.total_usd ?? 0);
  const oncall = extra.oncall.find((row) => row.week_start === monday(today));
  const from = Number(today.slice(0, 4)) < year ? `${year}-01-01` : today;
  const next = socialEvents(props, from, addDays(from, 14)).slice(0, 8);
  return (
    <>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0">
        <Kpi label={`Budget social ${year}`} value={board.budget ? cash(total, "USD") : "—"} icon="wallet" />
        <Kpi label="Reste du budget" value={board.budget ? cash(total - spent, "USD") : "—"} note={total ? `${Math.round((spent / total) * 100)} % dépensé` : undefined} />
        <Kpi label="Permanence cette semaine" value={oncall?.name ?? "À désigner"} note={oncall?.phone ?? undefined} icon="phone" />
      </dl>
      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={`Répartition du budget ${year}`} description="Dépensé sur le budget de chaque poste.">
          <HBars rows={HEADINGS.map((key) => ({ label: t(`headings.${key}`), value: board.spent[key]?.usd ?? 0, of: rows[key].scheduled + rows[key].onNeed || undefined, hint: `sur ${cash(Math.round(rows[key].scheduled + rows[key].onNeed), "USD")}` })).filter((row) => row.of || row.value)} format={(value) => cash(Math.round(value), "USD")} />
        </Panel>
        <Panel title={from === today ? "Prochaines échéances" : `Premières échéances de ${year}`}><EventList events={next} today={today} /></Panel>
      </div>
    </>
  );
}
