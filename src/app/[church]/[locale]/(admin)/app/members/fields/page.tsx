import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { createFieldDefinition, setFieldArchived } from "@/modules/members/lifecycle-actions";
import { canManageFields, loadFieldDefinitions } from "@/modules/members/lifecycle-queries";
import { FIELD_TYPES } from "@/modules/members/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members.extra");
  return { title: t("title") };
}

/** The extra information this church keeps on a person. */
export default async function FieldsPage() {
  const [church, locale, t, m, formLabels] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("members.extra"),
    getTranslations("members"),
    getFormLabels(),
  ]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{m("list.preview")}</Notice>;
  const [fields, manage] = await Promise.all([loadFieldDefinitions(access, locale, true), canManageFields(access)]);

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
      <Panel title={t("current")}>
        {fields.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {fields.map((field) => (
              <li key={field.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-body font-medium text-neutral-900">{field.label}</p>
                  <p className="text-body-sm text-neutral-600">
                    {t(`types.${field.type}`)}
                    {field.options.length > 0 && ` · ${field.options.join(", ")}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {field.archived && <Badge tone="neutral">{t("archived")}</Badge>}
                  {manage && (
                    <ActionForm
                      action={setFieldArchived.bind(null, field.id, !field.archived)}
                      labels={formLabels}
                      submitLabel={field.archived ? t("restore") : t("archive")}
                      variant="ghost"
                      confirm={field.archived ? undefined : t("archiveConfirm")}
                      connected
                      quiet
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {manage ? (
        <Panel title={t("add")} description={t("addBody")}>
          <ActionForm action={createFieldDefinition} labels={formLabels} submitLabel={t("submit")} connected resetOnSuccess>
            <Input id="label_fr" name="label_fr" label={t("labelFr")} helper={t("labelHelper")} maxLength={80} required autoComplete="off" />
            <Input id="label_en" name="label_en" label={t("labelEn")} optionalLabel={m("fields.optional")} maxLength={80} autoComplete="off" />
            <Select id="field_type" name="field_type" label={t("type")} defaultValue="text" required>
              {FIELD_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`types.${type}`)}
                </option>
              ))}
            </Select>
            <Textarea id="options" name="options" rows={3} label={t("options")} helper={t("optionsHelper")} optionalLabel={m("fields.optional")} maxLength={600} />
          </ActionForm>
        </Panel>
      ) : (
        <Notice tone="info">{t("adminOnly")}</Notice>
      )}
    </>
  );
}
