import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import { formatLongDate } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { addProgrammeStep, createProgramme, setProgrammeStatus } from "@/modules/reading/actions";
import { FORMATION_KINDS, isPlanStatus, oneOfKind } from "@/modules/reading/model";
import { loadProgrammes } from "@/modules/reading/queries";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reading");
  return { title: t("formation.title") };
}

/** Formation programmes. Leaders see how many take part and how many did each step, never who, and never a participant's notes. */
export default async function FormationPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("reading"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("reading.view") && !access.can("reading.manage")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const manage = access.can("reading.manage");
  const programmes = await loadProgrammes(access);

  return (
    <>
      <PageHeader
        title={t("formation.title")}
        description={t("formation.body")}
        actions={
          <Link href="/app/reading" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        }
      />
      {programmes.length === 0 && <EmptyState title={t("formation.empty")} description={t("formation.emptyBody")} />}
      {programmes.map((programme) => {
        const status = isPlanStatus(programme.status) ? programme.status : "draft";
        return (
          <Panel key={programme.id} title={programme.title} description={programme.description ?? undefined}>
            <div className="flex flex-wrap items-center gap-3">
              <Badge tone={status === "published" ? "success" : status === "draft" ? "info" : "neutral"}>{t(`status.${status}`)}</Badge>
              <p className="text-body-sm text-neutral-600">
                {t(`formation.kinds.${oneOfKind(FORMATION_KINDS, programme.kind, "prayer")}`)}
                {programme.starts_on && ` · ${formatLongDate(programme.starts_on, locale, "UTC")}`}
                {programme.ends_on && ` – ${formatLongDate(programme.ends_on, locale, "UTC")}`}
                {programme.participants !== null && ` · ${t("formation.participants", { count: programme.participants })}`}
              </p>
            </div>
            <DeleteRecord kind="formation" id={programme.id} allowed={access.can("reading.manage")} />
            {programme.steps.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("formation.noSteps")}</p>
            ) : (
              <ol className="flex flex-col divide-y divide-neutral-200">
                {programme.steps.map((step, index) => (
                  <li key={step.id} className="flex flex-col gap-1 py-2">
                    <p className="text-body text-neutral-900">
                      <span className="text-neutral-600 tabular-nums">{index + 1}.</span> <span className="font-medium">{step.title}</span>
                      {programme.participants !== null && <span className="text-body-sm text-neutral-600"> · {t("formation.stepDone", { count: step.done })}</span>}
                    </p>
                    {step.instructions && <p className="text-body-sm whitespace-pre-line text-neutral-600">{step.instructions}</p>}
                  </li>
                ))}
              </ol>
            )}
            {manage && status !== "archived" && (
              <details className="rounded-md border border-neutral-200 p-3">
                <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">{t("formation.addStep")}</summary>
                <div className="mt-3">
                  <ActionForm action={addProgrammeStep.bind(null, programme.id)} labels={formLabels} submitLabel={t("formation.addStep")} variant="secondary" connected resetOnSuccess>
                    <Input id={`st_${programme.id}`} name="title" label={t("formation.stepName")} helper={t("formation.stepHelper")} maxLength={200} required autoComplete="off" />
                    <Textarea id={`si_${programme.id}`} name="instructions" rows={3} label={t("formation.instructions")} optionalLabel={t("optional")} maxLength={3000} />
                  </ActionForm>
                </div>
              </details>
            )}
            {manage && (
              <div>
                {status === "published" ? (
                  <ActionForm action={setProgrammeStatus.bind(null, programme.id, "archived")} labels={formLabels} submitLabel={t("formation.archive")} variant="ghost" confirm={t("formation.archiveConfirm")} connected quiet />
                ) : (
                  <ActionForm action={setProgrammeStatus.bind(null, programme.id, "published")} labels={formLabels} submitLabel={t("formation.publish")} connected quiet allowed={programme.steps.length > 0} />
                )}
              </div>
            )}
          </Panel>
        );
      })}
      {manage && (
        <Panel title={t("formation.create")} description={t("formation.createBody")}>
          <ActionForm action={createProgramme} labels={formLabels} submitLabel={t("formation.save")} connected resetOnSuccess>
            <Input id="title" name="title" label={t("formation.name")} helper={t("formation.nameHelper")} maxLength={200} required autoComplete="off" />
            <Select id="kind" name="kind" label={t("formation.kind")} defaultValue="prayer">
              {FORMATION_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`formation.kinds.${kind}`)}
                </option>
              ))}
            </Select>
            <Input id="starts_on" name="starts_on" type="date" label={t("formation.start")} optionalLabel={t("optional")} />
            <Input id="ends_on" name="ends_on" type="date" label={t("formation.end")} optionalLabel={t("optional")} />
            <Textarea id="description" name="description" rows={3} label={t("create.about")} optionalLabel={t("optional")} maxLength={2000} />
          </ActionForm>
        </Panel>
      )}
    </>
  );
}
