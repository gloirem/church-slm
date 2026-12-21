import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { createInterview } from "@/modules/interviews/actions";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/members/celebrations";
import { loadPeople } from "@/modules/operations/queries";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("interviews");
  return { title: t("newTitle") };
}

/** Records a new interview, then opens its sheet. */
export default async function NewInterviewPage() {
  const [church, t, formLabels] = await Promise.all([getCurrentChurch(), getTranslations("interviews"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("care.appointments.manage") && !access.can("care.interviews.all")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const branches = [...access.branchesFor("care.appointments.manage"), ...access.branchesFor("care.interviews.all")].filter((branch, index, all) => all.findIndex((other) => other.id === branch.id) === index);
  const people = await loadPeople(access);
  const optional = t("optional");

  return (
    <>
      <PageHeader
        title={t("newTitle")}
        description={t("newBody")}
        actions={
          <Link href="/app/care/appointments" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        }
      />
      <Panel>
        <ActionForm action={createInterview} labels={formLabels} submitLabel={t("create")} connected redirectTo="/app/care/appointments/{id}">
          <div className="grid gap-4 md:grid-cols-2">
            <Input id="interview_on" name="interview_on" type="date" label={t("fields.date")} defaultValue={todayIn(church.timeZone)} required />
            <Input id="interview_time" name="interview_time" type="time" label={t("fields.time")} optionalLabel={optional} />
            <Select id="person_id" name="person_id" label={t("fields.person")} helper={t("fields.personHelper")} optionalLabel={optional} defaultValue="">
              <option value="">{t("fields.personNone")}</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>{person.name}</option>
              ))}
            </Select>
            <Input id="external_name" name="external_name" label={t("fields.externalName")} helper={t("fields.externalHelper")} optionalLabel={optional} maxLength={160} />
            <Input id="counselor_name" name="counselor_name" label={t("fields.counselor")} helper={t("fields.counselorHelper")} optionalLabel={optional} maxLength={120} />
            <Select id="branch_id" name="branch_id" label={t("fields.branch")} defaultValue={branches[0]?.id ?? ""}>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>{branch.name}</option>
              ))}
            </Select>
            <Input id="next_followup_on" name="next_followup_on" type="date" label={t("fields.next")} optionalLabel={optional} />
          </div>
          <Textarea id="notes" name="notes" rows={4} label={t("fields.notes")} helper={t("fields.notesHelper")} optionalLabel={optional} maxLength={8000} />
        </ActionForm>
      </Panel>
    </>
  );
}
