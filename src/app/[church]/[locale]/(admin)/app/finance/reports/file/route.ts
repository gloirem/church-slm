import type { NextRequest } from "next/server";
import { createTranslator } from "next-intl";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import en from "@/i18n/messages/en.json";
import fr from "@/i18n/messages/fr.json";
import { formatMoney } from "@/lib/format";
import { isFormat, logExport, refuse, reportFile } from "@/lib/report/respond";
import { getRequestChurch } from "@/lib/tenant/request";
import { loadReport, readPeriod, type FinanceWords } from "@/modules/finance/report-data";
import { financeReportFile } from "@/modules/finance/report-file";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

/** The finance report of a period as a PDF or a PowerPoint file. The database decides which books are read. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  const locale = isLocale(raw) ? raw : DEFAULT_LOCALE;
  // Not getTranslations: it reads the address of the page, which a file route has not.
  const t = createTranslator({ locale, messages: locale === "fr" ? fr : en, namespace: "finance" }) as unknown as FinanceWords;
  const search = request.nextUrl.searchParams;
  const format = search.get("format");
  if (!isFormat(format)) return refuse(400, "Unknown format.");
  const church = await getRequestChurch();
  if (!church) return refuse(503, "Not connected.");
  const access = await getMembersAccess(church.slug);
  if (!access.connected || !access.can("finance.view")) return refuse(403, "Not allowed.");
  const today = todayIn(church.timeZone);
  const { range, end } = await readPeriod(access, Object.fromEntries(search), today);
  if (range.from > today) return refuse(400, t("report.future"));
  const data = await loadReport(access, range, end, today);
  if (!data.book.allowed) return refuse(403, "Not allowed.");
  if (!(await logExport(access, "finance_report", { format, from: range.from, to: range.to }))) return refuse(500, "Not recorded.");
  const report = financeReportFile(data, t, locale, church.name, range, end, today);
  return reportFile(request, church, "finance", report, format, t("reports.file.name", { church: church.shortName, from: range.from, to: range.to }), (value) => formatMoney(value, "USD", locale), locale);
}
