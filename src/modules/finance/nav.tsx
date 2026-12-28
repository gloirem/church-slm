import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { MembersAccess } from "@/modules/members/access";
import { ShowCurrentTab } from "./show-current-tab";

const TABS = [
  { key: "overview", href: "/app/finance" },
  { key: "income", href: "/app/finance/income" },
  { key: "grid", href: "/app/finance/grid" },
  { key: "giving", href: "/app/finance/giving", giving: true },
  { key: "mobile", href: "/app/finance/mobile", manage: true },
  { key: "requests", href: "/app/finance/requests" },
  { key: "recurring", href: "/app/finance/recurring" },
  { key: "suppliers", href: "/app/finance/suppliers", logistics: true },
  { key: "accounts", href: "/app/finance/accounts" },
  { key: "transfers", href: "/app/finance/transfers" },
  { key: "reconciliation", href: "/app/finance/reconciliation" },
  { key: "budget", href: "/app/finance/budget" },
  { key: "projects", href: "/app/finance/projects" },
  { key: "reports", href: "/app/finance/reports" },
  { key: "closing", href: "/app/finance/closing" },
  { key: "entries", href: "/app/finance/entries" },
  { key: "team", href: "/app/finance/team" },
  { key: "audit", href: "/app/finance/audit", audit: true },
  { key: "import", href: "/app/finance/import", manage: true },
] as const;
export type FinanceTab = (typeof TABS)[number]["key"];

/** The tabs shared by every finance screen. */
export async function FinanceNav({ current, access }: { current: FinanceTab; access: Pick<MembersAccess, "can"> }) {
  const canManage = access.can("finance.manage");
  const canAudit = access.can("audit.view");
  const canGiving = access.can("finance.giving");
  // Logistics follows supplier payments without seeing the rest of the finances.
  const canView = access.can("finance.view");
  const t = await getTranslations("finance");
  return (
    <nav aria-label={t("nav.label")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1">
      {TABS.filter((tab) => (canView || "logistics" in tab) && (!("manage" in tab) || canManage) && (!("audit" in tab) || canAudit) && (!("giving" in tab) || canGiving)).map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === current ? "page" : undefined}
          className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-body-sm font-semibold whitespace-nowrap ${tab.key === current ? "border-brand text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}
        >
          {t(`nav.${tab.key}`)}
        </Link>
      ))}
      <ShowCurrentTab key={current} />
    </nav>
  );
}
