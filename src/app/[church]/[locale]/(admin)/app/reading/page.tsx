import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/field";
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
import { isPlanStatus, todayIn } from "@/modules/reading/model";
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

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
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
                  <p className="text-body-sm text-neutral-600">{t("plans.starts", { date: formatLongDate(plan.starts_on, locale, "UTC") })}</p>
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
            <Input id="title" name="title" label={t("create.name")} helper={t("create.nameHelper")} maxLength={120} required autoComplete="off" />
            <Input id="starts_on" name="starts_on" type="date" label={t("create.start")} helper={t("create.startHelper")} defaultValue={todayIn(church.timeZone)} required />
            <Textarea id="description" name="description" rows={2} label={t("create.about")} optionalLabel={t("optional")} maxLength={600} />
          </ActionForm>
        </Panel>
      )}
    </>
  );
}
