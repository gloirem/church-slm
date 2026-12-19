import { getTranslations } from "next-intl/server";
import { PLATFORM_NAME } from "@/config/platform";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";

const LINK = "flex min-h-11 items-center rounded-md text-body-sm text-neutral-200 hover:text-white hover:underline";

export async function PublicFooter() {
  const [church, locale, t, nav, meta] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("footer"),
    getTranslations("nav"),
    getTranslations("meta"),
  ]);
  const { address, phone, whatsapp, email } = church.content.contact;
  const contactLines = [address, phone, whatsapp, email].filter((line) => line !== null);

  return (
    <footer className="on-dark bg-neutral-900 text-neutral-200">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 md:grid-cols-3">
        <div className="flex flex-col gap-2">
          <p className="font-serif text-h3 font-semibold text-white">{church.name}</p>
          {church.location && <p className="text-body-sm">{church.location[locale]}</p>}
        </div>

        <div className="flex flex-col gap-2">
          <h2 className="eyebrow text-white">{t("contactTitle")}</h2>
          {contactLines.length > 0 ? (
            <ul className="flex flex-col gap-1 text-body-sm">
              {contactLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className="text-body-sm">{t("contactEmpty")}</p>
          )}
        </div>

        <nav aria-label={t("linksTitle")} className="flex flex-col gap-2">
          <h2 className="eyebrow text-white">{t("linksTitle")}</h2>
          <ul className="grid grid-cols-2 gap-x-6">
            {(["about", "sermons", "events", "visit", "contact"] as const).map((page) => (
              <li key={page}>
                <Link href={`/${page}`} className={LINK}>
                  {nav(page)}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/sign-in" className={LINK}>
                {nav("signIn")}
              </Link>
            </li>
          </ul>
        </nav>
      </div>

      <div className="border-t border-neutral-700">
        <p className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-4 py-4 text-caption font-medium text-neutral-200">
          <span>{t("rights", { church: church.name })}</span>
          <span>{meta("poweredBy", { platform: PLATFORM_NAME })}</span>
        </p>
      </div>
    </footer>
  );
}
