import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { addDays } from "@/modules/activities/model";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { oneOf } from "@/modules/operations/model";
import { DeleteRecord } from "@/modules/recycle/delete-record";
import { StudySection } from "@/modules/study/section";
import { addGuestSpeaker, addPreachingSlot, createSermonDraft, recordInvitation, setInvitationStatus, setPreachingStatus } from "./actions";
import { INVITATION_STATUSES, nextInvitationSteps, nextSlotSteps, OPEN_INVITATION, PREACHING_PARTS, type PreachingPart, SLOT_STATUSES, statusesFor, sundaysFrom } from "./model";
import { DayField, DirectionField, PreacherField } from "./preaching-fields";
import type { loadPlanning, loadSermonDrafts } from "./queries";

type Planning = NonNullable<Awaited<ReturnType<typeof loadPlanning>>>;
interface Props {
  part?: string; planning: Planning | null; drafts: Awaited<ReturnType<typeof loadSermonDrafts>>; canDraft: boolean; orgManager: boolean;
  manageBranches: { id: string; name: string }[]; branchName: Map<string, string>; people: { id: string; name: string }[]; staff: { id: string; name: string }[];
  today: string; locale: "fr" | "en"; formLabels: ActionFormLabels;
}

const More = ({ label, children }: { label: string; children: ReactNode }) => (
  <details>
    <summary className="flex min-h-11 w-max cursor-pointer items-center text-body-sm font-semibold text-link">+ {label}</summary>
    <div className="mt-2 flex flex-col gap-4">{children}</div>
  </details>
);

/** The preaching, one part at a time: prepare, who preaches, invitations, the Bible. Only what is needed is asked first. */
export async function PreachingPanel({ part, planning, drafts, canDraft, orgManager, manageBranches, branchName, people, staff, today, locale, formLabels }: Props) {
  const t = await getTranslations("planning");
  const open: Record<PreachingPart, boolean> = { prepare: canDraft, who: Boolean(planning), invitations: Boolean(planning) && (orgManager || planning!.invitations.length > 0), bible: canDraft };
  const parts = PREACHING_PARTS.filter((key) => open[key]);
  const current = parts.find((key) => key === part) ?? parts[0];
  const counts: Partial<Record<PreachingPart, number>> = { prepare: drafts.length, who: planning?.slots.length, invitations: planning?.invitations.filter((row) => OPEN_INVITATION(row.status)).length };
  const long = (day: string) => formatLongDate(day, locale, "UTC");
  const short = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const sundays = sundaysFrom(today, 4, addDays).map((day) => ({ day, text: short.format(new Date(`${day}T00:00:00Z`)) }));

  return (
    <>
      <nav aria-label={t("tabs.preaching")} className="flex flex-wrap gap-2">
        {parts.map((key) => (
          <Link key={key} href={`/app/planning?v=preaching&p=${key}`} aria-current={key === current ? "page" : undefined} className={cn("flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-neutral-300 bg-neutral-0 px-4 text-body-sm font-bold text-neutral-800")}>
            {t(`parts.${key}`)}{counts[key] ? <span className="opacity-70">{counts[key]}</span> : null}
          </Link>
        ))}
      </nav>

      {current === "prepare" && (
        <Panel title={t("drafts.title")} description={t("drafts.body")}>
          <ActionForm action={createSermonDraft} labels={formLabels} submitLabel={t("drafts.create")} connected redirectTo="/app/planning/{id}">
            <Input id="draft_title" name="title" label={t("drafts.start")} placeholder={t("drafts.startExample")} maxLength={200} autoComplete="off" required />
          </ActionForm>
          {drafts.length > 0 && (
            <ul className="flex flex-col gap-2">
              {drafts.map((draft) => (
                <li key={draft.id}>
                  <Link href={`/app/planning/${draft.id}`} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-neutral-200 px-4 py-2.5 hover:bg-neutral-50">
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-semibold text-neutral-900">{draft.title}</span>
                      <span className="block text-body-sm text-neutral-600">{[draft.passage, draft.preach_on ? t("drafts.preachOn", { date: long(draft.preach_on) }) : null, t("drafts.savedOn", { date: long(draft.updated_at.slice(0, 10)) })].filter(Boolean).join(" · ")}</span>
                    </span>
                    <Badge tone={draft.status === "final" ? "success" : "info"}>{t(draft.status === "final" ? "drafts.final" : "drafts.draft")}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {current === "who" && planning && (
        <Panel title={t("schedule.title")} description={t("schedule.body")}>
          {manageBranches.length > 0 && (
            <ActionForm action={addPreachingSlot} labels={formLabels} submitLabel={t("schedule.addSubmit")} connected resetOnSuccess>
              <DayField id="service_date" name="service_date" label={t("schedule.when")} other={t("schedule.otherDay")} days={sundays} />
              <PreacherField
                people={[...planning.guests.map((guest) => ({ id: guest.id, name: guest.name, guest: true })), ...people.map((person) => ({ id: person.id, name: person.name, guest: false }))]}
                usual={[...new Set(planning.slots.map((slot) => slot.preacher_person_id ?? slot.guest_speaker_id).filter((id): id is string => Boolean(id)))].slice(0, 6)}
                labels={{ label: t("schedule.who"), optional: t("optional"), placeholder: t("schedule.whoExample"), fresh: t("schedule.fresh"), guest: t("schedule.guest"), pick: t("schedule.pick") }}
              />
              {manageBranches.length === 1 && <input type="hidden" name="branch_id" value={manageBranches[0].id} />}
              {manageBranches.length > 1 && <Select id="slot_branch" name="branch_id" label={t("branch")} defaultValue={manageBranches[0].id}>{manageBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</Select>}
              <More label={t("schedule.more")}>
                <div className="grid gap-4 md:grid-cols-2">
                  <Input id="slot_title" name="title" label={t("schedule.sermonTitle")} maxLength={200} />
                  <Input id="passage" name="passage" label={t("passage")} maxLength={200} />
                  <Input id="series" name="series" label={t("series")} maxLength={200} />
                  <Input id="service_label" name="service_label" label={t("schedule.service")} defaultValue={t("schedule.serviceDefault")} maxLength={120} required />
                </div>
              </More>
            </ActionForm>
          )}
          {planning.slots.length > 0 && (
            <ul className="flex flex-col divide-y divide-neutral-200 border-t border-neutral-200">
              {planning.slots.map((slot) => {
                const status = oneOf(SLOT_STATUSES, slot.status, "planned");
                const mine = manageBranches.some((branch) => branch.id === slot.branch_id);
                return (
                  <li key={slot.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                    <div className="min-w-0 flex-1 basis-60">
                      <p className="text-body font-medium text-neutral-900">{long(slot.service_date)} · {slot.preacher ?? t("schedule.open")}{slot.guest && ` (${t("schedule.guest")})`}</p>
                      <p className="text-body-sm text-neutral-600">{[slot.service_label, branchName.get(slot.branch_id), slot.title, slot.passage, slot.series].filter(Boolean).join(" · ")}</p>
                    </div>
                    <Badge tone={status === "confirmed" || status === "done" ? "success" : status === "cancelled" ? "neutral" : "info"}>{t(`slotStatus.${status}`)}</Badge>
                    {mine && nextSlotSteps(status, slot.service_date <= today).map((next) => (
                      <ActionForm key={next} action={setPreachingStatus.bind(null, slot.id)} labels={formLabels} submitLabel={t(`slotSteps.${next}`)} variant={next === "cancelled" ? "ghost" : "secondary"} connected quiet>
                        <input type="hidden" name="status" value={next} />
                      </ActionForm>
                    ))}
                    <DeleteRecord kind="preaching" id={slot.id} allowed={mine} />
                  </li>
                );
              })}
            </ul>
          )}
          {manageBranches.length > 0 && (
            <More label={t("guests.add", { count: planning.guests.length })}>
              {planning.guests.length > 0 && (
                <ul className="flex flex-col divide-y divide-neutral-200">
                  {planning.guests.map((guest) => <li key={guest.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-body-sm text-neutral-900">{[guest.name, guest.church].filter(Boolean).join(", ")}<DeleteRecord kind="guest" id={guest.id} allowed={true} /></li>)}
                </ul>
              )}
              <ActionForm action={addGuestSpeaker} labels={formLabels} submitLabel={t("guests.addSubmit")} connected resetOnSuccess>
                <div className="grid gap-4 md:grid-cols-2">
                  <Input id="guest_name" name="name" label={t("guests.name")} maxLength={160} required />
                  <Input id="guest_church" name="church" label={t("guests.church")} optionalLabel={t("optional")} maxLength={200} />
                  <Input id="guest_phone" name="phone" type="tel" label={t("guests.phone")} optionalLabel={t("optional")} maxLength={40} />
                  <Input id="guest_email" name="email" type="email" label={t("guests.email")} optionalLabel={t("optional")} maxLength={200} />
                </div>
              </ActionForm>
            </More>
          )}
        </Panel>
      )}

      {current === "invitations" && planning && (
        <Panel title={t("invitations.title")} description={t("invitations.body")}>
          {orgManager && (
            <ActionForm action={recordInvitation} labels={formLabels} submitLabel={t("invitations.addSubmit")} connected resetOnSuccess>
              <DirectionField
                label={t("invitations.direction")}
                options={[{ value: "incoming", text: t("invitations.incomingLong") }, { value: "outgoing", text: t("invitations.outgoingLong") }]}
                only={{
                  incoming: (
                    <div className="grid gap-4 md:grid-cols-2">
                      <Input id="counterpart" name="counterpart" label={t("invitations.byWhom")} maxLength={200} required />
                      <Select id="pastor_profile_id" name="pastor_profile_id" label={t("invitations.pastor")} optionalLabel={t("optional")} defaultValue=""><option value="">—</option>{staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</Select>
                    </div>
                  ),
                  outgoing: <Input id="counterpart" name="counterpart" label={t("invitations.whom")} maxLength={200} required />,
                }}
              />
              <Input id="event_date" name="event_date" type="date" label={t("schedule.when")} required />
              <More label={t("invitations.more")}>
                <div className="grid gap-4 md:grid-cols-2">
                  <Input id="end_date" name="end_date" type="date" label={t("invitations.until")} />
                  <Input id="inv_place" name="place" label={t("place")} maxLength={200} />
                </div>
                <Input id="inv_theme" name="theme" label={t("invitations.theme")} maxLength={300} />
                <Textarea id="inv_note" name="note" rows={2} label={t("invitations.note")} maxLength={1000} />
              </More>
            </ActionForm>
          )}
          {planning.invitations.length > 0 && (
            <ul className="flex flex-col divide-y divide-neutral-200 border-t border-neutral-200">
              {planning.invitations.map((row) => {
                const steps = nextInvitationSteps(row.direction, row.status);
                return (
                  <li key={row.id} className="flex flex-col gap-2 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="mr-auto text-body font-semibold text-neutral-900">{row.counterpart}</p>
                      <Badge tone={row.direction === "incoming" ? "info" : "neutral"}>{t(`invitations.${row.direction === "incoming" ? "incoming" : "outgoing"}`)}</Badge>
                      <Badge tone={OPEN_INVITATION(row.status) ? "warning" : "neutral"}>{t(`invitationStatus.${oneOf(INVITATION_STATUSES, row.status, "received")}`)}</Badge>
                    </div>
                    <p className="text-body-sm text-neutral-600">{[long(row.event_date) + (row.end_date && row.end_date !== row.event_date ? ` → ${long(row.end_date)}` : ""), row.place, row.theme, row.pastor_profile_id ? t("invitations.for", { name: staff.find((person) => person.id === row.pastor_profile_id)?.name ?? "—" }) : null].filter(Boolean).join(" · ")}</p>
                    {row.note && <p className="whitespace-pre-line text-body-sm text-neutral-900">{row.note}</p>}
                    {row.clashes.length > 0 && <Notice tone="pending" title={t("invitations.clashTitle")}>{row.clashes.map((clash) => `${long(clash.service_date)} (${clash.service_label})`).join(" · ")}</Notice>}
                    {orgManager && (
                      <div className="flex flex-wrap items-start gap-2">
                        {steps.map((next) => (
                          <ActionForm key={next} action={setInvitationStatus.bind(null, row.id)} labels={formLabels} submitLabel={t(`invitationSteps.${next}`)} variant={next === "declined" ? "ghost" : "secondary"} connected quiet>
                            <input type="hidden" name="direction" value={row.direction} />
                            <input type="hidden" name="status" value={next} />
                          </ActionForm>
                        ))}
                        <More label={t("invitations.otherState")}>
                          <ActionForm action={setInvitationStatus.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected quiet>
                            <input type="hidden" name="direction" value={row.direction} />
                            <Select id={`is_${row.id}`} name="status" label={t("status")} defaultValue={row.status}>{statusesFor(row.direction).map((value) => <option key={value} value={value}>{t(`invitationStatus.${oneOf(INVITATION_STATUSES, value, "received")}`)}</option>)}</Select>
                          </ActionForm>
                        </More>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      )}

      {current === "bible" && <StudySection opened />}
    </>
  );
}
