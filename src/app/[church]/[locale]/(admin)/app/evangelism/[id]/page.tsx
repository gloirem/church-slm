import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { addAssignment, addCampaignReport, addLocation, decide, postponeCampaign, removeAssignment, requestCampaignFunds, rescheduleCampaign, saveCampaign, submitForApproval } from "@/modules/evangelism/actions";
import { CATEGORIES, share } from "@/modules/evangelism/model";
import { LineSelect } from "@/modules/evangelism/tools-view";
import { loadCampaign } from "@/modules/evangelism/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("evangelism");
  return { title: t("campaign.title") };
}

/** One campaign: what it is, who goes where, what happened in the field, the money and the approvals. */
export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query, church, locale, t, formLabels] = await Promise.all([params, searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("evangelism"), getFormLabels()]);
  if (!UUID_SCHEMA.safeParse(id).success) notFound();
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const personQuery = typeof query.q === "string" ? query.q.slice(0, 60) : "";
  const data = await loadCampaign(access, id, personQuery);
  if (!data) return <NoAccess />;
  const { campaign: c, summary } = data;
  const today = todayIn(church.timeZone);
  const manage = access.branchesFor("evangelism.manage").some((branch) => branch.id === c.branch_id);
  const approve = access.can("evangelism.approve");
  const editable = manage && ["draft", "returned"].includes(c.status);
  const number = (value: number) => formatNumber(Math.round(value), locale);
  const usd = (value: number) => `${formatNumber(Math.round(value), locale)}\u00a0USD`;
  const day = (value: string) => formatDayAndMonth(value, locale);
  const ministryName = new Map(data.ministries.map((row) => [row.id, row.name]));
  const locationName = new Map(data.locations.map((row) => [row.id, row.name]));
  const branch = access.branches.find((row) => row.id === c.branch_id)?.name;

  return (
    <>
      <PageHeader title={c.title} description={[t(`categories.${c.category}`), branch, `${day(c.starts_on)} – ${day(c.ends_on)}`, c.location].filter(Boolean).join(" · ")} />
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/app/evangelism?tab=campaigns" className="text-body-sm text-link underline-offset-2 hover:underline">← {t("campaign.back")}</Link>
        <Badge tone={c.status === "approved" ? "success" : c.status === "returned" ? "danger" : ["submitted", "postponed"].includes(c.status) ? "warning" : "neutral"}>{t(`statuses.${c.status}`)}</Badge>
        {c.minors_involved && <Badge tone="warning">{t("campaigns.minors")}</Badge>}
      </div>

      {summary && (
        <dl className="grid grid-cols-2 gap-3 xl:grid-cols-6 [&>*]:min-w-0">
          <Kpi label={t("kpi.reached")} value={number(summary.reached)} note={t("kpi.selfReported")} />
          <Kpi label={t("campaign.activities")} value={number(summary.activities)} />
          <Kpi label={t("kpi.responses")} value={number(summary.responses)} note={t("kpi.decisionsReported", { count: summary.decisions_reported })} />
          <Kpi label={t("kpi.consented")} value={number(summary.consented)} />
          <Kpi label={t("kpi.contacted")} value={`${number(summary.followed)}`} note={share(summary.followed, summary.consented) === null ? undefined : `${share(summary.followed, summary.consented)}\u00a0%`} />
          <Kpi label={t("campaign.spent")} value={usd(summary.paid_usd)} note={c.budget_usd ? t("campaign.ofBudget", { amount: usd(Number(c.budget_usd)) }) : undefined} tone={c.budget_usd && summary.paid_usd + summary.committed_usd > Number(c.budget_usd) ? "bad" : "neutral"} />
        </dl>
      )}

      <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <Panel title={t("campaign.about")} className="xl:col-span-2">
          {c.theme && <p className="font-display text-h3 font-semibold text-neutral-900">{c.theme}{c.bible_refs ? <span className="block text-body-sm font-normal text-neutral-600">{c.bible_refs}</span> : null}</p>}
          {c.description && <p className="whitespace-pre-line text-body text-neutral-800">{c.description}</p>}
          <dl className="grid gap-3 text-body-sm md:grid-cols-2">
            {c.target_community && <div><dt className="text-neutral-600">{t("fields.target")}</dt><dd>{c.target_community}</dd></div>}
            {c.pastor_person_id && <div><dt className="text-neutral-600">{t("campaign.pastor")}</dt><dd>{data.personName.get(c.pastor_person_id)}</dd></div>}
            {c.logistics && <div><dt className="text-neutral-600">{t("fields.logistics")}</dt><dd className="whitespace-pre-line">{c.logistics}</dd></div>}
            {c.prayer_programme && <div><dt className="text-neutral-600">{t("fields.prayer")}</dt><dd className="whitespace-pre-line">{c.prayer_programme}</dd></div>}
            {c.safeguarding_note && <div className="md:col-span-2"><dt className="text-neutral-600">{t("fields.safeguarding")}</dt><dd className="whitespace-pre-line">{c.safeguarding_note}</dd></div>}
            {c.evaluation && <div className="md:col-span-2"><dt className="text-neutral-600">{t("campaign.evaluation")}</dt><dd className="whitespace-pre-line">{c.evaluation}</dd></div>}
          </dl>
          {editable && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{t("campaign.edit")}</summary>
              <ActionForm action={saveCampaign.bind(null, c.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                <input type="hidden" name="branch_id" value={c.branch_id} />
                <div className="grid gap-3 md:grid-cols-3">
                  <Input id="ec_title" name="title" label={t("fields.title")} defaultValue={c.title} minLength={3} maxLength={160} required className="md:col-span-2" />
                  <Select id="ec_cat" name="category" label={t("fields.category")} defaultValue={c.category}>
                    {CATEGORIES.map((category) => <option key={category} value={category}>{t(`categories.${category}`)}</option>)}
                  </Select>
                  <Input id="ec_start" name="starts_on" type="date" label={t("fields.start")} defaultValue={c.starts_on} required />
                  <Input id="ec_end" name="ends_on" type="date" label={t("fields.end")} defaultValue={c.ends_on} required />
                  <Select id="ec_plan" name="plan_id" label={t("campaign.plan")} defaultValue={c.plan_id ?? ""}>
                    <option value="">—</option>
                    {data.plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.title}</option>)}
                  </Select>
                  <Input id="ec_theme" name="theme" label={t("fields.theme")} defaultValue={c.theme ?? ""} maxLength={200} />
                  <Input id="ec_refs" name="bible_refs" label={t("fields.bibleRefs")} defaultValue={c.bible_refs ?? ""} maxLength={300} />
                  <Input id="ec_budget" name="budget_usd" inputMode="decimal" label={t("fields.budget")} defaultValue={c.budget_usd?.toString() ?? ""} />
                  <Input id="ec_target" name="target_community" label={t("fields.target")} defaultValue={c.target_community ?? ""} maxLength={300} />
                  <Input id="ec_loc" name="location" label={t("fields.location")} defaultValue={c.location ?? ""} maxLength={300} className="md:col-span-2" />
                </div>
                <Textarea id="ec_desc" name="description" label={t("fields.description")} defaultValue={c.description ?? ""} maxLength={3000} rows={2} />
                <div className="grid gap-3 md:grid-cols-2">
                  <Textarea id="ec_log" name="logistics" label={t("fields.logistics")} defaultValue={c.logistics ?? ""} maxLength={2000} rows={2} />
                  <Textarea id="ec_prayer" name="prayer_programme" label={t("fields.prayer")} defaultValue={c.prayer_programme ?? ""} maxLength={2000} rows={2} />
                </div>
                <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="minors_involved" defaultChecked={c.minors_involved} className="size-4" /> {t("fields.minors")}</label>
                <Textarea id="ec_safe" name="safeguarding_note" label={t("fields.safeguarding")} defaultValue={c.safeguarding_note ?? ""} maxLength={2000} rows={2} />
              </ActionForm>
            </details>
          )}
        </Panel>
        <Panel title={t("approval.title")}>
          <ol className="flex flex-col gap-2 border-l-2 border-neutral-200 pl-4 text-body-sm">
            {data.approvals.map((row) => (
              <li key={row.id}>
                <span className="block font-medium text-neutral-900">{t(`decisions.${row.decision}`)}{row.note ? ` · ${row.note}` : ""}</span>
                <span className="text-caption text-neutral-600">{row.actor_name} · {day(row.created_at.slice(0, 10))}</span>
              </li>
            ))}
            {data.approvals.length === 0 && <li className="text-neutral-600">{t("approval.none")}</li>}
          </ol>
          {editable && <ActionForm action={submitForApproval.bind(null, "campaign", c.id)} labels={formLabels} submitLabel={t("approval.submit")} connected quiet />}
          {c.minors_involved && !c.safeguarding_note && editable && <p className="text-caption text-danger-ink">{t("approval.needsSafeguarding")}</p>}
          {approve && c.status === "submitted" && (
            <ActionForm action={decide.bind(null, "campaign", c.id)} labels={formLabels} submitLabel={t("approval.record")} variant="secondary" connected>
              <Select id="ap_dec" name="decision" label={t("approval.decision")} defaultValue="approved">
                <option value="approved">{t("approval.approve")}</option>
                <option value="returned">{t("approval.return")}</option>
              </Select>
              <Input id="ap_note" name="note" label={t("approval.note")} maxLength={1000} />
            </ActionForm>
          )}
          {manage && c.status === "approved" && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{t("tools.postpone.title")}</summary>
              <ActionForm action={postponeCampaign.bind(null, c.id)} labels={formLabels} submitLabel={t("tools.postpone.submit")} variant="secondary" connected><Input id="pp_note" name="note" label={t("tools.postpone.reason")} maxLength={1000} required /></ActionForm>
            </details>
          )}
          {manage && c.status === "postponed" && (
            <ActionForm action={rescheduleCampaign.bind(null, c.id)} labels={formLabels} submitLabel={t("tools.postpone.reschedule")} connected>
              <p className="text-body-sm text-neutral-700">{t("tools.postpone.body")}</p>
              <div className="grid grid-cols-2 gap-3"><Input id="rs_start" name="starts_on" type="date" label={t("fields.start")} min={today} required /><Input id="rs_end" name="ends_on" type="date" label={t("fields.end")} min={today} required /></div>
            </ActionForm>
          )}
          {manage && ["approved", "submitted", "draft", "returned", "postponed"].includes(c.status) && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{c.status === "approved" ? t("campaign.close") : t("campaign.cancel")}</summary>
              <ActionForm action={decide.bind(null, "campaign", c.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                <Select id="cl_dec" name="decision" label={t("approval.decision")} defaultValue={c.status === "approved" ? "completed" : "cancelled"}>
                  {c.status === "approved" && <option value="completed">{t("decisions.completed")}</option>}
                  <option value="cancelled">{t("decisions.cancelled")}</option>
                </Select>
                <Textarea id="cl_note" name="note" label={t("campaign.evaluation")} maxLength={4000} rows={3} required />
              </ActionForm>
            </details>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("campaign.places")}>
          {data.locations.length === 0 ? <p className="text-body-sm text-neutral-600">{t("campaign.noPlaces")}</p> : (
            <ul className="flex flex-col gap-1.5 text-body-sm">
              {data.locations.map((row) => <li key={row.id}><span className="font-medium text-neutral-900">{row.name}</span>{row.area ? <span className="text-neutral-600"> · {row.area}</span> : null}</li>)}
            </ul>
          )}
          {manage && (
            <ActionForm action={addLocation.bind(null, c.id)} labels={formLabels} submitLabel={t("campaign.addPlace")} variant="secondary" connected resetOnSuccess>
              <div className="grid gap-3 md:grid-cols-2">
                <Input id="lo_name" name="name" label={t("campaign.placeName")} maxLength={160} required />
                <Input id="lo_area" name="area" label={t("campaign.area")} maxLength={200} />
              </div>
            </ActionForm>
          )}
        </Panel>
        <Panel title={t("campaign.teams")} description={t("campaign.teamsBody")}>
          {data.assignments.length === 0 ? <p className="text-body-sm text-neutral-600">{t("campaign.noTeams")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {data.assignments.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium text-neutral-900">{row.ministry_id ? ministryName.get(row.ministry_id) : data.personName.get(row.person_id ?? "")}</span>
                    {row.is_leader && <Badge tone="info">{t("campaign.leader")}</Badge>}
                    <span className="block text-caption text-neutral-600">{[row.location_id ? locationName.get(row.location_id) : null, row.on_date ? day(row.on_date) : null, row.responsibility].filter(Boolean).join(" · ")}</span>
                  </span>
                  {manage && <ActionForm action={removeAssignment.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />}
                </li>
              ))}
            </ul>
          )}
          {manage && (
            <>
              <ActionForm action={addAssignment.bind(null, c.id)} labels={formLabels} submitLabel={t("campaign.sendTeam")} variant="secondary" connected resetOnSuccess>
                <div className="grid gap-3 md:grid-cols-2">
                  <Select id="as_min" name="ministry_id" label={t("campaign.team")} defaultValue="" required>
                    <option value="" disabled>—</option>
                    {data.ministries.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  </Select>
                  <Select id="as_loc" name="location_id" label={t("campaign.place")} defaultValue="">
                    <option value="">—</option>
                    {data.locations.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  </Select>
                  <Input id="as_date" name="on_date" type="date" label={t("field.date")} min={c.starts_on} max={c.ends_on} />
                  <Input id="as_resp" name="responsibility" label={t("campaign.responsibility")} maxLength={300} />
                </div>
              </ActionForm>
              <form method="get" className="flex flex-wrap items-end gap-2">
                <div className="min-w-56 flex-1"><Input id="q" name="q" label={t("campaign.findPerson")} defaultValue={personQuery} minLength={2} maxLength={60} /></div>
                <button type="submit" className={buttonClasses("secondary")}>{t("campaign.find")}</button>
              </form>
              {data.people.map((person) => (
                <ActionForm key={person.id} action={addAssignment.bind(null, c.id)} labels={formLabels} submitLabel={t("campaign.sendPerson", { name: person.name })} variant="ghost" connected quiet>
                  <input type="hidden" name="person_id" value={person.id} />
                </ActionForm>
              ))}
            </>
          )}
        </Panel>
      </div>

      <Panel title={t("campaign.fieldWork")} description={t("campaign.fieldWorkBody")}>
        {data.activities.length === 0 ? <p className="text-body-sm text-neutral-600">{t("campaign.noActivities")}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-body-sm tabular-nums">
              <thead>
                <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                  <th className="py-2 pr-3 font-medium">{t("field.date")}</th>
                  <th className="px-3 py-2 font-medium">{t("field.place")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("field.reached")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("field.prayers")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("field.decisions")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("field.reconciliations")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("tools.reports.columns.literature")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("field.cost")}</th>
                  <th className="py-2 pl-3 font-medium">{t("campaign.by")}</th>
                </tr>
              </thead>
              <tbody>
                {data.activities.map((row) => (
                  <tr key={row.id} className="border-b border-neutral-200 last:border-0">
                    <td className="py-2 pr-3">{day(row.activity_on)}</td>
                    <td className="px-3 py-2">{row.location_id ? locationName.get(row.location_id) : "—"}{row.needs_pastor && <span className="ml-1"><Badge tone="warning">{t("campaign.pastorAsked")}</Badge></span>}</td>
                    <td className="px-3 py-2 text-right">{row.people_reached}</td>
                    <td className="px-3 py-2 text-right">{row.prayers}</td>
                    <td className="px-3 py-2 text-right">{row.decisions}</td>
                    <td className="px-3 py-2 text-right">{row.reconciliations}</td>
                    <td className="px-3 py-2 text-right">{row.tracts + row.bibles}</td>
                    <td className="px-3 py-2 text-right">{row.cost === null ? "—" : `${formatNumber(Number(row.cost), locale)}\u00a0${row.cost_currency}`}</td>
                    <td className="py-2 pl-3 text-neutral-600">{row.reported_by_name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.activities.some((row) => row.testimony) && (
          <div className="flex flex-col gap-3">
            <h3 className="text-body font-bold text-neutral-900">{t("field.testimony")}</h3>
            {data.activities.filter((row) => row.testimony).map((row) => <p key={row.id} className="border-l-4 border-brand pl-4 text-body whitespace-pre-line text-neutral-900">{row.testimony}<span className="block text-caption text-neutral-600">{day(row.activity_on)} · {row.reported_by_name}</span></p>)}
          </div>
        )}
        {["approved", "completed"].includes(c.status) && <Link href="/app/evangelism?tab=field" className={buttonClasses("secondary", "self-start")}>{t("campaign.toField")}</Link>}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("campaign.reports")}>
          {data.reports.length === 0 ? <p className="text-body-sm text-neutral-600">{t("campaign.noReports")}</p> : (
            <ul className="flex flex-col gap-3">
              {data.reports.map((row) => (
                <li key={row.id} className="rounded-md border border-neutral-200 p-3 text-body-sm">
                  <p className="font-medium text-neutral-900">{t(`reportKinds.${row.kind}`)} · {day(row.report_on)}</p>
                  <p className="whitespace-pre-line text-neutral-800">{row.summary}</p>
                  {row.challenges && <p className="text-neutral-700">{t("campaign.challenges")}&nbsp;: {row.challenges}</p>}
                  <p className="text-caption text-neutral-600">{[row.by_name, row.expenditure_usd !== null ? usd(Number(row.expenditure_usd)) : null].filter(Boolean).join(" · ")}</p>
                </li>
              ))}
            </ul>
          )}
          {["approved", "completed"].includes(c.status) && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{t("campaign.writeReport")}</summary>
              <ActionForm action={addCampaignReport.bind(null, c.id)} labels={formLabels} submitLabel={t("campaign.sendReport")} connected resetOnSuccess>
                <div className="grid gap-3 md:grid-cols-3">
                  <Select id="rp_kind" name="kind" label={t("campaign.reportKind")} defaultValue="daily">
                    <option value="daily">{t("reportKinds.daily")}</option>
                    <option value="final">{t("reportKinds.final")}</option>
                  </Select>
                  <Input id="rp_date" name="report_on" type="date" label={t("field.date")} defaultValue={today} max={today} required />
                  <Input id="rp_spent" name="expenditure_usd" inputMode="decimal" label={t("campaign.spentUsd")} />
                </div>
                <Textarea id="rp_sum" name="summary" label={t("campaign.summary")} minLength={5} maxLength={4000} rows={3} required />
                <Textarea id="rp_ch" name="challenges" label={t("campaign.challenges")} maxLength={2000} rows={2} />
              </ActionForm>
            </details>
          )}
        </Panel>
        {manage && (
          <Panel title={t("campaign.money")} description={t("campaign.moneyBody")}>
            {summary && summary.requests.length > 0 ? (
              <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
                {summary.requests.map((row, index) => (
                  <li key={index} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>{row.subject}<span className="block text-caption text-neutral-600">{row.reference}</span></span>
                    <span className="tabular-nums">{formatNumber(Number(row.amount), locale)}&nbsp;{row.currency} <Badge tone={row.status === "paid" ? "success" : row.status === "rejected" ? "danger" : "info"}>{t(`requestStatus.${row.status}`)}</Badge></span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body-sm text-neutral-600">{t("campaign.noRequests")}</p>
            )}
            {c.status === "approved" ? (
              <details>
                <summary className="cursor-pointer text-body-sm font-medium text-link">{t("campaign.askFunds")}</summary>
                <ActionForm action={requestCampaignFunds.bind(null, c.id)} labels={formLabels} submitLabel={t("campaign.sendRequest")} confirm={t("campaign.sendRequestConfirm")} connected resetOnSuccess>
                  <div className="grid gap-3 md:grid-cols-3">
                    <LineSelect id="fr_line" t={t as unknown as (key: string) => string} />
                    <Input id="fr_subject" name="subject" label={t("campaign.subject")} minLength={5} maxLength={120} required />
                    <Input id="fr_amount" name="amount" inputMode="decimal" label={t("campaign.amount")} required />
                    <Select id="fr_cur" name="currency" label={t("campaign.currency")} defaultValue="USD"><option value="USD">USD</option><option value="CDF">CDF</option></Select>
                    <Input id="fr_benef" name="beneficiary" label={t("campaign.payee")} maxLength={160} />
                    <Input id="fr_due" name="due_on" type="date" label={t("campaign.dueOn")} min={today} />
                  </div>
                  <Textarea id="fr_just" name="justification" label={t("campaign.justification")} minLength={15} maxLength={600} rows={2} required />
                </ActionForm>
              </details>
            ) : (
              <p className="text-caption text-neutral-600">{t("campaign.fundsAfterApproval")}</p>
            )}
          </Panel>
        )}
      </div>
      <DeleteRecord kind="campaign" id={c.id} allowed={access.can("evangelism.manage")} redirectTo="/app/evangelism" />
    </>
  );
}
