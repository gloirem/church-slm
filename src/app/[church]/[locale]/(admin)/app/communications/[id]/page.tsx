import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { cancelMessage, decideMessage, saveMessage, stopMessage, submitMessage } from "@/modules/comms/actions";
import { loadMessage } from "@/modules/comms/queries";
import { audienceLine, MessageFields, TONE, when } from "@/modules/comms/views";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("comms");
  return { title: t("message.title"), robots: { index: false } };
}

export default async function MessagePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, church, locale, t, formLabels] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("comms"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!UUID_SCHEMA.safeParse(id).success) return <NoAccess />;
  const data = await loadMessage(access, id);
  if (!data) return <NoAccess />;
  const m = data.message;
  const mine = m.created_by === access.userId;
  const editable = mine && (m.status === "draft" || m.status === "returned");
  const canDecide = !mine && m.status === "submitted" && access.can("comms.approve");
  const n = (value: number) => formatNumber(value, locale);
  const queued = data.tally.filter((row) => row.status === "queued").reduce((sum, row) => sum + row.count, 0);
  return (
    <>
      <PageHeader title={m.subject} description={audienceLine(t, m, access.branches, data.audienceName)} actions={<Link href="/app/communications?tab=messages" className={buttonClasses("secondary")}>{t("back")}</Link>} />
      <div className="flex flex-wrap items-center gap-2 text-body-sm text-neutral-700">
        <Badge tone={TONE[m.status]}>{t(`status.${m.status}`)}</Badge>
        <span>{[t(`topics.${m.topic}`), m.channels.map((c) => t(`channels.${c}`)).join(" + "), m.author_name, m.decided_by_name ? t("message.decidedBy", { name: m.decided_by_name }) : null,
          m.sent_at ? t("message.sentOn", { when: when(m.sent_at, locale, church.timeZone) }) : m.scheduled_for ? t("messages.planned", { when: when(m.scheduled_for, locale, church.timeZone) }) : null].filter(Boolean).join(" · ")}</span>
      </div>
      {m.status === "returned" && m.return_reason && <Notice tone="error" title={t("message.returned")}>{m.return_reason}</Notice>}
      {m.status === "submitted" && mine && <Notice tone="pending">{t("message.waiting")}</Notice>}
      {editable ? (
        <Panel title={t("message.edit")}>
          <ActionForm action={saveMessage.bind(null, m.id)} labels={formLabels} submitLabel={t("messages.saveDraft")} variant="secondary" connected>
            <MessageFields message={m} audiences={data.audiences} branches={access.branchesFor("comms.send").length ? access.branchesFor("comms.send") : access.branches} people={[]} chosen={data.people} timeZone={church.timeZone} />
          </ActionForm>
          <ActionForm action={submitMessage.bind(null, m.id)} labels={formLabels} submitLabel={m.needs_approval || ["church", "branch", "people"].includes(m.audience) ? t("message.submit") : t("message.send")} variant="primary" connected confirm={t("message.sendConfirm")} />
        </Panel>
      ) : (
        <Panel title={t("message.text")}>
          <p className="whitespace-pre-line text-body text-neutral-700">{m.body}</p>
          {data.people.length > 0 && <p className="text-caption text-neutral-600">{data.people.map((row) => row.name).join(", ")}</p>}
        </Panel>
      )}
      {canDecide && (
        <Panel title={t("approvals.decision")}>
          <ActionForm action={decideMessage.bind(null, m.id)} labels={formLabels} submitLabel={t("approvals.record")} variant="primary" connected>
            <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
              <Select id="md_dec" name="decision" label={t("approvals.decision")} defaultValue="approved">
                <option value="approved">{t("approvals.approve")}</option>
                <option value="returned">{t("approvals.return")}</option>
              </Select>
              <Input id="md_reason" name="reason" label={t("approvals.reason")} maxLength={500} />
            </div>
          </ActionForm>
        </Panel>
      )}
      {m.status === "sent" && (
        <Panel title={t("message.results")} description={t("message.resultsBody", { count: m.recipients ?? 0 })}>
          <table className="w-full text-body-sm">
            <thead><tr className="text-left text-caption text-neutral-600"><th className="py-1">{t("message.channel")}</th><th>{t("message.outcome")}</th><th className="text-right">{t("message.count")}</th></tr></thead>
            <tbody>
              {data.tally.map((row) => (
                <tr key={`${row.channel}${row.status}${row.reason}`} className="border-t border-neutral-200">
                  <td className="py-1">{t(`channels.${row.channel}`)}</td>
                  <td>{t(`deliveryStatus.${row.status}`)}{row.reason ? ` · ${t(`skip.${row.reason}`)}` : ""}</td>
                  <td className="text-right tabular-nums">{n(row.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.failures.length > 0 && (
            <ul className="flex flex-col gap-1 text-caption text-neutral-700">
              {data.failures.map((row) => <li key={row.id}>{row.recipient_name ?? "—"} · {row.last_error ?? "—"}</li>)}
            </ul>
          )}
          {queued > 0 && (mine || access.can("comms.approve")) && (
            <ActionForm action={stopMessage.bind(null, m.id)} labels={formLabels} submitLabel={t("message.stop", { count: queued })} variant="ghost" connected confirm={t("message.stopConfirm")} />
          )}
        </Panel>
      )}
      {(mine || access.can("comms.approve")) && ["draft", "submitted", "approved", "returned"].includes(m.status) && (
        <ActionForm action={cancelMessage.bind(null, m.id)} labels={formLabels} submitLabel={t("message.cancel")} variant="ghost" connected quiet confirm={t("message.cancelConfirm")} />
      )}
      <DeleteRecord kind="message" id={m.id} allowed={m.status === "draft" && access.can("comms.manage")} redirectTo="/app/communications?tab=messages" />
    </>
  );
}
