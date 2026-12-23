import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { Checkbox, getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { saveServiceForm } from "@/modules/service/actions";
import { MAX_FIELDS } from "@/modules/service/model";
import { loadServiceForm } from "@/modules/service/queries";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("service.editor");
  return { title: t("title") };
}

/** The questions one department answers in "Mon service". */
export default async function ServiceFormPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, church, t, formLabels] = await Promise.all([params, getCurrentChurch(), getTranslations("service.editor"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const form = UUID_SCHEMA.safeParse(id).success ? await loadServiceForm(access, id) : null;
  if (!form) return <NoAccess />;
  const types = form.discreet ? (["n", "y"] as const) : (["n", "y", "t"] as const);
  return (
    <>
      <PageHeader title={form.name} description={t("description")} actions={<Link href="/app/ministries/service" className={buttonClasses("secondary")}>{t("back")}</Link>} />
      {form.target === "attendance" && <Notice tone="info">{t("attendance")}</Notice>}
      {form.target === "offering" && <Notice tone="info">{t("offering")}</Notice>}
      {form.discreet && <Notice tone="info">{t("discreet")}</Notice>}
      <Panel title={t("questions")}>
        <ActionForm action={saveServiceForm.bind(null, id, form.fields, false)} labels={formLabels} submitLabel={t("save")} connected warnOnLeave className="flex flex-col gap-5">
          <ol className="flex flex-col gap-4">
            {Array.from({ length: MAX_FIELDS }, (_, index) => {
              const field = form.fields[index];
              return (
                <li key={`${index}-${field?.k ?? ""}`} className="grid items-end gap-3 border-b border-neutral-200 pb-4 last:border-0 md:grid-cols-[minmax(0,1fr)_12rem_9rem]">
                  <input type="hidden" name={`key_${index}`} value={field?.k ?? ""} />
                  <Input id={`label_${index}`} name={`label_${index}`} label={t("question", { number: index + 1 })} defaultValue={field?.l.fr ?? ""} maxLength={80} />
                  <Select id={`type_${index}`} name={`type_${index}`} label={t("type")} defaultValue={field?.t ?? "n"}>
                    {types.map((type) => <option key={type} value={type}>{t(`types.${type}`)}</option>)}
                  </Select>
                  <Checkbox id={`required_${index}`} name={`required_${index}`} label={t("required")} defaultChecked={field?.r ?? false} />
                </li>
              );
            })}
          </ol>
          <Select id="who" name="who" label={t("who")} defaultValue={form.who}>
            <option value="all">{t("whoAll")}</option>
            <option value="leaders">{t("whoLeaders")}</option>
          </Select>
        </ActionForm>
        {form.own && <ActionForm action={saveServiceForm.bind(null, id, [], true)} labels={formLabels} submitLabel={t("reset")} variant="ghost" confirm={t("resetConfirm")} connected quiet />}
      </Panel>
    </>
  );
}
