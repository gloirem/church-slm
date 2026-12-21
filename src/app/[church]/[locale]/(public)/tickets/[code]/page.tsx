import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import QRCode from "qrcode";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatEventWhen, formatMoney, type CurrencyCode } from "@/lib/format";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { eventTitle, TICKET_CODE } from "@/modules/events/model";
import { TicketActions } from "@/modules/events/ticket-actions";
import { PublicPage } from "@/modules/website/public-page";
import { requestOrigin } from "@/modules/website/site-files";
import { createSupabasePublicClient } from "@/services/supabase/public";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("events.ticket");
  return { title: t("title"), robots: { index: false, follow: false } };
}

interface Ticket {
  status: "found" | "not_found";
  church?: string; church_slug?: string; title?: unknown; starts_at?: string; ends_at?: string | null; venue?: string | null; event_slug?: string | null;
  name?: string; guests?: number; registration?: "registered" | "waitlisted" | "cancelled"; plan?: string; checked_in?: boolean;
  fee?: number; paid?: number; currency?: string; can_cancel?: boolean; can_rate?: boolean; rated?: boolean;
}

/** A ticket, opened from its link or QR: the code is the key, so the page shows only this ticket. */
export default async function TicketPage({ params }: { params: Promise<{ code: string }> }) {
  const [{ code }, church, locale, t] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("events.ticket")]);
  if (!TICKET_CODE.test(code)) notFound();
  await connection();
  const supabase = createSupabasePublicClient();
  if (!supabase) return <PublicPage title={t("title")}><Notice tone="info">{t("preview")}</Notice></PublicPage>;
  const { data } = await supabase.rpc("ev_ticket", { p_code: code });
  const ticket = (data ?? { status: "not_found" }) as unknown as Ticket;
  if (ticket.status !== "found" || ticket.church_slug !== church.slug) notFound();
  const title = eventTitle(ticket.title, locale);
  const when = ticket.starts_at ? formatEventWhen({ startsAt: ticket.starts_at, endsAt: ticket.ends_at ?? null, allDay: false }, locale, church.timeZone) : null;
  const url = `${requestOrigin(church, (await headers()).get("host"))}${localizePath(locale, `/tickets/${code}`)}`;
  const qr = ticket.registration === "registered" && ticket.plan !== "cancelled" ? await QRCode.toString(url, { type: "svg", margin: 1, width: 220 }) : null;
  const currency = (ticket.currency === "CDF" ? "CDF" : "USD") as CurrencyCode;
  const due = Math.max(Number(ticket.fee ?? 0) - Number(ticket.paid ?? 0), 0);
  const state = ticket.plan === "cancelled" ? "eventCancelled" : ticket.checked_in ? "checkedIn" : ticket.registration ?? "registered";
  const tone = state === "registered" || state === "checkedIn" ? "success" : state === "waitlisted" ? "warning" : "danger";
  return (
    <PublicPage band="events" title={title} eyebrow={t("title")} intro={[when?.date, when?.time, ticket.venue].filter(Boolean).join(" · ")}>
      <div className="flex flex-col gap-6 rounded-lg border border-neutral-200 bg-neutral-0 p-6 sm:flex-row sm:items-center">
        {qr && <div className="w-56 shrink-0 self-center rounded-md bg-white p-2" role="img" aria-label={t("qr")} dangerouslySetInnerHTML={{ __html: qr }} />}
        <dl className="flex flex-col gap-3">
          <div><dt className="eyebrow text-neutral-600">{t("holder")}</dt><dd className="text-body-lg font-semibold">{ticket.name}{ticket.guests ? ` · ${t("guests", { count: ticket.guests })}` : ""}</dd></div>
          <div><dt className="eyebrow text-neutral-600">{t("code")}</dt><dd className="font-mono text-heading-sm tracking-widest">{code}</dd></div>
          <div><dt className="sr-only">{t("state")}</dt><dd><Badge tone={tone}>{t(`states.${state}`)}</Badge></dd></div>
          {Number(ticket.fee ?? 0) > 0 && (
            <div><dt className="eyebrow text-neutral-600">{t("fee")}</dt>
              <dd className="text-body">{due > 0 ? t("due", { amount: formatMoney(due, currency, locale) }) : t("paid")}</dd></div>
          )}
        </dl>
      </div>
      {state === "registered" && <p className="text-body-sm text-neutral-700">{t("show")}</p>}
      {state === "waitlisted" && <Notice tone="pending">{t("waitlistNote")}</Notice>}
      {ticket.rated && <Notice tone="success">{t("rated")}</Notice>}
      <TicketActions
        code={code}
        canCancel={!!ticket.can_cancel}
        canRate={!!ticket.can_rate}
        labels={{
          cancel: t("cancel"), cancelConfirm: t("cancelConfirm"), cancelled: t("cancelled"), tooLate: t("tooLate"), failed: t("failed"),
          rateTitle: t("rateTitle"), rating: t("rating"), comment: t("comment"), send: t("send"), thanks: t("thanks"), already: t("already"),
          stars: [t("stars.1"), t("stars.2"), t("stars.3"), t("stars.4"), t("stars.5")],
        }}
      />
      <p className="text-caption text-neutral-600">{t("keep")}</p>
      {ticket.event_slug && <Link href={`/events/${ticket.event_slug}`} className="self-start text-body font-semibold text-link hover:underline">{t("eventPage")}</Link>}
    </PublicPage>
  );
}
