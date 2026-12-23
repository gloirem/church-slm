import "server-only";
import { getTranslations } from "next-intl/server";
import type { ReportLabels } from "./report-form";
import { SEND_ERRORS } from "./model";

export async function getReportLabels(): Promise<ReportLabels> {
  const t = await getTranslations("service");
  const keys = ["date", "service", "chooseService", "otherService", "otherName", "total", "yes", "no", "less", "more", "amounts", "usd", "cdf", "mobile", "mobileHelp", "addMobile", "removeMobile", "operator", "amount", "currency", "kind", "reference", "witness", "witnessHelp", "note", "discreet", "optional", "send", "sending", "sent", "offline", "waiting", "missing"] as const;
  return {
    ...(Object.fromEntries(keys.map((key) => [key, t(`form.${key}`)])) as Omit<ReportLabels, "errors">),
    errors: Object.fromEntries(SEND_ERRORS.map((key) => [key, t(`errors.${key}`)])) as ReportLabels["errors"],
  };
}
