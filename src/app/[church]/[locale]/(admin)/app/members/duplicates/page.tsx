import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { dismissDuplicate, mergeDuplicate } from "@/modules/members/duplicate-actions";
import { loadDuplicates, type DuplicateSide } from "@/modules/members/duplicate-queries";

/** Rendered on request, under the reader's own session. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members.duplicates");
  return { title: t("title") };
}

/**
 * Possible duplicates, as the database finds them: the same phone, the same
 * name spelt a little differently, a family entered twice. The office keeps
 * one record (the other is archived, with everything attached moved over), or
 * says they are two different people.
 */
export default async function DuplicatesPage() {
  const [church, t, formLabels] = await Promise.all([getCurrentChurch(), getTranslations("members.duplicates"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.edit") || !access.can("persons.archive")) return <NoAccess />;
  const pairs = await loadDuplicates(access, {
    member: t("member"),
    visitor: t("visitor"),
    contact: t("contact"),
    born: t("born"),
    people: t("people"),
    family: t("family"),
  });

  const side = (pair: (typeof pairs)[number], keep: DuplicateSide, drop: DuplicateSide) => (
    <div className="flex flex-col gap-3 rounded-lg border border-neutral-200 p-4">
      <div className="flex flex-col gap-1">
        <p className="text-body font-semibold text-neutral-900">{keep.title}</p>
        {keep.lines.map((line) => (
          <p key={line} className="text-body-sm text-neutral-600">{line}</p>
        ))}
      </div>
      <ActionForm
        action={mergeDuplicate.bind(null, pair.kind, keep.id, drop.id)}
        labels={formLabels}
        submitLabel={t("keep")}
        variant="secondary"
        connected={access.connected}
      />
    </div>
  );

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Link href="/app/members" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        }
      />
      {pairs.length === 0 ? (
        <EmptyState title={t("emptyTitle")} description={t("emptyBody")} />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-body-sm text-neutral-600">{t("count", { count: pairs.length })}</p>
          {pairs.map((pair) => (
            <Card key={`${pair.first.id}-${pair.second.id}`} className="flex flex-col gap-4 p-4 md:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={pair.kind === "household" ? "info" : "neutral"}>{t(`kinds.${pair.kind}`)}</Badge>
                <span className="text-body-sm text-neutral-600">{t(`reasons.${pair.reason}`)}</span>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {side(pair, pair.first, pair.second)}
                {side(pair, pair.second, pair.first)}
              </div>
              <ActionForm
                action={dismissDuplicate.bind(null, pair.kind, pair.first.id, pair.second.id)}
                labels={formLabels}
                submitLabel={t(pair.kind === "household" ? "differentFamilies" : "differentPeople")}
                variant="ghost"
                connected={access.connected}
              />
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
