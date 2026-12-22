import "server-only";
import { getTranslations } from "next-intl/server";
import type { InstallLabels } from "./install-app";

export async function getInstallLabels(): Promise<InstallLabels> {
  const t = await getTranslations("install");
  return {
    title: t("title"),
    body: t("body"),
    install: t("install"),
    later: t("later"),
    iosTitle: t("iosTitle"),
    iosBody: t("iosBody"),
    done: t("done"),
  };
}
