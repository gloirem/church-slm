import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { displayName } from "@/modules/members/model";
import { advanceFollowup, assignFollowup, becomeMember, closeFollowup, logContact } from "@/modules/visitors/actions";
import { CONTACT_KINDS, LOG_ICONS, OUTCOMES } from "@/modules/visitors/model";
import { loadFollowup, loadStages } from "@/modules/visitors/queries";
import { DeleteRecord } from "@/modules/recycle/delete-record";

type Props = PageProps<"/[church]/[locale]/app/visitors/[id]">;

/** A journey is never prerendered: it is rendered in full on request, under the reader's own session. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("visitors");
  return { title: t("title") };
}

/** One newcomer: where they are in the journey, who follows them, what was done. */
export default async function VisitorPage({ params }: Props) {
  const [{ id }, church, locale, t, p, formLabels] = await Promise.all([
    params,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("visitors"),
    getTranslations("members.profile"),
    getFormLabels(),
  ]);
  if (!UUID_SCHEMA.safeParse(id).success) notFound();
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("list.preview")}</Notice>;

  const [record, stages] = await Promise.all([loadFollowup(access, id), loadStages(access, locale)]);
  if (!record) notFound();
  const { followup, person, log, leaders, member } = record;
  const open = followup.status === "open";
  const current = stages.find((stage) => stage.id === followup.stage_id);
  const stageLabel = (stageId: string | null) => stages.find((stage) => stage.id === stageId)?.name ?? "—";
  const leaderName = (profileId: string | null) => leaders.find((leader) => leader.profile_id === profileId)?.display_name ?? null;
  const date = (value: string) => formatLongDate(value, locale, "UTC");
  const today = new Date().toISOString().slice(0, 10);
  const optional = t("detail.optional");

  const canEdit = access.branchesFor("persons.edit").some((branch) => branch.id === followup.branch_id);
  const isLeader = followup.assigned_profile_id !== null && followup.assigned_profile_id === access.userId;
  const canRegisterMember = access.branchesFor("persons.create").some((branch) => branch.id === followup.branch_id);
  const TERM = "text-body-sm text-neutral-600";
  const VALUE = "text-body font-medium text-neutral-900";

  return (
    <>
      <PageHeader
        eyebrow={t("detail.journey")}
        title={displayName({ firstName: person.first_name, lastName: person.last_name, otherNames: person.other_names })}
        actions={
          <Link href="/app/visitors" className={buttonClasses("secondary")}>
            {t("detail.back")}
          </Link>
        }
      />
      {!open && (
        <Notice tone="info">
          {t("detail.closedNotice", { outcome: followup.outcome ? t(`outcome.${followup.outcome as "other"}`) : t("status.closed") })}
        </Notice>
      )}
      {member && (
        <Notice tone="success">
          {t("detail.memberNotice", { number: member.member_number })}{" "}
          <Link href={`/app/members/${member.id}`} className="font-semibold underline underline-offset-4">
            {t("detail.openMember")}
          </Link>
        </Notice>
      )}

      <Panel title={t("detail.journey")}>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {stages.map((stage) => {
            const state = !current ? "todo" : stage.order < current.order ? "done" : stage.order === current.order ? "current" : "todo";
            return (
              <li
                key={stage.id}
                aria-current={state === "current" ? "step" : undefined}
                className={`flex items-start gap-3 rounded-md border p-3 ${
                  state === "current" ? "border-brand bg-brand-soft" : "border-neutral-200 bg-neutral-0"
                }`}
              >
                <span
                  className={`flex size-7 shrink-0 items-center justify-center rounded-full text-body-sm font-semibold ${
                    state === "todo" ? "border border-neutral-500 text-neutral-700" : "bg-brand text-white"
                  }`}
                >
                  {state === "done" ? <Icon name="check" className="size-4" /> : stage.order}
                </span>
                <span className="flex flex-col">
                  <span className="text-body-sm font-semibold text-neutral-900">{stage.name}</span>
                  <span className="text-caption font-medium text-neutral-600">
                    {state === "current"
                      ? `${t("detail.current")} ${t("detail.since", { date: date(followup.stage_since) })}`
                      : state === "done"
                        ? t("detail.done")
                        : t("detail.todo")}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t("detail.contact")}>
          <dl className="grid gap-y-4 sm:grid-cols-2 sm:gap-x-6">
            {(
              [
                [t("detail.firstVisit"), date(followup.first_visit_on), null],
                [t("detail.source"), followup.source, null],
                [t("detail.leader"), leaderName(followup.assigned_profile_id) ?? (followup.assigned_profile_id ? "—" : t("detail.noLeader")), null],
                [p("phone"), person.phone, person.phone && `tel:${person.phone.replace(/[^+\d]/g, "")}`],
                [p("email"), person.email, person.email && `mailto:${person.email}`],
              ] as [string, string | null, string | null][]
            ).map(([term, value, href]) => (
              <div key={term} className="flex flex-col gap-0.5">
                <dt className={TERM}>{term}</dt>
                <dd className={value ? VALUE : "text-body text-neutral-600"}>
                  {value && href ? (
                    <a href={href} className="text-link underline underline-offset-4">
                      {value}
                    </a>
                  ) : (
                    (value ?? t("detail.notGiven"))
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </Panel>

        {open && (canEdit || isLeader) && (
          <Panel title={t("detail.logContact")}>
            <ActionForm action={logContact.bind(null, followup.id)} labels={formLabels} submitLabel={t("detail.saveContact")} connected resetOnSuccess>
              <Select id="kind" name="kind" label={t("detail.kind")} defaultValue="call" required>
                {CONTACT_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`kinds.${kind}`)}
                  </option>
                ))}
              </Select>
              <Textarea id="contact_note" name="note" rows={3} label={t("detail.note")} helper={t("detail.noteHelper")} optionalLabel={optional} maxLength={1000} />
              <Input id="contacted_on" name="contacted_on" type="date" max={today} label={t("detail.contactedOn")} helper={t("detail.contactedHelper")} optionalLabel={optional} />
            </ActionForm>
          </Panel>
        )}
      </div>

      {open && (canEdit || isLeader) && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title={t("detail.move")} description={t("detail.moveBody")}>
            <ActionForm action={advanceFollowup.bind(null, followup.id)} labels={formLabels} submitLabel={t("detail.saveStage")} connected resetOnSuccess>
              <Select id="stage_id" name="stage_id" label={t("detail.stage")} required defaultValue={stages.find((stage) => current && stage.order > current.order)?.id ?? ""}>
                {stages
                  .filter((stage) => stage.id !== followup.stage_id)
                  .map((stage) => (
                    <option key={stage.id} value={stage.id}>
                      {stage.order}. {stage.name}
                    </option>
                  ))}
              </Select>
              <Input id="stage_note" name="note" label={t("detail.note")} optionalLabel={optional} maxLength={1000} />
            </ActionForm>
          </Panel>

          {canEdit && (
            <Panel title={t("detail.assign")}>
              <ActionForm action={assignFollowup.bind(null, followup.id)} labels={formLabels} submitLabel={t("detail.saveAssign")} variant="secondary" connected>
                <Select id="profile_id" name="profile_id" label={t("detail.leader")} defaultValue={followup.assigned_profile_id ?? ""}>
                  <option value="">{t("detail.noLeader")}</option>
                  {leaders.map((leader) => (
                    <option key={leader.profile_id} value={leader.profile_id}>
                      {leader.display_name}
                    </option>
                  ))}
                </Select>
              </ActionForm>
            </Panel>
          )}
        </div>
      )}

      {open && (
        <div className="grid gap-6 lg:grid-cols-2">
          {!member && canRegisterMember && canEdit && (
            <Panel title={t("detail.becomeMember")} description={t("detail.becomeMemberBody")}>
              <ActionForm action={becomeMember.bind(null, person.id, followup.branch_id)} labels={formLabels} submitLabel={t("detail.saveMember")} connected>
                <Input id="joined_on" name="joined_on" type="date" max={today} label={t("detail.joinedOn")} optionalLabel={optional} />
              </ActionForm>
            </Panel>
          )}
          {canEdit && (
            <Panel title={t("detail.close")} description={t("detail.closeBody")}>
              <ActionForm action={closeFollowup.bind(null, followup.id)} labels={formLabels} submitLabel={t("detail.saveClose")} variant="secondary" confirm={t("detail.closeConfirm")} connected>
                <Select id="outcome" name="outcome" label={t("detail.outcome")} defaultValue="unreachable" required>
                  {OUTCOMES.filter((outcome) => outcome !== "integrated").map((outcome) => (
                    <option key={outcome} value={outcome}>
                      {t(`outcome.${outcome}`)}
                    </option>
                  ))}
                </Select>
                <Input id="close_note" name="note" label={t("detail.note")} optionalLabel={optional} maxLength={1000} />
              </ActionForm>
            </Panel>
          )}
        </div>
      )}

      <Panel title={t("detail.log")} description={t("detail.logBody")}>
        <ol className="flex flex-col divide-y divide-neutral-200">
          {log.map((entry) => (
            <li key={entry.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <Icon name={LOG_ICONS[entry.kind] ?? "file"} className="mt-1 size-4 shrink-0 text-neutral-600" />
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-body font-medium text-neutral-900">
                  {entry.kind === "stage"
                    ? t("log.stage", { from: stageLabel(entry.from_stage_id), to: stageLabel(entry.to_stage_id) })
                    : t(`log.${entry.kind as "note"}`)}
                </p>
                {entry.note && <p className="text-body-sm text-neutral-700 [overflow-wrap:anywhere]">{entry.note}</p>}
                <p className="text-caption font-medium text-neutral-600">
                  <time dateTime={entry.contacted_on}>{t("log.on", { date: date(entry.contacted_on) })}</time>
                  {leaderName(entry.actor_profile_id) && ` · ${leaderName(entry.actor_profile_id)}`}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </Panel>
      <DeleteRecord kind="person" id={person.id} allowed={access.can("persons.archive")} redirectTo="/app/visitors" />
    </>
  );
}
