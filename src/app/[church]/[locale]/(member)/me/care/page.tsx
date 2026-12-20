import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { PACKAGE_MODULES } from "@/lib/tenant/packages";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { requestAppointment, setAppointmentStatus, submitPrayerRequest, withdrawPrayerRequest } from "@/modules/care/actions";
import { slotLabel, weekdayName } from "@/modules/care/format";
import { APPOINTMENT_MODES, APPOINTMENT_STATUSES, CONFIDENTIALITY, FOLLOW_UPS, PRAYER_CATEGORIES, PRAYER_STATUSES } from "@/modules/care/model";
import { MyGrowth } from "@/modules/care/my-growth";
import { loadMyCare } from "@/modules/care/queries";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { oneOf } from "@/modules/operations/model";
import { MEMBER_HOME } from "@/modules/portal/model";
import { loadPortal } from "@/modules/portal/queries";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("portal.care");
  return { title: t("title") };
}

/** The member's own prayer requests and counselling appointments. */
export default async function MyCarePage() {
  const [church, locale, t, c, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("portal.care"), getTranslations("care"), getFormLabels()]);
  const portal = await loadPortal(church.slug);
  if (portal.state === "preview" || portal.state === "signedOut") return null;
  const back = (
    <Link href={MEMBER_HOME} className={buttonClasses("secondary")}>
      {t("back")}
    </Link>
  );
  if (portal.state !== "ready" || !PACKAGE_MODULES[church.packageId].includes("pastoralCare")) {
    return (
      <>
        <PageHeader title={t("title")} actions={back} />
        <EmptyState title={t(portal.state === "ready" ? "notOffered" : "noRecord")} />
      </>
    );
  }
  const access = await getMembersAccess(church.slug);
  await connection();
  const mine = await loadMyCare(access, portal.person.id, portal.person.primary_branch_id);
  if (!mine) return <Notice tone="error">{c("failed")}</Notice>;

  return (
    <>
      <PageHeader title={t("title")} description={t("description", { church: church.name })} actions={back} />

      <Panel title={t("prayer.title")} description={t("prayer.body")}>
        <ActionForm action={submitPrayerRequest} labels={formLabels} submitLabel={t("prayer.submit")} connected resetOnSuccess>
          <input type="hidden" name="person_id" value={portal.person.id} />
          <Input id="title" name="title" label={t("prayer.subject")} maxLength={160} required />
          <Textarea id="description" name="description" rows={4} label={t("prayer.words")} optionalLabel={c("optional")} maxLength={4000} />
          <div className="grid gap-4 md:grid-cols-3">
            <Select id="category" name="category" label={c("category")} defaultValue="other">
              {PRAYER_CATEGORIES.map((value) => (
                <option key={value} value={value}>{c(`categories.${value}`)}</option>
              ))}
            </Select>
            <Select id="confidentiality" name="confidentiality" label={t("prayer.who")} defaultValue="pastoral">
              {CONFIDENTIALITY.map((value) => (
                <option key={value} value={value}>{t(`prayer.levels.${value}`)}</option>
              ))}
            </Select>
            <Select id="preferred_follow_up" name="preferred_follow_up" label={c("followUpLabel")} defaultValue="prayer_only">
              {FOLLOW_UPS.map((value) => (
                <option key={value} value={value}>{c(`followUps.${value}`)}</option>
              ))}
            </Select>
          </div>
        </ActionForm>
        {mine.prayers.length > 0 && (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {mine.prayers.map((row) => {
              const status = oneOf(PRAYER_STATUSES, row.status, "submitted");
              const open = status !== "resolved" && status !== "closed";
              return (
                <li key={row.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <p className="text-body font-medium text-neutral-900">{row.title}</p>
                    <p className="text-body-sm text-neutral-600">
                      {formatLongDate(row.created_at.slice(0, 10), locale, "UTC")} · {t(`prayer.levels.${oneOf(CONFIDENTIALITY, row.confidentiality, "pastoral")}`)}
                    </p>
                  </div>
                  <Badge tone={open ? "info" : "neutral"}>{t(`prayer.status.${open ? (status === "submitted" || status === "under_review" ? "received" : "followed") : "done"}`)}</Badge>
                  {open && <ActionForm action={withdrawPrayerRequest.bind(null, row.id)} labels={formLabels} submitLabel={t("prayer.withdraw")} variant="ghost" confirm={t("prayer.withdrawConfirm")} connected quiet />}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <MyGrowth access={access} personId={portal.person.id} locale={locale} today={todayIn(church.timeZone)} />

      <Panel title={t("appointments.title")} description={t("appointments.body")}>
        {mine.availability.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="text-body-sm font-semibold text-neutral-900">{t("appointments.hours")}</p>
            <ul className="flex flex-col gap-1">
              {mine.availability.map((row) => (
                <li key={row.id} className="text-body-sm text-neutral-600">
                  {row.counselor} · {weekdayName(row.weekday, locale)} · {row.starts.slice(0, 5)} – {row.ends.slice(0, 5)}
                </li>
              ))}
            </ul>
          </div>
        )}
        <ActionForm action={requestAppointment} labels={formLabels} submitLabel={t("appointments.submit")} connected resetOnSuccess>
          <input type="hidden" name="person_id" value={portal.person.id} />
          <div className="grid gap-4 md:grid-cols-2">
            <Select id="mode" name="mode" label={c("mode")} defaultValue="in_person">
              {APPOINTMENT_MODES.map((value) => (
                <option key={value} value={value}>{c(`modes.${value}`)}</option>
              ))}
            </Select>
            <Input id="preferred_times" name="preferred_times" label={t("appointments.when")} helper={t("appointments.whenHelper")} maxLength={300} />
          </div>
          <Input id="topic" name="topic" label={t("appointments.topic")} helper={t("appointments.topicHelper")} optionalLabel={c("optional")} maxLength={200} />
        </ActionForm>
        {mine.appointments.length > 0 && (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {mine.appointments.map((row) => {
              const status = oneOf(APPOINTMENT_STATUSES, row.status, "requested");
              return (
                <li key={row.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 flex-1 text-body font-medium text-neutral-900">
                      {row.starts_at ? slotLabel(row.starts_at, row.ends_at, locale, church.timeZone) : t("appointments.waiting")}
                    </p>
                    <Badge tone={status === "confirmed" ? "success" : status === "requested" ? "info" : "neutral"}>{c(`appointmentStatus.${status}`)}</Badge>
                  </div>
                  <p className="text-body-sm text-neutral-600">{[row.counselor, c(`modes.${oneOf(APPOINTMENT_MODES, row.mode, "in_person")}`), row.location, row.topic].filter(Boolean).join(" · ")}</p>
                  {status === "confirmed" && row.meeting_link && (
                    <p>
                      <a href={row.meeting_link} rel="noreferrer" className="text-body font-semibold text-link underline underline-offset-4">
                        {t("appointments.join")}
                      </a>
                    </p>
                  )}
                  {(status === "requested" || status === "confirmed") && (
                    <ActionForm action={setAppointmentStatus.bind(null, row.id, "cancelled")} labels={formLabels} submitLabel={t("appointments.cancel")} variant="ghost" confirm={t("appointments.cancelConfirm")} connected quiet>
                      <Input id={`cr_${row.id}`} name="cancel_reason" label={t("appointments.reason")} optionalLabel={c("optional")} maxLength={300} />
                    </ActionForm>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
