import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { NoAccess } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { loadHouseholds } from "@/modules/members/family-queries";

type Props = PageProps<"/[church]/[locale]/app/members/households">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("households");
  return { title: t("title") };
}

export default async function HouseholdsPage({ searchParams }: Props) {
  const [params, church, t] = await Promise.all([searchParams, getCurrentChurch(), getTranslations("households")]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;
  const raw = Array.isArray(params.q) ? params.q[0] : params.q;
  const search = (raw ?? "").trim().slice(0, 80);
  const data = await loadHouseholds(access, search, 1);

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <Link href="/app/members" className={buttonClasses("secondary")}>
              {t("backMembers")}
            </Link>
            {access.can("persons.create") && (
              <Link href="/app/members/households/new" className={buttonClasses("primary")}>
                <Icon name="plus" className="size-4" />
                {t("new")}
              </Link>
            )}
          </>
        }
      />
      <Card className="p-4 md:p-6">
        <form method="get" role="search" aria-label={t("search")} className="grid items-end gap-4 md:grid-cols-[1fr_auto]">
          <Input id="q" name="q" type="search" label={t("search")} placeholder={t("searchPlaceholder")} defaultValue={search} maxLength={80} />
          <button type="submit" className={buttonClasses("secondary")}>
            <Icon name="search" className="size-4" />
            {t("apply")}
          </button>
        </form>
      </Card>
      {!access.connected ? (
        <Notice tone="info">{t("list.preview")}</Notice>
      ) : data.failed ? (
        <Notice tone="error" title={t("list.failed")} />
      ) : data.rows.length === 0 ? (
        <EmptyState title={search ? t("list.noMatch") : t("list.empty")} description={search ? undefined : t("list.emptyBody")} />
      ) : (
        <>
          <p className="text-body-sm font-medium text-neutral-600" role="status">
            {t("list.count", { count: data.total })}
          </p>
          <Card>
            <ul className="flex flex-col divide-y divide-neutral-200">
              {data.rows.map((row) => (
                <li key={row.household_id} className="relative flex flex-col gap-1 px-4 py-4 hover:bg-neutral-50 md:flex-row md:items-center md:justify-between md:px-6">
                  <div className="flex min-w-0 flex-col gap-1">
                    <Link
                      href={`/app/members/households/${row.household_id}`}
                      className="text-body font-semibold text-neutral-900 after:absolute after:inset-0 hover:underline"
                    >
                      {row.name}
                    </Link>
                    <p className="truncate text-body-sm text-neutral-600">{[row.branch_name, row.address].filter(Boolean).join(" · ")}</p>
                  </div>
                  <p className="text-body-sm font-medium text-neutral-600">{t("list.people", { count: Number(row.people) })}</p>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}
