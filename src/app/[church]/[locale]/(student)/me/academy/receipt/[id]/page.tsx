import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatMoney, type CurrencyCode } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { NoAccess } from "@/modules/cms/ui";
import { PrintButton } from "@/modules/finance/print-button";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy.receipt");
  return { title: t("title"), robots: { index: false } };
}

/** A printable Academy receipt. The money itself is recorded once, in the church's finance books. */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, church, locale, t, a] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("academy.receipt"), getTranslations("academy")]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected || !access.supabase) return <Notice tone="info">{a("preview")}</Notice>;
  await connection();
  if (!UUID_SCHEMA.safeParse(id).success) return <NoAccess />;
  const { data: p } = await access.supabase.from("academy_payments").select("id, student_id, receipt_number, amount, currency, received_on, method, reference, fin_status, received_by_name").eq("id", id).maybeSingle();
  if (!p) return <NoAccess />;
  const { data: s } = await access.supabase.from("academy_students").select("first_name, last_name, student_number").eq("id", p.student_id).maybeSingle();
  return (
    <div className="student-column">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href="/me/academy" className={buttonClasses("secondary")}>{t("back")}</Link>
        <PrintButton label={t("print")} />
      </div>
      {p.fin_status === "rejected" && <Notice tone="error">{t("rejected")}</Notice>}
      <article className="paper flex flex-col gap-4 rounded-lg border border-neutral-200 bg-neutral-0 p-6 shadow-elev-1 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div><p className="text-body font-semibold">{church.name}</p><p className="text-caption text-neutral-600">{t("academy")}</p></div>
          <div className="text-right"><p className="text-body-lg font-semibold">{t("title")}</p><p className="text-body-sm">{p.receipt_number}</p></div>
        </header>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-body-sm">
          <dt className="text-neutral-600">{t("receivedFrom")}</dt><dd className="font-medium">{s ? `${s.first_name} ${s.last_name} · ${s.student_number}` : "—"}</dd>
          <dt className="text-neutral-600">{t("amount")}</dt><dd className="text-body-lg font-semibold">{formatMoney(Number(p.amount), p.currency as CurrencyCode, locale)}</dd>
          <dt className="text-neutral-600">{t("date")}</dt><dd>{formatLongDate(p.received_on, locale, church.timeZone)}</dd>
          <dt className="text-neutral-600">{t("method")}</dt><dd>{a(`methods.${p.method}`)}{p.reference ? ` · ${p.reference}` : ""}</dd>
          <dt className="text-neutral-600">{t("receivedBy")}</dt><dd>{p.received_by_name ?? "—"}</dd>
          <dt className="text-neutral-600">{t("status")}</dt><dd>{a(`finStatus.${p.fin_status}`)}</dd>
        </dl>
        <p className="text-caption text-neutral-600">{t("note")}</p>
      </article>
    </div>
  );
}
