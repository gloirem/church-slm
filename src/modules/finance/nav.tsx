import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

const TABS = [
  { key: "overview", href: "/app/finance" },
  { key: "income", href: "/app/finance/income" },
  { key: "requests", href: "/app/finance/requests" },
  { key: "recurring", href: "/app/finance/recurring" },
  { key: "transfers", href: "/app/finance/transfers" },
  { key: "entries", href: "/app/finance/entries" },
  { key: "import", href: "/app/finance/import", manage: true },
] as const;
export type FinanceTab = (typeof TABS)[number]["key"];

/** The tabs shared by every finance screen. */
export async function FinanceNav({ current, canManage }: { current: FinanceTab; canManage: boolean }) {
  const t = await getTranslations("finance");
  return (
    <nav aria-label={t("nav.label")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1">
      {TABS.filter((tab) => !("manage" in tab) || canManage).map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === current ? "page" : undefined}
          className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-body-sm font-semibold whitespace-nowrap ${tab.key === current ? "border-brand text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}
        >
          {t(`nav.${tab.key}`)}
        </Link>
      ))}
    </nav>
  );
}
