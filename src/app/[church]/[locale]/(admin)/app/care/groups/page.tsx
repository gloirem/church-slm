import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { loadPeople } from "@/modules/operations/queries";

import { addGroupMember, createGroup, removeGroupMember, setGroupLeader } from "@/modules/care/actions";
import { loadGroups } from "@/modules/care/queries";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("care.groups");
  return { title: t("title") };
}

/** Small groups: who leads, who belongs, when they met. The leader runs the meetings from their own space. */
export default async function GroupsPage() {
  const [church, locale, t, c, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("care.groups"), getTranslations("care"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("groups.manage")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{c("preview")}</Notice>;
  const [groups, people] = await Promise.all([loadGroups(access), loadPeople(access)]);
  if (!groups) return <Notice tone="error">{c("failed")}</Notice>;
  const branches = access.branchesFor("groups.manage");
  const personOptions = people.map((person) => (
    <option key={person.id} value={person.id}>{person.name}</option>
  ));

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<Link href="/app/care" className={buttonClasses("secondary")}>{t("back")}</Link>} />
      {groups.length === 0 && <Notice tone="info">{t("none")}</Notice>}
      {groups.map((group) => (
        <Panel key={group.id} title={group.name} description={[group.leader ? t("ledBy", { name: group.leader }) : t("noLeader"), group.meeting_day, group.place].filter(Boolean).join(" · ")}>
          {!group.leader && <Badge tone="warning">{t("noLeader")}</Badge>}
          <DeleteRecord kind="small_group" id={group.id} allowed={access.can("groups.manage")} />
          <p className="text-body font-semibold text-neutral-900">{t("members", { count: group.members.length })}</p>
          {group.members.length > 0 && (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {group.members.map((member) => (
                <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <p className="text-body text-neutral-900">{member.name}</p>
                  <ActionForm action={removeGroupMember.bind(null, member.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" confirm={t("removeConfirm")} connected quiet />
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <ActionForm action={addGroupMember.bind(null, group.id)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected quiet resetOnSuccess>
              <Select id={`gm_${group.id}`} name="person_id" label={t("addPerson")} defaultValue="" required>
                <option value="" disabled>—</option>
                {personOptions}
              </Select>
            </ActionForm>
            <ActionForm action={setGroupLeader.bind(null, group.id)} labels={formLabels} submitLabel={t("setLeader")} variant="secondary" connected quiet>
              <Select id={`gl_${group.id}`} name="leader_person_id" label={t("leader")} helper={t("leaderHelper")} defaultValue={group.leader_person_id ?? ""}>
                <option value="">—</option>
                {personOptions}
              </Select>
            </ActionForm>
          </div>
          {group.meetings.length > 0 && (
            <>
              <p className="text-body font-semibold text-neutral-900">{t("meetings")}</p>
              <ul className="flex flex-col gap-1">
                {group.meetings.map((meeting) => (
                  <li key={meeting.id} className="text-body-sm text-neutral-600">
                    {[formatLongDate(meeting.held_on, locale, "UTC"), meeting.topic, t("present", { count: meeting.present })].filter(Boolean).join(" · ")}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      ))}
      {branches.length > 0 && (
        <Panel title={t("create")}>
          <ActionForm action={createGroup} labels={formLabels} submitLabel={t("createSubmit")} connected resetOnSuccess>
            <Input id="name" name="name" label={t("name")} maxLength={120} required />
            <div className="grid gap-4 md:grid-cols-2">
              <Select id="branch_id" name="branch_id" label={c("branch")} defaultValue={branches[0].id}>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </Select>
              <Select id="leader_person_id" name="leader_person_id" label={t("leader")} helper={t("leaderHelper")} optionalLabel={c("optional")} defaultValue="">
                <option value="">—</option>
                {personOptions}
              </Select>
              <Input id="meeting_day" name="meeting_day" label={t("when")} optionalLabel={c("optional")} maxLength={120} />
              <Input id="place" name="place" label={t("place")} optionalLabel={c("optional")} maxLength={160} />
            </div>
          </ActionForm>
        </Panel>
      )}
    </>
  );
}
