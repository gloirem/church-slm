import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations("notFound");

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-start justify-center gap-4 px-4 py-16">
      <h1 className="font-serif text-display-sm font-semibold">{t("title")}</h1>
      <p className="text-body-lg text-neutral-600">{t("body")}</p>
      <Link href="/" className={buttonClasses("primary")}>
        {t("back")}
      </Link>
    </main>
  );
}
