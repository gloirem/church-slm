import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { updateMyContact } from "@/modules/portal/actions";
import { MEMBER_HOME } from "@/modules/portal/model";
import { loadPortal } from "@/modules/portal/queries";

/** Rendered on request, under the reader's own session. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("portal.edit");
  return { title: t("title") };
}

/** The four things a person may change on their own record. */
export default async function EditMyContactPage() {
  const [church, t, m, formLabels] = await Promise.all([
    getCurrentChurch(),
    getTranslations("portal"),
    getTranslations("members"),
    getFormLabels(),
  ]);
  const portal = await loadPortal(church.slug);
  if (portal.state === "preview" || portal.state === "signedOut") return null;
  if (portal.state !== "ready") return <Notice tone="pending">{t("noRecord.title")}</Notice>;
  const { person } = portal;
  const optional = m("fields.optional");

  return (
    <>
      <PageHeader
        eyebrow={t("title")}
        title={t("edit.title")}
        description={t("edit.description")}
        actions={
          <Link href={MEMBER_HOME} className={buttonClasses("secondary")}>
            {t("edit.back")}
          </Link>
        }
      />
      <Panel>
        <ActionForm action={updateMyContact} labels={formLabels} submitLabel={t("edit.submit")} connected warnOnLeave redirectTo={MEMBER_HOME}>
          <Input id="phone" name="phone" type="tel" inputMode="tel" label={m("fields.phone")} helper={m("fields.phoneHelper")} optionalLabel={optional} defaultValue={person.phone ?? ""} maxLength={32} autoComplete="tel" />
          <Input id="email" name="email" type="email" label={m("fields.email")} helper={t("edit.emailHelper")} optionalLabel={optional} defaultValue={person.email ?? ""} maxLength={254} autoComplete="email" />
          <Textarea id="address" name="address" rows={2} label={m("fields.address")} optionalLabel={optional} defaultValue={person.address ?? ""} maxLength={300} />
          <Select id="preferred_locale" name="preferred_locale" label={m("fields.language")} optionalLabel={optional} defaultValue={person.preferred_locale ?? ""}>
            <option value="">{m("fields.languageNone")}</option>
            <option value="fr">{m("fields.fr")}</option>
            <option value="en">{m("fields.en")}</option>
          </Select>
        </ActionForm>
      </Panel>
    </>
  );
}
