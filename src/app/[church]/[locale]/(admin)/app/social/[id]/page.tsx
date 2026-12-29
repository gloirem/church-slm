import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatLongDate, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";
import { addFollowup, assessCase, cancelAid, clearDanger, completeFollowup, cosignAid, decideCase, pastorDecision, qualifyCase, recordVisit, setCaseStatus, tickStep, updateCaseSummary } from "@/modules/social/actions";
import { CLOSED_STATUSES, CRITERIA_COUNT, headingFor, MANUAL_STATUSES, PRIORITIES, socialAbilities, socialRoles, VISIT_PLACES, type Heading } from "@/modules/social/model";
import { loadCase } from "@/modules/social/queries";
import { DecisionForm } from "@/modules/social/decision-form";
import { decisionLabels } from "@/modules/social/labels";
import { PaymentTrail, PayForm } from "@/modules/social/payment";
import { CaseForm, FORM_NAMES, formsFor, procedureOf } from "@/modules/social/forms";
import { CASE_DETAILS, DETAIL_LABELS, LINKS, MANUAL, stepDue } from "@/modules/social/schedule";
import { buttonClasses } from "@/components/ui/button";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("social");
  return { title: t("case.title") };
}

/** One request for help: the person, the visit and its grid, the decision, the money, the follow-up and the history. */
export default async function SocialCasePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query, church, locale, t, formLabels] = await Promise.all([params, searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("social"), getFormLabels()]);
  if (!UUID_SCHEMA.safeParse(id).success) notFound();
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const data = await loadCase(access, id);
  if (!data || !data.board) return <NoAccess />;
  const { row, beneficiary, board } = data;
  const today = todayIn(church.timeZone);
  const can = socialAbilities(socialRoles(board, (permission) => access.can(permission)), board.can_approve);
  const closed = (CLOSED_STATUSES as readonly string[]).includes(row.status);
  const day = (value: string) => formatDayAndMonth(value, locale);
  const longDay = (value: string) => formatLongDate(`${value.slice(0, 10)}T12:00:00Z`, locale, "UTC");
  const money = (value: number, cur: string) => `${formatNumber(value, locale)}\u00a0${cur}`;
  const latest = data.assessments[0];
  const underWay = data.aids.some((aid) => ["awaiting_pastor", "granted", "paid"].includes(aid.status));
  const late = row.respond_by && row.respond_by < today && ["registered", "assessed", "in_decision", "deferred"].includes(row.status);
  const s = board.settings;
  const scale = s.bereavement_scale ?? {};
  const tt = t as unknown as (key: string, values?: Record<string, string | number>) => string;
  const envelope = headingFor(row.type) as Heading;
  const planned = Number(board.budget?.envelopes?.[envelope] ?? 0);
  const used = Number(board.spent[envelope]?.usd ?? 0);
  const criteria = Array.from({ length: CRITERIA_COUNT }, (_, index) => index + 1);

  const details = (row.details ?? {}) as Record<string, string>;
  const steps = (row.steps ?? {}) as Record<string, { by?: string; on?: string }>;
  const procedure = procedureOf(row.type);
  const rule = (MANUAL.eligibility as Record<string, { marks: string; note: string }>)[row.type];
  const mark = beneficiary ? [...rule.marks]["ABC".indexOf(beneficiary.category)] : "";
  const share = latest ? MANUAL.levels.find((level) => (latest.total ?? 0) >= level.from && (latest.total ?? 0) <= level.to)?.share : undefined;
  const quote = Number((details.quote ?? "").replace(/\s/g, "").replace(",", "."));
  const suggested = row.type === "medical" && quote > 0 && share ? `${share} % du devis, soit ${money(Math.round((quote * share) / 100), details.quote_currency ?? "USD")}` : row.type === "bereavement" && Number(scale[details.link] ?? 0) > 0 ? `barème décès, ${money(Number(scale[details.link]), "USD")}` : null;
  const form = Number(typeof query.form === "string" ? query.form : 0);
  if (formsFor(row.type).includes(form)) {
    return (
      <CaseForm
        data={data}
        church={church}
        form={form}
        today={today}
        back={`/app/social/${id}`}
        labels={{
          type: t(`types.${row.type}`),
          priority: t(`priorities.${row.priority}`),
          status: t(`statuses.${row.status}`),
          category: beneficiary ? t(`categories.${beneficiary.category}`) : "",
          level: latest ? t(`levels.${latest.level}`) : "",
          heading: (value) => t(`headings.${value}`),
          mode: (value) => t(`modes.${value}`),
          place: (value) => t(`tools.visit.places.${value}`),
          criterion: (index) => t(`criteria.c${index}.label`),
        }}
      />
    );
  }

  return (
    <>
      <PageHeader title={beneficiary?.full_name ?? row.number} description={`${row.number} · ${t(`types.${row.type}`)} · ${t("case.opened", { date: longDay(row.opened_on) })}`} />
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/app/social?tab=cases" className="text-body-sm text-link underline-offset-2 hover:underline">← {t("case.back")}</Link>
        <Badge tone={row.priority === "P1" ? "danger" : row.priority === "P2" ? "warning" : "neutral"}>{t(`priorities.${row.priority}`)}</Badge>
        <Badge tone={closed ? "neutral" : "info"}>{t(`statuses.${row.status}`)}</Badge>
        {late && <Badge tone="danger">{t("case.lateSince", { date: day(row.respond_by!) })}</Badge>}
        {!late && row.respond_by && !closed && ["registered", "assessed", "in_decision", "deferred"].includes(row.status) && <span className="text-caption text-neutral-600">{t("case.answerBy", { date: day(row.respond_by) })}</span>}
      </div>

      {row.danger_on && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl border border-danger bg-danger-soft p-4 text-danger-ink">
          <p className="text-body font-bold">{t("tools.danger.title", { date: day(row.danger_on) })}</p>
          <p className="whitespace-pre-line text-body-sm">{row.danger_note}</p>
          <p className="text-body-sm font-semibold">{t("tools.danger.act")}</p>
          {(can.lead || can.approve) && (
            <details>
              <summary className="cursor-pointer text-body-sm font-semibold underline underline-offset-2">{t("tools.danger.clear")}</summary>
              <ActionForm action={clearDanger.bind(null, id)} labels={formLabels} submitLabel={t("tools.danger.clear")} variant="secondary" connected>
                <Input id="dg_note" name="note" label={t("tools.danger.done")} maxLength={600} required />
              </ActionForm>
            </details>
          )}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <Panel title={t("case.request")} className="xl:col-span-2">
          <p className="whitespace-pre-line text-body text-neutral-900">{row.summary}</p>
          {(CASE_DETAILS[row.type] ?? []).some((key) => details[key]) && (
            <dl className="grid gap-3 text-body-sm sm:grid-cols-2">
              {(CASE_DETAILS[row.type] ?? []).filter((key) => details[key] && key !== "quote_currency").map((key) => (
                <div key={key}><dt className="text-neutral-600">{DETAIL_LABELS[key]}</dt><dd className="font-semibold">{key === "link" ? (LINKS[details[key]] ?? details[key]) : key === "died_on" ? longDay(details[key]) : key === "quote" ? `${details[key]} ${details.quote_currency ?? ""}` : details[key]}</dd></div>
              ))}
            </dl>
          )}
          {row.reported_by && <p className="text-body-sm text-neutral-700">Signalée par {row.reported_by}</p>}
          <Notice tone="info"><b>{(MANUAL.marks as Record<string, string>)[mark] ?? ""}</b> (catégorie {beneficiary?.category}). {rule.note}</Notice>
          <p className="text-caption text-neutral-600">{t("case.recordedBy", { name: row.recorded_by_name ?? "—" })}</p>
          {can.lead && !closed && (
            <div className="grid gap-4 md:grid-cols-2">
              <details>
                <summary className="cursor-pointer text-body-sm font-medium text-link">{t("case.editSummary")}</summary>
                <ActionForm action={updateCaseSummary.bind(null, id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                  <Textarea id="cs_sum" name="summary" label={t("cases.summary")} minLength={5} maxLength={2000} rows={3} defaultValue={row.summary} required />
                </ActionForm>
              </details>
              <details>
                <summary className="cursor-pointer text-body-sm font-medium text-link">{t("case.priority")}</summary>
                <ActionForm action={qualifyCase.bind(null, id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                  <Select id="cs_prio" name="priority" label={t("fields.priority")} defaultValue={row.priority}>
                    {PRIORITIES.map((priority) => <option key={priority} value={priority}>{t(`priorities.${priority}`)}</option>)}
                  </Select>
                </ActionForm>
              </details>
            </div>
          )}
        </Panel>
        <Panel title={t("case.person")}>
          {beneficiary && (
            <dl className="flex flex-col gap-1.5 text-body-sm">
              <div className="flex flex-wrap gap-2"><Badge>{t(`categories.${beneficiary.category}`)}</Badge>{beneficiary.team_member && <Badge tone="warning">{t("people.teamMember")}</Badge>}</div>
              {beneficiary.phone && <div><dt className="inline text-neutral-600">{t("fields.phone")}&nbsp;: </dt><dd className="inline">{beneficiary.phone}</dd></div>}
              {beneficiary.place && <div><dt className="inline text-neutral-600">{t("fields.place")}&nbsp;: </dt><dd className="inline">{beneficiary.place}</dd></div>}
              {beneficiary.household_size && <div><dd>{t("people.household", { count: beneficiary.household_size })}</dd></div>}
              {beneficiary.guardian && <div><dt className="inline text-neutral-600">{t("fields.guardian")}&nbsp;: </dt><dd className="inline">{beneficiary.guardian}</dd></div>}
              {beneficiary.notes && <div className="whitespace-pre-line text-neutral-700">{beneficiary.notes}</div>}
            </dl>
          )}
          {data.history.length > 0 && (
            <div className="flex flex-col gap-1">
              <h3 className="text-caption font-semibold tracking-wide text-neutral-600 uppercase">{t("case.otherCases")}</h3>
              <ul className="text-body-sm">
                {data.history.map((other) => (
                  <li key={other.id}><Link href={`/app/social/${other.id}`} className="text-link underline-offset-2 hover:underline">{other.number}</Link> · {t(`types.${other.type}`)} · {t(`statuses.${other.status}`)}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-caption text-neutral-600">{t(`documents.${row.type}`)}</p>
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <Panel title="Étapes de la procédure" description={procedure.aim} className="xl:col-span-2">
          <ol className="flex flex-col divide-y divide-neutral-200">
            {procedure.steps.map((step, index) => {
              const tick = steps[String(index)];
              const due = stepDue(row.opened_on, row.priority, step.days);
              const overdue = !tick && !closed && due !== null && due < today;
              return (
                <li key={step.label} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0 flex-1 text-body-sm">
                    <span className="block font-semibold text-neutral-900">{index + 1}. {step.label}</span>
                    <span className="text-neutral-600">{step.who}{tick ? ` · fait le ${day(tick.on ?? "")} par ${tick.by ?? "—"}` : due ? ` · avant le ${day(due)}` : ""}</span>
                  </span>
                  {tick ? <Badge tone="success" icon="check">Fait</Badge> : overdue ? <Badge tone="danger">En retard</Badge> : null}
                  {can.team && !closed && <ActionForm action={tickStep.bind(null, id, index, step.label, !tick)} labels={formLabels} submitLabel={tick ? "Rouvrir" : "C’est fait"} variant={tick ? "ghost" : "secondary"} connected quiet />}
                </li>
              );
            })}
          </ol>
          <p className="text-body-sm text-neutral-700">{procedure.care}</p>
        </Panel>
        <Panel title="Formulaires à imprimer" description="Déjà remplis avec ce que contient le dossier.">
          <ul className="flex flex-col gap-2">
            {formsFor(row.type).map((value) => <li key={value}><Link href={`/app/social/${id}?form=${value}`} className={buttonClasses("secondary", "w-full justify-start text-left")}>{value}. {FORM_NAMES[value]}</Link></li>)}
          </ul>
        </Panel>
      </div>

      <Panel title={t("tools.visit.title")} description={t("tools.visit.body")}>
        {data.visits.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("tools.visit.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {data.visits.map((visit) => (
              <li key={visit.id} className="flex flex-col gap-1 py-3 text-body-sm">
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <b className="text-neutral-900">{day(visit.visited_on)} · {t(`tools.visit.places.${visit.place}`)}</b>
                  <span className="flex gap-1.5"><Badge tone={visit.recommended_priority === "P1" ? "danger" : "neutral"}>{t("tools.visit.advised", { priority: visit.recommended_priority })}</Badge>{visit.danger && <Badge tone="danger">{t("tools.visit.danger")}</Badge>}</span>
                </p>
                <p className="whitespace-pre-line text-neutral-800">{visit.observations}</p>
                {visit.needs && <p className="whitespace-pre-line text-neutral-800"><b>{t("tools.visit.needs")}&nbsp;: </b>{visit.needs}</p>}
                <p className="text-caption text-neutral-600">{t("tools.visit.by", { visitors: visit.visitors, name: visit.recorded_by_name ?? "—" })}</p>
              </li>
            ))}
          </ul>
        )}
        {can.field && !closed && (
          <details>
            <summary className="cursor-pointer text-body-sm font-medium text-link">{t("tools.visit.add")}</summary>
            <ActionForm action={recordVisit.bind(null, id)} labels={formLabels} submitLabel={t("tools.visit.submit")} connected resetOnSuccess>
              <div className="grid gap-3 md:grid-cols-4">
                <Input id="vi_date" name="visited_on" type="date" label={t("fields.date")} defaultValue={today} min={row.opened_on} max={today} required />
                <Select id="vi_place" name="place" label={t("tools.visit.place")} defaultValue={row.type === "prisoner" ? "prison" : "home"}>{VISIT_PLACES.map((place) => <option key={place} value={place}>{t(`tools.visit.places.${place}`)}</option>)}</Select>
                <Input id="vi_who" name="visitors" label={t("tools.visit.visitors")} helper={t("tools.visit.pair")} minLength={2} maxLength={300} required className="md:col-span-2" />
              </div>
              <Textarea id="vi_obs" name="observations" label={t("tools.visit.observations")} minLength={5} maxLength={4000} rows={4} required />
              <Textarea id="vi_needs" name="needs" label={t("tools.visit.needs")} maxLength={2000} rows={2} />
              <Select id="vi_prio" name="recommended_priority" label={t("tools.visit.priority")} helper={t("tools.visit.priorityHelper")} defaultValue={row.priority}>{PRIORITIES.map((priority) => <option key={priority} value={priority}>{t(`priorities.${priority}`)}</option>)}</Select>
              <label className="flex items-start gap-2 text-body-sm font-semibold text-danger-ink"><input type="checkbox" name="danger" className="mt-0.5 size-5 shrink-0" /> {t("tools.visit.dangerBox")}</label>
            </ActionForm>
          </details>
        )}
      </Panel>

      <Panel title={t("grid.title")} description={t("grid.body")}>
        {latest ? (
          <div className="flex flex-col gap-2">
            <p className="flex flex-wrap items-center gap-3">
              <span className="font-display text-h2 font-semibold text-neutral-900 tabular-nums">{latest.total}/27</span>
              <Badge tone={latest.level === "critical" ? "danger" : latest.level === "high" ? "warning" : "neutral"}>{t(`levels.${latest.level}`)}</Badge>
              <span className="text-caption text-neutral-600">{[latest.assessed_by_name, latest.visited_on ? t("grid.visited", { date: day(latest.visited_on) }) : null, latest.visitors].filter(Boolean).join(" · ")}</span>
            </p>
            <p className="text-body-sm text-neutral-800">{t(`advice.${latest.level}`)}</p>
            <ul className="grid gap-x-6 gap-y-1 text-body-sm md:grid-cols-3">
              {criteria.map((n, index) => (
                <li key={n} className="flex justify-between gap-2 border-b border-neutral-100 py-1">
                  <span className="text-neutral-700">{t(`criteria.c${n}.label`)}</span>
                  <span className="font-semibold tabular-nums">{latest.scores[index]}</span>
                </li>
              ))}
            </ul>
            {latest.notes && <p className="whitespace-pre-line text-body-sm text-neutral-700">{latest.notes}</p>}
          </div>
        ) : (
          <p className="text-body-sm text-neutral-600">{t("grid.none")}</p>
        )}
        {can.field && !closed && (
          <details open={!latest}>
            <summary className="cursor-pointer text-body-sm font-medium text-link">{latest ? t("grid.again") : t("grid.fill")}</summary>
            <ActionForm action={assessCase.bind(null, id)} labels={formLabels} submitLabel={t("grid.save")} connected resetOnSuccess>
              <div className="grid gap-3 md:grid-cols-3">
                {criteria.map((n) => (
                  <Select key={n} id={`gr_${n}`} name={`c${n}`} label={t(`criteria.c${n}.label`)} defaultValue="0">
                    {[0, 1, 2, 3].map((score) => <option key={score} value={score}>{score} · {t(`criteria.c${n}.o${score}`)}</option>)}
                  </Select>
                ))}
                <Input id="gr_date" name="visited_on" type="date" label={t("grid.visitDate")} max={today} />
                <Input id="gr_who" name="visitors" label={t("grid.visitors")} maxLength={300} className="md:col-span-2" />
              </div>
              <Textarea id="gr_notes" name="notes" label={t("fields.notes")} maxLength={2000} rows={2} />
              <p className="text-caption text-neutral-600">{t("grid.levels")}</p>
            </ActionForm>
          </details>
        )}
      </Panel>

      <Panel title={t("decision.title")} description={t("decision.body", { usd: money(s.threshold_usd, "USD"), cdf: money(s.threshold_cdf, "CDF") })}>
        {data.aids.length === 0 && <p className="text-body-sm text-neutral-600">{t("aids.none")}</p>}
        <ul className="flex flex-col divide-y divide-neutral-200">
          {data.aids.map((aid) => (
            <li key={aid.id} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="min-w-0">
                  <span className="font-medium text-neutral-900">{aid.kind === "cash" ? money(Number(aid.amount), aid.currency ?? "USD") : t("aids.inKind")}</span>
                  <span className="text-body-sm text-neutral-700"> · {aid.description}</span>
                  <span className="block text-caption text-neutral-600">{[aid.number, t(`headings.${aid.heading}`), aid.mode ? t(`modes.${aid.mode}`) : null].filter(Boolean).join(" · ")}</span>
                </p>
                <Badge tone={aid.status === "countersigned" ? "success" : aid.status === "refused" || aid.status === "cancelled" ? "danger" : "warning"}>{t(`aidStatus.${aid.status}`)}</Badge>
              </div>
              <ol className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-neutral-600">
                <li>{t("steps.decided", { name: aid.decided_by_name ?? "—" })}</li>
                {aid.needs_pastor && <li>{aid.pastor_by_name ? t("steps.pastor", { name: aid.pastor_by_name }) : t("steps.pastorWaiting")}</li>}
                {aid.paid_by_name && <li>{t("steps.paid", { name: aid.paid_by_name, date: aid.paid_on ? day(aid.paid_on) : "" })}{aid.receipt ? ` · ${aid.receipt}` : ""}</li>}
                {aid.cosigned_by_name && <li>{t("steps.cosigned", { name: aid.cosigned_by_name })}</li>}
              </ol>
              {aid.decision === "partial" && <p className="text-body-sm text-neutral-800">{t("tools.decision.partial", { asked: aid.requested_amount ? money(Number(aid.requested_amount), aid.currency ?? "USD") : "—" })}</p>}
              {aid.comment && <p className="text-body-sm text-neutral-700">{aid.comment}</p>}
              <PaymentTrail aid={{ ...aid, case_id: id, beneficiary_id: row.beneficiary_id }} files={data.files} changes={data.changes} people={beneficiary ? [beneficiary] : []} canEdit={can.money} formLabels={formLabels} t={tt} />
              {aid.pastor_note && <p className="text-body-sm text-neutral-700">{aid.pastor_note}</p>}
              {aid.status === "awaiting_pastor" && can.approve && (
                <DecisionForm id={`pd_${aid.id}`} action={pastorDecision.bind(null, aid.id)} formLabels={formLabels} labels={decisionLabels(tt, t("aids.decide"))} partners={data.partners} full={false} defaults={{ heading: aid.heading, mode: "cash", cash: aid.kind === "cash" }} />
              )}
              {aid.status === "granted" && can.treasurer && (
                <PayForm aid={{ ...aid, amount: aid.amount === null ? null : Number(aid.amount) }} fund={data.fund} today={today} formLabels={formLabels} t={tt} paidTo={row.type === "medical" ? details.provider : beneficiary?.full_name} />
              )}
              {aid.status === "paid" && can.lead && <ActionForm action={cosignAid.bind(null, aid.id)} labels={formLabels} submitLabel={t("aids.cosign")} variant="secondary" confirm={t("aids.cosignConfirm")} connected quiet />}
              {["awaiting_pastor", "granted"].includes(aid.status) && can.lead && (
                <details>
                  <summary className="cursor-pointer text-caption font-medium text-link">{t("aids.cancel")}</summary>
                  <ActionForm action={cancelAid.bind(null, aid.id)} labels={formLabels} submitLabel={t("aids.cancel")} variant="ghost" connected>
                    <Input id={`ca_${aid.id}`} name="note" label={t("aids.reason")} maxLength={600} required />
                  </ActionForm>
                </details>
              )}
            </li>
          ))}
        </ul>
        {can.lead && !closed && !underWay && ["registered", "assessed", "deferred", "follow_up", "long_term"].includes(row.status) && (
          <details open={row.status === "assessed"}>
            <summary className="cursor-pointer text-body-sm font-medium text-link">{t("decision.propose")}</summary>
            <div className="mt-3 flex flex-col gap-3">
            {board.budget && <p className="text-body-sm text-neutral-800">{t("tools.decision.envelope", { heading: t(`headings.${envelope}`), planned: money(planned, "USD"), used: money(used, "USD"), left: money(planned - used, "USD") })}</p>}
            <p className="text-caption text-neutral-600">
              {beneficiary?.team_member ? t("decision.teamMember") : t("decision.rule", { usd: money(s.threshold_usd, "USD"), cdf: money(s.threshold_cdf, "CDF") })}
              {row.type === "urgent" ? ` ${t("decision.urgentLimit", { count: s.max_urgent_per_year })}` : ""}
              {row.type === "bereavement" ? ` ${t("decision.scale", { member: money(Number(scale.member ?? 0), "USD"), spouse: money(Number(scale.spouse ?? 0), "USD"), parent: money(Number(scale.parent ?? 0), "USD") })}` : ""}
            </p>
            {suggested && <p className="text-body-sm font-semibold text-neutral-900">Aide suggérée : {suggested}.</p>}
            {latest && <p className="text-caption text-neutral-600">{t("decision.assessorRule")}</p>}
            <DecisionForm id="ad" action={decideCase.bind(null, id)} formLabels={formLabels} labels={decisionLabels(tt, t("decision.submit"))} partners={data.partners} full defaults={{ heading: envelope, mode: row.type === "medical" ? "provider" : "cash" }} />
            </div>
          </details>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("followup.title")}>
          {data.followups.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("followup.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {data.followups.map((visit) => (
                <li key={visit.id} className="flex flex-col gap-1 py-2.5 text-body-sm">
                  <p className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-neutral-900">{t("followup.due", { date: day(visit.due_on) })}</span>
                    {visit.done_on ? <Badge tone="success">{t("followup.done", { date: day(visit.done_on) })}</Badge> : visit.due_on < today ? <Badge tone="danger">{t("followup.overdue")}</Badge> : null}
                  </p>
                  {visit.note && <p className="text-neutral-700">{visit.note} {visit.done_by_name && <span className="text-caption text-neutral-600">· {visit.done_by_name}</span>}</p>}
                  {!visit.done_on && can.field && (
                    <ActionForm action={completeFollowup.bind(null, visit.id)} labels={formLabels} submitLabel={t("followup.record")} variant="secondary" connected>
                      <Textarea id={`fu_${visit.id}`} name="note" label={t("followup.how")} maxLength={1000} rows={2} required />
                    </ActionForm>
                  )}
                </li>
              ))}
            </ul>
          )}
          {can.field && !closed && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{t("followup.plan")}</summary>
              <ActionForm action={addFollowup.bind(null, id)} labels={formLabels} submitLabel={t("followup.add")} variant="secondary" connected resetOnSuccess>
                <Input id="fu_date" name="due_on" type="date" label={t("fields.date")} min={today} required />
              </ActionForm>
            </details>
          )}
        </Panel>
        <Panel title={t("history.title")}>
          <ol className="flex flex-col gap-2 border-l-2 border-neutral-200 pl-4">
            {data.events.map((event) => (
              <li key={event.id} className="text-body-sm">
                <span className="block font-medium text-neutral-900">{t.has(`events.${event.action}`) ? t(`events.${event.action}`) : t.has(`statuses.${event.action}`) ? t(`statuses.${event.action}`) : event.action}{event.note ? ` · ${event.note}` : ""}</span>
                <span className="text-caption text-neutral-600">{event.actor_name} · {day(event.created_at.slice(0, 10))}</span>
              </li>
            ))}
          </ol>
          {can.lead && !closed && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{t("status.change")}</summary>
              <ActionForm action={setCaseStatus.bind(null, id)} labels={formLabels} submitLabel={t("status.submit")} variant="secondary" connected>
                <div className="grid gap-3 md:grid-cols-2">
                  <Select id="st_status" name="status" label={t("fields.status")} defaultValue="deferred">
                    {MANUAL_STATUSES.map((value) => <option key={value} value={value}>{t(`statuses.${value}`)}</option>)}
                  </Select>
                  <Select id="st_partner" name="partner_id" label={t("status.partner")} defaultValue="">
                    <option value="">—</option>
                    {data.partners.map((partner) => <option key={partner.id} value={partner.id}>{partner.name}</option>)}
                  </Select>
                </div>
                <Input id="st_note" name="note" label={t("status.reason")} maxLength={1000} />
              </ActionForm>
            </details>
          )}
          {row.partner_id && <p className="text-body-sm text-neutral-700">{t("status.referredTo", { name: data.partners.find((partner) => partner.id === row.partner_id)?.name ?? "—" })}</p>}
        </Panel>
      </div>
      <DeleteRecord kind="social_case" id={row.id} allowed={can.lead} redirectTo="/app/social?tab=cases" />
    </>
  );
}
