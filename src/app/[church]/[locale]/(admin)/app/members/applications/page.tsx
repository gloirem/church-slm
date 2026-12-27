import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { getMemberStatusLabels } from "@/modules/members/ui";
import { isMemberStatus } from "@/modules/members/model";
import { whatsappNumber } from "@/modules/ministries/home";
import { decideApplication, decideRequest, recordApplication, withdrawApplication } from "@/modules/members/lifecycle-actions";
import { findApplicants, loadApplications, loadRequests } from "@/modules/members/lifecycle-queries";

type Props = PageProps<"/[church]/[locale]/app/members/applications">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members.applications");
  return { title: t("title") };
}

/** Requests to become a member: record one, approve or reject the pending ones. */
export default async function ApplicationsPage({ searchParams }: Props) {
  const [query, church, locale, t, m, formLabels, statusLabels] = await Promise.all([
    searchParams,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("members.applications"),
    getTranslations("members"),
    getFormLabels(),
    getMemberStatusLabels(),
  ]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{m("list.preview")}</Notice>;

  const raw = Array.isArray(query.q) ? query.q[0] : query.q;
  const search = (raw ?? "").trim().slice(0, 80);
  const [pending, found, requests] = await Promise.all([loadApplications(access), findApplicants(access, search), loadRequests(access)]);
  const deciders = access.branchesFor("persons.edit").map((branch) => branch.id);

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Link href="/app/members" className={buttonClasses("secondary")}>
            {m("profile.back")}
          </Link>
        }
      />

      <Panel title={t("website")} description={t("websiteBody")}>
        {requests.failed ? (
          <Notice tone="error">{m("list.failedBody")}</Notice>
        ) : requests.rows.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("websiteNone")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {requests.rows.map((row) => {
              const whatsapp = whatsappNumber(row.phone);
              return (
                <li key={row.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-col gap-1">
                    <p className="text-body font-medium text-neutral-900">{`${row.last_name} ${row.first_name}`}</p>
                    <p className="text-body-sm text-neutral-600">{[t("appliedOn", { date: formatLongDate(row.sent_at, locale, church.timeZone) }), row.branch, row.email].filter(Boolean).join(" · ")}</p>
                    {row.message && <p className="text-body-sm whitespace-pre-line text-neutral-800">{row.message}</p>}
                    <p className="flex flex-wrap gap-4 text-body-sm">
                      <a href={`tel:${row.phone.replace(/[^+0-9]/g, "")}`} className="font-medium text-link underline">{row.phone}</a>
                      {whatsapp && <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className="font-medium text-link underline">WhatsApp</a>}
                    </p>
                  </div>
                  {row.can_decide && row.matches.length > 0 && (
                    <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
                      <p className="text-body-sm font-medium text-neutral-900">{t("maybeKnown")}</p>
                      <ul className="flex flex-col gap-3">
                        {row.matches.map((match) => (
                          <li key={match.person_id} className="flex flex-wrap items-center justify-between gap-3">
                            <p className="text-body-sm text-neutral-800">
                              {[match.name, match.phone, match.status && isMemberStatus(match.status) ? statusLabels[match.status] : t("notMember")].filter(Boolean).join(" · ")}
                            </p>
                            <ActionForm action={decideRequest.bind(null, row.id, true, match.person_id)} labels={formLabels} submitLabel={t("samePerson")} variant="secondary" confirm={t("samePersonConfirm", { name: match.name })} connected quiet />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {row.can_decide && (
                    <div className="flex flex-wrap items-start gap-3">
                      <ActionForm action={decideRequest.bind(null, row.id, true, null)} labels={formLabels} submitLabel={t("acceptNew")} confirm={t("acceptNewConfirm")} connected quiet />
                      <ActionForm action={decideRequest.bind(null, row.id, false, null)} labels={formLabels} submitLabel={t("reject")} variant="ghost" confirm={t("rejectConfirm")} connected quiet />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel title={t("pending")}>
        {pending.failed ? (
          <Notice tone="error">{m("list.failedBody")}</Notice>
        ) : pending.rows.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {pending.rows.map((row) => (
              <li key={row.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-col gap-1">
                  <p className="text-body font-medium text-neutral-900">{row.name ?? "—"}</p>
                  <p className="text-body-sm text-neutral-600">
                    {[t("appliedOn", { date: formatLongDate(row.appliedOn, locale, "UTC") }), row.phone, row.note].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {deciders.includes(row.branchId) && (
                  <div className="flex flex-wrap items-start gap-3">
                    <ActionForm action={decideApplication.bind(null, row.id, true)} labels={formLabels} submitLabel={t("approve")} confirm={t("approveConfirm")} connected quiet />
                    <ActionForm action={decideApplication.bind(null, row.id, false)} labels={formLabels} submitLabel={t("reject")} variant="secondary" confirm={t("rejectConfirm")} connected quiet />
                    <ActionForm action={withdrawApplication.bind(null, row.id)} labels={formLabels} submitLabel={t("withdraw")} variant="ghost" confirm={t("withdrawConfirm")} connected quiet />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {access.can("persons.create") && (
        <Panel title={t("add")} description={t("addBody")}>
          <form method="get" role="search" aria-label={t("add")} className="grid items-end gap-4 md:grid-cols-[1fr_auto]">
            <Input id="q" name="q" type="search" label={t("find")} defaultValue={search} minLength={2} maxLength={80} />
            <button type="submit" className={buttonClasses("secondary")}>
              <Icon name="search" className="size-4" />
              {t("findSubmit")}
            </button>
          </form>
          {search.length >= 2 &&
            (found.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("noResult")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {found.map((person) => (
                  <li key={person.personId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <p className="text-body font-medium text-neutral-900">
                      {person.name}
                      {person.phone && <span className="font-normal text-neutral-600"> · {person.phone}</span>}
                    </p>
                    <ActionForm action={recordApplication.bind(null, person.personId)} labels={formLabels} submitLabel={t("record")} variant="secondary" connected quiet />
                  </li>
                ))}
              </ul>
            ))}
        </Panel>
      )}
    </>
  );
}
