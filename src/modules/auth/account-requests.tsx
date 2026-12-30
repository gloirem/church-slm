import "server-only";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import { closeAccountRequest } from "./account-actions";
import { AccountLink } from "./account-link";
import { showPhone } from "./phone";

interface Row {
  id: string;
  first_name: string;
  last_name: string;
  phone: string;
  sent_at: string;
  link_sent_at: string | null;
  link_channel: "email" | "office" | null;
  can_invite: boolean;
  person: { id: string; member_id: string | null; number: string | null; name: string; profile_id: string | null; can_help: boolean } | null;
  others: { member_id: string | null; name: string; phone: string | null }[];
}

/** "Demandes de compte": who asked for an account or a new password, and the link to send. */
export async function AccountRequests({ access, locale, timeZone, joinLink }: { access: MembersAccess; locale: "fr" | "en"; timeZone: string; joinLink: string | null }) {
  if (!access.supabase || !access.organizationId || !access.can("persons.edit")) return null;
  const [t, formLabels, { data, error }] = await Promise.all([getTranslations("members.accounts"), getFormLabels(), access.supabase.rpc("account_requests_waiting", { p_organization_id: access.organizationId })]);
  if (error) console.error("[account requests]", error.code, error.message);
  const rows = (data ?? []) as unknown as Row[];
  const share = { field: t("linkField"), copy: t("copy"), copied: t("copied"), whatsapp: t("whatsapp") };

  return (
    <Panel title={t("title")} description={t("body")}>
      {error ? (
        <Notice tone="error">{formLabels.network}</Notice>
      ) : rows.length === 0 ? (
        <p className="text-body-sm text-neutral-600">{t("none")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-neutral-200">
          {rows.map((row) => {
            const { person } = row;
            const may = person && row.can_invite && (!person.profile_id || person.can_help);
            return (
              <li key={row.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-col gap-1">
                  <p className="text-body font-medium text-neutral-900">{`${row.last_name} ${row.first_name}`}</p>
                  <p className="text-body-sm text-neutral-600">
                    <a href={`tel:+${row.phone}`} className="font-medium text-link underline">{showPhone(row.phone)}</a>
                    {" · "}
                    {t("asked", { date: formatLongDate(row.sent_at, locale, timeZone) })}
                  </p>
                  {person ? (
                    <p className="text-body-sm text-neutral-800">
                      {person.member_id ? <Link href={`/app/members/${person.member_id}`} className="font-medium text-link underline">{person.name}</Link> : person.name}
                      {person.number && ` · ${person.number}`} · {person.profile_id ? t("hasAccount") : t("found")}
                    </p>
                  ) : (
                    <>
                      <p className="text-body-sm text-neutral-800">{row.others.length > 0 ? t("almost") : joinLink ? t("unknownJoin", { link: joinLink.replace(/^https?:\/\//, "") }) : t("unknown")}</p>
                      <ul className="flex flex-col gap-1 text-body-sm">
                        {row.others.map((other, index) => (
                          <li key={index}>
                            {other.member_id ? <Link href={`/app/members/${other.member_id}`} className="font-medium text-link underline">{other.name}</Link> : other.name}
                            {other.phone && ` · ${other.phone}`}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {row.link_sent_at && <p className="text-body-sm font-medium text-neutral-900">{t(row.link_channel === "email" ? "sentByEmail" : "sent", { date: formatLongDate(row.link_sent_at, locale, timeZone) })}</p>}
                  {person && !may && <p className="text-body-sm text-neutral-600">{t("cannot")}</p>}
                </div>
                <div className="flex flex-wrap items-start gap-3">
                  {may && (
                    <AccountLink
                      requestId={row.id}
                      labels={{ make: row.link_sent_at ? t("again") : person.profile_id ? t("makePassword") : t("make"), ready: t("ready"), message: person.profile_id ? t("messagePassword") : t("message"), share, errors: formLabels.errors, network: formLabels.network }}
                    />
                  )}
                  <ActionForm action={closeAccountRequest.bind(null, row.id)} labels={formLabels} submitLabel={t("close")} variant="ghost" confirm={t("closeConfirm")} connected quiet />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
