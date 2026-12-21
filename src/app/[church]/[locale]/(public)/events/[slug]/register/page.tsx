import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { Link } from "@/i18n/navigation";
import { formatEventWhen, formatMoney, type CurrencyCode } from "@/lib/format";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { eventTitle } from "@/modules/events/model";
import { RegisterForm } from "@/modules/events/register-form";
import { PublicPage } from "@/modules/website/public-page";
import { createSupabasePublicClient } from "@/services/supabase/public";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("events.register");
  return { title: t("title"), robots: { index: false, follow: false } };
}

interface Availability {
  status: "open" | "none" | "not_yet" | "closed" | "not_found";
  title?: unknown; starts_at?: string; ends_at?: string | null; venue?: string | null; opens_at?: string | null; closes_at?: string | null;
  fee?: number; currency?: string; max_guests?: number; full?: boolean; waitlist?: boolean; places_left?: number | null;
}

/** Registration for a public event: live places, then the form. Nothing is shown about who registered. */
export default async function RegisterPage({ params }: { params: Promise<{ slug: string }> }) {
  const [{ slug }, church, locale, t] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("events.register")]);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 120) notFound();
  await connection();
  const supabase = createSupabasePublicClient();
  if (!supabase) return <PublicPage title={t("title")}><Notice tone="info">{t("preview")}</Notice></PublicPage>;
  const { data } = await supabase.rpc("ev_public_registration", { p_slug: church.slug, p_event_slug: slug });
  const info = (data ?? { status: "not_found" }) as unknown as Availability;
  if (info.status === "not_found") notFound();
  const title = eventTitle(info.title, locale);
  const when = info.starts_at ? formatEventWhen({ startsAt: info.starts_at, endsAt: info.ends_at ?? null, allDay: false }, locale, church.timeZone) : null;
  const fee = Number(info.fee ?? 0);
  const full = !!info.full;
  const date = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short", timeZone: church.timeZone }).format(new Date(value));
  return (
    <PublicPage band="events" title={title} eyebrow={t("title")} intro={[when?.date, when?.time, info.venue].filter(Boolean).join(" · ")}>
      <dl className="grid gap-4 rounded-lg border border-neutral-200 bg-neutral-0 p-6 sm:grid-cols-3">
        <div className="flex flex-col gap-1"><dt className="eyebrow text-neutral-600">{t("price")}</dt>
          <dd className="text-body-lg font-semibold">{fee > 0 ? t("perPerson", { amount: formatMoney(fee, (info.currency === "CDF" ? "CDF" : "USD") as CurrencyCode, locale) }) : t("free")}</dd></div>
        <div className="flex flex-col gap-1"><dt className="eyebrow text-neutral-600">{t("places")}</dt>
          <dd className="text-body-lg font-semibold">{info.places_left === null || info.places_left === undefined ? t("noLimit") : full ? (info.waitlist ? t("fullWaitlist") : t("full")) : t("left", { count: info.places_left })}</dd></div>
        {info.closes_at && <div className="flex flex-col gap-1"><dt className="eyebrow text-neutral-600">{t("closes")}</dt><dd className="text-body-lg font-semibold">{date(info.closes_at)}</dd></div>}
      </dl>
      {info.status === "open" && (!full || info.waitlist) ? (
        <>
          {fee > 0 && <Notice tone="info">{t("payAtDoor")}</Notice>}
          {full && <Notice tone="pending">{t("waitlistNote")}</Notice>}
          <RegisterForm
            eventSlug={slug}
            maxGuests={info.max_guests ?? 0}
            full={full}
            ticketPath={localizePath(locale, "/tickets/{code}")}
            labels={{
              firstName: t("firstName"), lastName: t("lastName"), phone: t("phone"), email: t("email"), guests: t("guests"), contactHint: t("contactHint"), optional: t("optional"),
              consent: t("consent", { church: church.name }), submit: t("submit"), submitting: t("submitting"), waitlistSubmit: t("waitlistSubmit"),
              alreadyTitle: t("alreadyTitle"), alreadyBody: t("alreadyBody"),
              errors: {
                closed: t("errors.closed"), invalid: t("errors.invalid"), email: t("errors.email"), phone: t("errors.phone"), contact: t("errors.contact"), consent: t("errors.consent"),
                guests: t("errors.guests"), full: t("errors.full"), rateLimited: t("errors.rateLimited"), network: t("errors.network"), notConnected: t("errors.network"),
              },
            }}
          />
        </>
      ) : (
        <Notice tone="info">{info.status === "not_yet" && info.opens_at ? t("notYet", { date: date(info.opens_at) }) : info.status === "none" ? t("noRegistration") : full ? t("full") : t("closed")}</Notice>
      )}
      <Link href={`/events/${slug}`} className="self-start text-body font-semibold text-link hover:underline">{t("back")}</Link>
    </PublicPage>
  );
}
