import type { ModuleKey, PackageId } from "./types";

/**
 * Working tiers from the business strategy draft (doc 04, section on pricing).
 * Labels, limits and contents are proposals awaiting the owner's decision.
 */
const ENTRY: ModuleKey[] = ["members", "visitors", "attendance", "bibleReading"];
const ESSENTIAL: ModuleKey[] = [...ENTRY, "website", "finance", "ministries", "reports", "planning", "events"];
const GROWTH: ModuleKey[] = [...ESSENTIAL, "academy", "pastoralCare", "messaging"];
const NETWORK: ModuleKey[] = [...GROWTH, "networkFinance", "networkDashboard", "hr"];

export const PACKAGE_MODULES: Record<PackageId, readonly ModuleKey[]> = {
  entry: ENTRY,
  essential: ESSENTIAL,
  growth: GROWTH,
  network: NETWORK,
};
