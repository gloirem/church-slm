import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { appearanceStyle, fullLook } from "@/modules/appearance/model";
import { getAppearance } from "@/modules/appearance/queries";
import { getFormLabels } from "@/modules/cms/ui";
import { loadPublicForm } from "@/modules/members/public-form";
import { RequestFormView } from "@/modules/members/request-form-view";
import { getMemberStatusLabels, MemberFields } from "@/modules/members/ui";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("joinForm");
  // Reached from the church's website, which is the page to list.
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** The app's member form for a visitor: on its own, or inside the church's website (`?site=1`, without the title). */
export default async function JoinPage({ searchParams }: PageProps<"/[church]/[locale]/adhesion">) {
  const [church, locale, query, t, formLabels, statusLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), searchParams, getTranslations("joinForm"), getFormLabels(), getMemberStatusLabels()]);
  if (!church.joinForm) notFound();
  await connection();
  const [form, look] = await Promise.all([loadPublicForm(church.slug, locale), getAppearance(church.slug)]);
  // The light look of the member app, in the church's colours.
  const style = appearanceStyle({ ...fullLook(look.settings, church.staff?.theme), look: "classic" }) as CSSProperties;
  const inside = query.site === "1";
  const words = Object.fromEntries((["submit", "sending", "privacy", "done", "doneBody", "again", "failed", "check", "tooMany", "later"] as const).map((key) => [key, t(key)])) as Record<"submit" | "sending" | "privacy" | "done" | "doneBody" | "again" | "failed" | "check" | "tooMany" | "later", string>;
  return (
    <div className="member-space flex-1 text-neutral-900" style={{ ...style, ...(inside ? { background: "#ffffff" } : {}) }}>
    <main className={inside ? "px-0.5" : "mx-auto w-full max-w-4xl bg-neutral-0 px-4 py-8 md:my-8 md:rounded-2xl md:px-8"}>
      {!inside && (
        <header className="mb-8 flex flex-col gap-2">
          <p className="text-body-sm font-semibold text-neutral-600">{church.name}</p>
          <h1 className="text-h1 font-bold text-neutral-900">{t("title")}</h1>
          <p className="text-body text-neutral-700">{t("intro")}</p>
        </header>
      )}
      {form && form.branches.length > 0 ? (
        <RequestFormView labels={{ ...words, fields: formLabels.fields, invalid: formLabels.errors.invalid }} site={church.externalSite ? new URL(church.externalSite).origin : null}>
          <MemberFields
            visitor
            locale={locale}
            extra={{ ...church.usualPlace }}
            churchName={church.name}
            membership={{ branches: form.branches, statusLabels }}
            record={{ fields: form.fields, households: [], departments: form.departments.map((row) => ({ ...row, member: false, duty: "" })), spouse: null, children: [], baptizedOn: null, householdId: null }}
          />
        </RequestFormView>
      ) : (
        <Notice tone="error">{t("closed")}</Notice>
      )}
    </main>
    </div>
  );
}
