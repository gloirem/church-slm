import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { PublicPage } from "@/modules/website/public-page";
import { createSupabasePublicClient } from "@/services/supabase/public";

export const instant = false;

interface Verification { status: "valid" | "revoked" | "superseded" | "not_found" | "busy"; church?: string; number?: string; kind?: "course" | "programme"; student?: string; title?: string; grade?: string | null; issued_on?: string; replaced_by?: string | null }

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy.verify");
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** The result of a certificate check: what the church's records say about this code, nothing more. */
export default async function VerifyPage({ params }: { params: Promise<{ code: string }> }) {
  const [{ code }, church, locale, t] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("academy.verify")]);
  await connection();
  const supabase = createSupabasePublicClient();
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
  const result = supabase ? ((await supabase.rpc("academy_verify_certificate", { p_slug: church.slug, p_code: clean })).data as unknown as Verification | null) : null;
  const status = result?.status ?? "busy";
  const tone = status === "valid" ? "success" : status === "busy" ? "info" : "error";
  return (
    <PublicPage title={t("title")} intro={t("resultIntro", { church: church.name })}>
      <div className="flex max-w-xl flex-col gap-4">
        <Notice tone={tone}>{t(`result.${status}`)}</Notice>
        {result && result.number && (
          <Card className="flex flex-col gap-2 p-5 text-body-sm">
            <p><span className="text-neutral-600">{t("fields.student")}</span> <strong>{result.student}</strong></p>
            <p><span className="text-neutral-600">{result.kind === "programme" ? t("fields.programme") : t("fields.course")}</span> <strong>{result.title}</strong></p>
            {result.grade && <p><span className="text-neutral-600">{t("fields.grade")}</span> {result.grade}</p>}
            {result.issued_on && <p><span className="text-neutral-600">{t("fields.issued")}</span> {formatLongDate(result.issued_on, locale, church.timeZone)}</p>}
            <p><span className="text-neutral-600">{t("fields.number")}</span> {result.number}</p>
            {result.replaced_by && <p>{t("replacedBy", { number: result.replaced_by })}</p>}
          </Card>
        )}
        <p className="text-body-sm"><Link href="/academy/verify" className="font-medium text-primary-700">{t("another")}</Link></p>
      </div>
    </PublicPage>
  );
}
