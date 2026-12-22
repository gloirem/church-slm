import { getTranslations } from "next-intl/server";
import { Input, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import { formatLongDate, formatTime } from "@/lib/format";
import type { Locale } from "@/i18n/config";
import type { Church } from "@/lib/tenant/types";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/members/celebrations";
import { receivingDays, receivingTimes } from "./queue";
import { actOnMyBooking, bookMyInterview } from "./queue-actions";
import { SlotFields } from "./slot-fields";

/** The member's appointments with a pastor: book, say "I have arrived" on the day, cancel. */
export async function MyAppointments({ access, church, locale, formLabels }: { access: MembersAccess; church: Church; locale: Locale; formLabels: ActionFormLabels }) {
  if (!access.supabase || !access.organizationId) return null;
  const [t, { data: mine }, { data: taken }] = await Promise.all([
    getTranslations("portal.care.appointments"),
    access.supabase.rpc("my_interview_bookings", { p_organization_id: access.organizationId }),
    access.supabase.rpc("interview_times_taken", { p_organization_slug: church.slug }),
  ]);
  const today = todayIn(church.timeZone);
  const rows = mine ?? [];
  const receiving = church.receiving;
  const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: church.timeZone }).format(new Date());
  const times = receiving ? receivingTimes(receiving) : [];
  const days = receiving ? receivingDays(today, receiving.weekday, 7).filter((day) => day !== today || times.some((time) => time > clock)).slice(0, 6) : [];

  return (
    <Panel title={t("title")} description={t("body")}>
      {rows.length > 0 && (
        <ul className="flex flex-col divide-y divide-neutral-200">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0">
              <div className="min-w-0 flex-1">
                <p className="text-body font-semibold text-neutral-900">
                  {formatLongDate(row.booked_on, locale, "UTC")}
                  {row.booked_time ? ` · ${row.booked_time.slice(0, 5)}` : ""}
                </p>
                {row.counselor_name && <p className="text-body-sm text-neutral-600">{t("withPastor", { name: row.counselor_name })}</p>}
              </div>
              {row.status === "booked" && (
                <>
                  {row.is_today ? <ActionForm action={actOnMyBooking.bind(null, row.id, "arrive")} labels={formLabels} submitLabel={t("arrive")} connected quiet /> : <Badge tone="info">{t("booked")}</Badge>}
                  <ActionForm action={actOnMyBooking.bind(null, row.id, "cancel")} labels={formLabels} submitLabel={t("cancel")} variant="ghost" confirm={t("cancelConfirm")} connected quiet />
                </>
              )}
              {row.status === "arrived" && <Badge tone="success" icon="check">{t("arrived")}{row.arrived_at ? ` · ${formatTime(row.arrived_at, locale, church.timeZone)}` : ""}</Badge>}
              {row.status === "in_progress" && <Badge tone="brand">{t("inside")}</Badge>}
            </li>
          ))}
        </ul>
      )}
      {rows.filter((row) => row.status === "booked").length < 2 && (
        <ActionForm action={bookMyInterview} labels={formLabels} submitLabel={t("submit")} connected resetOnSuccess>
          {receiving ? (
            <SlotFields
              pastors={receiving.pastors}
              days={days.map((day) => ({ value: day, label: formatLongDate(day, locale, "UTC") }))}
              times={times}
              taken={(taken ?? []) as unknown as { on: string; time: string; with: string | null }[]}
              now={{ day: today, time: clock }}
              labels={{ who: t("who"), day: t("day"), time: t("time"), taken: t("taken"), full: t("full") }}
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <Input id="on" name="on" type="date" label={t("day")} min={today} required />
              <Input id="time" name="time" type="time" label={t("time")} />
            </div>
          )}
          <Textarea id="topic" name="topic" rows={2} label={t("topic")} helper={t("topicHelper")} maxLength={1200} />
        </ActionForm>
      )}
    </Panel>
  );
}
