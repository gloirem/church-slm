import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { localizePath } from "@/lib/routing";
import { getCurrentLocale } from "@/lib/tenant/current";
import { PublicPage } from "@/modules/website/public-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy.verify");
  return { title: t("title") };
}

async function lookUp(formData: FormData) {
  "use server";
  const code = String(formData.get("code") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
  redirect(localizePath(await getCurrentLocale(), `/academy/verify/${code || "0"}`));
}

/** Anyone can check a certificate with the code printed on it. */
export default async function VerifyFormPage() {
  const t = await getTranslations("academy.verify");
  return (
    <PublicPage title={t("title")} intro={t("intro")}>
      <form action={lookUp} className="flex max-w-md flex-col gap-3">
        <label className="flex flex-col gap-1 text-body-sm font-semibold text-neutral-900">
          {t("code")}
          <input name="code" required minLength={10} maxLength={14} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="w-full rounded-md border border-neutral-300 bg-neutral-0 px-3 py-2.5 font-mono text-body tracking-widest uppercase" />
        </label>
        <Button type="submit">{t("check")}</Button>
      </form>
    </PublicPage>
  );
}
