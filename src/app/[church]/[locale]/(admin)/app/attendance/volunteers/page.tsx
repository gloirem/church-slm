import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";

import { saveVolunteer } from "@/modules/operations/actions";
import { loadPeople, loadVolunteers } from "@/modules/operations/queries";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("operations.volunteers");
  return { title: t("title") };
}

/** Volunteer directory: skills, availability, monthly limit, and how often each one has served. */
export default async function VolunteersPage() {
  const [church, locale, t, o, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("operations.volunteers"), getTranslations("operations"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("attendance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{o("preview")}</Notice>;
  const [volunteers, people] = await Promise.all([loadVolunteers(access), loadPeople(access)]);
  const canPlan = access.can("services.plan");

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<Link href="/app/attendance" className={buttonClasses("secondary")}>{o("back")}</Link>} />
      <Panel title={t("list", { count: formatNumber(volunteers.length, locale) })}>
        {volunteers.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {volunteers.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-body font-medium text-neutral-900">{row.name}</p>
                  <Badge tone="neutral">{t("served", { count: row.served })}</Badge>
                </div>
                <p className="text-body-sm text-neutral-600">
                  {[row.skills, row.availability, row.max_per_month ? t("limit", { count: row.max_per_month }) : null].filter(Boolean).join(" · ") || t("noDetail")}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {canPlan && (
        <Panel title={t("add")} description={t("addBody")}>
          <ActionForm action={saveVolunteer} labels={formLabels} submitLabel={o("save")} connected resetOnSuccess>
            <Select id="person_id" name="person_id" label={t("person")} defaultValue="" required>
              <option value="" disabled>—</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>{person.name}</option>
              ))}
            </Select>
            <Input id="skills" name="skills" label={t("skills")} helper={t("skillsHelper")} optionalLabel={o("optional")} maxLength={300} />
            <Input id="availability" name="availability" label={t("availability")} helper={t("availabilityHelper")} optionalLabel={o("optional")} maxLength={300} />
            <Input id="max_per_month" name="max_per_month" type="number" inputMode="numeric" min={1} max={60} label={t("max")} helper={t("maxHelper")} optionalLabel={o("optional")} />
          </ActionForm>
        </Panel>
      )}
    </>
  );
}
