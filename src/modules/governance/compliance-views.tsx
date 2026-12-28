import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatMoney, formatNumber, formatShortDate } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import {
  addAssetEvent, checkComplianceItem, recordAccessReview, removeRetentionRule, reviewDocument, reviewRisk, saveAsset, saveComplianceItem, saveGovernanceSettings,
  saveRetentionRule, saveRisk,
} from "./actions";
import {
  AFTER_PERIOD, ASSET_CATEGORIES, ASSET_EVENT_KINDS, ASSET_STATUSES, CHECK_RESULTS, COMPLIANCE_AREAS, COMPLIANCE_STATUSES, COMPLIANCE_TONE, CONDITIONS, dueSoon,
  FREQUENCIES, OWNERSHIP, RETENTION_CATEGORIES, RISK_CATEGORIES, RISK_STATUSES, RISK_TONE, riskLevel, roleName,
} from "./model";
import type { Asset, ComplianceItem, loadAssets, loadCompliance, loadRisks, Risk } from "./queries";
import type { GovContext } from "./views";
import { DeleteRecord } from "@/modules/recycle/delete-record";

type T = Awaited<ReturnType<typeof getTranslations<"governance">>>;
const href = (tab: string, extra: Record<string, string> = {}) => `/app/governance?${new URLSearchParams({ tab, ...extra }).toString()}`;
const LEVELS = [1, 2, 3, 4, 5];

// Compliance ------------------------------------------------------------------------------------------

export async function ComplianceView({ context, data }: { context: GovContext; data: NonNullable<Awaited<ReturnType<typeof loadCompliance>>> }) {
  const t = await getTranslations("governance");
  const { locale, today, formLabels, access } = context;
  const canManage = access.can("governance.manage");
  const day = (value: string) => formatShortDate(value, locale, "UTC");
  const o = data.overview;
  const n = (value: unknown) => formatNumber(Number(value ?? 0), locale);
  const people = new Map(data.people.map((p) => [p.id, p.name]));
  const docs = new Map(data.documents.map((d) => [d.id, d]));
  const alertDays = Number(o.alert_days ?? 30);
  const reviewDocs = data.documents.filter((d) => d.status === "approved" && dueSoon(d.review_on, today, alertDays));
  return (
    <>
      {o.jurisdiction ? <p className="text-body-sm text-neutral-700">{t("compliance.jurisdictionIs", { jurisdiction: String(o.jurisdiction) })}</p> : <Notice tone="info">{t("compliance.noJurisdiction")}</Notice>}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("compliance.kpiOverdue")} value={n(o.items_overdue)} tone={Number(o.items_overdue) ? "bad" : "neutral"} note={Number(o.items_due) ? t("compliance.dueSoon", { count: Number(o.items_due) }) : undefined} />
        <Kpi label={t("compliance.kpiNonCompliant")} value={n(o.items_non_compliant)} tone={Number(o.items_non_compliant) ? "bad" : "neutral"} />
        <Kpi label={t("compliance.kpiReviews")} value={n(o.reviews_due)} tone={Number(o.reviews_due) ? "warn" : "neutral"} note={Number(o.documents_expiring) ? t("compliance.expiring", { count: Number(o.documents_expiring) }) : undefined} />
        <Kpi label={t("compliance.kpiAccess")} value={o.last_access_review ? day(String(o.last_access_review).slice(0, 10)) : t("compliance.never")} tone={o.access_review_due ? "warn" : "good"} note={o.access_review_due ? t("compliance.reviewDue") : undefined} />
      </dl>
      <p className="text-caption text-neutral-600">{t("compliance.ownWording")}</p>

      <Panel title={t("compliance.registerTitle")} description={t("compliance.registerBody")}>
        {data.items.length === 0 ? <p className="text-body-sm text-neutral-600">{t("compliance.none")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {data.items.map((item) => <ComplianceLine key={item.id} item={item} t={t} context={context} canManage={canManage} owner={item.owner_person_id ? people.get(item.owner_person_id) ?? null : null}
              evidence={item.document_id ? docs.get(item.document_id)?.title ?? null : null} documents={data.documents} people={data.people} />)}
          </ul>
        )}
        {canManage && (
          <details className="border-t border-neutral-200 pt-4">
            <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("compliance.add")}</summary>
            <div className="mt-4">
              <ItemForm t={t} formLabels={formLabels} action={saveComplianceItem.bind(null, null)} people={data.people} documents={data.documents} branches={access.branches} defaultJurisdiction={data.settings?.jurisdiction ?? ""} />
            </div>
          </details>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("compliance.policyTitle")} description={t("compliance.policyBody", { days: alertDays })}>
          {reviewDocs.length === 0 ? <p className="text-body-sm text-neutral-600">{t("compliance.noPolicy")}</p> : (
            <ul className="flex flex-col gap-4 text-body-sm">
              {reviewDocs.map((d) => (
                <li key={d.id} className="flex flex-col gap-2">
                  <span><Link href={href("documents", { doc: d.id })} className="font-medium text-link hover:underline">{d.title}</Link><span className="text-neutral-600"> · {t("docs.reviewDue", { date: day(d.review_on!) })}</span></span>
                  {canManage && (
                    <ActionForm action={reviewDocument.bind(null, d.id)} labels={formLabels} submitLabel={t("compliance.markReviewed")} variant="secondary" connected>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Input id={`rev_done_${d.id}`} name="done_on" type="date" label={t("compliance.reviewedOn")} defaultValue={today} max={today} required />
                        <Input id={`rev_next_${d.id}`} name="next_review_on" type="date" label={t("compliance.nextReview")} />
                      </div>
                      <Input id={`rev_note_${d.id}`} name="note" label={t("compliance.reviewNote")} maxLength={2000} />
                    </ActionForm>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={t("compliance.controlsTitle")} description={t("compliance.controlsBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.controls.map((c) => (
              <li key={c.permission} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="font-medium text-neutral-900">{t.has(`compliance.controls.${c.permission}`) ? t(`compliance.controls.${c.permission}` as "compliance.controls.finance.validate") : c.permission}</span>
                  <span className="block text-neutral-600">{c.roles.map((role) => roleName(role, locale)).join(", ") || "—"}</span>
                </span>
                <Badge tone={c.holders === 0 ? "danger" : c.holders === 1 ? "warning" : "success"}>{t("compliance.holders", { count: c.holders })}</Badge>
              </li>
            ))}
          </ul>
          <p className="text-caption text-neutral-600">{t("compliance.controlsNote")}</p>
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("compliance.retentionTitle")} description={t("compliance.retentionBody")}>
          {data.retention.length === 0 ? <p className="text-body-sm text-neutral-600">{t("compliance.noRetention")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {data.retention.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <span className="font-medium text-neutral-900">{t(`retention.${r.data_category as "members"}`)}{r.description ? ` · ${r.description}` : ""}</span>
                    <span className="block text-neutral-700">{r.keep_years !== null ? t("compliance.keepYears", { count: r.keep_years }) : r.keep_rule} · {t(`after.${r.after_period as "review"}`)}</span>
                    {r.basis && <span className="block text-neutral-600">{r.basis}</span>}
                  </span>
                  {(canManage || access.can("privacy.manage")) && <ActionForm action={removeRetentionRule.bind(null, r.id)} labels={formLabels} submitLabel={t("meetings.remove")} variant="secondary" confirm={t("compliance.removeRule")} connected quiet />}
                </li>
              ))}
            </ul>
          )}
          {(canManage || access.can("privacy.manage")) && (
            <ActionForm action={saveRetentionRule.bind(null, null)} labels={formLabels} submitLabel={t("compliance.addRule")} resetOnSuccess connected>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select id="ret_cat" name="data_category" label={t("compliance.category")} defaultValue="members">
                  {RETENTION_CATEGORIES.map((c) => <option key={c} value={c}>{t(`retention.${c}`)}</option>)}
                </Select>
                <Input id="ret_desc" name="description" label={t("compliance.what")} maxLength={300} />
                <Input id="ret_years" name="keep_years" inputMode="numeric" label={t("compliance.years")} />
                <Input id="ret_rule" name="keep_rule" label={t("compliance.orRule")} helper={t("compliance.orRuleHelper")} maxLength={300} />
                <Select id="ret_after" name="after_period" label={t("compliance.afterwards")} defaultValue="review">
                  {AFTER_PERIOD.map((a) => <option key={a} value={a}>{t(`after.${a}`)}</option>)}
                </Select>
                <Input id="ret_basis" name="basis" label={t("compliance.basis")} maxLength={500} />
              </div>
            </ActionForm>
          )}
          <p className="text-caption text-neutral-600">{t("compliance.retentionNote")}</p>
        </Panel>
        <Panel title={t("compliance.accessTitle")} description={t("compliance.accessBody", { months: Number(o.access_review_months ?? 6) })}>
          {data.reviews.length === 0 ? <p className="text-body-sm text-neutral-600">{t("compliance.noAccessReview")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {data.reviews.map((r) => (
                <li key={r.id} className="py-2">
                  <span className="font-medium text-neutral-900">{day(r.reviewed_at.slice(0, 10))} · {r.by_name}</span>
                  <span className="block text-neutral-600">{t("compliance.reviewFacts", { roles: r.assignments, removed: r.removed })}</span>
                  {r.note && <span className="block text-neutral-700">{r.note}</span>}
                </li>
              ))}
            </ul>
          )}
          {access.can("access.manage") && (
            <ActionForm action={recordAccessReview} labels={formLabels} submitLabel={t("compliance.recordReview")} resetOnSuccess connected>
              <p className="text-body-sm text-neutral-700">{t("compliance.recordReviewBody")} <Link href={href("access")} className="text-link underline">{t("compliance.openRegister")}</Link></p>
              <Input id="acc_note" name="note" label={t("compliance.reviewNote")} maxLength={2000} />
            </ActionForm>
          )}
        </Panel>
      </div>

      {canManage && (
        <Panel title={t("compliance.settingsTitle")}>
          <ActionForm action={saveGovernanceSettings} labels={formLabels} submitLabel={t("docs.save")} connected>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input id="set_jur" name="jurisdiction" label={t("compliance.jurisdiction")} helper={t("compliance.jurisdictionHelper")} defaultValue={data.settings?.jurisdiction ?? ""} maxLength={120} />
              <Input id="set_months" name="access_review_months" inputMode="numeric" label={t("compliance.reviewMonths")} defaultValue={data.settings?.access_review_months ?? 6} required />
              <Input id="set_days" name="alert_days" inputMode="numeric" label={t("compliance.alertDays")} defaultValue={data.settings?.alert_days ?? 30} required />
            </div>
          </ActionForm>
        </Panel>
      )}
    </>
  );
}

function ComplianceLine({ item, t, context, canManage, owner, evidence, documents, people }: {
  item: ComplianceItem; t: T; context: GovContext; canManage: boolean; owner: string | null; evidence: string | null;
  documents: { id: string; title: string }[]; people: { id: string; name: string }[];
}) {
  const { locale, today, formLabels, access } = context;
  const day = (value: string) => formatShortDate(value, locale, "UTC");
  const due = item.status === "retired" || item.status === "not_applicable" ? null : dueSoon(item.next_due_on, today, 30);
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="min-w-0">
          <span className="font-semibold text-neutral-900">{item.title}</span>
          <span className="block text-body-sm text-neutral-600">
            {t(`areas2.${item.area as "tax"}`)}{item.jurisdiction ? ` · ${item.jurisdiction}` : ""}{item.authority ? ` · ${item.authority}` : ""} · {t(`frequencies.${item.frequency as "yearly"}`)}
            {owner ? ` · ${owner}` : ""}
          </span>
          {item.legal_reference && <span className="block text-caption text-neutral-600">{t("compliance.reference", { reference: item.legal_reference })}</span>}
          {item.requirement && <span className="block text-body-sm text-neutral-700">{item.requirement}</span>}
          {evidence && <span className="block text-caption text-neutral-600">{t("compliance.evidence", { title: evidence })}</span>}
        </span>
        <span className="flex flex-wrap gap-2">
          {item.next_due_on && <Badge tone={due === "past" ? "danger" : due === "soon" ? "warning" : "neutral"}>{t("compliance.nextDue", { date: day(item.next_due_on) })}</Badge>}
          <Badge tone={COMPLIANCE_TONE[item.status]}>{t(`complianceStatuses.${item.status as "pending"}`)}</Badge>
        </span>
      </div>
      {canManage && item.status !== "retired" && (
        <details>
          <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("compliance.record")}</summary>
          <div className="mt-3 flex flex-col gap-6">
            <ActionForm action={checkComplianceItem.bind(null, item.id)} labels={formLabels} submitLabel={t("compliance.saveCheck")} connected>
              <div className="grid gap-3 sm:grid-cols-3">
                <Input id={`chk_on_${item.id}`} name="done_on" type="date" label={t("compliance.checkedOn")} defaultValue={today} max={today} required />
                <Select id={`chk_res_${item.id}`} name="result" label={t("compliance.result")} defaultValue="compliant">
                  {CHECK_RESULTS.map((r) => <option key={r} value={r}>{t(`complianceStatuses.${r}`)}</option>)}
                </Select>
                <Select id={`chk_ev_${item.id}`} name="evidence_document_id" label={t("compliance.evidenceField")} defaultValue="">
                  <option value="">—</option>
                  {documents.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
                </Select>
              </div>
              <Input id={`chk_note_${item.id}`} name="note" label={t("compliance.checkNote")} helper={t("compliance.checkNoteHelper")} maxLength={2000} />
            </ActionForm>
            <ItemForm t={t} formLabels={formLabels} action={saveComplianceItem.bind(null, item.id)} people={people} documents={documents} branches={access.branches} item={item} defaultJurisdiction="" />
          </div>
        </details>
      )}
      <DeleteRecord kind="compliance" id={item.id} allowed={canManage} />
    </li>
  );
}

function ItemForm({ t, formLabels, action, people, documents, branches, item, defaultJurisdiction }: {
  t: T; formLabels: GovContext["formLabels"]; action: (formData: FormData) => Promise<import("@/modules/cms/actions").ActionResult>;
  people: { id: string; name: string }[]; documents: { id: string; title: string }[]; branches: { id: string; name: string }[]; item?: ComplianceItem; defaultJurisdiction: string;
}) {
  const k = item?.id ?? "new";
  return (
    <ActionForm action={action} labels={formLabels} submitLabel={item ? t("docs.save") : t("compliance.addItem")} resetOnSuccess={!item} connected>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input id={`ci_title_${k}`} name="title" label={t("compliance.itemTitle")} defaultValue={item?.title} required maxLength={200} />
        <Select id={`ci_area_${k}`} name="area" label={t("compliance.area")} defaultValue={item?.area ?? "registration"}>
          {COMPLIANCE_AREAS.map((a) => <option key={a} value={a}>{t(`areas2.${a}`)}</option>)}
        </Select>
        <Input id={`ci_jur_${k}`} name="jurisdiction" label={t("compliance.jurisdiction")} defaultValue={item?.jurisdiction ?? defaultJurisdiction} maxLength={120} />
        <Input id={`ci_auth_${k}`} name="authority" label={t("compliance.authority")} defaultValue={item?.authority ?? ""} maxLength={160} />
        <Input id={`ci_ref_${k}`} name="legal_reference" label={t("compliance.legalReference")} helper={t("compliance.legalReferenceHelper")} defaultValue={item?.legal_reference ?? ""} maxLength={300} />
        <Select id={`ci_freq_${k}`} name="frequency" label={t("compliance.frequency")} defaultValue={item?.frequency ?? "yearly"}>
          {FREQUENCIES.map((f) => <option key={f} value={f}>{t(`frequencies.${f}`)}</option>)}
        </Select>
        <Input id={`ci_due_${k}`} name="next_due_on" type="date" label={t("compliance.nextDueField")} defaultValue={item?.next_due_on ?? ""} />
        <Select id={`ci_owner_${k}`} name="owner_person_id" label={t("compliance.owner")} defaultValue={item?.owner_person_id ?? ""}>
          <option value="">—</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Select id={`ci_status_${k}`} name="status" label={t("compliance.status")} defaultValue={item?.status ?? "pending"}>
          {COMPLIANCE_STATUSES.map((s) => <option key={s} value={s}>{t(`complianceStatuses.${s}`)}</option>)}
        </Select>
        <Select id={`ci_doc_${k}`} name="document_id" label={t("compliance.evidenceField")} defaultValue={item?.document_id ?? ""}>
          <option value="">—</option>
          {documents.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
        </Select>
        <Select id={`ci_branch_${k}`} name="branch_id" label={t("docs.church")} defaultValue={item?.branch_id ?? ""}>
          <option value="">{t("docs.churchWide")}</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
      </div>
      <Textarea id={`ci_req_${k}`} name="requirement" label={t("compliance.requirement")} helper={t("compliance.requirementHelper")} defaultValue={item?.requirement ?? ""} rows={2} maxLength={4000} />
    </ActionForm>
  );
}

// Risks -----------------------------------------------------------------------------------------------

function RiskFields({ t, risk, people, branches }: { t: T; risk?: Risk; people: { id: string; name: string }[]; branches: { id: string; name: string }[] }) {
  const k = risk?.id ?? "new";
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input id={`rk_title_${k}`} name="title" label={t("risks.title")} defaultValue={risk?.title} required maxLength={200} />
        <Select id={`rk_cat_${k}`} name="category" label={t("risks.category")} defaultValue={risk?.category ?? "operational"}>
          {RISK_CATEGORIES.map((c) => <option key={c} value={c}>{t(`riskCategories.${c}`)}</option>)}
        </Select>
        {!risk && (
          <>
            <Select id={`rk_l_${k}`} name="likelihood" label={t("risks.likelihood")} defaultValue="3">{LEVELS.map((v) => <option key={v} value={v}>{t(`risks.likelihoodLevels.${v as 1}`)}</option>)}</Select>
            <Select id={`rk_i_${k}`} name="impact" label={t("risks.impact")} defaultValue="3">{LEVELS.map((v) => <option key={v} value={v}>{t(`risks.impactLevels.${v as 1}`)}</option>)}</Select>
          </>
        )}
        {risk && <input type="hidden" name="likelihood" value={risk.likelihood} />}
        {risk && <input type="hidden" name="impact" value={risk.impact} />}
        <Select id={`rk_owner_${k}`} name="owner_person_id" label={t("risks.owner")} defaultValue={risk?.owner_person_id ?? ""}>
          <option value="">—</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Input id={`rk_review_${k}`} name="review_on" type="date" label={t("risks.reviewOn")} defaultValue={risk?.review_on ?? ""} />
        <Select id={`rk_branch_${k}`} name="branch_id" label={t("docs.church")} defaultValue={risk?.branch_id ?? ""}>
          <option value="">{t("docs.churchWide")}</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
      </div>
      <Textarea id={`rk_desc_${k}`} name="description" label={t("risks.description")} defaultValue={risk?.description ?? ""} rows={2} maxLength={4000} />
      <Textarea id={`rk_mit_${k}`} name="mitigation" label={t("risks.mitigation")} defaultValue={risk?.mitigation ?? ""} rows={2} maxLength={4000} />
    </>
  );
}

export async function RisksView({ context, data }: { context: GovContext; data: NonNullable<Awaited<ReturnType<typeof loadRisks>>> }) {
  const t = await getTranslations("governance");
  const { locale, today, formLabels, access } = context;
  const canManage = access.can("governance.manage");
  const day = (value: string) => formatShortDate(value, locale, "UTC");
  const people = new Map(data.people.map((p) => [p.id, p.name]));
  const active = data.risks.filter((r) => r.status !== "closed");

  if (data.selected) {
    const r = data.selected;
    const lvl = riskLevel(r.score);
    return (
      <>
        <div><Link href={href("risks")} className={buttonClasses("secondary")}>{t("risks.back")}</Link></div>
        <Panel title={`${r.reference} · ${r.title}`} description={r.description ?? undefined}>
          <div className="flex flex-wrap gap-2">
            <Badge tone={RISK_TONE[lvl]}>{t(`risks.levels.${lvl}`)} · {r.score}</Badge>
            <Badge tone={COMPLIANCE_TONE[r.status]}>{t(`riskStatuses.${r.status as "open"}`)}</Badge>
          </div>
          <dl className="grid gap-x-6 gap-y-3 text-body-sm sm:grid-cols-3">
            <Fact label={t("risks.category")} value={t(`riskCategories.${r.category as "other"}`)} />
            <Fact label={t("risks.likelihood")} value={`${r.likelihood} · ${t(`risks.likelihoodLevels.${r.likelihood as 1}`)}`} />
            <Fact label={t("risks.impact")} value={`${r.impact} · ${t(`risks.impactLevels.${r.impact as 1}`)}`} />
            <Fact label={t("risks.owner")} value={r.owner_person_id ? people.get(r.owner_person_id) ?? null : null} />
            <Fact label={t("risks.reviewOn")} value={r.review_on ? day(r.review_on) : null} />
          </dl>
          {r.mitigation && <div className="flex flex-col gap-1"><p className="text-body-sm font-semibold text-neutral-900">{t("risks.mitigation")}</p><p className="whitespace-pre-line text-body text-neutral-900">{r.mitigation}</p></div>}
        </Panel>
        {canManage && r.status !== "closed" && (
          <Panel title={t("risks.reviewTitle")} description={t("risks.reviewBody")}>
            <ActionForm action={reviewRisk.bind(null, r.id)} labels={formLabels} submitLabel={t("risks.saveReview")} connected>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select id="rv_l" name="likelihood" label={t("risks.likelihood")} defaultValue={String(r.likelihood)}>{LEVELS.map((v) => <option key={v} value={v}>{t(`risks.likelihoodLevels.${v as 1}`)}</option>)}</Select>
                <Select id="rv_i" name="impact" label={t("risks.impact")} defaultValue={String(r.impact)}>{LEVELS.map((v) => <option key={v} value={v}>{t(`risks.impactLevels.${v as 1}`)}</option>)}</Select>
                <Select id="rv_s" name="status" label={t("risks.status")} defaultValue={r.status}>{RISK_STATUSES.map((s) => <option key={s} value={s}>{t(`riskStatuses.${s}`)}</option>)}</Select>
                <Input id="rv_next" name="next_review_on" type="date" label={t("risks.nextReview")} />
              </div>
              <Input id="rv_note" name="note" label={t("risks.reviewNote")} helper={t("risks.reviewNoteHelper")} maxLength={2000} />
            </ActionForm>
          </Panel>
        )}
        <Panel title={t("risks.historyTitle")}>
          <ol className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.reviews.map((v) => (
              <li key={v.id} className="py-2">
                <span className="font-medium text-neutral-900">{day(v.reviewed_on)} · {v.by_name}</span>
                <span className="block text-neutral-600">{t("risks.assessment", { likelihood: v.likelihood, impact: v.impact, score: v.likelihood * v.impact })} · {t(`riskStatuses.${v.status as "open"}`)}</span>
                {v.note && <span className="block text-neutral-700">{v.note}</span>}
              </li>
            ))}
          </ol>
        </Panel>
        {canManage && r.status !== "closed" && (
          <Panel title={t("docs.editTitle")}>
            <ActionForm action={saveRisk.bind(null, r.id)} labels={formLabels} submitLabel={t("docs.save")} connected>
              <RiskFields t={t} risk={r} people={data.people} branches={access.branches} />
            </ActionForm>
          </Panel>
        )}
        <DeleteRecord kind="risk" id={r.id} allowed={canManage} redirectTo="/app/governance?tab=risks" />
      </>
    );
  }

  const grid = new Map<string, number>();
  for (const r of active) grid.set(`${r.likelihood}-${r.impact}`, (grid.get(`${r.likelihood}-${r.impact}`) ?? 0) + 1);
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("risks.kpiOpen")} value={formatNumber(active.length, locale)} />
        <Kpi label={t("risks.kpiHigh")} value={formatNumber(active.filter((r) => r.score >= 12).length, locale)} tone={active.some((r) => r.score >= 12) ? "bad" : "neutral"} />
        <Kpi label={t("risks.kpiReview")} value={formatNumber(active.filter((r) => r.review_on && r.review_on <= today).length, locale)} tone={active.some((r) => r.review_on && r.review_on <= today) ? "warn" : "neutral"} />
        <Kpi label={t("risks.kpiNoOwner")} value={formatNumber(active.filter((r) => !r.owner_person_id).length, locale)} />
      </dl>
      <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <Panel title={t("risks.matrixTitle")} description={t("risks.matrixBody")}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-64 border-separate border-spacing-1 text-center text-body-sm">
              <caption className="sr-only">{t("risks.matrixTitle")}</caption>
              <thead><tr><th scope="col" className="text-caption font-normal text-neutral-600">{t("risks.lShort")} \ {t("risks.iShort")}</th>{LEVELS.map((i) => <th key={i} scope="col" className="text-caption font-medium text-neutral-700">{i}</th>)}</tr></thead>
              <tbody>
                {[...LEVELS].reverse().map((l) => (
                  <tr key={l}>
                    <th scope="row" className="text-caption font-medium text-neutral-700">{l}</th>
                    {LEVELS.map((i) => {
                      const tone = riskLevel(l * i);
                      const cls = { low: "bg-success-soft text-success-ink", medium: "bg-info-soft text-info-ink", high: "bg-warning-soft text-warning-ink", critical: "bg-danger-soft text-danger-ink" }[tone];
                      return <td key={i} className={`h-10 rounded font-semibold tabular-nums ${cls}`}>{grid.get(`${l}-${i}`) ?? ""}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title={t("risks.registerTitle")} className="xl:col-span-2">
          {data.risks.length === 0 ? <p className="text-body-sm text-neutral-600">{t("risks.none")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {data.risks.map((r) => {
                const lvl = riskLevel(r.score);
                return (
                  <li key={r.id}>
                    <Link href={href("risks", { risk: r.id })} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-3 hover:bg-neutral-50">
                      <span className="min-w-0">
                        <span className="font-semibold text-neutral-900">{r.title}</span>
                        <span className="block text-body-sm text-neutral-600">{r.reference} · {t(`riskCategories.${r.category as "other"}`)}{r.owner_person_id ? ` · ${people.get(r.owner_person_id) ?? ""}` : ""}</span>
                      </span>
                      <span className="flex flex-wrap gap-2">
                        {r.review_on && r.review_on <= today && r.status !== "closed" && <Badge tone="warning">{t("risks.reviewDue")}</Badge>}
                        <Badge tone={RISK_TONE[lvl]}>{t(`risks.levels.${lvl}`)} · {r.score}</Badge>
                        <Badge tone={COMPLIANCE_TONE[r.status]}>{t(`riskStatuses.${r.status as "open"}`)}</Badge>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
      {canManage && (
        <Panel title={t("risks.newTitle")}>
          <ActionForm action={saveRisk.bind(null, null)} labels={formLabels} submitLabel={t("risks.create")} redirectTo={href("risks", { risk: "{id}" })} connected>
            <RiskFields t={t} people={data.people} branches={access.branches} />
          </ActionForm>
        </Panel>
      )}
    </>
  );
}

// Assets ----------------------------------------------------------------------------------------------

function AssetFields({ t, asset, data, branches }: { t: T; asset?: Asset; data: NonNullable<Awaited<ReturnType<typeof loadAssets>>>; branches: { id: string; name: string }[] }) {
  const k = asset?.id ?? "new";
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Input id={`as_name_${k}`} name="name" label={t("assets.name")} defaultValue={asset?.name} required maxLength={160} />
      <Select id={`as_cat_${k}`} name="category" label={t("assets.category")} defaultValue={asset?.category ?? "building"}>{ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{t(`assetCategories.${c}`)}</option>)}</Select>
      <Select id={`as_branch_${k}`} name="branch_id" label={t("docs.church")} defaultValue={asset?.branch_id ?? (branches.length === 1 ? branches[0].id : "")}>
        <option value="">{t("docs.churchWide")}</option>
        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </Select>
      <Input id={`as_loc_${k}`} name="location" label={t("assets.location")} defaultValue={asset?.location ?? ""} maxLength={300} />
      <Select id={`as_own_${k}`} name="ownership" label={t("assets.ownership")} defaultValue={asset?.ownership ?? "owned"}>{OWNERSHIP.map((o) => <option key={o} value={o}>{t(`ownership.${o}`)}</option>)}</Select>
      <Input id={`as_title_${k}`} name="title_reference" label={t("assets.titleReference")} helper={t("assets.titleReferenceHelper")} defaultValue={asset?.title_reference ?? ""} maxLength={200} />
      <Select id={`as_doc_${k}`} name="ownership_document_id" label={t("assets.ownershipDocument")} defaultValue={asset?.ownership_document_id ?? ""}>
        <option value="">—</option>
        {data.documents.map((d) => <option key={d.id} value={d.id}>{d.reference} · {d.title}</option>)}
      </Select>
      <Input id={`as_acq_${k}`} name="acquired_on" type="date" label={t("assets.acquired")} defaultValue={asset?.acquired_on ?? ""} />
      <div className="grid grid-cols-2 gap-3">
        <Input id={`as_val_${k}`} name="value" inputMode="decimal" label={t("assets.value")} defaultValue={asset?.value ?? ""} />
        <Select id={`as_cur_${k}`} name="currency" label={t("assets.currency")} defaultValue={asset?.currency ?? ""}><option value="">—</option><option value="USD">USD</option><option value="CDF">CDF</option></Select>
      </div>
      <Input id={`as_valued_${k}`} name="valued_on" type="date" label={t("assets.valuedOn")} defaultValue={asset?.valued_on ?? ""} />
      <Input id={`as_ins_${k}`} name="insurance_expires_on" type="date" label={t("assets.insurance")} defaultValue={asset?.insurance_expires_on ?? ""} />
      <Select id={`as_cond_${k}`} name="condition" label={t("assets.condition")} defaultValue={asset?.condition ?? "good"}>{CONDITIONS.map((c) => <option key={c} value={c}>{t(`conditions.${c}`)}</option>)}</Select>
      <Select id={`as_status_${k}`} name="status" label={t("assets.status")} defaultValue={asset?.status ?? "in_use"}>{ASSET_STATUSES.map((s) => <option key={s} value={s}>{t(`assetStatuses.${s}`)}</option>)}</Select>
      <Select id={`as_resp_${k}`} name="responsible_person_id" label={t("assets.responsible")} defaultValue={asset?.responsible_person_id ?? ""}>
        <option value="">—</option>
        {data.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </Select>
      <Select id={`as_res_${k}`} name="resource_id" label={t("assets.resource")} helper={t("assets.resourceHelper")} defaultValue={asset?.resource_id ?? ""}>
        <option value="">—</option>
        {data.resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </Select>
      <div className="sm:col-span-2 lg:col-span-3">
        <Textarea id={`as_desc_${k}`} name="description" label={t("assets.description")} defaultValue={asset?.description ?? ""} rows={2} maxLength={2000} />
      </div>
    </div>
  );
}

export async function AssetsView({ context, data }: { context: GovContext; data: NonNullable<Awaited<ReturnType<typeof loadAssets>>> }) {
  const t = await getTranslations("governance");
  const { locale, today, formLabels, access } = context;
  const governance = access.can("governance.manage");
  const facilityBranches = access.branchesFor("facilities.manage");
  const writable = (asset: Asset | null) => governance || (asset?.branch_id ? facilityBranches.some((b) => b.id === asset.branch_id) : false);
  const branches = governance ? access.branches : facilityBranches;
  const day = (value: string) => formatShortDate(value, locale, "UTC");
  const people = new Map(data.people.map((p) => [p.id, p.name]));
  const money = (value: number | null, currency: "USD" | "CDF" | null) => (value !== null && currency ? formatMoney(value, currency, locale) : null);

  if (data.selected) {
    const a = data.selected;
    const resource = a.resource_id ? data.resources.find((r) => r.id === a.resource_id) : null;
    const doc = a.ownership_document_id ? data.documents.find((d) => d.id === a.ownership_document_id) : null;
    const ins = dueSoon(a.insurance_expires_on, today, 30);
    return (
      <>
        <div><Link href={href("assets")} className={buttonClasses("secondary")}>{t("assets.back")}</Link></div>
        <Panel title={`${a.reference} · ${a.name}`} description={a.description ?? undefined}>
          <div className="flex flex-wrap gap-2">
            <Badge tone={COMPLIANCE_TONE[a.status]}>{t(`assetStatuses.${a.status as "in_use"}`)}</Badge>
            <Badge tone={a.condition === "good" ? "success" : a.condition === "fair" ? "info" : "warning"}>{t(`conditions.${a.condition as "good"}`)}</Badge>
            {ins && a.status !== "disposed" && <Badge tone={ins === "past" ? "danger" : "warning"}>{t("assets.insuranceDue", { date: day(a.insurance_expires_on!) })}</Badge>}
          </div>
          <dl className="grid gap-x-6 gap-y-3 text-body-sm sm:grid-cols-3">
            <Fact label={t("assets.category")} value={t(`assetCategories.${a.category as "building"}`)} />
            <Fact label={t("docs.church")} value={a.branch_id ? access.branches.find((b) => b.id === a.branch_id)?.name ?? null : t("docs.churchWide")} />
            <Fact label={t("assets.location")} value={a.location} />
            <Fact label={t("assets.ownership")} value={t(`ownership.${a.ownership as "owned"}`)} />
            <Fact label={t("assets.titleReference")} value={a.title_reference} />
            <Fact label={t("assets.ownershipDocument")} value={doc ? `${doc.reference} · ${doc.title}` : null} />
            <Fact label={t("assets.acquired")} value={a.acquired_on ? day(a.acquired_on) : null} />
            <Fact label={t("assets.value")} value={money(a.value, a.currency) ? `${money(a.value, a.currency)}${a.valued_on ? ` (${day(a.valued_on)})` : ""}` : null} />
            <Fact label={t("assets.responsible")} value={a.responsible_person_id ? people.get(a.responsible_person_id) ?? null : null} />
            <Fact label={t("assets.resource")} value={resource?.name ?? null} />
            {a.disposed_on && <Fact label={t("assets.disposedOn")} value={day(a.disposed_on)} />}
          </dl>
          {a.branch_id && <Link href={`/app/assets/${a.id}`} className="w-max text-body-sm text-link underline">{t("assets.openUpkeep")}</Link>}
          {doc && <Link href={href("documents", { doc: doc.id })} className="w-max text-body-sm text-link underline">{t("assets.openDocument")}</Link>}
        </Panel>
        {resource && (
          <Panel title={t("assets.maintenanceTitle")} description={t("assets.maintenanceBody")}>
            {data.maintenance.length === 0 ? <p className="text-body-sm text-neutral-600">{t("assets.noMaintenance")}</p> : (
              <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
                {data.maintenance.map((m) => (
                  <li key={m.id} className="py-2">
                    <span className="font-medium text-neutral-900">{m.description}</span>
                    <span className="block text-neutral-600">{m.done_on ? t("assets.doneOn", { date: day(m.done_on) }) : m.due_on ? t("assets.dueOn", { date: day(m.due_on) }) : ""}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/app/attendance/facilities" className="w-max text-body-sm text-link underline">{t("assets.openFacilities")}</Link>
          </Panel>
        )}
        <Panel title={t("assets.historyTitle")}>
          {data.events.length === 0 ? <p className="text-body-sm text-neutral-600">{t("assets.noEvents")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {data.events.map((e) => (
                <li key={e.id} className="py-2">
                  <span className="font-medium text-neutral-900">{day(e.occurred_on)} · {t(`assetEvents.${e.kind as "note"}`)}</span>
                  <span className="block text-neutral-700">{e.description}{money(e.cost, e.currency) ? ` · ${money(e.cost, e.currency)}` : ""}</span>
                  <span className="block text-caption text-neutral-600">{e.by_name}</span>
                </li>
              ))}
            </ul>
          )}
          {writable(a) && a.status !== "disposed" && (
            <ActionForm action={addAssetEvent.bind(null, a.id)} labels={formLabels} submitLabel={t("assets.addEvent")} resetOnSuccess connected>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Select id="ev_kind" name="kind" label={t("assets.eventKind")} defaultValue="maintenance">{ASSET_EVENT_KINDS.map((k) => <option key={k} value={k}>{t(`assetEvents.${k}`)}</option>)}</Select>
                <Input id="ev_on" name="occurred_on" type="date" label={t("assets.eventDate")} defaultValue={today} max={today} required />
                <Input id="ev_cost" name="cost" inputMode="decimal" label={t("assets.cost")} />
                <Select id="ev_cur" name="currency" label={t("assets.currency")} defaultValue=""><option value="">—</option><option value="USD">USD</option><option value="CDF">CDF</option></Select>
              </div>
              <Input id="ev_desc" name="description" label={t("assets.eventDescription")} required maxLength={2000} />
            </ActionForm>
          )}
        </Panel>
        {writable(a) && a.status !== "disposed" && (
          <Panel title={t("docs.editTitle")} description={t("assets.editBody")}>
            <ActionForm action={saveAsset.bind(null, a.id)} labels={formLabels} submitLabel={t("docs.save")} connected>
              <AssetFields t={t} asset={a} data={data} branches={branches} />
            </ActionForm>
          </Panel>
        )}
        <DeleteRecord kind="asset" id={a.id} allowed={access.can("governance.manage")} redirectTo="/app/governance?tab=assets" />
      </>
    );
  }

  const live = data.assets.filter((a) => a.status !== "disposed");
  const totals = new Map<string, number>();
  for (const a of live) if (a.value !== null && a.currency) totals.set(a.currency, (totals.get(a.currency) ?? 0) + a.value);
  const insurance = live.filter((a) => dueSoon(a.insurance_expires_on, today, 30)).length;
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("assets.kpiAssets")} value={formatNumber(live.length, locale)} />
        <Kpi label={t("assets.kpiValue")} value={[...totals.entries()].map(([c, v]) => formatMoney(v, c as "USD" | "CDF", locale)).join(" · ") || "—"} note={t("assets.kpiValueNote")} />
        <Kpi label={t("assets.kpiInsurance")} value={formatNumber(insurance, locale)} tone={insurance ? "warn" : "neutral"} />
        <Kpi label={t("assets.kpiRepair")} value={formatNumber(live.filter((a) => a.status === "under_repair" || a.condition === "poor" || a.condition === "out_of_service").length, locale)} />
      </dl>
      <Panel title={t("assets.registerTitle")} description={t("assets.registerBody")}>
        {data.assets.length === 0 ? <p className="text-body-sm text-neutral-600">{t("assets.none")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {data.assets.map((a) => (
              <li key={a.id}>
                <Link href={href("assets", { asset: a.id })} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-3 hover:bg-neutral-50">
                  <span className="min-w-0">
                    <span className="font-semibold text-neutral-900">{a.name}</span>
                    <span className="block text-body-sm text-neutral-600">{a.reference} · {t(`assetCategories.${a.category as "building"}`)} · {t(`ownership.${a.ownership as "owned"}`)}{a.location ? ` · ${a.location}` : ""}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    {money(a.value, a.currency) && <span className="text-body-sm font-medium text-neutral-900 tabular-nums">{money(a.value, a.currency)}</span>}
                    <Badge tone={COMPLIANCE_TONE[a.status]}>{t(`assetStatuses.${a.status as "in_use"}`)}</Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {branches.length > 0 || governance ? (
        <Panel title={t("assets.newTitle")} description={t("assets.newBody")}>
          <ActionForm action={saveAsset.bind(null, null)} labels={formLabels} submitLabel={t("assets.create")} redirectTo={href("assets", { asset: "{id}" })} connected>
            <AssetFields t={t} data={data} branches={branches} />
          </ActionForm>
        </Panel>
      ) : null}
    </>
  );
}

function Fact({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex flex-col">
      <dt className="text-neutral-600">{label}</dt>
      <dd className="break-words text-neutral-900">{value ?? "—"}</dd>
    </div>
  );
}
