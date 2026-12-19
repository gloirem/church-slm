import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Input, Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getCmsAccess } from "@/modules/cms/access";
import { ActionForm } from "@/modules/cms/action-form";
import { deleteRow, moveNavItem, saveNavItem } from "@/modules/cms/actions";
import { Checkbox, getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import type { Row } from "@/modules/website/sources/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cms.areas");
  return { title: t("navigation") };
}

const LOCATIONS = ["header", "footer"] as const;

export default async function NavigationPage() {
  const [church, locale, t, formLabels] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("cms"),
    getFormLabels(),
  ]);
  const access = await getCmsAccess(church.slug);
  if (!access.can("cms.view")) return <NoAccess />;
  const items = await access.source.navigation();
  const canWrite = access.can("cms.publish");

  const fields = (item: Row<"nav"> | null, location: string) => {
    const id = item?.id ?? "new";
    const label = (item?.label ?? {}) as { fr?: string; en?: string };
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        <Input id={`label-fr-${id}`} name="label_fr" label={t("fields.label_fr")} defaultValue={label.fr ?? ""} maxLength={60} required />
        <Input id={`label-en-${id}`} name="label_en" label={t("fields.label_en")} defaultValue={label.en ?? ""} maxLength={60} />
        <Input
          id={`href-${id}`}
          name="href"
          label={t("fields.href")}
          helper={t("help.href")}
          defaultValue={item?.href ?? ""}
          maxLength={500}
          autoCapitalize="none"
          spellCheck={false}
          required
        />
        <Select id={`location-${id}`} name="location" label={t("fields.location")} defaultValue={location}>
          {LOCATIONS.map((option) => (
            <option key={option} value={option}>
              {t(`navigation.${option}`)}
            </option>
          ))}
        </Select>
        <Checkbox id={`visible-${id}`} name="is_visible" label={t("fields.is_visible")} defaultChecked={item?.is_visible ?? true} />
      </div>
    );
  };

  return (
    <>
      <PageHeader title={t("areas.navigation")} description={t("overview.about.navigation")} />
      {LOCATIONS.map((location) => {
        const list = items.filter((item) => item.location === location);
        return (
          <Panel key={location} title={t(`navigation.${location}`)} description={t(`navigation.${location}Hint`)}>
            {list.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("navigation.empty")}</p>
            ) : (
              <ol className="flex flex-col divide-y divide-neutral-200 border-y border-neutral-200">
                {list.map((item, index) => (
                  <li key={item.id} className="flex flex-col gap-3 py-3">
                    <div className="flex items-center gap-3">
                      <span aria-hidden="true" className="w-6 text-body-sm font-semibold text-neutral-500 tabular-nums">
                        {index + 1}
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="flex flex-wrap items-center gap-2 text-body font-semibold">
                          {localize(item.label, locale)?.text}
                          {!item.is_visible && <Badge icon="eyeOff">{t("navigation.hidden")}</Badge>}
                        </span>
                        <span className="truncate text-body-sm text-neutral-600">{item.href}</span>
                      </div>
                      {canWrite && (
                        <div className="flex shrink-0 gap-1">
                          <ActionForm
                            action={moveNavItem.bind(null, item.id, "up")}
                            labels={formLabels}
                            submitLabel={t("navigation.moveUp", { label: localize(item.label, locale)?.text ?? "" })}
                            variant="secondary"
                            icon="arrowUp"
                            iconOnly
                            connected={access.connected}
                            allowed={index > 0}
                          />
                          <ActionForm
                            action={moveNavItem.bind(null, item.id, "down")}
                            labels={formLabels}
                            submitLabel={t("navigation.moveDown", { label: localize(item.label, locale)?.text ?? "" })}
                            variant="secondary"
                            icon="arrowDown"
                            iconOnly
                            connected={access.connected}
                            allowed={index < list.length - 1}
                          />
                        </div>
                      )}
                    </div>
                    {canWrite && (
                      <details className="group pl-9">
                        <summary className="flex min-h-11 w-fit cursor-pointer items-center text-body-sm font-semibold text-brand hover:underline">
                          {t("navigation.edit")}
                        </summary>
                        <div className="flex flex-col gap-3 pt-2 pb-3">
                          <ActionForm
                            action={saveNavItem.bind(null, item.id)}
                            labels={formLabels}
                            submitLabel={t("editor.save")}
                            connected={access.connected}
                          >
                            {fields(item, location)}
                          </ActionForm>
                          <ActionForm
                            action={deleteRow.bind(null, "website_navigation", item.id)}
                            labels={formLabels}
                            submitLabel={t("navigation.delete")}
                            variant="ghost"
                            quiet
                            icon="trash"
                            connected={access.connected}
                            confirm={t("navigation.confirmDelete")}
                          />
                        </div>
                      </details>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        );
      })}
      {canWrite && (
        <Panel title={t("navigation.add")} description={t("navigation.defaultHint")}>
          <ActionForm
            action={saveNavItem.bind(null, null)}
            labels={formLabels}
            submitLabel={t("navigation.add")}
            icon="plus"
            connected={access.connected}
            resetOnSuccess
          >
            {fields(null, "header")}
          </ActionForm>
        </Panel>
      )}
    </>
  );
}
