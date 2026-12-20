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
import { createDevotional, setDevotionalStatus } from "@/modules/reading/actions";
import { DEVOTIONAL_KINDS, isPlanStatus, oneOfKind, todayIn } from "@/modules/reading/model";
import { loadDevotionals } from "@/modules/reading/queries";
import { connection } from "next/server";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reading");
  return { title: t("devotionals.title") };
}

/** The devotional library: texts written by the church, with optional audio and video links. */
export default async function DevotionalsPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("reading"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("reading.view") && !access.can("reading.manage")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const manage = access.can("reading.manage");
  const items = await loadDevotionals(access);

  return (
    <>
      <PageHeader
        title={t("devotionals.title")}
        description={t("devotionals.body")}
        actions={
          <Link href="/app/reading" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        }
      />
      {items.length === 0 ? (
        <EmptyState title={t("devotionals.empty")} description={t("devotionals.emptyBody")} />
      ) : (
        <Panel>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {items.map((item) => {
              const status = isPlanStatus(item.status) ? item.status : "draft";
              return (
                <li key={item.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-body font-semibold text-neutral-900">{item.title}</p>
                    <Badge tone={status === "published" ? "success" : status === "draft" ? "info" : "neutral"}>{t(`status.${status}`)}</Badge>
                  </div>
                  <p className="text-body-sm text-neutral-600">
                    {t(`devotionals.kinds.${oneOfKind(DEVOTIONAL_KINDS, item.kind, "daily")}`)} · {item.language === "en" ? "English" : "Français"} · {formatLongDate(item.publish_on, locale, "UTC")}
                    {item.scripture_ref && ` · ${item.scripture_ref}`}
                    {item.audio_url && ` · ${t("devotionals.hasAudio")}`}
                    {item.video_url && ` · ${t("devotionals.hasVideo")}`}
                  </p>
                  {manage && (
                    <div>
                      {status === "published" ? (
                        <ActionForm action={setDevotionalStatus.bind(null, item.id, "archived")} labels={formLabels} submitLabel={t("devotionals.archive")} variant="ghost" connected quiet />
                      ) : (
                        <ActionForm action={setDevotionalStatus.bind(null, item.id, "published")} labels={formLabels} submitLabel={t("devotionals.publish")} variant="secondary" connected quiet />
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
      {manage && (
        <Panel title={t("devotionals.create")} description={t("devotionals.createBody")}>
          <ActionForm action={createDevotional} labels={formLabels} submitLabel={t("devotionals.save")} connected resetOnSuccess>
            <Input id="title" name="title" label={t("devotionals.name")} maxLength={200} required autoComplete="off" />
            <Select id="kind" name="kind" label={t("devotionals.kind")} defaultValue="daily">
              {DEVOTIONAL_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`devotionals.kinds.${kind}`)}
                </option>
              ))}
            </Select>
            <Select id="language" name="language" label={t("devotionals.language")} defaultValue={locale === "en" ? "en" : "fr"}>
              <option value="fr">Français</option>
              <option value="en">English</option>
            </Select>
            <Input id="publish_on" name="publish_on" type="date" label={t("devotionals.date")} helper={t("devotionals.dateHelper")} defaultValue={todayIn(church.timeZone)} required />
            <Input id="scripture_ref" name="scripture_ref" label={t("devotionals.scripture")} helper={t("devotionals.scriptureHelper")} optionalLabel={t("optional")} maxLength={200} autoComplete="off" />
            <Textarea id="body" name="body" rows={8} label={t("devotionals.text")} maxLength={20000} />
            <Textarea id="reflection_questions" name="reflection_questions" rows={3} label={t("devotionals.questions")} optionalLabel={t("optional")} maxLength={2000} />
            <Input id="audio_url" name="audio_url" type="url" label={t("devotionals.audio")} helper={t("devotionals.linkHelper")} optionalLabel={t("optional")} maxLength={1000} autoComplete="off" />
            <Input id="video_url" name="video_url" type="url" label={t("devotionals.video")} helper={t("devotionals.linkHelper")} optionalLabel={t("optional")} maxLength={1000} autoComplete="off" />
          </ActionForm>
        </Panel>
      )}
    </>
  );
}
