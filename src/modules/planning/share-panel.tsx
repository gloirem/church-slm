import { getTranslations } from "next-intl/server";
import { Input, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { formatLongDate } from "@/lib/format";
import type { Church } from "@/lib/tenant/types";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { shareAgenda, stopSharing } from "./actions";
import type { AgendaLine } from "./model";
import type { AgendaShare } from "./queries";
import { SendAgenda } from "./send-agenda";

const ACCESS = ["full", "book", "busy"] as const;
const accessOf = (share: AgendaShare) => (share.detail === "busy" ? "busy" : share.canBook ? "book" : "full");

/** Whom my agenda is shared with, what each sees, and the agenda as a message for the others. */
export async function SharePanel({ entries, shares, accounts, me, church, locale, today, formLabels }: {
  entries: AgendaLine[]; shares: AgendaShare[]; accounts: { id: string; name: string; staff: boolean }[]; me: string | null; church: Church; locale: Locale; today: string; formLabels: ActionFormLabels;
}) {
  const t = await getTranslations("planning");
  const free = accounts.filter((account) => account.id !== me && !shares.some((share) => share.profileId === account.id));
  const fields = (id: string, share?: AgendaShare) => (
    <div className="grid gap-4 md:grid-cols-2">
      <Select id={`${id}_access`} name="access" label={t("share.access")} defaultValue={share ? accessOf(share) : "full"}>
        {ACCESS.map((value) => <option key={value} value={value}>{t(`share.levels.${value}`)}</option>)}
      </Select>
      <Input id={`${id}_until`} name="until" type="date" min={today} label={t("share.until")} optionalLabel={t("optional")} defaultValue={share?.until ?? ""} />
    </div>
  );
  return (
    <Panel title={t("share.title")} description={t("share.body")}>
      {shares.length === 0 ? (
        <p className="text-body-sm text-neutral-600">{t("share.none")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-neutral-200">
          {shares.map((share) => {
            const over = share.until !== null && share.until < today;
            return (
              <li key={share.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-body font-semibold text-neutral-900">{share.name}</p>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone={accessOf(share) === "busy" ? "neutral" : "info"}>{t(`share.levels.${accessOf(share)}`)}</Badge>
                      {share.until && <Badge tone={over ? "warning" : "neutral"}>{t(over ? "share.over" : "share.untilDay", { date: formatLongDate(share.until, locale, "UTC") })}</Badge>}
                    </div>
                  </div>
                  <ActionForm action={stopSharing.bind(null, share.id)} labels={formLabels} submitLabel={t("share.stop")} variant="ghost" confirm={t("share.stopConfirm", { name: share.name })} connected quiet />
                </div>
                <details>
                  <summary className="flex min-h-9 w-max cursor-pointer items-center text-body-sm font-semibold text-link">{t("share.change")}</summary>
                  <div className="mt-2">
                    <ActionForm action={shareAgenda} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                      <input type="hidden" name="profile" value={share.profileId} />
                      {fields(`sh_${share.id}`, share)}
                    </ActionForm>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
      <ActionForm action={shareAgenda} labels={formLabels} submitLabel={t("share.submit")} connected resetOnSuccess>
        <Select id="share_profile" name="profile" label={t("share.who")} helper={t("share.whoHelper")} defaultValue="" required>
          <option value="" disabled>—</option>
          {(["staff", "members"] as const).map((group) => {
            const rows = free.filter((account) => account.staff === (group === "staff"));
            return rows.length > 0 && <optgroup key={group} label={t(`share.${group}`)}>{rows.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</optgroup>;
          })}
        </Select>
        {fields("sh_new")}
      </ActionForm>
      <SendAgenda
        entries={entries}
        locale={locale}
        timeZone={church.timeZone}
        today={today}
        labels={{
          title: t("send.title"), body: t("send.body"), period: t("send.period"), week: t("send.week"), weeks: t("send.weeks"), busyOnly: t("send.busyOnly"), preview: t("send.preview"), whatsapp: t("send.whatsapp"), copy: t("send.copy"), copied: t("send.copied"),
          heading: t("send.heading", { church: church.name }), busy: t("agenda.busy"), none: t("send.none"), allDay: t("agenda.allDay"),
        }}
      />
    </Panel>
  );
}
