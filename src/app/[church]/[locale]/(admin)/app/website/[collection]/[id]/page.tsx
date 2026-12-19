import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { formatShortDate, formatTime } from "@/lib/format";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getCmsAccess } from "@/modules/cms/access";
import { ActionForm } from "@/modules/cms/action-form";
import { changeStatus, saveContent } from "@/modules/cms/actions";
import { isCollectionKey, websiteHref } from "@/modules/cms/areas";
import { COLLECTIONS, contentFormValues, type Field } from "@/modules/cms/collections";
import { LocaleTabs } from "@/modules/cms/locale-tabs";
import { MarkdownField } from "@/modules/cms/markdown-field";
import { Checkbox, getFormLabels, getStatusLabels, NoAccess, Panel, StatusChip } from "@/modules/cms/ui";
import { availableTransitions, canEditContent, type WorkflowAction } from "@/modules/cms/workflow";
import type { ContentStatus } from "@/services/supabase/types";

type Props = PageProps<"/[church]/[locale]/app/website/[collection]/[id]">;

const NEW = "new";

/** An id that was not prerendered is rendered in full on request: the menus need the real URL. */
export const instant = false;

export function generateStaticParams() {
  return [{ id: NEW }];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ collection }, t] = await Promise.all([params, getTranslations("cms")]);
  return isCollectionKey(collection) ? { title: t(`editor.title.${collection}`) } : {};
}

const ACTION_STYLE: Record<WorkflowAction, { variant: "primary" | "secondary" | "danger"; icon: "check" | "globe" | "edit" | "file" | "clock" }> = {
  submit: { variant: "primary", icon: "clock" },
  approve: { variant: "primary", icon: "check" },
  publish: { variant: "primary", icon: "globe" },
  return: { variant: "secondary", icon: "edit" },
  unpublish: { variant: "secondary", icon: "edit" },
  restore: { variant: "secondary", icon: "edit" },
  archive: { variant: "danger", icon: "file" },
};

export default async function EditorPage({ params }: Props) {
  const [{ collection, id }, church, locale, t, common, formLabels, statusLabels] = await Promise.all([
    params,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("cms"),
    getTranslations("common"),
    getFormLabels(),
    getStatusLabels(),
  ]);
  if (!isCollectionKey(collection)) notFound();
  const access = await getCmsAccess(church.slug);
  if (!access.can("cms.view")) return <NoAccess />;

  const { table, fields } = COLLECTIONS[collection];
  const isNew = id === NEW;
  const [row, series, revisions] = await Promise.all([
    isNew ? null : access.source.byId(table, id),
    collection === "sermons" ? access.source.series() : [],
    isNew ? [] : access.source.revisions(table, id),
  ]);
  if (!isNew && !row) notFound();

  const status: ContentStatus = row?.status ?? "draft";
  // In preview mode nobody is signed in: the sample content is shown as its author would see it.
  const isOwner = !access.connected || (row !== null && row.created_by === access.userId);
  const editable = isNew ? access.can("cms.create") : canEditContent(status, access.can, isOwner);
  const transitions = isNew ? [] : availableTransitions(status, access.can, { isOwner, skipReview: access.skipReview });
  const values = contentFormValues(collection, row as Record<string, unknown> | null, church.timeZone);
  const publishAt = row && "publish_at" in row ? row.publish_at : null;
  const scheduled = status === "published" && publishAt !== null && new Date(publishAt) > new Date();
  const dateTime = (iso: string) =>
    `${formatShortDate(iso, locale, church.timeZone)} · ${formatTime(iso, locale, church.timeZone)}`;

  const label = (name: string) => t(`fields.${name}`);
  const helper = (name: string) => (t.has(`help.${name}`) ? t(`help.${name}`, { timeZone: church.timeZone }) : undefined);
  const text = (name: string) => String(values[name] ?? "");

  function i18nField(field: Extract<Field, { type: "i18n" }>, language: Locale) {
    const name = `${field.name}_${language}`;
    const common = { key: name, id: name, name, label: label(field.name), defaultValue: text(name), maxLength: field.max, readOnly: !editable };
    if (field.input === "markdown") {
      return (
        <MarkdownField
          {...common}
          labels={{
            write: t("markdown.write"),
            preview: t("markdown.preview"),
            help: t("markdown.help"),
            empty: t("markdown.empty"),
            loading: t("markdown.loading"),
            failed: t("markdown.failed"),
          }}
        />
      );
    }
    const required = field.required && language === "fr";
    return field.input === "textarea" ? (
      <Textarea {...common} helper={helper(field.name)} rows={3} />
    ) : (
      <Input {...common} helper={helper(field.name)} required={required} />
    );
  }

  function plainField(field: Exclude<Field, { type: "i18n" }>) {
    const { name } = field;
    const base = { key: name, id: name, name, label: label(name), helper: helper(name) };
    const optionalLabel = "required" in field && field.required ? undefined : common("optional");
    switch (field.type) {
      case "checkbox":
        return <Checkbox {...base} defaultChecked={Boolean(values[name])} disabled={!editable} />;
      case "select":
        return (
          <Select {...base} defaultValue={text(name)} disabled={!editable}>
            {field.options === "series" ? (
              <>
                <option value="">{t("options.noSeries")}</option>
                {series.map((item) => (
                  <option key={item.id} value={item.id}>
                    {localize(item.title, locale)?.text ?? item.slug}
                  </option>
                ))}
              </>
            ) : (
              field.options.map((option) => (
                <option key={option} value={option}>
                  {t(`options.${name}.${option}`)}
                </option>
              ))
            )}
          </Select>
        );
      default:
        return (
          <Input
            {...base}
            optionalLabel={optionalLabel}
            defaultValue={text(name)}
            readOnly={!editable}
            type={field.type === "datetime" ? "datetime-local" : field.type === "date" ? "date" : field.type === "url" ? "url" : "text"}
            inputMode={field.type === "number" ? "numeric" : undefined}
            autoCapitalize={field.type === "slug" || field.type === "url" ? "none" : undefined}
            spellCheck={field.type === "slug" || field.type === "url" ? false : undefined}
          />
        );
    }
  }

  const i18nFields = fields.filter((field) => field.type === "i18n");
  const languagePanel = (language: Locale) => (
    <>
      {i18nFields.filter((field) => field.group === "content").map((field) => i18nField(field, language))}
      {i18nFields.some((field) => field.group === "seo") && (
        <fieldset className="flex flex-col gap-5 border-t border-neutral-200 pt-5">
          <legend className="eyebrow float-left w-full pb-4 text-neutral-600">{t("editor.seo")}</legend>
          {i18nFields.filter((field) => field.group === "seo").map((field) => i18nField(field, language))}
        </fieldset>
      )}
    </>
  );
  const plain = (group: Field["group"]) =>
    fields.filter((field) => field.type !== "i18n" && field.group === group).map((field) => plainField(field as Exclude<Field, { type: "i18n" }>));

  return (
    <>
      <Link
        href={websiteHref(collection)}
        className="flex min-h-11 items-center gap-1 self-start text-body-sm font-semibold text-brand hover:underline"
      >
        <Icon name="chevron" className="size-4 rotate-180" />
        {t(`areas.${collection}`)}
      </Link>
      <PageHeader
        title={isNew ? t(`list.new.${collection}`) : (localize(row?.title, locale)?.text ?? t(`editor.title.${collection}`))}
        eyebrow={t(`editor.title.${collection}`)}
        actions={
          <>
            {scheduled && publishAt && (
              <Badge tone="info" icon="clock">
                {t("list.scheduled", { date: dateTime(publishAt) })}
              </Badge>
            )}
            <StatusChip status={status} label={statusLabels[status]} />
          </>
        }
      />
      {!isNew && !editable && <Notice tone="info">{t(status === "draft" ? "editor.notYours" : "editor.locked")}</Notice>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_18rem] xl:items-start">
        <Panel>
          <ActionForm
            action={saveContent.bind(null, collection, isNew ? null : id)}
            labels={formLabels}
            submitLabel={isNew ? t("editor.create") : t("editor.save")}
            connected={access.connected}
            allowed={editable}
            redirectTo={isNew ? websiteHref(`${collection}/{id}`) : undefined}
            warnOnLeave
          >
            <LocaleTabs
              label={t("editor.languages")}
              names={{ fr: common("languageNames.fr"), en: common("languageNames.en") }}
              panels={{ fr: languagePanel("fr"), en: languagePanel("en") }}
            />
            <fieldset className="grid gap-5 border-t border-neutral-200 pt-5 sm:grid-cols-2">
              <legend className="eyebrow float-left w-full pb-4 text-neutral-600 sm:col-span-2">{t("editor.details")}</legend>
              {plain("details")}
              {plain("seo")}
            </fieldset>
          </ActionForm>
        </Panel>

        <div className="flex flex-col gap-6">
          <Panel title={t("workflow.title")} description={isNew ? t("workflow.new") : t(`workflow.hint.${status}`)}>
            {transitions.length > 0 && (
              <ul className="flex flex-col gap-3">
                {transitions.map((transition) => (
                  <li key={transition.action}>
                    <ActionForm
                      action={changeStatus.bind(null, collection, id, transition.to)}
                      labels={formLabels}
                      submitLabel={t(`workflow.actions.${transition.action}`)}
                      variant={ACTION_STYLE[transition.action].variant}
                      icon={ACTION_STYLE[transition.action].icon}
                      connected={access.connected}
                      confirm={transition.action === "archive" ? t("workflow.confirmArchive") : undefined}
                      quiet
                      className="[&_button]:w-full"
                    />
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {!isNew && (
            <Panel title={t("history.title")}>
              {revisions.length === 0 ? (
                <p className="text-body-sm text-neutral-600">{t("history.empty")}</p>
              ) : (
                <ol className="flex flex-col gap-4">
                  {revisions.map((revision) => (
                    <li key={revision.id} className="flex flex-col gap-1 border-l-2 border-neutral-200 pl-3">
                      <p className="text-body-sm font-semibold">{t(`history.actions.${revision.action}`)}</p>
                      <p className="text-caption font-medium text-neutral-600">
                        {statusLabels[revision.from_status]} → {statusLabels[revision.to_status]}
                      </p>
                      <time dateTime={revision.created_at} className="text-caption font-medium text-neutral-600">
                        {dateTime(revision.created_at)}
                      </time>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
