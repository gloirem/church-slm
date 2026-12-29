import { Input, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { RequestFiles } from "@/modules/finance/request-files";
import { fdate } from "@/modules/interviews/model";
import { attachReceipt, completePayment, payAid, readReceipt } from "./actions";
import { isPaid, missingOn } from "./fund";
import { MODES, type SocialFund } from "./model";

type T = (key: string, values?: Record<string, string | number>) => string;
export interface TrailFile { id: string; aid_id: string; name: string; added_by_name: string | null; created_at: string }
export interface TrailChange { id: string; aid_id: string; field: string; old_value: string | null; new_value: string | null; changed_by_name: string | null; created_at: string }

const money = (value: number, currency: string) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: currency === "CDF" ? 0 : 2 }).format(value)}\u00a0${currency === "USD" ? "$" : "FC"}`;

/** Who received it, the receipt and the signed acknowledgement: asked when paying. */
export function PaidToFields({ id, t, paidTo = "" }: { id: string; t: T; paidTo?: string }) {
  return (
    <>
      <Input id={`${id}_to`} name="paid_to" label={t("tools.pay.paidTo")} maxLength={160} defaultValue={paidTo} />
      <label className="flex items-center gap-2 self-end pb-2.5 text-body-sm"><input type="checkbox" name="acknowledged" className="size-5 shrink-0" /> {t("tools.pay.acknowledged")}</label>
    </>
  );
}

/** The treasurer pays a granted aid, seeing first what the heading still holds. */
export function PayForm({ aid, fund, today, formLabels, t, paidTo }: { aid: { id: string; kind: string; heading: string; currency: string | null; amount: number | null; mode: string | null }; fund: SocialFund | null; today: string; formLabels: ActionFormLabels; t: T; paidTo?: string | null }) {
  const cash = aid.kind === "cash";
  const currency = (aid.currency ?? "USD") as "USD" | "CDF";
  const room = fund?.available[aid.heading as keyof SocialFund["available"]]?.[currency] ?? null;
  const short = cash && room !== null && room < Number(aid.amount) - 0.005;
  return (
    <ActionForm action={payAid.bind(null, aid.id)} labels={formLabels} submitLabel={cash ? t("aids.pay") : t("aids.handOver")} variant="secondary" connected>
      {cash && room !== null && (
        <p className={short ? "text-body-sm font-semibold text-danger-ink" : "text-body-sm text-neutral-700"}>
          {t("tools.pay.room", { heading: t(`headings.${aid.heading}`), amount: money(room, currency) })}{short ? ` ${t("tools.pay.short")}` : ""}
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        <Input id={`po_${aid.id}`} name="paid_on" type="date" label={t("fields.date")} defaultValue={today} max={today} required />
        <Select id={`pm_${aid.id}`} name="mode" label={t("fields.mode")} defaultValue={aid.mode ?? "cash"}>
          {MODES.map((mode) => <option key={mode} value={mode}>{t(`modes.${mode}`)}</option>)}
        </Select>
        <Input id={`pr_${aid.id}`} name="receipt" label={t("fields.receipt")} maxLength={120} />
        <PaidToFields id={`pt_${aid.id}`} t={t} paidTo={paidTo ?? ""} />
      </div>
    </ActionForm>
  );
}

/** After the payment: what is missing, the photos of the receipt, and the corrections made since. */
export function PaymentTrail({ aid, files, changes, people, canEdit, formLabels, t }: {
  aid: { id: string; case_id: string | null; status: string; kind: string; description: string; beneficiary_id: string | null; receipt: string | null; paid_to: string | null; acknowledged: boolean };
  files: TrailFile[];
  changes: TrailChange[];
  people: { id: string; full_name: string; archived_at?: string | null }[];
  canEdit: boolean;
  formLabels: ActionFormLabels;
  t: T;
}) {
  if (!isPaid(aid)) return null;
  const missing = missingOn(aid);
  const mine = files.filter((file) => file.aid_id === aid.id);
  const log = changes.filter((change) => change.aid_id === aid.id);
  const nameOf = new Map(people.map((row) => [row.id, row.full_name]));
  const shown = (field: string, value: string | null) => (field === "beneficiary" ? (nameOf.get(value ?? "") ?? "—") : field === "acknowledged" ? t(value === "true" ? "tools.yes" : "tools.no") : value || "—");
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-center gap-1.5 text-caption text-neutral-600">
        {missing.length > 0 ? <Badge tone="danger">{t("tools.trail.missing", { list: missing.map((key) => t(`tools.trail.fields.${key}`).toLowerCase()).join(", ") })}</Badge> : <Badge tone="success">{t("tools.trail.traced")}</Badge>}
        <Badge tone={aid.acknowledged ? "success" : "neutral"}>{t(aid.acknowledged ? "tools.trail.signed" : "tools.trail.unsigned")}</Badge>
        {aid.paid_to && <span>{t("tools.trail.paidTo", { name: aid.paid_to })}</span>}
      </p>
      <details>
        <summary className="cursor-pointer text-caption font-medium text-link">{canEdit ? t("tools.trail.complete") : t("tools.trail.see")}{mine.length > 0 ? ` · ${t("tools.trail.photos", { count: mine.length })}` : ""}</summary>
        <div className="mt-3 flex flex-col gap-4 rounded-xl border border-neutral-200 p-4">
          <RequestFiles
            requestId={aid.id}
            files={mine.map((file) => ({ id: file.id, name: file.name, detail: [file.added_by_name, fdate(file.created_at.slice(0, 10))].filter(Boolean).join(" · ") }))}
            canAdd={canEdit && mine.length < 4}
            attach={attachReceipt}
            read={readReceipt}
            labels={{ title: t("tools.trail.photoTitle"), none: t("tools.trail.photoNone"), add: t("tools.trail.photoAdd"), saving: t("tools.trail.photoSaving"), failed: t("tools.trail.photoFailed"), open: t("tools.trail.photoOpen"), close: t("tools.trail.photoClose") }}
          />
          {canEdit && (
            <ActionForm action={completePayment.bind(null, aid.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
              <div className="grid gap-3 md:grid-cols-2">
                {aid.case_id ? (
                  <input type="hidden" name="beneficiary_id" value={aid.beneficiary_id ?? ""} />
                ) : (
                  <Select id={`tr_b_${aid.id}`} name="beneficiary_id" label={t("disburse.beneficiary")} defaultValue={aid.beneficiary_id ?? ""}>
                    <option value="">—</option>
                    {people.filter((row) => !row.archived_at || row.id === aid.beneficiary_id).map((row) => <option key={row.id} value={row.id}>{row.full_name}</option>)}
                  </Select>
                )}
                <Input id={`tr_d_${aid.id}`} name="description" label={t("fields.description")} minLength={10} maxLength={600} defaultValue={aid.description} required />
                <Input id={`tr_r_${aid.id}`} name="receipt" label={t("fields.receipt")} maxLength={120} defaultValue={aid.receipt ?? ""} />
                <Input id={`tr_t_${aid.id}`} name="paid_to" label={t("tools.pay.paidTo")} maxLength={160} defaultValue={aid.paid_to ?? ""} />
              </div>
              {!aid.acknowledged && <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="acknowledged" className="size-5 shrink-0" /> {t("tools.pay.acknowledged")}</label>}
              <p className="text-caption text-neutral-600">{t("tools.trail.kept")}</p>
            </ActionForm>
          )}
          {log.length > 0 && (
            <ul className="flex flex-col gap-1.5 text-caption text-neutral-700">
              {log.map((change) => <li key={change.id}><b>{t(`tools.trail.fields.${change.field}`)}</b> : « {shown(change.field, change.old_value)} » → « {shown(change.field, change.new_value)} » · {change.changed_by_name ?? "—"}, {fdate(change.created_at.slice(0, 10))}</li>)}
            </ul>
          )}
        </div>
      </details>
    </div>
  );
}
