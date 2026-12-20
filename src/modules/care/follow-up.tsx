import { getTranslations } from "next-intl/server";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { StatTile } from "@/components/ui/stat-tile";
import { Badge } from "@/components/ui/status-chip";
import { formatLongDate, formatNumber } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import { oneOf } from "@/modules/operations/model";
import { saveRule, setReferralStatus, setReminderStatus } from "./actions";
import { REFERRAL_KINDS, RULE_TRIGGERS } from "./model";
import { loadCareFollowUp } from "./queries";

/** Totals, reminders, referrals and rules of the pastoral desk. Each part shows only to those who may see it. */
export async function CareFollowUp({ access, locale, today }: { access: MembersAccess; locale: Parameters<typeof formatNumber>[1]; today: string }) {
  const [t, formLabels, data] = await Promise.all([getTranslations("care.followUp"), getFormLabels(), loadCareFollowUp(access)]);
  if (!data) return null;
  const n = (value: number) => formatNumber(value, locale);
  const canTeam = access.can("care.prayer.manage") || access.can("care.cases.open");
  const canRules = access.can("care.rules.manage");
  const totals = data.totals;
  const month = (value: string) => new Intl.DateTimeFormat(locale, { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(`${value}-01T00:00:00Z`));

  return (
    <>
      {totals && totals.branches > 0 && (
        <Panel title={t("totals.title")} description={t("totals.body")}>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4">
            <StatTile label={t("totals.cases")} value={n(totals.cases_open)} context={t("totals.casesDue", { count: totals.cases_follow_up_due })} noDataLabel="—" />
            <StatTile label={t("totals.prayer")} value={n(totals.prayer_pending)} context={t("totals.prayerProgress", { count: totals.prayer_in_progress })} noDataLabel="—" />
            <StatTile label={t("totals.appointments")} value={n(totals.appointments_upcoming)} context={t("totals.appointmentsRequested", { count: totals.appointments_requested })} noDataLabel="—" />
            <StatTile label={t("totals.reminders")} value={n(totals.reminders_open)} context={t("totals.remindersLate", { count: totals.reminders_overdue })} noDataLabel="—" />
            <StatTile label={t("totals.disciples")} value={n(totals.disciples_active)} context={t("totals.disciplesDone", { count: totals.disciples_completed })} noDataLabel="—" />
            <StatTile label={t("totals.groups")} value={n(totals.groups)} noDataLabel="—" />
            <StatTile label={t("totals.referrals")} value={n(totals.referrals_open)} noDataLabel="—" />
          </dl>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-sm">
              <caption className="pb-2 text-left font-semibold text-neutral-900">{t("totals.trend")}</caption>
              <thead>
                <tr className="text-neutral-600">
                  <th scope="col" className="py-1 pr-4 font-medium">{t("totals.month")}</th>
                  {totals.trend.map((row) => (
                    <th key={row.month} scope="col" className="py-1 pr-4 font-medium tabular-nums">{month(row.month)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-neutral-900 tabular-nums">
                <tr>
                  <th scope="row" className="py-1 pr-4 font-medium">{t("totals.opened")}</th>
                  {totals.trend.map((row) => (
                    <td key={row.month} className="py-1 pr-4">{n(row.opened)}</td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className="py-1 pr-4 font-medium">{t("totals.resolved")}</th>
                  {totals.trend.map((row) => (
                    <td key={row.month} className="py-1 pr-4">{n(row.resolved)}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {canTeam && (
        <Panel title={t("reminders.title", { count: data.reminders.length })} description={t("reminders.body")}>
          {data.reminders.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("reminders.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {data.reminders.map((row) => (
                <li key={row.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
                  <div className="flex min-w-0 flex-col gap-1 sm:flex-1">
                    <p className="text-body font-medium text-neutral-900">{row.person}</p>
                    <p className="text-body-sm text-neutral-600">
                      {t(`triggers.${oneOf(RULE_TRIGGERS, row.trigger, "new_member")}`)} · {formatLongDate(row.due_on, locale, "UTC")}
                    </p>
                  </div>
                  {row.due_on < today && <Badge tone="danger">{t("reminders.late")}</Badge>}
                  {row.restricted && <Badge tone="warning">{t("reminders.yours")}</Badge>}
                  <ActionForm action={setReminderStatus.bind(null, row.id, "done")} labels={formLabels} submitLabel={t("reminders.done")} variant="secondary" connected quiet />
                  <ActionForm action={setReminderStatus.bind(null, row.id, "dismissed")} labels={formLabels} submitLabel={t("reminders.dismiss")} variant="ghost" connected quiet />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {canTeam && data.referrals.length > 0 && (
        <Panel title={t("referrals.title", { count: data.referrals.length })} description={t("referrals.body")}>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {data.referrals.map((row) => {
              const kind = oneOf(REFERRAL_KINDS, row.kind, "follow_up");
              return (
                <li key={row.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <p className="text-body font-medium text-neutral-900">{row.person}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={kind === "confidential" ? "warning" : "info"}>{t(`referrals.kinds.${kind}`)}</Badge>
                    <Badge tone="neutral">{t(row.status === "taken" ? "referrals.taken" : "referrals.open")}</Badge>
                    <p className="text-body-sm text-neutral-600">{formatLongDate(row.created_at.slice(0, 10), locale, "UTC")}</p>
                  </div>
                  {row.message && <p className="whitespace-pre-line text-body text-neutral-900">{row.message}</p>}
                  <div className="flex flex-wrap items-start gap-3">
                    {row.status === "open" && <ActionForm action={setReferralStatus.bind(null, row.id, "taken")} labels={formLabels} submitLabel={t("referrals.take")} connected quiet />}
                    <ActionForm action={setReferralStatus.bind(null, row.id, "closed")} labels={formLabels} submitLabel={t("referrals.close")} variant="ghost" confirm={t("referrals.closeConfirm")} connected quiet />
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      {canRules && (
        <Panel title={t("rules.title")} description={t("rules.body")}>
          <Notice tone="info">{t("rules.promise")}</Notice>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {RULE_TRIGGERS.map((trigger) => {
              const rule = data.rules.get(trigger);
              return (
                <li key={trigger} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 flex-1 text-body font-medium text-neutral-900">{t(`triggers.${trigger}`)}</p>
                    <Badge tone={rule?.enabled ? "success" : "neutral"}>{t(rule?.enabled ? "rules.on" : "rules.off")}</Badge>
                  </div>
                  <p className="text-body-sm text-neutral-600">{t(`rules.what.${trigger}`)}</p>
                  <ActionForm action={saveRule.bind(null, trigger)} labels={formLabels} submitLabel={t("rules.save")} variant="secondary" connected quiet>
                    <div className="grid gap-4 md:grid-cols-2">
                      <Select id={`on_${trigger}`} name="enabled" label={t("rules.state")} defaultValue={rule?.enabled ? "on" : "off"}>
                        <option value="on">{t("rules.on")}</option>
                        <option value="off">{t("rules.off")}</option>
                      </Select>
                      {trigger === "follow_up_deadline" ? (
                        <input type="hidden" name="days_after" value="0" />
                      ) : (
                        <Input id={`days_${trigger}`} name="days_after" type="number" inputMode="numeric" min={0} max={90} label={t("rules.days")} defaultValue={rule?.days_after ?? 3} required />
                      )}
                    </div>
                  </ActionForm>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
    </>
  );
}
