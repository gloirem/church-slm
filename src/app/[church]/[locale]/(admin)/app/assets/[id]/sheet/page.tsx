import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { Link } from "@/i18n/navigation";
import { formatMonthYear } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { dueJobs, meterNow, readingsOf } from "@/modules/assets/model";
import { loadRegister, seesAssets } from "@/modules/assets/queries";
import { assetTexts } from "@/modules/assets/texts";
import { NoAccess } from "@/modules/cms/ui";
import { PrintButton } from "@/modules/finance/print-button";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assets");
  return { title: t("sheet.title") };
}

/** The running sheet to print and keep beside the generator or in the vehicle. */
export default async function RunningSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, church, locale] = await Promise.all([params, getCurrentChurch(), getCurrentLocale()]);
  const x = await assetTexts(locale);
  await connection();
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{x.t("preview")}</Notice>;
  if (!seesAssets(access)) return <NoAccess />;
  const register = await loadRegister(access);
  const asset = register.assets.find((row) => row.id === id);
  if (!asset?.meter_unit) return <Notice tone="info">{x.t("notFound")} <Link href="/app/assets" className="font-semibold text-link">{x.t("back")}</Link></Notice>;
  const today = todayIn(church.timeZone);
  const rows = readingsOf(register, id).filter((row) => row.on_date.startsWith(today.slice(0, 7)));
  const next = dueJobs(register, today).find((job) => job.asset.id === id);
  const columns = asset.meter_unit === "h" ? (["date", "from", "to", "meter", "litres", "oil", "checks", "usage", "operator", "notes", "signature"] as const) : (["date", "meter", "litres", "usage", "operator", "notes", "signature"] as const);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/app/assets/${id}`} className="text-body-sm font-semibold text-link">← {asset.name}</Link>
        <PrintButton label={x.t("sheet.print")} />
      </div>
      <article className="paper flex flex-col gap-3 overflow-x-auto rounded-lg border border-neutral-200 bg-white p-6 text-neutral-900 print:border-0 print:p-0">
        <style>{"@media print { @page { size: A4 landscape; margin: 10mm } }"}</style>
        <h1 className="text-h3 font-semibold">{x.t("sheet.title")} · {asset.name} ({asset.reference})</h1>
        <p className="text-body-sm">{[church.name, asset.location, formatMonthYear(today.slice(0, 7), locale), `${x.t("meters.now")} : ${x.meter(meterNow(asset, register), asset)}`, next ? `${x.t("sheet.next")} : ${next.plan.label}, ${x.status(next.status, asset)}` : null].filter(Boolean).join(" · ")}</p>
        {asset.meter_unit === "h" && <p className="text-body-sm"><strong>{x.t("sheet.before")}</strong> {x.t("reading.checksList")}</p>}
        <table className="w-full min-w-[900px] border-collapse text-caption print:min-w-0">
          <thead><tr>{columns.map((key) => <th key={key} className="border border-neutral-400 p-1.5 text-left font-semibold">{x.t(`sheet.${key}`)}</th>)}</tr></thead>
          <tbody>
            {Array.from({ length: Math.max(15, rows.length + 6) }, (_, index) => {
              const row = rows[index];
              const cells: Record<string, string> = row
                ? { date: x.day(row.on_date), from: row.started_at ?? "", to: row.stopped_at ?? "", meter: x.number(row.meter), litres: row.litres ? x.number(row.litres) : "", oil: row.oil ? x.t(`oil.${row.oil as "low"}`) : "", checks: row.checks_done === false ? "✗" : "✓", usage: x.t(`usages.${row.usage as "other"}`), operator: row.operator ?? "", notes: row.notes ?? "", signature: "" }
                : {};
              return <tr key={index}>{columns.map((key) => <td key={key} className="h-8 border border-neutral-400 p-1.5">{cells[key] ?? ""}</td>)}</tr>;
            })}
          </tbody>
        </table>
        <p className="text-body-sm">{x.t("sheet.alarm")}</p>
      </article>
    </>
  );
}
