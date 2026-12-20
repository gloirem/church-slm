import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { CHANNELS, LANGUAGES, REFERRAL_SOURCES, REQUESTS } from "@/modules/evangelism/model";
import { RespondForm } from "@/modules/evangelism/respond-form";
import { PublicPage } from "@/modules/website/public-page";
import { createSupabasePublicClient } from "@/services/supabase/public";

export const instant = false;

interface CampaignForm {
  title: string;
  theme: string | null;
  bible_refs: string | null;
  description: string | null;
  ends_on: string;
  open: boolean;
}

async function loadForm(slug: string, code: string): Promise<CampaignForm | null> {
  if (!/^[a-z0-9]{8}$/.test(code)) return null;
  const supabase = createSupabasePublicClient();
  if (!supabase) return null;
  const { data } = await supabase.rpc("public_campaign_form", { p_slug: slug, p_code: code });
  return (data ?? null) as unknown as CampaignForm | null;
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("respond");
  // A campaign's answer page is shared by link, not listed by search engines.
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** The public answer form of an evangelism campaign, opened by its coordinators. */
export default async function RespondPage({ params }: { params: Promise<{ code: string }> }) {
  const [{ code }, church, locale, t, e] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("respond"), getTranslations("evangelism")]);
  await connection();
  const form = await loadForm(church.slug, code);
  if (!form) notFound();
  const map = <T extends string>(keys: readonly T[], prefix: string) => Object.fromEntries(keys.map((key) => [key, e(`${prefix}.${key}` as "requests.prayer")]));
  return (
    <PublicPage title={form.title} intro={form.theme} eyebrow={t("eyebrow", { church: church.name })}>
      <div className="flex flex-col gap-6">
        {(form.description || form.bible_refs) && (
          <div className="flex flex-col gap-2 text-body text-neutral-800">
            {form.bible_refs && <p className="font-semibold">{form.bible_refs}</p>}
            {form.description && <p className="whitespace-pre-line">{form.description}</p>}
          </div>
        )}
        <Card className="p-6">
          {form.open ? (
            <RespondForm
              code={code}
              locale={locale}
              labels={{
                requestsLegend: t("requestsLegend"),
                requests: map(REQUESTS, "requests"),
                name: t("name"),
                optional: t("optional"),
                ageBand: t("ageBand"),
                ageBands: { adult: t("ageAdult"), minor: t("ageMinor"), unknown: t("ageUnknown") },
                minorNote: t("minorNote", { church: church.name }),
                consent: t("consent", { church: church.name }),
                consentHelp: t("consentHelp"),
                phone: t("phone"),
                email: t("email"),
                channel: t("channel"),
                channels: map(CHANNELS, "channels"),
                language: t("language"),
                languages: map(LANGUAGES, "languages"),
                prayer: t("prayer"),
                referral: t("referral"),
                referrals: map(REFERRAL_SOURCES, "sources"),
                privacy: t("privacy", { church: church.name }),
                submit: t("submit"),
                submitting: t("submitting"),
                sentTitle: t("sentTitle"),
                sentBody: t("sentBody"),
                again: t("again"),
                errors: { closed: t("errors.closed"), invalid: t("errors.invalid"), contactRequired: t("errors.contactRequired"), rateLimited: t("errors.rateLimited"), network: t("errors.network"), notConnected: t("errors.notConnected"), noRequest: t("errors.noRequest") },
              }}
            />
          ) : (
            <Notice tone="info" title={t("closedTitle")}>{t("closedBody", { date: formatLongDate(`${form.ends_on}T12:00:00Z`, locale, church.timeZone) })}</Notice>
          )}
        </Card>
      </div>
    </PublicPage>
  );
}
