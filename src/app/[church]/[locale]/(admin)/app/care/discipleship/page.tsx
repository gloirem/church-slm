import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { oneOf } from "@/modules/operations/model";
import { loadPeople } from "@/modules/operations/queries";

import { addStage, createPathway, enrollPerson, setStageDone, updateEnrollment } from "@/modules/care/actions";
import { ENROLLMENT_STATUSES } from "@/modules/care/model";
import { loadDiscipleship } from "@/modules/care/queries";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("care.discipleship");
  return { title: t("title") };
}

/** Discipleship pathways: their stages, who walks them, with which mentor, and how far. */
export default async function DiscipleshipPage() {
  const [church, locale, t, c, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("care.discipleship"), getTranslations("care"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("discipleship.manage")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{c("preview")}</Notice>;
  const [data, people] = await Promise.all([loadDiscipleship(access), loadPeople(access)]);
  if (!data) return <Notice tone="error">{c("failed")}</Notice>;
  const personOptions = people.map((person) => (
    <option key={person.id} value={person.id}>{person.name}</option>
  ));

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<Link href="/app/care" className={buttonClasses("secondary")}>{t("back")}</Link>} />

      {data.pathways.map((pathway) => {
        const enrolled = data.enrollments.filter((row) => row.pathway_id === pathway.id);
        return (
          <Panel key={pathway.id} title={pathway.name} description={pathway.description ?? undefined}>
            <DeleteRecord kind="pathway" id={pathway.id} allowed={access.can("discipleship.manage")} />
            {pathway.stages.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("noStage")}</p>
            ) : (
              <ol className="flex flex-col divide-y divide-neutral-200">
                {pathway.stages.map((stage, index) => (
                  <li key={stage.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                    <p className="text-body font-medium text-neutral-900">{index + 1}. {stage.title}</p>
                    {stage.objectives && <p className="text-body-sm text-neutral-600">{t("objectives")} : {stage.objectives}</p>}
                    {stage.activities && <p className="text-body-sm text-neutral-600">{t("activities")} : {stage.activities}</p>}
                  </li>
                ))}
              </ol>
            )}
            <details className="rounded-md border border-neutral-200 p-4">
              <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("addStage")}</summary>
              <div className="mt-4">
                <ActionForm action={addStage.bind(null, pathway.id)} labels={formLabels} submitLabel={t("addStageSubmit")} connected resetOnSuccess>
                  <Input id={`st_${pathway.id}`} name="title" label={t("stageTitle")} maxLength={160} required />
                  <Textarea id={`ob_${pathway.id}`} name="objectives" rows={2} label={t("objectives")} optionalLabel={c("optional")} maxLength={1000} />
                  <Textarea id={`ac_${pathway.id}`} name="activities" rows={2} label={t("activities")} optionalLabel={c("optional")} maxLength={1000} />
                </ActionForm>
              </div>
            </details>

            <p className="text-body font-semibold text-neutral-900">{t("enrolled", { count: enrolled.length })}</p>
            {enrolled.length > 0 && (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {enrolled.map((row) => {
                  const status = oneOf(ENROLLMENT_STATUSES, row.status, "active");
                  return (
                    <li key={row.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="min-w-0 flex-1 text-body font-medium text-neutral-900">{row.person}</p>
                        <Badge tone={status === "completed" ? "success" : status === "active" ? "info" : "neutral"}>{t(`status.${status}`)}</Badge>
                      </div>
                      <p className="text-body-sm text-neutral-600">
                        {[t("progress", { done: row.done.size, total: pathway.stages.length }), row.mentor ? t("mentoredBy", { name: row.mentor }) : t("noMentor"), row.completed_at ? t("completedOn", { date: formatLongDate(row.completed_at.slice(0, 10), locale, "UTC") }) : null].filter(Boolean).join(" · ")}
                      </p>
                      <details className="rounded-md border border-neutral-200 p-3">
                        <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">{t("manage")}</summary>
                        <div className="mt-3 flex flex-col gap-4">
                          <ul className="flex flex-col gap-2">
                            {pathway.stages.map((stage) => (
                              <li key={stage.id} className="flex flex-wrap items-center justify-between gap-3">
                                <p className="min-w-0 flex-1 text-body-sm text-neutral-900">{stage.title}</p>
                                <ActionForm action={setStageDone.bind(null, row.id, stage.id, !row.done.has(stage.id))} labels={formLabels} submitLabel={row.done.has(stage.id) ? t("undo") : t("record")} variant={row.done.has(stage.id) ? "ghost" : "secondary"} connected quiet />
                              </li>
                            ))}
                          </ul>
                          {status !== "completed" && (
                            <ActionForm action={updateEnrollment.bind(null, row.id)} labels={formLabels} submitLabel={c("save")} variant="secondary" connected quiet>
                              <div className="grid gap-4 md:grid-cols-2">
                                <Select id={`es_${row.id}`} name="status" label={c("status")} defaultValue={status}>
                                  {(["active", "paused", "withdrawn"] as const).map((value) => (
                                    <option key={value} value={value}>{t(`status.${value}`)}</option>
                                  ))}
                                </Select>
                                <Select id={`em_${row.id}`} name="mentor_person_id" label={t("mentor")} defaultValue={row.mentor_person_id ?? ""}>
                                  <option value="">—</option>
                                  {personOptions}
                                </Select>
                              </div>
                            </ActionForm>
                          )}
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
            )}
            <details className="rounded-md border border-neutral-200 p-4">
              <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("enroll")}</summary>
              <div className="mt-4">
                <ActionForm action={enrollPerson} labels={formLabels} submitLabel={t("enrollSubmit")} connected resetOnSuccess>
                  <input type="hidden" name="pathway_id" value={pathway.id} />
                  <div className="grid gap-4 md:grid-cols-2">
                    <Select id={`ep_${pathway.id}`} name="person_id" label={c("person")} defaultValue="" required>
                      <option value="" disabled>—</option>
                      {personOptions}
                    </Select>
                    <Select id={`en_${pathway.id}`} name="mentor_person_id" label={t("mentor")} helper={t("mentorHelper")} optionalLabel={c("optional")} defaultValue="">
                      <option value="">—</option>
                      {personOptions}
                    </Select>
                  </div>
                </ActionForm>
              </div>
            </details>
          </Panel>
        );
      })}

      <Panel title={t("create")} description={t("createBody")}>
        <ActionForm action={createPathway} labels={formLabels} submitLabel={t("createSubmit")} connected resetOnSuccess>
          <Input id="name" name="name" label={t("name")} helper={t("nameHelper")} maxLength={120} required />
          <Textarea id="description" name="description" rows={2} label={t("purpose")} optionalLabel={c("optional")} maxLength={600} />
        </ActionForm>
      </Panel>
    </>
  );
}
