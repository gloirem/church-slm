import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Link } from "@/i18n/navigation";
import { isModuleEnabled } from "@/lib/tenant/modules";
import { getCurrentChurch } from "@/lib/tenant/current";
import { ApplyForm } from "@/modules/academy/apply-form";
import { PublicPage } from "@/modules/website/public-page";
import { createSupabasePublicClient } from "@/services/supabase/public";

export const instant = false;

interface Offer { id: string; code: string; title: string; description: string | null; school: string; duration_hours?: number | null }
interface Catalogue { church: string; open: boolean; programmes: Offer[]; courses: Offer[] }

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy.public");
  return { title: t("title") };
}

/** The Academy's public catalogue: what is open to people outside the church, and the application form. */
export default async function AcademyPublicPage() {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("academy.public")]);
  if (!isModuleEnabled(church, "academy")) notFound();
  await connection();
  const supabase = createSupabasePublicClient();
  const data = supabase ? ((await supabase.rpc("academy_public_catalogue", { p_slug: church.slug })).data as unknown as Catalogue | null) : null;
  if (!data) {
    return <PublicPage title={t("title")} intro={t("intro")}><Notice tone="info">{t("unavailable")}</Notice></PublicPage>;
  }
  const offers = [...data.programmes.map((row) => ({ ...row, kind: "programme" as const })), ...data.courses.map((row) => ({ ...row, kind: "course" as const }))];
  const schools = [...new Set(offers.map((row) => row.school))];
  return (
    <PublicPage title={t("title")} intro={t("intro")} eyebrow={church.name}>
      <div className="flex flex-col gap-8">
        {offers.length === 0 ? <Notice tone="info">{t("empty")}</Notice> : schools.map((school) => (
          <section key={school} className="flex flex-col gap-3">
            <h2 className="font-display text-h3 text-neutral-900">{school}</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {offers.filter((row) => row.school === school).map((row) => (
                <Card key={`${row.kind}-${row.id}`} className="flex flex-col gap-2 p-5">
                  <p className="text-caption font-semibold tracking-wide text-primary-700 uppercase">{row.kind === "programme" ? t("programme") : t("course")} · {row.code}</p>
                  <h3 className="text-h4 font-semibold text-neutral-900">{row.title}</h3>
                  {row.description && <p className="text-body-sm whitespace-pre-line text-neutral-700">{row.description}</p>}
                  {row.duration_hours ? <p className="text-caption text-neutral-600">{t("hours", { count: Number(row.duration_hours) })}</p> : null}
                </Card>
              ))}
            </div>
          </section>
        ))}
        <section id="apply" className="flex flex-col gap-3">
          <h2 className="font-display text-h3 text-neutral-900">{t("applyTitle")}</h2>
          {data.open && offers.length > 0 ? (
            <>
              <p className="text-body text-neutral-700">{t("applyIntro")}</p>
              <ApplyForm
                programmes={data.programmes.map((row) => ({ id: row.id, title: row.title }))}
                courses={data.courses.map((row) => ({ id: row.id, title: row.title }))}
                labels={{
                  firstName: t("form.firstName"), lastName: t("form.lastName"), phone: t("form.phone"), email: t("form.email"), city: t("form.city"), choice: t("form.choice"),
                  programmes: t("form.programmes"), courses: t("form.courses"), motivation: t("form.motivation"), background: t("form.background"), optional: t("form.optional"),
                  privacy: t("form.privacy"), submit: t("form.submit"), submitting: t("form.submitting"), sentTitle: t("form.sentTitle"), sentBody: t("form.sentBody"),
                  errors: { closed: t("form.errors.closed"), invalid: t("form.errors.invalid"), email: t("form.errors.email"), phone: t("form.errors.phone"), choose: t("form.errors.choose"), rateLimited: t("form.errors.rateLimited"), network: t("form.errors.network"), notConnected: t("form.errors.notConnected") },
                }}
              />
            </>
          ) : <Notice tone="info">{t("closed")}</Notice>}
          <p className="text-body-sm text-neutral-700">{t("members")} <Link href="/me/academy" className="font-medium text-primary-700">{t("membersLink")}</Link></p>
        </section>
        <p className="text-body-sm"><Link href="/academy/verify" className="font-medium text-primary-700">{t("verifyLink")}</Link></p>
      </div>
    </PublicPage>
  );
}
