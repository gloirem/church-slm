import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations("notFound");

  return (
    <main className="theme-cinematic on-photo photo-fallback relative flex min-h-dvh flex-1 flex-col justify-center overflow-hidden">
      <p aria-hidden="true" className="font-poster absolute -top-6 right-4 text-[40vw] leading-none text-white/5 md:text-[22rem]">
        404
      </p>
      <div className="relative mx-auto flex w-full max-w-3xl flex-col items-start gap-5 px-5 py-24">
        <h1 className="font-poster text-title uppercase">{t("title")}</h1>
        <p className="max-w-xl text-body-lg text-white/90">{t("body")}</p>
        <Link href="/" className={buttonClasses("primary", "mt-2 px-6")}>
          {t("back")}
        </Link>
      </div>
    </main>
  );
}
