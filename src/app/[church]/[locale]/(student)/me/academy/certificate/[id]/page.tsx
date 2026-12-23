import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import QRCode from "qrcode";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ChurchLogo } from "@/components/layout/church-logo";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { PrintFonts, SIGNATURE_FONT, TITLE_FONT } from "@/components/ui/print-fonts";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { NoAccess } from "@/modules/cms/ui";
import { PrintButton } from "@/modules/finance/print-button";
import { getMembersAccess } from "@/modules/members/access";
import { getProfile } from "@/modules/website/repository";
import { requestOrigin } from "@/modules/website/site-files";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy.certificate");
  return { title: t("title"), robots: { index: false } };
}

type Signatory = { name: string; title: string; signature_path: string | null };

/** A printable certificate with its QR code; anyone can check it on the public verification page. */
export default async function CertificatePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, church, locale, t] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("academy.certificate")]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected || !access.supabase) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!UUID_SCHEMA.safeParse(id).success) return <NoAccess />;
  const { data: c } = await access.supabase.from("academy_certificates").select("id, number, verification_code, kind, student_name, title, final_grade, issued_on, status, status_reason, signatories").eq("id", id).maybeSingle();
  if (!c) return <NoAccess />;
  const signatories = (Array.isArray(c.signatories) ? c.signatories : []) as Signatory[];
  const storage = access.supabase.storage.from("academy-content");
  const signatures = await Promise.all(signatories.map(async (row) => (row.signature_path ? (await storage.createSignedUrl(row.signature_path, 600)).data?.signedUrl ?? null : null)));
  const verifyUrl = `${requestOrigin(church, (await headers()).get("host"))}${localizePath(locale, `/academy/verify/${c.verification_code}`)}`;
  const qr = await QRCode.toString(verifyUrl, { type: "svg", margin: 0, width: 120 });
  const { logo } = await getProfile(church.slug, locale);
  // The church's own certificate fonts (SLM, 21 Dec 2026); other churches keep the usual look.
  const title = church.printFonts?.title ? { fontFamily: TITLE_FONT, fontWeight: 400, fontSize: "2.6rem", lineHeight: 1.15 } : undefined;
  const signature = church.printFonts?.signature ? { fontFamily: SIGNATURE_FONT, fontSize: "2rem", lineHeight: 1 } : undefined;
  return (
    <div className="student-column">
      <PrintFonts church={church} />
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href="/me/academy" className={buttonClasses("secondary")}>{t("back")}</Link>
        {c.status === "valid" && <PrintButton label={t("print")} />}
      </div>
      {c.status !== "valid" && <Notice tone="error">{t(`status.${c.status}`)}{c.status_reason ? ` — ${c.status_reason}` : ""}</Notice>}
      <article className={`paper relative flex flex-col items-center gap-5 rounded-lg border-4 border-double border-primary-700 bg-neutral-0 px-6 py-10 text-center shadow-elev-1 print:border-primary-700 print:shadow-none ${c.status !== "valid" ? "opacity-60" : ""}`}>
        <ChurchLogo logo={logo} shortName={church.shortName} />
        <p className="text-caption font-semibold tracking-widest text-primary-700 uppercase">{church.name}</p>
        <h1 className="font-display text-h2 text-neutral-900" style={title}>{c.kind === "programme" ? t("headingProgramme") : t("headingCourse")}</h1>
        <p className="text-body text-neutral-700">{t("certifies")}</p>
        <p className="font-display text-h2 text-neutral-900" style={title}>{c.student_name}</p>
        <p className="max-w-prose text-body text-neutral-700">{c.kind === "programme" ? t("completedProgramme") : t("completedCourse")}</p>
        <p className="text-h4 font-semibold text-neutral-900">{c.title}</p>
        {c.final_grade && <p className="text-body-sm text-neutral-700">{t("grade", { grade: c.final_grade })}</p>}
        <p className="text-body-sm text-neutral-700">{t("issued", { date: formatLongDate(c.issued_on, locale, church.timeZone) })}</p>
        {signatories.length > 0 && (
          <div className="mt-4 flex w-full flex-wrap justify-center gap-10">
            {signatories.map((row, index) => (
              <div key={`${row.name}-${index}`} className="flex min-w-40 flex-col items-center gap-1">
                {signatures[index] ? (
                  // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link to a private file
                  <img src={signatures[index]!} alt={t("signatureOf", { name: row.name })} className="h-14 w-auto object-contain" />
                ) : signature ? <span className="flex h-14 items-end text-neutral-900" style={signature}>{row.name}</span> : <span className="h-14" />}
                <span className="w-full border-t border-neutral-400 pt-1 text-body-sm font-semibold">{row.name}</span>
                <span className="text-caption text-neutral-600">{row.title}</span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-4 flex w-full flex-wrap items-end justify-between gap-4 text-left">
          <p className="text-caption text-neutral-600">{t("number", { number: c.number })}<br />{t("code", { code: c.verification_code })}<br /><span className="break-all">{verifyUrl}</span></p>
          <div className="w-28 shrink-0" role="img" aria-label={t("qr")} dangerouslySetInnerHTML={{ __html: qr }} />
        </div>
      </article>
    </div>
  );
}
