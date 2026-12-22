import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { formatShortDate } from "@/lib/format";
import { AdminTabs } from "@/modules/administration/views";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { purgeRecord, restoreRecord } from "@/modules/recycle/actions";
import { isRecycleKind } from "@/modules/recycle/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("recycle");
  return { title: t("pageTitle") };
}

/** Administration → Corbeille: what was deleted, by whom, and one button to bring it back. */
export default async function RecycleBinPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("recycle"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("empty")}</Notice>;
  await connection();
  if (!access.userId || !access.supabase || !access.organizationId) return <NoAccess />;
  const { data, error } = await access.supabase.rpc("recycle_list", { p_organization_id: access.organizationId });
  if (error) console.error("[recycle]", error.code, error.message);
  const rows = data ?? [];
  return (
    <>
      <PageHeader title={t("pageTitle")} description={t("pageBody")} />
      <AdminTabs current="bin" />
      {error ? (
        <Notice tone="error">{formLabels.errors.failed}</Notice>
      ) : rows.length === 0 ? (
        <EmptyState title={t("empty")} description={t("emptyBody")} />
      ) : (
        <Panel title={t("listTitle", { count: rows.length })}>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <p className="text-body font-semibold text-neutral-900 [overflow-wrap:anywhere]">{row.label}</p>
                  <p className="text-body-sm text-neutral-600">
                    {isRecycleKind(row.kind) ? t(`kinds.${row.kind}`) : row.kind}
                    {row.attached > 0 && ` · ${t("withOthers", { count: row.attached })}`}
                  </p>
                  <p className="text-body-sm text-neutral-600">
                    {t("deletedBy", { name: row.deleted_by_name ?? "—", date: formatShortDate(row.deleted_at, locale, church.timeZone) })}
                    {row.reason && ` · ${row.reason}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ActionForm action={restoreRecord.bind(null, row.id)} labels={formLabels} submitLabel={t("restore")} variant="secondary" connected quiet />
                  {row.can_purge && <ActionForm action={purgeRecord.bind(null, row.id)} labels={formLabels} submitLabel={t("purge")} variant="ghost" confirm={t("purgeConfirm", { name: row.label })} connected quiet />}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
