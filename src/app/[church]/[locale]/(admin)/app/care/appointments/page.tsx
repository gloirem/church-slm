import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CareDesk } from "@/modules/care/desk";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("care");
  return { title: t("interviews.title") };
}

/** Pastoral interviews on their own page: requests to take, the diary, availability. */
export default function PastoralInterviewsPage() {
  return <CareDesk only="appointments" />;
}
