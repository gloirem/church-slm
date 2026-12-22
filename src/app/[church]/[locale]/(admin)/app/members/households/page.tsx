import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { NoAccess } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { loadHouseholdDirectory } from "@/modules/members/family-queries";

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
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const pageNumber = Number.parseInt(one(params.page), 10);
  const page = Number.isInteger(pageNumber) && pageNumber > 1 ? Math.min(pageNumber, 1000) : 1;
  const branchId = access.branches.some((branch) => branch.id === one(params.branch)) ? one(params.branch) : null;
  const data = await loadHouseholdDirectory(access, search, page, branchId);
  const pages = Math.max(1, Math.ceil(data.total / 50));
  const href = (target: number) => {
    const query = new URLSearchParams();
    if (search) query.set("q", search);
    if (branchId) query.set("branch", branchId);
    if (target > 1) query.set("page", String(target));
    const text = query.toString();
    return text ? `/app/members/households?${text}` : "/app/members/households";
  };
  const roleLabel = (role: string | null) => (role && ["head", "spouse", "child", "relative", "other"].includes(role) ? t(`roles.${role}`) : null);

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
        <form method="get" role="search" aria-label={t("search")} className="grid items-end gap-4 md:grid-cols-[2fr_1fr_auto]">
          <Input id="q" name="q" type="search" label={t("search")} placeholder={t("searchPlaceholderPeople")} defaultValue={search} maxLength={80} />
          {access.branches.length > 1 ? (
            <Select id="branch" name="branch" label={t("branch")} defaultValue={branchId ?? ""}>
              <option value="">{t("allBranches")}</option>
              {access.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </Select>
          ) : (
            <span className="hidden md:block" />
          )}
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
                <li key={row.household_id} className="flex flex-col gap-2 px-4 py-4 md:px-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <Link href={`/app/members/households/${row.household_id}`} className="text-body font-semibold text-neutral-900 hover:underline">
                      {row.name}
                    </Link>
                    <p className="text-body-sm font-medium text-neutral-600">{t("list.people", { count: row.people.length })}</p>
                  </div>
                  <p className="truncate text-body-sm text-neutral-600">{[row.branch_name, row.address].filter(Boolean).join(" · ")}</p>
                  {row.people.length > 0 && (
                    <ul className="flex flex-wrap gap-2">
                      {row.people.map((person) => (
                        <li key={person.id}>
                          <Link
                            href={person.member_id ? `/app/members/${person.member_id}` : `/app/members/households/${row.household_id}`}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-neutral-200 px-3 text-body-sm text-neutral-900 hover:border-brand/40 hover:bg-brand-soft"
                          >
                            <span className="font-medium">{person.last_name} {person.first_name}</span>
                            {roleLabel(person.role) && <span className="text-caption text-neutral-500">{roleLabel(person.role)}</span>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </Card>
          {pages > 1 && (
            <nav aria-label={t("list.pager")} className="flex flex-wrap items-center justify-between gap-3">
              {page > 1 ? <Link href={href(page - 1)} className={buttonClasses("secondary")}>{t("list.previous")}</Link> : <span />}
              <p className="text-body-sm font-medium text-neutral-600">{t("list.page", { page, pages })}</p>
              {page < pages ? <Link href={href(page + 1)} className={buttonClasses("secondary")}>{t("list.next")}</Link> : <span />}
            </nav>
          )}
        </>
      )}
    </>
  );
}
