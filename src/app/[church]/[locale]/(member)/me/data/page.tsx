import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { submitMyRequest, withdrawMyRequest } from "@/modules/governance/actions";
import { DP_KINDS, DP_OPEN, DP_TONE } from "@/modules/governance/model";
import { loadMyRequests } from "@/modules/governance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { MEMBER_HOME } from "@/modules/portal/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("governance.me");
  return { title: t("title") };
}

/** A member's rights over their own data: ask for a copy, a correction, a deletion…, and follow the answer. */
export default async function MyDataPage() {
  const [church, locale, t, g, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("governance.me"), getTranslations("governance"), getFormLabels()]);
  const back = <Link href={MEMBER_HOME} className={buttonClasses("secondary")}>{t("back")}</Link>;
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{g("preview")}</Notice>;
  await connection();
  const data = await loadMyRequests(access);
  const day = (value: string) => formatShortDate(value, locale, "UTC");
  if (!data) return (<><PageHeader title={t("title")} actions={back} /><Notice tone="error">{t("failed")}</Notice></>);
  return (
    <>
      <PageHeader title={t("title")} description={t("description", { church: church.name })} actions={back} />
      <Panel title={t("rightsTitle")}>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-body text-neutral-900">
          {DP_KINDS.filter((kind) => kind !== "other").map((kind) => (
            <li key={kind}>
              <span className="font-semibold">{g(`kinds.${kind}`)}</span>{locale === "fr" ? "\u00a0: " : ": "}{t(`rights.${kind}`)}
            </li>
          ))}
        </ul>
        <p className="text-body-sm text-neutral-600">{t("rightsNote")}</p>
      </Panel>

      <Panel title={t("askTitle")} description={t("askBody")}>
        {data.hasRecord ? (
          <ActionForm action={submitMyRequest} labels={formLabels} submitLabel={t("send")} resetOnSuccess connected>
            <Select id="my_dp_kind" name="kind" label={t("kind")} defaultValue="access">
              {DP_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {g(`kinds.${kind}`)}
                </option>
              ))}
            </Select>
            <Textarea id="my_dp_details" name="details" label={t("details")} helper={t("detailsHelper")} maxLength={4000} rows={4} />
          </ActionForm>
        ) : (
          <Notice tone="info">{t("noRecord", { church: church.name })}</Notice>
        )}
      </Panel>

      <Panel title={t("mineTitle")}>
        {data.requests.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("none")}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {data.requests.map((row) => (
              <li key={row.id} className="flex flex-col gap-2 rounded-lg border border-neutral-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-neutral-900">
                    {row.number} · {g(`kinds.${row.kind}`)}
                  </span>
                  <Badge tone={DP_TONE[row.status]}>{g(`statuses.${row.status}`)}</Badge>
                </div>
                <p className="text-body-sm text-neutral-600">{t("dates", { received: day(row.received_on), due: day(row.due_on) })}</p>
                {row.details && <p className="whitespace-pre-line text-body-sm text-neutral-900">{row.details}</p>}
                {row.status === "waiting_requester" && <Notice tone="pending">{t("waiting", { church: church.name })}</Notice>}
                {row.outcome && <Notice tone="success" title={t("answer")}>{row.outcome}</Notice>}
                {row.refusal_reason && <Notice tone="error" title={t("refusal")}>{row.refusal_reason}</Notice>}
                {(DP_OPEN as readonly string[]).includes(row.status) && (
                  <div>
                    <ActionForm action={withdrawMyRequest.bind(null, row.id)} labels={formLabels} submitLabel={t("withdraw")} variant="secondary" confirm={t("withdrawConfirm")} connected quiet />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
