import type { NextRequest } from "next/server";
import { createTranslator } from "next-intl";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import en from "@/i18n/messages/en.json";
import fr from "@/i18n/messages/fr.json";
import { attachment, logExport, refuse } from "@/lib/report/respond";
import { getRequestChurch } from "@/lib/tenant/request";
import { workbookFile } from "@/lib/xlsx";
import { loadBackup, type Words } from "@/modules/administration/backup";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

/** The safety copy: every register the person may read, in one Excel file. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  const locale = isLocale(raw) ? raw : DEFAULT_LOCALE;
  // Not getTranslations: it reads the address of the page, which a file route has not.
  const t = createTranslator({ locale, messages: locale === "fr" ? fr : en }) as unknown as Words;
  const church = await getRequestChurch();
  if (!church) return refuse(503, "Not connected.");
  const access = await getMembersAccess(church.slug);
  if (!access.connected || !(access.can("settings.view") || access.can("settings.manage") || access.can("organization.edit"))) return refuse(403, "Not allowed.");
  try {
    const sheets = await loadBackup(access, t, locale);
    if (sheets.length === 0) return refuse(404, "Nothing to copy.");
    if (!(await logExport(access, "backup", { sheets: sheets.length, rows: sheets.reduce((sum, sheet) => sum + sheet.rows.length, 0) }))) return refuse(500, "Not recorded.");
    return attachment(workbookFile(sheets), `${t("administration.backup.file")} ${church.shortName} ${todayIn(church.timeZone)}`, "xlsx");
  } catch (error) {
    console.error("[backup]", error instanceof Error ? error.message : error);
    return refuse(500, "Not complete.");
  }
}
