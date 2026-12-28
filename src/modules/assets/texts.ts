import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { formatMoney, formatNumber, formatShortDate } from "@/lib/format";
import type { Asset, Money, Need, Plan, PlanStatus } from "./model";

/** The sentences of the register, the same on every screen. */
export async function assetTexts(locale: Locale) {
  const t = await getTranslations("assets");
  const number = (value: number, digits = 1) => formatNumber(Math.round(value * 10 ** digits) / 10 ** digits, locale, Number.isInteger(Math.round(value * 10 ** digits) / 10 ** digits) ? 0 : digits);
  const day = (date: string) => formatShortDate(date, locale, "UTC");
  const money = (amount: number, currency: string | null) => formatMoney(amount, currency === "CDF" ? "CDF" : "USD", locale);
  const total = (sum: Money) => [sum.USD > 0 ? money(sum.USD, "USD") : "", sum.CDF > 0 ? money(sum.CDF, "CDF") : ""].filter(Boolean).join(" · ") || money(0, "USD");
  const unit = (asset: Pick<Asset, "meter_unit"> | null | undefined) => (asset?.meter_unit === "km" ? "km" : "h");
  const meter = (value: number, asset: Pick<Asset, "meter_unit"> | null | undefined) => `${number(value)}\u00a0${unit(asset)}`;
  const status = (row: PlanStatus, asset: Asset) => {
    const forecast = row.forecast ? ` · ${t("due.forecast", { date: day(row.forecast) })}` : "";
    switch (row.say) {
      case "done": return t("due.done", { date: day(row.date!) });
      case "overMeter": return t("due.overMeter", { meter: meter(-row.meterLeft!, asset) });
      case "lateDays": return t("due.lateDays", { count: -row.days });
      case "soonMeter": return t("due.soonMeter", { meter: meter(row.meterLeft!, asset) }) + forecast;
      case "soonDays": return t("due.soonDays", { count: row.days });
      case "atMeter": return t("due.atMeter", { meter: meter(row.meterDue!, asset), left: meter(row.meterLeft!, asset) }) + forecast;
      default: return day(row.date!);
    }
  };
  const rhythm = (plan: Plan, asset: Asset) =>
    plan.once
      ? t("rhythm.once", { meter: meter(plan.every_meter!, asset) })
      : [plan.every_meter ? t("rhythm.meter", { meter: meter(plan.every_meter, asset) }) : "", plan.every ? t(`rhythm.${plan.unit}`, { count: plan.every }) : ""].filter(Boolean).join(` ${t("rhythm.or")} `);
  /** What is asked from finance, and why. */
  const need = (row: Need): { subject: string; justification: string; info: string } => {
    const code = row.asset ? `${row.asset.reference}${row.asset.location ? `, ${row.asset.location}` : ""}` : "";
    switch (row.source) {
      case "plan": {
        const info = status(row.job.status, row.job.asset);
        return { info, subject: t("need.planSubject", { job: row.job.plan.label, asset: row.job.asset.name }), justification: t("need.planReason", { job: row.job.plan.label, asset: row.job.asset.name, code, when: info }) };
      }
      case "intervention":
        return { info: t(`statuses.${row.work.status}`), subject: t("need.workSubject", { kind: t(`workKinds.${row.work.kind}`), asset: row.asset?.name ?? "" }), justification: `${t(`workKinds.${row.work.kind}`)}\u00a0: ${row.work.description} (${code}).`.slice(0, 540) };
      case "part":
        return {
          info: t("need.lowStock"), subject: t("need.partSubject", { part: `${row.part.name}${row.part.part_number ? ` (${row.part.part_number})` : ""}` }),
          justification: t("need.partReason", { quantity: `${number(row.quantity)} ${t(`units.${row.part.unit as "piece"}`)}`, price: money(row.part.price!, row.part.currency), left: number(row.part.quantity, 2), minimum: number(row.part.minimum ?? 0, 2) }),
        };
      case "fuel":
        return {
          info: `${number(row.litres)}\u00a0L`, subject: t("need.fuelSubject", { asset: row.asset?.name ?? "" }),
          justification: t("need.fuelReason", { litres: number(row.litres), week: meter(row.perWeek, row.asset), hour: number(row.perHour, 2), price: money(row.price, row.currency) }),
        };
    }
  };
  return { t, number, day, money, total, unit, meter, status, rhythm, need };
}
export type AssetTexts = Awaited<ReturnType<typeof assetTexts>>;
