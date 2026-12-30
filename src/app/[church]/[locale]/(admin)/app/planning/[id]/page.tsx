import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { archiveSermonDraft, saveSermonDraft } from "@/modules/planning/actions";
import { speakingMinutes } from "@/modules/planning/model";
import { loadSermonDraft } from "@/modules/planning/queries";
import { StudySection } from "@/modules/study/section";

type Props = PageProps<"/[church]/[locale]/app/planning/[id]">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("planning.editor");
  return { title: t("tabTitle") };
}

/** One sermon draft: read and written by its author alone. Every saved change keeps the previous text. */
export default async function SermonDraftPage({ params }: Props) {
  const { id } = await params;
  if (!UUID_SCHEMA.safeParse(id).success) notFound();
  const [church, locale, t, p, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("planning.editor"), getTranslations("planning"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{p("preview")}</Notice>;
  const draft = await loadSermonDraft(access, id);
  if (!draft || draft.archived_at) notFound();
  const stamp = (iso: string) => `${formatLongDate(iso.slice(0, 10), locale, "UTC")} · ${new Intl.DateTimeFormat(locale, { timeZone: church.timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date(iso))}`;

  return (
    <>
      <PageHeader
        title={draft.title}
        description={t("minutes", { count: speakingMinutes(draft.body) })}
        actions={
          <Link href="/app/planning" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        }
      />
      <StudySection insertInto="body" />

      <Panel title={t("text")} description={t("textBody")}>
        <ActionForm action={saveSermonDraft.bind(null, draft.id)} labels={formLabels} submitLabel={t("save")} connected>
          <Input id="title" name="title" label={p("drafts.titleLabel")} defaultValue={draft.title} maxLength={200} required />
          <div className="grid gap-4 md:grid-cols-2">
            <Input id="passage" name="passage" label={p("passage")} defaultValue={draft.passage ?? ""} maxLength={300} />
            <Input id="theme" name="theme" label={p("drafts.theme")} defaultValue={draft.theme ?? ""} maxLength={300} />
            <Input id="series" name="series" label={p("series")} defaultValue={draft.series ?? ""} maxLength={200} />
            <Input id="preach_on" name="preach_on" type="date" label={t("preachOn")} defaultValue={draft.preach_on ?? ""} />
            <Select id="language" name="language" label={t("language")} defaultValue={draft.language}>
              <option value="fr">Français</option>
              <option value="en">English</option>
            </Select>
            <Select id="status" name="status" label={p("status")} defaultValue={draft.status}>
              <option value="draft">{p("drafts.draft")}</option>
              <option value="final">{p("drafts.final")}</option>
            </Select>
          </div>
          <Textarea id="body" name="body" rows={24} label={t("body")} helper={t("bodyHelper")} defaultValue={draft.body} maxLength={60000} />
        </ActionForm>
      </Panel>

      <Notice tone="info" title={t("assistant.title")}>
        {t("assistant.body")}
      </Notice>

      <Panel title={t("versions.title", { count: draft.versions.length })} description={t("versions.body")}>
        {draft.versions.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("versions.none")}</p>
        ) : (
          <div className="flex flex-col gap-3">
            {draft.versions.map((version) => (
              <details key={version.id} className="rounded-md border border-neutral-200 p-4">
                <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">
                  {stamp(version.saved_at)} · {t("minutes", { count: speakingMinutes(version.body) })}
                </summary>
                <p className="mt-3 whitespace-pre-line text-body text-neutral-900">{version.body}</p>
              </details>
            ))}
          </div>
        )}
      </Panel>

      <div>
        <ActionForm action={archiveSermonDraft.bind(null, draft.id)} labels={formLabels} submitLabel={t("archive")} variant="ghost" confirm={t("archiveConfirm")} connected quiet redirectTo="/app/planning" />
      </div>
    </>
  );
}
