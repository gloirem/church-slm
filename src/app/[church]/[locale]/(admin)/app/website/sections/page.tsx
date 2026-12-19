import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Input, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { LOCALES } from "@/i18n/config";
import { getCurrentChurch } from "@/lib/tenant/current";
import { getCmsAccess } from "@/modules/cms/access";
import { ActionForm } from "@/modules/cms/action-form";
import { saveSection } from "@/modules/cms/actions";
import { editorRowCount, SECTION_FORMS, sectionFormValues, type ItemField, type SectionField } from "@/modules/cms/section-forms";
import { Checkbox, getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { SECTION_CODES, type SectionCode } from "@/modules/website/sections";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cms.areas");
  return { title: t("sections") };
}

/**
 * Editor of the homepage sections (hero, vision, mission, departments,
 * magazine…). One form per section; each is saved on its own and is live at
 * once, like the profile. A section that was never saved does not exist in the
 * database yet: the public page simply leaves it out.
 */
export default async function SectionsPage() {
  const [church, t, formLabels] = await Promise.all([getCurrentChurch(), getTranslations("cms"), getFormLabels()]);
  const access = await getCmsAccess(church.slug);
  if (!access.can("cms.view")) return <NoAccess />;
  const rows = await access.source.sections();
  const canWrite = access.canForChurch("cms.publish");

  const fieldLabel = (name: string) => t(`sections.fields.${name}`);
  const bilingual = (code: SectionCode, name: string, label: string, values: Record<string, string>, max: number, long = false) => (
    <div className="grid gap-4 sm:grid-cols-2">
      {LOCALES.map((language) => {
        const props = {
          id: `${code}-${name}_${language}`,
          name: `${name}_${language}`,
          label: t("sections.inLanguage", { label, language: t(`sections.languages.${language}`) }),
          defaultValue: values[`${name}_${language}`] ?? "",
          maxLength: max,
          readOnly: !canWrite,
          lang: language,
        };
        return long ? <Textarea key={language} rows={3} {...props} /> : <Input key={language} {...props} />;
      })}
    </div>
  );

  const itemField = (code: SectionCode, prefix: string, sub: ItemField, values: Record<string, string>) => {
    const name = `${prefix}_${sub.name}`;
    if (sub.kind === "text") return <div key={name}>{bilingual(code, name, fieldLabel(sub.name), values, sub.max, sub.long)}</div>;
    return (
      <Input
        key={name}
        id={`${code}-${name}`}
        name={name}
        type={sub.kind === "month" ? "month" : "text"}
        inputMode={sub.kind === "number" ? "numeric" : undefined}
        label={fieldLabel(sub.name)}
        defaultValue={values[name] ?? ""}
        placeholder={sub.kind === "month" ? "2026-11" : undefined}
        maxLength={sub.kind === "plain" ? sub.max : sub.kind === "number" ? 6 : 7}
        readOnly={!canWrite}
      />
    );
  };

  const field = (code: SectionCode, item: SectionField, values: Record<string, string>, content: unknown) => {
    switch (item.kind) {
      case "text":
        return bilingual(code, item.name, fieldLabel(item.label ?? item.name), values, item.max, item.long);
      case "plain":
        return (
          <Input
            id={`${code}-${item.name}`}
            name={item.name}
            label={fieldLabel(item.label ?? item.name)}
            defaultValue={values[item.name] ?? ""}
            maxLength={item.max}
            readOnly={!canWrite}
          />
        );
      case "lines":
        return (
          <div className="grid gap-4 sm:grid-cols-2">
            {LOCALES.map((language) => (
              <Textarea
                key={language}
                id={`${code}-${item.name}_${language}`}
                name={`${item.name}_${language}`}
                label={t("sections.inLanguage", { label: fieldLabel(item.name), language: t(`sections.languages.${language}`) })}
                helper={t("sections.linesHelp")}
                defaultValue={values[`${item.name}_${language}`] ?? ""}
                rows={4}
                readOnly={!canWrite}
                lang={language}
              />
            ))}
          </div>
        );
      case "texts":
        return (
          <>
            {Array.from({ length: item.count }, (_, index) => (
              <div key={index}>
                {bilingual(code, `${item.name}_${index}`, t(`sections.fields.${item.name}_${index}`), values, item.max)}
              </div>
            ))}
          </>
        );
      case "list":
        return (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h3 className="text-body font-semibold text-neutral-900">{fieldLabel(item.name)}</h3>
              <p className="text-body-sm text-neutral-600">{t("sections.listHelp", { max: item.maxRows })}</p>
            </div>
            {Array.from({ length: editorRowCount(item, content) }, (_, index) => (
              <fieldset key={index} className="flex flex-col gap-4 rounded-md border border-neutral-200 p-4">
                <legend className="px-1 text-body-sm font-semibold text-neutral-600">
                  {t("sections.row", { label: t(`sections.rows.${item.name}`), number: index + 1 })}
                </legend>
                {item.item.some((sub) => sub.kind !== "text") && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {item.item
                      .filter((sub) => sub.kind !== "text")
                      .map((sub) => itemField(code, `${item.name}_${index}`, sub, values))}
                  </div>
                )}
                {item.item.filter((sub) => sub.kind === "text").map((sub) => itemField(code, `${item.name}_${index}`, sub, values))}
              </fieldset>
            ))}
          </div>
        );
    }
  };

  return (
    <>
      <PageHeader title={t("areas.sections")} description={t("sections.intro")} />
      {!canWrite && <Notice tone="info">{t("sections.readOnly")}</Notice>}
      {SECTION_CODES.map((code) => {
        const row = rows.find((candidate) => candidate.code === code) ?? null;
        const values = sectionFormValues(code, row?.content ?? null);
        return (
          <Panel key={code} title={t(`sections.codes.${code}.title`)} description={t(`sections.codes.${code}.description`)}>
            <p>
              {row === null ? (
                <Badge icon="edit">{t("sections.state.missing")}</Badge>
              ) : row.is_visible ? (
                <Badge tone="success" icon="globe">
                  {t("sections.state.visible")}
                </Badge>
              ) : (
                <Badge icon="eye">{t("sections.state.hidden")}</Badge>
              )}
            </p>
            <ActionForm
              action={saveSection.bind(null, code)}
              labels={formLabels}
              submitLabel={t("editor.save")}
              connected={access.connected}
              allowed={canWrite}
              warnOnLeave
            >
              {SECTION_FORMS[code].map((item) => (
                <div key={item.name}>{field(code, item, values, row?.content ?? null)}</div>
              ))}
              <Checkbox
                id={`${code}-visible`}
                name="is_visible"
                label={t("sections.visible")}
                helper={t("sections.visibleHelp")}
                defaultChecked={row?.is_visible ?? true}
                disabled={!canWrite}
              />
            </ActionForm>
          </Panel>
        );
      })}
    </>
  );
}
