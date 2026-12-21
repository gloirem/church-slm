import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CareDesk } from "@/modules/care/desk";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("care");
  return { title: t("title") };
}

/** The pastoral desk: prayer requests, confidential cases, interviews and follow-up. */
export default function CarePage() {
  return <CareDesk />;
}
