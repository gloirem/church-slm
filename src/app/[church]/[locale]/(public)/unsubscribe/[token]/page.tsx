import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PublicPage } from "@/modules/website/public-page";
import { UnsubscribeForm } from "@/modules/comms/unsubscribe-form";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("comms.unsubscribe");
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** Opt-out from an e-mail link. Nothing changes until the person presses a button (mail scanners open links). */
export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, t] = await Promise.all([params, getTranslations("comms.unsubscribe")]);
  return (
    <PublicPage title={t("title")} intro={t("intro")}>
      <UnsubscribeForm
        token={/^[0-9a-f]{32}$/.test(token) ? token : ""}
        labels={{ one: t("one"), all: t("all"), busy: t("busy"), doneOne: t.raw("doneOne") as string, doneAll: t.raw("doneAll") as string, notFound: t("notFound"), failed: t("failed") }}
      />
    </PublicPage>
  );
}
