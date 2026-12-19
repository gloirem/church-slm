import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import { addServiceItem, applyTemplate, assignVolunteer, removeAssignment, removeServiceItem, reportIncident, saveAsTemplate, saveCareNotes, updateServiceDetails } from "./actions";
import { CheckInForm, ReleaseForm, type DeskLabels } from "./children-desk";
import { ASSIGNMENT_STATUSES, isMinor, ITEM_TYPES, oneOf, RELEASE_OUTCOMES, SERVICE_ROLES, SERVICE_TYPES } from "./model";
import { loadCareNotes, loadChildrenDesk, loadPeople, loadPlanning } from "./queries";

interface SessionLike {
  id: string;
  branch_id: string;
  status: string;
  service_type: string | null;
  starts_at: string | null;
  ends_at: string | null;
  venue: string | null;
  leader_person_id: string | null;
  expected_attendance: number | null;
}

const STATUS_TONE = { assigned: "info", confirmed: "success", declined: "neutral", substitute_requested: "warning" } as const;

/** Planning of one service: details, programme, team; and the children's desk. Shown on the session page. */
export async function ServicePlanning({ access, session, today }: { access: MembersAccess; session: SessionLike; today: string }) {
  const [t, formLabels] = await Promise.all([getTranslations("operations"), getFormLabels()]);
  const inBranch = (permission: Parameters<MembersAccess["branchesFor"]>[0]) => access.branchesFor(permission).some((branch) => branch.id === session.branch_id);
  const canPlan = inBranch("services.plan");
  const canDesk = inBranch("children.checkin");
  const canCare = inBranch("children.care");
  const [people, planning, desk] = await Promise.all([loadPeople(access), loadPlanning(access, session.id), canDesk ? loadChildrenDesk(access, session.id) : []]);
  const care = canCare ? await loadCareNotes(access, desk.map((row) => row.childId)) : new Map();
  const names = new Map(people.map((person) => [person.id, person.name]));
  const minors = people.filter((person) => isMinor(person.born, today));
  const time = (value: string | null) => value?.slice(0, 5) ?? "";
  const personOptions = people.map((person) => (
    <option key={person.id} value={person.id}>
      {person.name}
    </option>
  ));
  const deskLabels: DeskLabels = {
    child: t("children.child"),
    droppedBy: t("children.droppedBy"),
    optional: t("optional"),
    checkIn: t("children.checkIn"),
    working: t("working"),
    codeTitle: t("children.codeTitle"),
    codeBody: t("children.codeBody"),
    contact: t("children.contact"),
    noContact: t("children.noContact"),
    code: t("children.code"),
    release: t("children.release"),
    lostCode: t("children.lostCode"),
    overrideReason: t("children.overrideReason"),
    overrideHelper: t("children.overrideHelper"),
    overrideSubmit: t("children.overrideSubmit"),
    outcomes: Object.fromEntries(RELEASE_OUTCOMES.map((outcome) => [outcome, t(`children.outcomes.${outcome}`)])) as DeskLabels["outcomes"],
    errors: formLabels.errors,
  };

  return (
    <>
      <Panel title={t("details.title")}>
        <ActionForm action={updateServiceDetails.bind(null, session.id)} labels={formLabels} submitLabel={t("save")} connected allowed={canPlan}>
          <div className="grid gap-4 md:grid-cols-2">
            <Select id="service_type" name="service_type" label={t("details.type")} defaultValue={session.service_type ?? ""}>
              <option value="">—</option>
              {SERVICE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`types.${type}`)}
                </option>
              ))}
            </Select>
            <Input id="venue" name="venue" label={t("details.venue")} defaultValue={session.venue ?? ""} maxLength={160} />
            <Input id="starts_at" name="starts_at" type="time" label={t("details.start")} defaultValue={time(session.starts_at)} />
            <Input id="ends_at" name="ends_at" type="time" label={t("details.end")} defaultValue={time(session.ends_at)} />
            <Select id="leader_person_id" name="leader_person_id" label={t("details.leader")} defaultValue={session.leader_person_id ?? ""}>
              <option value="">—</option>
              {personOptions}
            </Select>
            <Input id="expected_attendance" name="expected_attendance" type="number" inputMode="numeric" min={0} label={t("details.expected")} defaultValue={session.expected_attendance ?? ""} />
          </div>
        </ActionForm>
      </Panel>

      <Panel title={t("programme.title")}>
        {planning.items.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("programme.none")}</p>
        ) : (
          <ol className="flex flex-col divide-y divide-neutral-200">
            {planning.items.map((item, index) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
                <p className="min-w-0 flex-1 text-body text-neutral-900">
                  <span className="text-neutral-600 tabular-nums">{index + 1}. </span>
                  <span className="font-medium">{item.title || t(`items.${oneOf(ITEM_TYPES, item.item_type, "other")}`)}</span>
                  <span className="text-body-sm text-neutral-600">
                    {[item.title ? t(`items.${oneOf(ITEM_TYPES, item.item_type, "other")}`) : null, item.duration_minutes !== null ? t("programme.minutes", { count: item.duration_minutes }) : null, item.person_id ? (names.get(item.person_id) ?? null) : null]
                      .filter(Boolean)
                      .map((part) => ` · ${part}`)
                      .join("")}
                  </span>
                </p>
                {canPlan && <ActionForm action={removeServiceItem.bind(null, item.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />}
              </li>
            ))}
          </ol>
        )}
        {canPlan && (
          <>
            <details className="rounded-md border border-neutral-200 p-4">
              <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("programme.add")}</summary>
              <div className="mt-4">
                <ActionForm action={addServiceItem.bind(null, session.id)} labels={formLabels} submitLabel={t("programme.addSubmit")} connected resetOnSuccess>
                  <div className="grid gap-4 md:grid-cols-2">
                    <Select id="item_type" name="item_type" label={t("programme.item")} defaultValue="praise_worship" required>
                      {ITEM_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {t(`items.${type}`)}
                        </option>
                      ))}
                    </Select>
                    <Input id="item_title" name="title" label={t("programme.itemTitle")} optionalLabel={t("optional")} maxLength={160} />
                    <Input id="duration_minutes" name="duration_minutes" type="number" inputMode="numeric" min={0} max={600} label={t("programme.duration")} optionalLabel={t("optional")} />
                    <Select id="item_person" name="person_id" label={t("programme.who")} optionalLabel={t("optional")} defaultValue="">
                      <option value="">—</option>
                      {personOptions}
                    </Select>
                  </div>
                </ActionForm>
              </div>
            </details>
            <div className="grid gap-4 md:grid-cols-2">
              {planning.templates.length > 0 && (
                <ActionForm action={applyTemplate.bind(null, session.id)} labels={formLabels} submitLabel={t("programme.apply")} variant="secondary" connected quiet>
                  <Select id="template_id" name="template_id" label={t("programme.template")} defaultValue={planning.templates[0].id}>
                    {planning.templates.map((template) => (
                      <option key={template.id} value={template.id}>
                        {template.name}
                      </option>
                    ))}
                  </Select>
                </ActionForm>
              )}
              {planning.items.length > 0 && (
                <ActionForm action={saveAsTemplate.bind(null, session.id)} labels={formLabels} submitLabel={t("programme.saveTemplate")} variant="secondary" connected quiet resetOnSuccess>
                  <Input id="template_name" name="name" label={t("programme.templateName")} maxLength={120} required />
                </ActionForm>
              )}
            </div>
          </>
        )}
      </Panel>

      <Panel title={t("team.title")} description={t("team.body")}>
        {planning.team.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("team.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {planning.team.map((row) => {
              const status = oneOf(ASSIGNMENT_STATUSES, row.status, "assigned");
              return (
                <li key={row.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
                  <p className="min-w-0 text-body text-neutral-900 sm:flex-1">
                    <span className="font-medium">{names.get(row.person_id) ?? "—"}</span> · {t(`roles.${oneOf(SERVICE_ROLES, row.role, "other")}`)}
                    {row.response_note && <span className="text-body-sm text-neutral-600"> · {row.response_note}</span>}
                  </p>
                  <Badge tone={STATUS_TONE[status]}>{t(`answers.${status}`)}</Badge>
                  {canPlan && <ActionForm action={removeAssignment.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />}
                </li>
              );
            })}
          </ul>
        )}
        {canPlan && (
          <ActionForm action={assignVolunteer.bind(null, session.id)} labels={formLabels} submitLabel={t("team.assign")} connected resetOnSuccess>
            <div className="grid gap-4 md:grid-cols-2">
              <Select id="role" name="role" label={t("team.role")} defaultValue="usher" required>
                {SERVICE_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {t(`roles.${role}`)}
                  </option>
                ))}
              </Select>
              <Select id="assign_person" name="person_id" label={t("team.person")} defaultValue="" required>
                <option value="" disabled>
                  —
                </option>
                {personOptions}
              </Select>
            </div>
            <p className="text-body-sm text-neutral-600">{t("team.rules")}</p>
          </ActionForm>
        )}
      </Panel>

      {canDesk && (
        <Panel title={t("children.title")} description={t("children.body")}>
          {session.status === "open" ? <CheckInForm sessionId={session.id} options={minors.map(({ id, name }) => ({ id, name }))} labels={deskLabels} /> : <Notice tone="pending">{t("children.closed")}</Notice>}
          {desk.length > 0 && (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {desk.map((row) => {
                const notes = care.get(row.childId);
                return (
                  <li key={row.checkinId} className="flex flex-col gap-3 py-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <p className="text-body font-semibold text-neutral-900">{row.name}</p>
                      <Badge tone={row.released ? "neutral" : "info"} icon={row.released ? "check" : "clock"}>
                        {row.released ? t(row.override ? "children.releasedOverride" : "children.released", { name: row.releasedTo ?? "—" }) : t("children.present")}
                      </Badge>
                    </div>
                    {row.droppedBy && <p className="text-body-sm text-neutral-600">{t("children.broughtBy", { name: row.droppedBy })}</p>}
                    {canCare && (notes?.allergies || notes?.care_notes) && (
                      <Notice tone="pending" title={t("children.careTitle")}>
                        {[notes.allergies, notes.care_notes].filter(Boolean).join(" · ")}
                      </Notice>
                    )}
                    {!row.released && <ReleaseForm checkinId={row.checkinId} contacts={row.contacts} labels={deskLabels} />}
                    {canCare && (
                      <details className="rounded-md border border-neutral-200 p-3">
                        <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">{t("children.careEdit")}</summary>
                        <div className="mt-3 flex flex-col gap-5">
                          <ActionForm action={saveCareNotes} labels={formLabels} submitLabel={t("save")} variant="secondary" connected quiet>
                            <input type="hidden" name="person_id" value={row.childId} />
                            <Input id={`al_${row.checkinId}`} name="allergies" label={t("children.allergies")} defaultValue={notes?.allergies ?? ""} maxLength={300} />
                            <Textarea id={`cn_${row.checkinId}`} name="care_notes" rows={2} label={t("children.careNotes")} defaultValue={notes?.care_notes ?? ""} maxLength={600} />
                          </ActionForm>
                          <ActionForm action={reportIncident} labels={formLabels} submitLabel={t("children.incidentSubmit")} variant="secondary" connected quiet resetOnSuccess>
                            <input type="hidden" name="child_person_id" value={row.childId} />
                            <Textarea id={`in_${row.checkinId}`} name="description" rows={2} label={t("children.incident")} maxLength={1000} required />
                            <Input id={`ac_${row.checkinId}`} name="action_taken" label={t("children.actionTaken")} optionalLabel={t("optional")} maxLength={600} />
                          </ActionForm>
                        </div>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      )}
    </>
  );
}
