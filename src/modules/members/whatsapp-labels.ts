import "server-only";
import { getTranslations } from "next-intl/server";
import type { WhatsappLabels } from "./whatsapp-message";

export async function getWhatsappLabels(): Promise<WhatsappLabels> {
  const t = await getTranslations("members.whatsapp");
  return { to: t("to"), number: t("number"), message: t("message"), original: t("original"), copy: t("copy"), copied: t("copied"), open: t("open"), noNumber: t("noNumber") };
}
