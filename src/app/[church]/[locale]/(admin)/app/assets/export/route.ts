import type { NextRequest } from "next/server";
import { createTranslator } from "next-intl";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import en from "@/i18n/messages/en.json";
import fr from "@/i18n/messages/fr.json";
import { getRequestChurch } from "@/lib/tenant/request";
import { xlsxFile, type Cell } from "@/lib/xlsx";
import { dueJobs, valueToday } from "@/modules/assets/model";
import { loadDepartments, loadRegister, seesAssets } from "@/modules/assets/queries";
import { filterAssets } from "@/modules/assets/views";
import { loadBranchChoices } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

const refuse = (status: number, text: string) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
const COLUMNS = ["reference", "name", "kind", "state", "branch", "location", "department", "lead", "brand", "model", "serial", "quantity", "acquiredOn", "value", "currency", "valueToday", "supplier", "warranty", "next", "notes"] as const;

/** The inventory as an Excel file, with the filters of the page. The database decides which assets are read. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  const locale = isLocale(raw) ? raw : DEFAULT_LOCALE;
  // Not getTranslations: it reads the address of the page, which a file route has not.
  const t = createTranslator({ locale, messages: locale === "fr" ? fr : en, namespace: "assets" });
  const church = await getRequestChurch();
  if (!church) return refuse(503, "Not connected.");
  const access = await getMembersAccess(church.slug);
  if (!access.connected || !seesAssets(access)) return refuse(403, "Not allowed.");
  const [register, branches, departments] = await Promise.all([loadRegister(access), loadBranchChoices(access), loadDepartments(access)]);
  const search = (name: string) => request.nextUrl.searchParams.get(name)?.slice(0, 100) ?? "";
  const today = todayIn(church.timeZone);
  const jobs = dueJobs(register, today);
  const day = (value: string | null): Cell => (value ? { date: value } : null);
  const rows = filterAssets(register.assets, { q: search("q"), kind: search("kind"), state: search("state"), branch: search("branch"), department: search("department") }).map((asset): Cell[] => [
    asset.reference, asset.name, t(`kinds.${asset.kind}`), t(`states.${asset.state}`), branches.find((row) => row.id === asset.branch_id)?.name, asset.location, departments.find((row) => row.id === asset.ministry_id)?.name, asset.lead, asset.brand, asset.model, asset.serial,
    asset.quantity, day(asset.acquired_on), asset.value, asset.currency, asset.value === null ? null : valueToday(asset, today), asset.supplier, day(asset.warranty_until), day(jobs.filter((job) => job.asset.id === asset.id && job.status.date).map((job) => job.status.date!).sort()[0] ?? null), asset.description,
  ]);
  return new Response(xlsxFile(t("export"), COLUMNS.map((key) => t(`file.${key}`)), rows), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${locale === "fr" ? "patrimoine" : "assets"}-${today}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
