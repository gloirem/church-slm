import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { Textarea } from "@/components/ui/field";
import { ActionForm } from "@/modules/cms/action-form";
import { Checkbox } from "@/modules/cms/ui";
import { saveTrigger } from "@/modules/reading/actions";
import { DEFAULT_TRIGGER_MESSAGES, isInactivityTrigger } from "@/modules/reading/model";
import { loadTriggers } from "@/modules/reading/queries";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reading");
  return { title: t("triggers.title") };
}

/** The automatic messages of the church: which are sent, and in which words (French and English). */
export default async function ReadingMessagesPage() {
  const [church, t, formLabels] = await Promise.all([getCurrentChurch(), getTranslations("reading"), getFormLabels(), getCurrentLocale()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("reading.manage")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const triggers = await loadTriggers(access);

  return (
    <>
      <PageHeader
        title={t("triggers.title")}
        description={t("triggers.body")}
        actions={
          <Link href="/app/reading" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        }
      />
      <Notice tone="info">{t("triggers.channels")}</Notice>
      {triggers.map(({ code, own }) => (
        <Panel key={code} title={t(`triggers.codes.${code}`)} description={isInactivityTrigger(code) ? t("triggers.inactivity") : undefined}>
          <ActionForm action={saveTrigger.bind(null, code)} labels={formLabels} submitLabel={t("triggers.save")} variant="secondary" connected>
            <Checkbox id={`on_${code}`} name="enabled" label={t("triggers.enabled")} defaultChecked={own ? own.enabled : !isInactivityTrigger(code)} />
            <Textarea id={`fr_${code}`} name="message_fr" rows={2} label={t("triggers.fr")} defaultValue={own?.message_fr ?? DEFAULT_TRIGGER_MESSAGES[code].fr} maxLength={500} required />
            <Textarea id={`en_${code}`} name="message_en" rows={2} label={t("triggers.en")} defaultValue={own?.message_en ?? DEFAULT_TRIGGER_MESSAGES[code].en} maxLength={500} required />
          </ActionForm>
        </Panel>
      ))}
    </>
  );
}
