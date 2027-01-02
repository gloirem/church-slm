/**
 * Which help text belongs to which page of the workspace. Patterns use `*`
 * for one path segment (an id); the longest match wins; anything unknown
 * falls back to the general help.
 */
const ROUTES: readonly (readonly [pattern: string, key: string])[] = [
  ["/app", "home"],
  ["/me", "memberSpace"],
  ["/me/*", "memberSpace"],
  ["/me/*/*", "memberSpace"],
  ["/me/*/*/*", "memberSpace"],
  ["/app/more", "more"],
  ["/app/members", "members"],
  ["/app/members/new", "membersNew"],
  ["/app/members/*", "memberRecord"],
  ["/app/members/*/edit", "memberEdit"],
  ["/app/members/households", "households"],
  ["/app/members/households/*", "households"],
  ["/app/members/applications", "applications"],
  ["/app/members/dashboard", "membersDashboard"],
  ["/app/members/celebrations", "celebrations"],
  ["/app/members/fields", "customFields"],
  ["/app/members/import", "membersImport"],
  ["/app/members/cards", "memberCards"],
  ["/app/members/excel", "membersExcel"],
  ["/app/members/duplicates", "memberDuplicates"],
  ["/app/members/extractions", "memberExtractions"],
  ["/app/visitors", "visitors"],
  ["/app/visitors/new", "visitorsNew"],
  ["/app/visitors/*", "visitorRecord"],
  ["/app/reading", "reading"],
  ["/app/reading/*", "readingPlan"],
  ["/app/reading/dashboard", "readingDashboard"],
  ["/app/reading/devotionals", "devotionals"],
  ["/app/reading/formation", "formation"],
  ["/app/reading/messages", "readingMessages"],
  ["/app/care", "care"],
  ["/app/care/*", "careCase"],
  ["/app/care/discipleship", "discipleship"],
  ["/app/care/groups", "groups"],
  ["/app/care/appointments", "interviews"],
  ["/app/care/appointments/new", "interviewNew"],
  ["/app/care/appointments/person", "interviewPerson"],
  ["/app/care/appointments/needs", "interviewNeeds"],
  ["/app/care/appointments/entrusted", "interviewEntrusted"],
  ["/app/care/appointments/*", "interviewSheet"],
  ["/app/planning", "planning"],
  ["/app/planning/*", "planningItem"],
  ["/app/attendance", "attendance"],
  ["/app/attendance/*", "attendanceSession"],
  ["/app/attendance/dashboard", "attendanceDashboard"],
  ["/app/attendance/facilities", "facilities"],
  ["/app/attendance/tasks", "tasks"],
  ["/app/attendance/volunteers", "volunteers"],
  ["/app/communications", "communications"],
  ["/app/communications/*", "message"],
  ["/app/assets", "assets"],
  ["/app/assets/new", "assetNew"],
  ["/app/assets/*", "asset"],
  ["/app/assets/*/work", "assetWork"],
  ["/app/assets/*/sheet", "assetSheet"],
  ["/app/activities", "activities"],
  ["/app/activities/new", "activityNew"],
  ["/app/activities/*", "activity"],
  ["/app/events", "events"],
  ["/app/events/*", "event"],
  ["/app/ministries", "ministries"],
  ["/app/ministries/service", "serviceWeek"],
  ["/app/ministries/service/*", "serviceForm"],
  ["/app/ministries/*", "ministry"],
  ["/app/ministries/couples", "couples"],
  ["/app/ministries/worship", "worship"],
  ["/app/social", "social"],
  ["/app/social/*", "socialCase"],
  ["/app/evangelism", "evangelism"],
  ["/app/evangelism/*", "campaign"],
  ["/app/hr", "hr"],
  ["/app/hr/*", "staffFile"],
  ["/app/finance", "finance"],
  ["/app/finance/entries", "financeEntries"],
  ["/app/finance/income", "financeIncome"],
  ["/app/finance/grid", "financeGrid"],
  ["/app/finance/team", "financeTeam"],
  ["/app/finance/requests", "financeRequests"],
  ["/app/finance/accounts", "financeAccounts"],
  ["/app/finance/suppliers", "financeSuppliers"],
  ["/app/finance/budget", "financeBudget"],
  ["/app/finance/projects", "financeProjects"],
  ["/app/finance/recurring", "financeRecurring"],
  ["/app/finance/transfers", "financeTransfers"],
  ["/app/finance/reports", "financeReports"],
  ["/app/finance/closing", "financeClosing"],
  ["/app/finance/import", "financeImport"],
  ["/app/finance/giving", "financeGiving"],
  ["/app/finance/mobile", "financeMobile"],
  ["/app/finance/reconciliation", "financeReconciliation"],
  ["/app/finance/audit", "financeAudit"],
  ["/app/academy", "academy"],
  ["/app/academy/courses/*", "academyCourse"],
  ["/app/academy/classes/*", "academyClass"],
  ["/app/academy/students/*", "academyStudent"],
  ["/app/website", "website"],
  ["/app/website/*", "website"],
  ["/app/website/*/*", "websiteItem"],
  ["/app/reports", "reports"],
  ["/app/governance", "governance"],
  ["/app/import", "import"],
  ["/app/admin", "adminAccounts"],
  ["/app/admin/roles", "adminRoles"],
  ["/app/admin/churches", "adminChurches"],
  ["/app/admin/settings", "adminSettings"],
  ["/app/admin/appearance", "adminAppearance"],
  ["/app/admin/bin", "adminBin"],
];

export const HELP_KEYS = [...new Set([...ROUTES.map(([, key]) => key), "general"])];

function matches(pattern: string[], path: string[]): number {
  if (pattern.length !== path.length) return -1;
  let score = 0;
  for (let index = 0; index < pattern.length; index += 1) {
    if (pattern[index] === path[index]) score += 2;
    else if (pattern[index] === "*") score += 1;
    else return -1;
  }
  return score;
}

/** The help key for an application path such as "/app/members/123/edit". */
export function helpKeyFor(path: string): string {
  const parts = path.split("?")[0].replace(/\/+$/, "").split("/").filter(Boolean);
  let best: { key: string; score: number } | null = null;
  for (const [pattern, key] of ROUTES) {
    const score = matches(pattern.split("/").filter(Boolean), parts);
    if (score >= 0 && (!best || score > best.score)) best = { key, score };
  }
  return best?.key ?? "general";
}
