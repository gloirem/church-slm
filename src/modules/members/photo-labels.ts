import "server-only";
import { getTranslations } from "next-intl/server";
import type { PhotoLabels } from "./photo-upload";

export async function getPhotoLabels(): Promise<PhotoLabels> {
  const t = await getTranslations("members.photo");
  return {
    choose: t("choose"), change: t("change"), crop: t("crop"), saving: t("saving"), saved: t("saved"), failed: t("failed"), unreadable: t("unreadable"), hint: t("hint"),
    cropping: { title: t("cropping.title"), help: t("cropping.help"), zoom: t("cropping.zoom"), area: t("cropping.area"), confirm: t("cropping.confirm"), cancel: t("cropping.cancel") },
  };
}
