import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatEventWhen, formatLongDate, formatShortDate } from "@/lib/format";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getCmsAccess } from "@/modules/cms/access";
import { COLLECTION_KEYS, isCollectionKey, websiteHref } from "@/modules/cms/areas";
import { COLLECTIONS } from "@/modules/cms/collections";
import { getStatusLabels, NoAccess, StatusChip } from "@/modules/cms/ui";
import type { ContentStatus } from "@/services/supabase/types";

type Props = PageProps<"/[church]/[locale]/app/website/[collection]">;

export function generateStaticParams() {
  return COLLECTION_KEYS.map((collection) => ({ collection }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ collection }, t] = await Promise.all([params, getTranslations("cms.areas")]);
  return isCollectionKey(collection) ? { title: t(collection) } : {};
}

export default async function CollectionPage({ params }: Props) {
  const [{ collection }, church, locale, t, statusLabels] = await Promise.all([
    params,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("cms"),
    getStatusLabels(),
  ]);
  if (!isCollectionKey(collection)) notFound();
  const access = await getCmsAccess(church.slug);
  if (!access.can("cms.view")) return <NoAccess />;

  const rows = (await access.source.list(COLLECTIONS[collection].table)) as Record<string, unknown>[];
  const now = new Date();

  /** One line of context under the title, by content type. */
  const context = (row: Record<string, unknown>): string => {
    const text = (value: unknown) => (typeof value === "string" && value ? value : null);
    switch (collection) {
      case "pages":
        return [`/${row.slug}`, t(`options.page_type.${row.page_type}`)].join(" · ");
      case "sermons":
        return [text(row.speaker_name), text(row.preached_on) && formatLongDate(row.preached_on as string, locale, "UTC")]
          .filter(Boolean)
          .join(" · ");
      case "events": {
        const when = formatEventWhen(
          { startsAt: row.starts_at as string, endsAt: text(row.ends_at), allDay: row.is_all_day === true },
          locale,
          church.timeZone,
        );
        return [when.date, when.time, text(row.venue)].filter(Boolean).join(" · ");
      }
      case "announcements":
        return [row.starts_at, row.ends_at]
          .map((value) => (text(value) ? formatShortDate(value as string, locale, church.timeZone) : "…"))
          .join(" → ");
      case "series":
        return String(row.slug);
    }
  };

  return (
    <>
      <PageHeader
        title={t(`areas.${collection}`)}
        description={t(`overview.about.${collection}`)}
        actions={
          access.can("cms.create") && (
            <Link href={websiteHref(`${collection}/new`)} className={buttonClasses("primary")}>
              <Icon name="plus" className="size-4" />
              {t(`list.new.${collection}`)}
            </Link>
          )
        }
      />
      {rows.length === 0 ? (
        <EmptyState title={t("list.empty")} description={t(`overview.about.${collection}`)} />
      ) : (
        <Card>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {rows.map((row) => {
              const status = row.status as ContentStatus;
              const title = localize(row.title, locale);
              const scheduled =
                status === "published" && typeof row.publish_at === "string" && new Date(row.publish_at) > now;
              return (
                <li key={String(row.id)} className="relative flex flex-col gap-2 px-4 py-4 hover:bg-neutral-50 md:flex-row md:items-center md:gap-6 md:px-6">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Link
                      href={websiteHref(`${collection}/${row.id}`)}
                      className="text-body font-semibold text-neutral-900 after:absolute after:inset-0 hover:underline"
                    >
                      {title?.text ?? String(row.slug ?? row.id)}
                    </Link>
                    <p className="truncate text-body-sm text-neutral-600">{context(row)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 md:justify-end">
                    {title?.isFallback && <Badge icon="globe">{t("list.untranslated")}</Badge>}
                    {scheduled && (
                      <Badge tone="info" icon="clock">
                        {t("list.scheduled", { date: formatShortDate(row.publish_at as string, locale, church.timeZone) })}
                      </Badge>
                    )}
                    <StatusChip status={status} label={statusLabels[status]} />
                    <span className="text-caption font-medium text-neutral-600 md:w-24 md:text-right">
                      {formatShortDate(row.updated_at as string, locale, church.timeZone)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
