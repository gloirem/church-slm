import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { markRead, saveMyPreferences } from "@/modules/comms/actions";
import { TOPICS } from "@/modules/comms/model";
import { loadInbox } from "@/modules/comms/queries";
import { when } from "@/modules/comms/views";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { MEMBER_HOME } from "@/modules/portal/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("comms.inbox");
  return { title: t("title") };
}

/** A person's messages and notices, and their e-mail choices per topic. */
export default async function InboxPage() {
  const [church, locale, t, c, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("comms.inbox"), getTranslations("comms"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{c("preview")}</Notice>;
  await connection();
  const data = await loadInbox(access);
  const back = <Link href={MEMBER_HOME} className={buttonClasses("secondary")}>{t("back")}</Link>;
  if (!data) return (<><PageHeader title={t("title")} actions={back} /><Notice tone="error">{t("failed")}</Notice></>);
  const unread = data.notifications.filter((row) => !row.read_at).length;
  const granted = new Set(data.preferences.filter((row) => row.granted && row.channel === "email").map((row) => row.topic));
  return (
    <>
      <PageHeader title={t("title")} description={unread ? t("unread", { count: unread }) : t("allRead")} actions={back} />
      {unread > 0 && <ActionForm action={markRead.bind(null, null)} labels={formLabels} submitLabel={t("markAll")} variant="secondary" connected />}
      {data.notifications.length === 0 ? <EmptyState title={t("empty")} /> : (
        <ul className="flex flex-col gap-3">
          {data.notifications.map((row) => (
            <li key={row.id} className={`flex flex-col gap-1 rounded-lg border p-4 ${row.read_at ? "border-neutral-200 bg-neutral-0" : "border-brand bg-brand-soft"}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-body font-semibold text-neutral-900">{row.title}</span>
                <span className="text-caption text-neutral-600">{when(row.created_at, locale, church.timeZone)}</span>
              </div>
              {row.body && <p className="whitespace-pre-line text-body-sm text-neutral-700">{row.body}</p>}
              <div className="flex flex-wrap items-center gap-3">
                {row.link && row.link !== "/me/inbox" && <Link href={row.link} className="text-body-sm font-medium text-link">{t("open")}</Link>}
                {!row.read_at && <ActionForm action={markRead.bind(null, row.id)} labels={formLabels} submitLabel={t("markRead")} variant="ghost" connected quiet />}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Panel title={t("prefsTitle")} description={t("prefsBody")}>
        {!data.canChoose ? <p className="text-body-sm text-neutral-600">{t("noPrefs")}</p> : (
          <ActionForm action={saveMyPreferences} labels={formLabels} submitLabel={t("savePrefs")} variant="primary" connected>
            <fieldset className="grid gap-2 sm:grid-cols-2">
              <legend className="mb-2 text-body-sm font-semibold text-neutral-900">{t("byEmail")}</legend>
              {TOPICS.map((topic) => (
                <label key={topic} className="flex items-start gap-2 text-body-sm">
                  <input type="checkbox" name="email" value={topic} defaultChecked={granted.has(topic)} className="mt-0.5 size-4" />
                  <span><span className="font-medium">{c(`topics.${topic}`)}</span><span className="block text-caption text-neutral-600">{c(`topicHelp.${topic}`)}</span></span>
                </label>
              ))}
            </fieldset>
            <p className="text-caption text-neutral-600">{t("prefsNote")}</p>
          </ActionForm>
        )}
      </Panel>
    </>
  );
}
