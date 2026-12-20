import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { addCaseNote, reassignCase, setCaseAccess, updateCase } from "@/modules/care/actions";
import { CASE_ACTIONS, CASE_CATEGORIES, CASE_STATUSES, CLASSIFICATIONS, NOTE_KINDS } from "@/modules/care/model";
import { loadCareTeams, loadCaseFile } from "@/modules/care/queries";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { oneOf } from "@/modules/operations/model";

type Props = PageProps<"/[church]/[locale]/app/care/[id]">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("care.file");
  // Never the person's name in a browser tab or history.
  return { title: t("tabTitle") };
}

/** One pastoral case. Opening this page is written in the case's access log. */
export default async function CaseFilePage({ params }: Props) {
  const { id } = await params;
  if (!UUID_SCHEMA.safeParse(id).success) notFound();
  const [church, locale, t, c, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("care.file"), getTranslations("care"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{c("preview")}</Notice>;
  // Not found and not allowed are the same answer: a stranger learns nothing from the difference.
  const file = await loadCaseFile(access, id);
  if (!file) notFound();
  const team = (await loadCareTeams(access, [file.branchId])).get(file.branchId) ?? [];
  const nameOf = (profileId: string | null) => (profileId ? (team.find((member) => member.id === profileId)?.name ?? c("formerMember")) : "—");
  const counsellors = team.filter((member) => member.cases && member.id !== file.leadId);
  const closed = file.status === "closed";
  const stamp = (iso: string) => `${formatLongDate(iso.slice(0, 10), locale, "UTC")} · ${new Intl.DateTimeFormat(locale, { timeZone: church.timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date(iso))}`;

  return (
    <>
      <PageHeader
        eyebrow={file.reference}
        title={file.person}
        actions={
          <Link href="/app/care" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={file.classification === "highly_confidential" ? "warning" : "info"}>{c(`classifications.${oneOf(CLASSIFICATIONS, file.classification, "confidential")}`)}</Badge>
        <Badge tone="neutral">{c(`caseStatus.${oneOf(CASE_STATUSES, file.status, "open")}`)}</Badge>
        <p className="text-body-sm text-neutral-600">
          {[c(`caseCategories.${oneOf(CASE_CATEGORIES, file.category, "other")}`), t("ledBy", { name: nameOf(file.leadId) }), t("openedOn", { date: formatLongDate(file.openedAt.slice(0, 10), locale, "UTC") })].join(" · ")}
        </p>
      </div>
      {file.summary && <p className="text-body text-neutral-900">{file.summary}</p>}

      <Panel title={t("notes.title")}>
        {!file.notesVisible ? (
          <Notice tone="pending">{t("notes.leadOnly")}</Notice>
        ) : (
          <>
            {!closed && (
              <ActionForm action={addCaseNote.bind(null, file.id)} labels={formLabels} submitLabel={t("notes.add")} connected resetOnSuccess>
                <Select id="kind" name="kind" label={t("notes.kind")} defaultValue={file.notes.length === 0 ? "consultation" : "follow_up"}>
                  {NOTE_KINDS.map((kind) => (
                    <option key={kind} value={kind}>{t(`kinds.${kind}`)}</option>
                  ))}
                </Select>
                <Textarea id="body" name="body" rows={5} label={t("notes.body")} helper={t("notes.helper")} maxLength={8000} required />
              </ActionForm>
            )}
            {file.notes.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("notes.none")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {file.notes.map((note) => (
                  <li key={note.id} className="flex flex-col gap-1 py-4 first:pt-0 last:pb-0">
                    <p className="text-body-sm text-neutral-600">
                      {t(`kinds.${oneOf(NOTE_KINDS, note.kind, "note")}`)} · {nameOf(note.authorId)} · {stamp(note.createdAt)}
                    </p>
                    <p className="whitespace-pre-line text-body text-neutral-900">{note.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Panel>

      {file.isLead && (
        <>
          <Panel title={t("state.title")}>
            <ActionForm action={updateCase.bind(null, file.id)} labels={formLabels} submitLabel={c("save")} connected>
              <div className="grid gap-4 md:grid-cols-2">
                <Select id="status" name="status" label={c("status")} defaultValue={file.status}>
                  {CASE_STATUSES.map((status) => (
                    <option key={status} value={status}>{c(`caseStatus.${status}`)}</option>
                  ))}
                </Select>
                <Input id="next_follow_up_on" name="next_follow_up_on" type="date" label={c("followUpOn")} optionalLabel={c("optional")} defaultValue={file.nextFollowUpOn ?? ""} />
              </div>
              <Input id="summary" name="summary" label={c("cases.summary")} helper={c("cases.summaryHelper")} optionalLabel={c("optional")} defaultValue={file.summary ?? ""} maxLength={300} />
            </ActionForm>
          </Panel>

          <Panel title={t("access.title")} description={t(file.classification === "highly_confidential" ? "access.bodyHigh" : "access.body")}>
            {file.access.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("access.none")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {file.access.map((profileId) => (
                  <li key={profileId} className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <p className="text-body text-neutral-900">{nameOf(profileId)}</p>
                    <ActionForm action={setCaseAccess.bind(null, file.id, false)} labels={formLabels} submitLabel={t("access.withdraw")} variant="ghost" confirm={t("access.withdrawConfirm")} connected quiet>
                      <input type="hidden" name="profile_id" value={profileId} />
                    </ActionForm>
                  </li>
                ))}
              </ul>
            )}
            {counsellors.filter((member) => !file.access.includes(member.id)).length > 0 && (
              <ActionForm action={setCaseAccess.bind(null, file.id, true)} labels={formLabels} submitLabel={t("access.give")} variant="secondary" connected>
                <Select id="access_profile" name="profile_id" label={t("access.who")} defaultValue="" required>
                  <option value="" disabled>—</option>
                  {counsellors.filter((member) => !file.access.includes(member.id)).map((member) => (
                    <option key={member.id} value={member.id}>{member.name}</option>
                  ))}
                </Select>
              </ActionForm>
            )}
            {counsellors.length > 0 && (
              <details className="rounded-md border border-neutral-200 p-4">
                <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("handOver.title")}</summary>
                <div className="mt-4">
                  <ActionForm action={reassignCase.bind(null, file.id)} labels={formLabels} submitLabel={t("handOver.submit")} variant="secondary" confirm={t("handOver.confirm")} connected redirectTo="/app/care">
                    <Select id="new_lead" name="profile_id" label={t("handOver.newLead")} defaultValue="" required>
                      <option value="" disabled>—</option>
                      {counsellors.map((member) => (
                        <option key={member.id} value={member.id}>{member.name}</option>
                      ))}
                    </Select>
                    <Input id="reason" name="reason" label={t("handOver.reason")} maxLength={300} required />
                  </ActionForm>
                </div>
              </details>
            )}
          </Panel>
        </>
      )}

      <Panel title={t("history.title")} description={t("history.body")}>
        <ul className="flex flex-col divide-y divide-neutral-200">
          {file.events.map((event, index) => (
            <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
              <p className="text-body-sm text-neutral-900">
                {t(`actions.${oneOf(CASE_ACTIONS, event.action, "viewed")}`)} · {nameOf(event.actorId)}
              </p>
              <p className="text-body-sm text-neutral-600">{stamp(event.at)}</p>
            </li>
          ))}
        </ul>
      </Panel>
      <Notice tone="info">{t("attachments")}</Notice>
    </>
  );
}
