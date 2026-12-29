import type { NextRequest } from "next/server";
import { createTranslator } from "next-intl";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import en from "@/i18n/messages/en.json";
import fr from "@/i18n/messages/fr.json";
import { formatMoney } from "@/lib/format";
import { isFormat, logExport, refuse, reportFile } from "@/lib/report/respond";
import { getRequestChurch } from "@/lib/tenant/request";
import { yearOf } from "@/modules/activities/model";
import { loadActivities, loadActivityParts, seesCalendar, seesFunds } from "@/modules/activities/queries";
import { activitiesReportFile, type ActivityWords } from "@/modules/activities/report-file";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

/** The calendar of a year, or the sheet of one activity, as a PowerPoint file or a PDF. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  const locale = isLocale(raw) ? raw : DEFAULT_LOCALE;
  // Not getTranslations: it reads the address of the page, which a file route has not.
  const t = createTranslator({ locale, messages: locale === "fr" ? fr : en, namespace: "activities" }) as unknown as ActivityWords;
  const search = request.nextUrl.searchParams;
  const format = search.get("format");
  if (!isFormat(format)) return refuse(400, "Unknown format.");
  const church = await getRequestChurch();
  if (!church) return refuse(503, "Not connected.");
  const access = await getMembersAccess(church.slug);
  if (!access.connected || !seesCalendar(access)) return refuse(403, "Not allowed.");
  const all = await loadActivities(access);
  const one = search.has("id") ? all.find((activity) => activity.id === search.get("id")) : null;
  const year = one ? yearOf(one) : Number(search.get("year"));
  const chosen = one ? [one] : search.has("id") ? [] : all.filter((activity) => yearOf(activity) === year && activity.status !== "cancelled");
  if (chosen.length === 0) return refuse(404, t("notFound"));
  const parts = await loadActivityParts(access, chosen.map((activity) => activity.id));
  if (!(await logExport(access, "activities_report", { format, year, ...(one ? { activity: one.id } : {}) }))) return refuse(500, "Not recorded.");
  const report = activitiesReportFile({ activities: chosen, parts, single: Boolean(one), funds: seesFunds(access), year, today: todayIn(church.timeZone), church: church.name }, t, locale);
  return reportFile(request, church, "activities", report, format, one ? t("file.nameOne", { title: one.title, year }) : t("file.name", { church: church.shortName, year }), (value) => formatMoney(value, "USD", locale), locale);
}
