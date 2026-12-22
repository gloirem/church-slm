import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";

import { createTask, setTaskStatus } from "@/modules/operations/actions";
import { oneOf, TASK_CATEGORIES } from "@/modules/operations/model";
import { loadPeople, loadTasks } from "@/modules/operations/queries";
import { todayIn } from "@/modules/reading/model";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("operations.tasks");
  return { title: t("title") };
}

/** Operational tasks: who does what by when, and what is done. */
export default async function TasksPage() {
  const [church, locale, t, o, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("operations.tasks"), getTranslations("operations"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("tasks.manage")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{o("preview")}</Notice>;
  await connection();
  const [tasks, people] = await Promise.all([loadTasks(access), loadPeople(access)]);
  const person = new Map(people.map((row) => [row.id, row.name]));
  const branches = access.branchesFor("tasks.manage");
  const today = todayIn(church.timeZone);

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<Link href="/app/attendance" className={buttonClasses("secondary")}>{o("back")}</Link>} />
      <Panel title={t("list", { count: formatNumber(tasks.filter((task) => task.status === "open").length, locale) })}>
        {tasks.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {tasks.map((task) => {
              const late = task.status === "open" && task.due_on !== null && task.due_on < today;
              return (
                <li key={task.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
                  <div className="flex min-w-0 flex-col gap-1 sm:flex-1">
                    <p className="text-body font-medium text-neutral-900">{task.title}</p>
                    <p className="text-body-sm text-neutral-600">
                      {[t(`categories.${oneOf(TASK_CATEGORIES, task.category, "other")}`), task.assigned_person_id ? (person.get(task.assigned_person_id) ?? null) : t("unassigned"), task.due_on ? t("due", { date: formatLongDate(task.due_on, locale, "UTC") }) : null].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <Badge tone={task.status === "done" ? "success" : late ? "danger" : "info"}>{t(task.status === "done" ? "done" : late ? "late" : "open")}</Badge>
                  {task.status === "open" ? (
                    <>
                      <ActionForm action={setTaskStatus.bind(null, task.id, "done")} labels={formLabels} submitLabel={t("markDone")} variant="secondary" connected quiet />
                      <ActionForm action={setTaskStatus.bind(null, task.id, "cancelled")} labels={formLabels} submitLabel={t("cancel")} variant="ghost" confirm={t("cancelConfirm")} connected quiet />
                    </>
                  ) : (
                    <ActionForm action={setTaskStatus.bind(null, task.id, "open")} labels={formLabels} submitLabel={t("reopen")} variant="ghost" connected quiet />
                  )}
                  <DeleteRecord kind="task" id={task.id} allowed={access.can("tasks.manage")} />
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      {branches.length > 0 && (
        <Panel title={t("add")}>
          <ActionForm action={createTask} labels={formLabels} submitLabel={t("addSubmit")} connected resetOnSuccess>
            <Input id="title" name="title" label={t("what")} maxLength={160} required />
            <div className="grid gap-4 md:grid-cols-2">
              <Select id="category" name="category" label={t("category")} defaultValue="service_preparation" required>
                {TASK_CATEGORIES.map((category) => (
                  <option key={category} value={category}>{t(`categories.${category}`)}</option>
                ))}
              </Select>
              <Select id="branch_id" name="branch_id" label={t("branch")} defaultValue={branches[0].id} required>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </Select>
              <Select id="assigned_person_id" name="assigned_person_id" label={t("who")} optionalLabel={o("optional")} defaultValue="">
                <option value="">—</option>
                {people.map((row) => (
                  <option key={row.id} value={row.id}>{row.name}</option>
                ))}
              </Select>
              <Input id="due_on" name="due_on" type="date" label={t("deadline")} optionalLabel={o("optional")} />
            </div>
            <Textarea id="details" name="details" rows={2} label={t("details")} optionalLabel={o("optional")} maxLength={600} />
          </ActionForm>
        </Panel>
      )}
    </>
  );
}
