import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import { formatLongDate, formatNumber } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import { oneOf } from "@/modules/operations/model";
import { raiseReferral, recordMeeting, scheduleMeeting, setStageDone } from "./actions";
import { REFERRAL_KINDS } from "./model";
import { loadMyGrowth } from "./queries";

/** The member's growth: their pathway, the people they mentor, the group they lead or belong to. Empty parts are not shown. */
export async function MyGrowth({ access, personId, locale, today }: { access: MembersAccess; personId: string; locale: Parameters<typeof formatNumber>[1]; today: string }) {
  const [t, formLabels, data] = await Promise.all([getTranslations("portal.growth"), getFormLabels(), loadMyGrowth(access, personId)]);
  if (!data) return null;

  return (
    <>
      {data.mine.map((journey) => (
        <Panel key={journey.enrollmentId} title={t("pathway", { name: journey.pathway })} description={t("progress", { done: journey.stages.filter((stage) => stage.done).length, total: journey.stages.length })}>
          <ol className="flex flex-col divide-y divide-neutral-200">
            {journey.stages.map((stage, index) => (
              <li key={stage.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="min-w-0 flex-1 text-body font-medium text-neutral-900">{index + 1}. {stage.title}</p>
                  <Badge tone={stage.done ? "success" : "neutral"} icon={stage.done ? "check" : undefined}>{t(stage.done ? "done" : "ahead")}</Badge>
                </div>
                {stage.objectives && <p className="text-body-sm text-neutral-600">{stage.objectives}</p>}
                {stage.activities && <p className="text-body-sm text-neutral-600">{stage.activities}</p>}
              </li>
            ))}
          </ol>
        </Panel>
      ))}

      {data.mentees.length > 0 && (
        <Panel title={t("mentees.title")} description={t("mentees.body")}>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {data.mentees.map((mentee) => (
              <li key={mentee.enrollmentId} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
                <p className="text-body font-semibold text-neutral-900">{mentee.name} · {mentee.pathway}</p>
                <ul className="flex flex-col gap-2">
                  {mentee.stages.map((stage) => (
                    <li key={stage.id} className="flex flex-wrap items-center justify-between gap-3">
                      <p className="min-w-0 flex-1 text-body-sm text-neutral-900">{stage.title}</p>
                      <ActionForm action={setStageDone.bind(null, mentee.enrollmentId, stage.id, !stage.done)} labels={formLabels} submitLabel={stage.done ? t("mentees.undo") : t("mentees.record")} variant={stage.done ? "ghost" : "secondary"} connected quiet />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {data.led.map((group) => (
        <Panel key={group.id} title={t("led.title", { name: group.name })} description={t("led.body")}>
          <p className="text-body font-semibold text-neutral-900">{t("led.people", { count: group.roster.length })}</p>
          <ul className="flex flex-col gap-1">
            {group.roster.map((person) => (
              <li key={person.id} className="text-body-sm text-neutral-900">
                {person.name}
                {person.phone && <span className="text-neutral-600"> · {person.phone}</span>}
              </li>
            ))}
          </ul>

          {group.meetings.map((meeting) => (
            <details key={meeting.id} className="rounded-md border border-neutral-200 p-4" open={meeting.held_on === today}>
              <summary className="cursor-pointer text-body font-semibold text-neutral-900">
                {[formatLongDate(meeting.held_on, locale, "UTC"), meeting.topic, t("led.present", { count: meeting.present.length })].filter(Boolean).join(" · ")}
              </summary>
              <div className="mt-4">
                <ActionForm action={recordMeeting.bind(null, meeting.id)} labels={formLabels} submitLabel={t("led.save")} connected>
                  <fieldset className="flex flex-col gap-2">
                    <legend className="pb-2 text-body-sm font-semibold text-neutral-900">{t("led.who")}</legend>
                    {group.roster.map((person) => (
                      <label key={person.id} className="flex min-h-11 items-center gap-3 text-body text-neutral-900">
                        <input type="checkbox" name="present" value={person.id} defaultChecked={meeting.present.includes(person.id)} className="size-5 accent-primary-700" />
                        {person.name}
                      </label>
                    ))}
                  </fieldset>
                  <Textarea id={`mn_${meeting.id}`} name="notes" rows={3} label={t("led.notes")} helper={t("led.notesHelper")} defaultValue={meeting.notes ?? ""} maxLength={2000} />
                </ActionForm>
              </div>
            </details>
          ))}
          <ActionForm action={scheduleMeeting.bind(null, group.id)} labels={formLabels} submitLabel={t("led.schedule")} variant="secondary" connected resetOnSuccess>
            <div className="grid gap-4 md:grid-cols-2">
              <Input id={`md_${group.id}`} name="held_on" type="date" label={t("led.date")} defaultValue={today} required />
              <Input id={`mt_${group.id}`} name="topic" label={t("led.topic")} maxLength={200} />
            </div>
          </ActionForm>

          {group.roster.length > 0 && (
            <details className="rounded-md border border-neutral-200 p-4">
              <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("refer.title")}</summary>
              <div className="mt-4">
                <ActionForm action={raiseReferral} labels={formLabels} submitLabel={t("refer.submit")} connected resetOnSuccess>
                  <input type="hidden" name="group_id" value={group.id} />
                  <div className="grid gap-4 md:grid-cols-2">
                    <Select id={`rp_${group.id}`} name="person_id" label={t("refer.person")} defaultValue="" required>
                      <option value="" disabled>—</option>
                      {group.roster.map((person) => (
                        <option key={person.id} value={person.id}>{person.name}</option>
                      ))}
                    </Select>
                    <Select id={`rk_${group.id}`} name="kind" label={t("refer.kind")} defaultValue="follow_up">
                      {REFERRAL_KINDS.map((kind) => (
                        <option key={kind} value={kind}>{t(`refer.kinds.${kind}`)}</option>
                      ))}
                    </Select>
                  </div>
                  <Textarea id={`rm_${group.id}`} name="message" rows={2} label={t("refer.message")} helper={t("refer.helper")} maxLength={600} />
                </ActionForm>
              </div>
            </details>
          )}
        </Panel>
      ))}

      {data.referrals.length > 0 && (
        <Panel title={t("refer.mine")}>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {data.referrals.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                <p className="text-body-sm text-neutral-900">
                  {t(`refer.kinds.${oneOf(REFERRAL_KINDS, row.kind, "follow_up")}`)} · {formatLongDate(row.created_at.slice(0, 10), locale, "UTC")}
                </p>
                <Badge tone={row.status === "open" ? "info" : "success"}>{t(`refer.status.${row.status === "open" ? "open" : row.status === "taken" ? "taken" : "closed"}`)}</Badge>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {data.joined.length > 0 && (
        <Panel title={t("joined.title")}>
          <ul className="flex flex-col gap-1">
            {data.joined.map((group) => (
              <li key={group.id} className="text-body text-neutral-900">
                {[group.name, group.meeting_day, group.place].filter(Boolean).join(" · ")}
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
