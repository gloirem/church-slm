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

import { addMaintenance, createResource, decideBooking, requestBooking, setResourceCondition } from "@/modules/operations/actions";
import { CONDITIONS, oneOf, RESOURCE_KINDS } from "@/modules/operations/model";
import { loadFacilities, loadPeople } from "@/modules/operations/queries";
import { todayIn } from "@/modules/reading/model";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("operations.facilities");
  return { title: t("title") };
}

const TONE = { good: "success", fair: "info", poor: "warning", out_of_service: "danger" } as const;

/** Rooms and equipment: what exists, its condition, who asked for what, and maintenance. */
export default async function FacilitiesPage() {
  const [church, locale, t, o, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("operations.facilities"), getTranslations("operations"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("facilities.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{o("preview")}</Notice>;
  await connection();
  const [{ resources, bookings, maintenance }, people] = await Promise.all([loadFacilities(access), loadPeople(access)]);
  const manageIn = access.branchesFor("facilities.manage");
  const canManage = (branchId: string) => manageIn.some((branch) => branch.id === branchId);
  const name = new Map(resources.map((resource) => [resource.id, resource.name]));
  const person = new Map(people.map((row) => [row.id, row.name]));
  const when = (start: string, end: string) => {
    const format = (value: string) => new Intl.DateTimeFormat(locale, { timeZone: church.timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date(value));
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: church.timeZone }).format(new Date(start));
    return `${formatLongDate(date, locale, "UTC")} · ${format(start)} – ${format(end)}`;
  };
  const bookable = resources.filter((resource) => resource.condition !== "out_of_service");

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<Link href="/app/attendance" className={buttonClasses("secondary")}>{o("back")}</Link>} />

      <Panel title={t("bookings")} description={t("bookingsBody")}>
        {bookings.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("noBooking")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {bookings.map((booking) => (
              <li key={booking.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-3">
                  <p className="min-w-0 flex-1 text-body font-medium text-neutral-900">{name.get(booking.resource_id) ?? "—"} · {booking.purpose}</p>
                  <Badge tone={booking.status === "approved" ? "success" : "info"}>{t(`status.${booking.status === "approved" ? "approved" : "requested"}`)}</Badge>
                </div>
                <p className="text-body-sm text-neutral-600">{when(booking.starts_at, booking.ends_at)}</p>
                <div className="flex flex-wrap items-start gap-3">
                  {canManage(booking.branch_id) && booking.status === "requested" && (
                    <>
                      <ActionForm action={decideBooking.bind(null, booking.id, "approved")} labels={formLabels} submitLabel={t("approve")} connected quiet />
                      <ActionForm action={decideBooking.bind(null, booking.id, "rejected")} labels={formLabels} submitLabel={t("reject")} variant="secondary" confirm={t("rejectConfirm")} connected quiet />
                    </>
                  )}
                  {(canManage(booking.branch_id) || booking.requested_by === access.userId) && (
                    <ActionForm action={decideBooking.bind(null, booking.id, "cancelled")} labels={formLabels} submitLabel={t("cancel")} variant="ghost" confirm={t("cancelConfirm")} connected quiet />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {access.can("facilities.book") && bookable.length > 0 && (
          <details className="rounded-md border border-neutral-200 p-4">
            <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("request")}</summary>
            <div className="mt-4">
              <ActionForm action={requestBooking} labels={formLabels} submitLabel={t("requestSubmit")} connected resetOnSuccess>
                <Select id="resource_id" name="resource_id" label={t("resource")} defaultValue={bookable[0].id} required>
                  {bookable.map((resource) => (
                    <option key={resource.id} value={resource.id}>{resource.name}</option>
                  ))}
                </Select>
                <div className="grid gap-4 md:grid-cols-3">
                  <Input id="date" name="date" type="date" label={t("date")} defaultValue={todayIn(church.timeZone)} required />
                  <Input id="from" name="from" type="time" label={t("from")} required />
                  <Input id="to" name="to" type="time" label={t("to")} required />
                </div>
                <Input id="purpose" name="purpose" label={t("purpose")} maxLength={200} required />
              </ActionForm>
            </div>
          </details>
        )}
      </Panel>

      <Panel title={t("resources", { count: formatNumber(resources.length, locale) })}>
        {resources.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("noResource")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {resources.map((resource) => {
              const condition = oneOf(CONDITIONS, resource.condition, "good");
              return (
                <li key={resource.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
                  <p className="min-w-0 text-body text-neutral-900 sm:flex-1">
                    <span className="font-medium">{resource.name}</span> · {t(`kinds.${oneOf(RESOURCE_KINDS, resource.kind, "other")}`)}
                    <span className="text-body-sm text-neutral-600">
                      {[resource.responsible_person_id ? person.get(resource.responsible_person_id) : null, resource.owner_note].filter(Boolean).map((part) => ` · ${part}`).join("")}
                    </span>
                  </p>
                  <Badge tone={TONE[condition]}>{t(`conditions.${condition}`)}</Badge>
                  {canManage(resource.branch_id) && (
                    <ActionForm action={setResourceCondition.bind(null, resource.id)} labels={formLabels} submitLabel={t("setCondition")} variant="ghost" connected quiet>
                      <Select id={`c_${resource.id}`} name="condition" label={t("condition")} defaultValue={condition}>
                        {CONDITIONS.map((value) => (
                          <option key={value} value={value}>{t(`conditions.${value}`)}</option>
                        ))}
                      </Select>
                    </ActionForm>
                  )}
                  <DeleteRecord kind="resource" id={resource.id} allowed={canManage(resource.branch_id)} />
                </li>
              );
            })}
          </ul>
        )}
        {manageIn.length > 0 && (
          <details className="rounded-md border border-neutral-200 p-4">
            <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("add")}</summary>
            <div className="mt-4">
              <ActionForm action={createResource} labels={formLabels} submitLabel={t("addSubmit")} connected resetOnSuccess>
                <Input id="name" name="name" label={t("name")} maxLength={120} required />
                <div className="grid gap-4 md:grid-cols-2">
                  <Select id="kind" name="kind" label={t("kind")} defaultValue="room" required>
                    {RESOURCE_KINDS.map((kind) => (
                      <option key={kind} value={kind}>{t(`kinds.${kind}`)}</option>
                    ))}
                  </Select>
                  <Select id="branch_id" name="branch_id" label={t("branch")} defaultValue={manageIn[0].id} required>
                    {manageIn.map((branch) => (
                      <option key={branch.id} value={branch.id}>{branch.name}</option>
                    ))}
                  </Select>
                  <Select id="responsible_person_id" name="responsible_person_id" label={t("responsible")} optionalLabel={o("optional")} defaultValue="">
                    <option value="">—</option>
                    {people.map((row) => (
                      <option key={row.id} value={row.id}>{row.name}</option>
                    ))}
                  </Select>
                  <Input id="owner_note" name="owner_note" label={t("owner")} helper={t("ownerHelper")} optionalLabel={o("optional")} maxLength={160} />
                </div>
              </ActionForm>
            </div>
          </details>
        )}
      </Panel>

      <Panel title={t("maintenance")}>
        {maintenance.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("noMaintenance")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {maintenance.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <p className="text-body font-medium text-neutral-900">{name.get(row.resource_id) ?? "—"} · {row.description}</p>
                <p className="text-body-sm text-neutral-600">
                  {row.done_on ? t("doneOn", { date: formatLongDate(row.done_on, locale, "UTC") }) : row.due_on ? t("dueOn", { date: formatLongDate(row.due_on, locale, "UTC") }) : t("noDate")}
                </p>
              </li>
            ))}
          </ul>
        )}
        {manageIn.length > 0 && resources.length > 0 && (
          <details className="rounded-md border border-neutral-200 p-4">
            <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("addMaintenance")}</summary>
            <div className="mt-4">
              <ActionForm action={addMaintenance} labels={formLabels} submitLabel={o("save")} connected resetOnSuccess>
                <Select id="m_resource" name="resource_id" label={t("resource")} defaultValue={resources[0].id} required>
                  {resources.map((resource) => (
                    <option key={resource.id} value={resource.id}>{resource.name}</option>
                  ))}
                </Select>
                <Textarea id="m_description" name="description" rows={2} label={t("work")} maxLength={300} required />
                <div className="grid gap-4 md:grid-cols-3">
                  <Input id="due_on" name="due_on" type="date" label={t("due")} optionalLabel={o("optional")} />
                  <Input id="done_on" name="done_on" type="date" label={t("done")} optionalLabel={o("optional")} />
                  <Select id="condition_after" name="condition_after" label={t("conditionAfter")} optionalLabel={o("optional")} defaultValue="">
                    <option value="">—</option>
                    {CONDITIONS.map((value) => (
                      <option key={value} value={value}>{t(`conditions.${value}`)}</option>
                    ))}
                  </Select>
                </div>
              </ActionForm>
            </div>
          </details>
        )}
      </Panel>
    </>
  );
}
