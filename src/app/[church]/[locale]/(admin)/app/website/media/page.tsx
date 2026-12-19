import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { formatNumber, formatShortDate } from "@/lib/format";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getCmsAccess } from "@/modules/cms/access";
import { ActionForm } from "@/modules/cms/action-form";
import { uploadMedia } from "@/modules/cms/actions";
import { ImageInput } from "@/modules/cms/image-input";
import { MEDIA_MAX_BYTES, MEDIA_TYPES } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { mediaUrl } from "@/modules/website/mappers";
import { getSupabaseConfig } from "@/services/supabase/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cms.areas");
  return { title: t("media") };
}

export default async function MediaPage() {
  const [church, locale, t, formLabels] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("cms"),
    getFormLabels(),
  ]);
  const access = await getCmsAccess(church.slug);
  if (!access.can("cms.view")) return <NoAccess />;
  const assets = await access.source.allMedia();
  const supabaseUrl = getSupabaseConfig()?.url;
  const megabytes = MEDIA_MAX_BYTES / 1024 / 1024;

  return (
    <>
      <PageHeader title={t("areas.media")} description={t("overview.about.media")} />

      {access.can("cms.create") && (
        <Panel title={t("media.upload")}>
          {!access.connected && <Notice tone="pending">{t("media.notConnected")}</Notice>}
          <ActionForm
            action={uploadMedia}
            labels={formLabels}
            submitLabel={t("media.upload")}
            icon="plus"
            connected={access.connected}
            resetOnSuccess
          >
            <ImageInput
              id="media-file"
              label={t("media.file")}
              helper={t("media.fileHelp", { size: megabytes })}
              accept={Object.keys(MEDIA_TYPES).join(",")}
              disabled={!access.connected}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input id="alt_fr" name="alt_fr" label={t("fields.alt_fr")} helper={t("help.alt")} maxLength={200} disabled={!access.connected} />
              <Input id="alt_en" name="alt_en" label={t("fields.alt_en")} maxLength={200} disabled={!access.connected} />
            </div>
          </ActionForm>
        </Panel>
      )}

      {assets.length === 0 ? (
        <EmptyState title={t("media.empty")} description={t("media.emptyBody")} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {assets.map((asset) => {
            const src = asset.mime_type.startsWith("image/") ? mediaUrl(asset.storage_path, supabaseUrl) : null;
            const alt = localize(asset.alt, locale)?.text;
            return (
              <li key={asset.id} className="flex flex-col overflow-hidden rounded-lg border border-neutral-200 bg-neutral-0">
                <div className="flex aspect-[4/3] items-center justify-center bg-neutral-100 text-neutral-500">
                  {src ? (
                    <Image src={src} alt={alt ?? ""} width={400} height={300} sizes="(min-width: 1024px) 300px, 50vw" className="size-full object-cover" />
                  ) : (
                    <Icon name={asset.mime_type.startsWith("image/") ? "image" : "file"} className="size-10" />
                  )}
                </div>
                <div className="flex flex-col gap-1 p-4">
                  <p className="truncate text-body-sm font-semibold">{asset.storage_path.split("/").pop()}</p>
                  <p className="text-caption font-medium text-neutral-600">
                    {[
                      asset.mime_type.split("/")[1].toUpperCase(),
                      asset.bytes && `${formatNumber(Math.max(1, Math.round(asset.bytes / 1024)), locale)} ${t("media.kilobytes")}`,
                      asset.width && asset.height && `${asset.width} × ${asset.height}`,
                      formatShortDate(asset.created_at, locale, church.timeZone),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="text-body-sm text-neutral-600">{alt ?? t("media.noAlt")}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
