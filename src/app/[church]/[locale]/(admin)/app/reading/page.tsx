import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { createPlan } from "@/modules/reading/actions";
import { isPlanKind, isPlanStatus, PLAN_KINDS, todayIn } from "@/modules/reading/model";
import { loadPlans } from "@/modules/reading/queries";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reading");
  return { title: t("title") };
}

/** Bible reading for leaders: the plans of the church. */
export default async function ReadingPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("reading"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("reading.view") && !access.can("reading.manage")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const plans = await loadPlans(access);
  const branchNames = new Map(access.branches.map((branch) => [branch.id, branch.name]));

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <nav aria-label={t("tools.label")} className="flex flex-wrap gap-2">
        <Link href="/app/reading/dashboard" className={buttonClasses("secondary")}>
          {t("tools.dashboard")}
        </Link>
        <Link href="/app/reading/devotionals" className={buttonClasses("secondary")}>
          {t("tools.devotionals")}
        </Link>
        <Link href="/app/reading/formation" className={buttonClasses("secondary")}>
          {t("tools.formation")}
        </Link>
        {access.can("reading.manage") && (
          <Link href="/app/reading/messages" className={buttonClasses("secondary")}>
            {t("tools.messages")}
          </Link>
        )}
      </nav>
      {plans.length === 0 ? (
        <EmptyState title={t("plans.empty")} description={t("plans.emptyBody")} />
      ) : (
        <Card className="p-4 md:p-6">
          <ul className="flex flex-col divide-y divide-neutral-200">
            {plans.map((plan) => (
              <li key={plan.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="flex min-w-0 flex-col gap-1">
                  <Link href={`/app/reading/${plan.id}`} className="text-body font-semibold text-link underline underline-offset-4">
                    {plan.title}
                  </Link>
                  <p className="text-body-sm text-neutral-600">
                    {t(`kinds.${isPlanKind(plan.kind) ? plan.kind : "custom"}`)} · {t("plans.starts", { date: formatLongDate(plan.starts_on, locale, "UTC") })}
                    {plan.branch_id && ` · ${branchNames.get(plan.branch_id) ?? t("plans.oneBranch")}`}
                  </p>
                </div>
                <Badge tone={plan.status === "published" ? "success" : plan.status === "draft" ? "info" : "neutral"}>
                  {t(`status.${isPlanStatus(plan.status) ? plan.status : "draft"}`)}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {access.can("reading.manage") && (
        <Panel title={t("create.title")} description={t("create.body")}>
          <ActionForm action={createPlan} labels={formLabels} submitLabel={t("create.submit")} connected redirectTo="/app/reading/{id}">
            <Select id="kind" name="kind" label={t("create.kind")} helper={t("create.kindHelper")} defaultValue="custom">
              {PLAN_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`kinds.${kind}`)} {kind !== "custom" && `(${t(`kindDays.${kind}`)})`}
                </option>
              ))}
            </Select>
            <Input id="title" name="title" label={t("create.name")} helper={t("create.nameHelper")} maxLength={120} required autoComplete="off" />
            <Input id="starts_on" name="starts_on" type="date" label={t("create.start")} helper={t("create.startHelper")} defaultValue={todayIn(church.timeZone)} required />
            <Select id="language" name="language" label={t("create.language")} helper={t("create.languageHelper")} defaultValue={locale === "en" ? "en" : "fr"}>
              <option value="fr">Français</option>
              <option value="en">English</option>
            </Select>
            <Input id="translation" name="translation" label={t("create.translation")} helper={t("create.translationHelper")} optionalLabel={t("optional")} maxLength={80} autoComplete="off" />
            <Select id="branch_id" name="branch_id" label={t("create.branch")} helper={t("create.branchHelper")} defaultValue="">
              <option value="">{t("create.allBranches")}</option>
              {access.branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </Select>
            <Textarea id="description" name="description" rows={2} label={t("create.about")} optionalLabel={t("optional")} maxLength={600} />
          </ActionForm>
        </Panel>
      )}
    </>
  );
}
