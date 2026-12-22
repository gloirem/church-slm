import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { InstallApp } from "@/components/pwa/install-app";
import { getInstallLabels } from "@/components/pwa/install-labels";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { localizePath } from "@/lib/routing";
import { isStudentHere } from "@/modules/academy/queries";
import { isModuleEnabled } from "@/lib/tenant/modules";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { applyForMembership, withdrawApplication } from "@/modules/members/lifecycle-actions";
import {
  displayName,
  HOUSEHOLD_ROLES,
  INVERSE_KIND,
  isMemberStatus,
  RELATIONSHIP_KINDS,
  type RelationshipKind,
} from "@/modules/members/model";
import { getMemberStatusLabels, MemberStatusChip } from "@/modules/members/ui";
import { answerAssignment, setTaskStatus } from "@/modules/operations/actions";
import { oneOf, SERVICE_ROLES } from "@/modules/operations/model";
import { STAFF_HOME, STUDENT_HOME } from "@/modules/portal/model";
import { loadPortal } from "@/modules/portal/queries";
import { unreadCount } from "@/modules/comms/queries";
import { memberEventCount } from "@/modules/events/queries";
import { loadMyMeetings } from "@/modules/governance/queries";
import { getMembersAccess } from "@/modules/members/access";

/** Rendered on request, under the reader's own session. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("portal");
  return { title: t("title") };
}

const FACT = "flex flex-col gap-0.5";
const TERM = "text-body-sm text-neutral-600";
const VALUE = "text-body font-medium text-neutral-900";
const MISSING = "text-body text-neutral-600";

/** "My space": what the church has on record about the signed-in person, and nothing about anybody else. */
export default async function MyPage() {
  const [church, locale, t, m, h, statusLabels, formLabels] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("portal"),
    getTranslations("members"),
    getTranslations("households"),
    getMemberStatusLabels(),
    getFormLabels(),
  ]);
  const o = await getTranslations("operations");
  const portal = await loadPortal(church.slug);
  if (portal.state === "preview" || portal.state === "signedOut") return null;

  const staffLink = (
    <Link href={STAFF_HOME} className={buttonClasses("secondary")}>
      {t("staffLink")}
    </Link>
  );
  if (portal.state === "failed") return <Notice tone="error">{t("failed")}</Notice>;
  const homeAccess = await getMembersAccess(church.slug);
  const [unread, eventCounts, myMeetings] = await Promise.all([unreadCount(homeAccess), isModuleEnabled(church, "events") ? memberEventCount(homeAccess) : Promise.resolve({ open: 0, mine: 0 }), loadMyMeetings(homeAccess)]);
  const meetingCount = myMeetings ? myMeetings.meetings.filter((m) => m.status === "planned").length + myMeetings.actions.filter((a) => a.status === "open").length : 0;
  const inboxPanel = (
    <Panel title={t("inbox.title")} description={unread ? t("inbox.unread", { count: unread }) : t("inbox.teaser")}>
      <div>
        <Link href="/me/inbox" className={buttonClasses(unread ? "primary" : "secondary")}>
          {t("inbox.open")}
        </Link>
      </div>
    </Panel>
  );
  const eventsPanel = isModuleEnabled(church, "events") ? (
    <Panel title={t("events.title")} description={eventCounts.mine ? t("events.mine", { count: eventCounts.mine }) : eventCounts.open ? t("events.open", { count: eventCounts.open }) : t("events.teaser")}>
      <div>
        <Link href="/me/events" className={buttonClasses(eventCounts.open ? "primary" : "secondary")}>
          {t("events.action")}
        </Link>
      </div>
    </Panel>
  ) : null;
  const academyPanel = isModuleEnabled(church, "academy") ? (
    <Panel title={t("academy.title")} description={t("academy.teaser")}>
      <div>
        <Link href="/me/academy" className={buttonClasses("secondary")}>
          {t("academy.open")}
        </Link>
      </div>
    </Panel>
  ) : null;
  if (portal.state === "noRecord") {
    if (!portal.staff && isModuleEnabled(church, "academy") && (await isStudentHere(homeAccess))) redirect(localizePath(locale, STUDENT_HOME));
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState
          title={t("noRecord.title")}
          description={portal.staff ? t("noRecord.staff") : t("noRecord.body", { church: church.name })}
          action={portal.staff ? staffLink : undefined}
        />
        {inboxPanel}
        {eventsPanel}
        {academyPanel}
      </>
    );
  }

  const { person, member, household, links, baptism, application, attendance, assignments, tasks } = portal;
  const date = (value: string | null) => (value ? formatLongDate(value, locale, "UTC") : null);
  const status = member && isMemberStatus(member.status) ? member.status : null;
  const roleLabel = (role: string | null) =>
    role && (HOUSEHOLD_ROLES as readonly string[]).includes(role) ? h(`roles.${role as (typeof HOUSEHOLD_ROLES)[number]}`) : null;
  const kindLabel = (kind: string, recordedOnMe: boolean) => {
    const known = (RELATIONSHIP_KINDS as readonly string[]).includes(kind) ? (kind as RelationshipKind) : "other";
    return h(`kinds.${recordedOnMe ? known : INVERSE_KIND[known]}`);
  };

  const facts: [string, string | null][] = [
    [m("profile.number"), member?.member_number ?? null],
    [m("profile.branch"), portal.branchName],
    [m("profile.joined"), date(member?.joined_on ?? null)],
    [m("baptism.date"), date(baptism?.baptized_on ?? null)],
    [m("profile.born"), date(person.date_of_birth)],
    [m("profile.gender"), person.gender === "female" || person.gender === "male" ? m(`fields.${person.gender}`) : null],
  ];
  const contact: [string, string | null][] = [
    [m("profile.phone"), person.phone],
    [m("profile.email"), person.email],
    [m("profile.address"), person.address],
    [
      m("profile.language"),
      person.preferred_locale === "fr" || person.preferred_locale === "en" ? m(`fields.${person.preferred_locale}`) : null,
    ],
  ];

  return (
    <>
      <PageHeader
        eyebrow={t("title")}
        title={displayName({ firstName: person.first_name, lastName: person.last_name, otherNames: person.other_names })}
        actions={portal.staff ? staffLink : undefined}
      />
      <InstallApp labels={await getInstallLabels()} />
      <div>
        {status ? (
          <MemberStatusChip status={status} label={statusLabels[status]} />
        ) : (
          <Badge tone="neutral" icon="info">
            {t("notMember")}
          </Badge>
        )}
      </div>

      {status !== "active" && (
        <Panel title={t("application.title")}>
          {application ? (
            <>
              <Notice tone="pending">{t("application.pending", { date: formatLongDate(application.applied_on, locale, "UTC") })}</Notice>
              <ActionForm action={withdrawApplication.bind(null, application.id)} labels={formLabels} submitLabel={t("application.withdraw")} variant="secondary" confirm={t("application.withdrawConfirm")} connected quiet />
            </>
          ) : (
            <>
              <p className="text-body text-neutral-900">{t("application.body", { church: church.name })}</p>
              <ActionForm action={applyForMembership} labels={formLabels} submitLabel={t("application.submit")} connected quiet />
            </>
          )}
        </Panel>
      )}

      <Panel title={t("record.title")} description={t("record.body")}>
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {facts.map(([term, value]) => (
            <div key={term} className={FACT}>
              <dt className={TERM}>{term}</dt>
              <dd className={value ? VALUE : MISSING}>{value ?? m("profile.notGiven")}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel title={t("contact.title")} description={t("contact.body")}>
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {contact.map(([term, value]) => (
            <div key={term} className={FACT}>
              <dt className={TERM}>{term}</dt>
              <dd className={value ? `${VALUE} break-words` : MISSING}>{value ?? m("profile.notGiven")}</dd>
            </div>
          ))}
        </dl>
        <div>
          <Link href="/me/edit" className={buttonClasses("primary")}>
            <Icon name="edit" className="size-4" />
            {t("contact.edit")}
          </Link>
        </div>
      </Panel>

      {assignments.length > 0 && (
        <Panel title={t("service.title")} description={t("service.body")}>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {assignments.map((row) => (
              <li key={row.assignment_id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-col gap-1">
                  <p className="text-body font-medium text-neutral-900">
                    {row.title} · {o(`roles.${oneOf(SERVICE_ROLES, row.role, "other")}`)}
                  </p>
                  <p className="text-body-sm text-neutral-600">
                    {[formatLongDate(row.held_on, locale, "UTC"), row.starts_at?.slice(0, 5), row.venue].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {row.status === "assigned" ? (
                  <div className="flex flex-wrap items-start gap-3">
                    <ActionForm action={answerAssignment.bind(null, row.assignment_id, "confirmed")} labels={formLabels} submitLabel={t("service.confirm")} connected quiet />
                    <ActionForm action={answerAssignment.bind(null, row.assignment_id, "substitute_requested")} labels={formLabels} submitLabel={t("service.substitute")} variant="secondary" connected quiet />
                    <ActionForm action={answerAssignment.bind(null, row.assignment_id, "declined")} labels={formLabels} submitLabel={t("service.decline")} variant="ghost" confirm={t("service.declineConfirm")} connected quiet />
                  </div>
                ) : (
                  <div>
                    <Badge tone={row.status === "confirmed" ? "success" : "neutral"}>{o(`answers.${row.status === "confirmed" ? "confirmed" : row.status === "declined" ? "declined" : "substitute_requested"}`)}</Badge>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {tasks.length > 0 && (
        <Panel title={t("tasks.title")}>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {tasks.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <p className="min-w-0 flex-1 text-body text-neutral-900">
                  <span className="font-medium">{task.title}</span>
                  {task.due_on && <span className="text-body-sm text-neutral-600"> · {formatLongDate(task.due_on, locale, "UTC")}</span>}
                </p>
                <ActionForm action={setTaskStatus.bind(null, task.id, "done")} labels={formLabels} submitLabel={t("tasks.done")} variant="secondary" connected quiet />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {isModuleEnabled(church, "pastoralCare") && (
        <Panel title={t("care.title")} description={t("care.teaser")}>
          <div>
            <Link href="/me/care" className={buttonClasses("primary")}>
              {t("care.open")}
            </Link>
          </div>
        </Panel>
      )}

      {inboxPanel}

      {eventsPanel}

      {academyPanel}

      {isModuleEnabled(church, "hr") && (
        <Panel title={t("hr.title")} description={t("hr.teaser")}>
          <div>
            <Link href="/me/hr" className={buttonClasses("secondary")}>
              {t("hr.open")}
            </Link>
          </div>
        </Panel>
      )}

      {myMeetings && myMeetings.meetings.length > 0 && (
        <Panel title={t("meetings.title")} description={meetingCount ? t("meetings.waiting", { count: meetingCount }) : t("meetings.teaser")}>
          <div>
            <Link href="/me/meetings" className={buttonClasses(meetingCount ? "primary" : "secondary")}>
              {t("meetings.open")}
            </Link>
          </div>
        </Panel>
      )}

      <Panel title={t("data.title")} description={t("data.teaser")}>
        <div>
          <Link href="/me/data" className={buttonClasses("secondary")}>
            {t("data.open")}
          </Link>
        </div>
      </Panel>

      <Panel title={t("reading.title")} description={t("reading.teaser")}>
        <div>
          <Link href="/me/reading" className={buttonClasses("primary")}>
            {t("reading.open")}
          </Link>
        </div>
      </Panel>
      <Panel title={t("formation.title")} description={t("formation.teaser")}>
        <div>
          <Link href="/me/formation" className={buttonClasses("secondary")}>
            {t("formation.open")}
          </Link>
        </div>
      </Panel>
      <Panel title={t("giving.title")} description={t("giving.teaser")}>
        <div>
          <Link href="/me/giving" className={buttonClasses("secondary")}>
            {t("giving.open")}
          </Link>
        </div>
      </Panel>

      <Panel title={t("attendance.title")} description={t("attendance.body")}>
        {attendance.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("attendance.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {attendance.slice(0, 10).map((row, index) => (
              <li key={`${row.held_on}-${index}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
                <p className="text-body font-medium text-neutral-900">{row.title}</p>
                <p className="text-body-sm text-neutral-600">{formatLongDate(row.held_on, locale, "UTC")}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={t("household.title")}>
        {household ? (
          <>
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <div className={FACT}>
                <dt className={TERM}>{h("family.household")}</dt>
                <dd className={VALUE}>{household.name}</dd>
              </div>
              <div className={FACT}>
                <dt className={TERM}>{m("profile.address")}</dt>
                <dd className={household.address ? VALUE : MISSING}>{household.address ?? m("profile.notGiven")}</dd>
              </div>
            </dl>
            <ul className="flex flex-col divide-y divide-neutral-200">
              {household.people.map((mate) => (
                <li key={mate.personId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                  <p className="text-body font-medium text-neutral-900">
                    {displayName(mate)}
                    {mate.isMe && <span className="font-normal text-neutral-600"> · {t("household.me")}</span>}
                  </p>
                  {roleLabel(mate.role) && <p className="text-body-sm text-neutral-600">{roleLabel(mate.role)}</p>}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-body-sm text-neutral-600">{t("household.none")}</p>
        )}
      </Panel>

      <Panel title={t("family.title")} description={t("family.body")}>
        {links.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{h("family.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {links.map((link) => (
              <li key={link.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
                <div className="flex min-w-0 flex-col gap-1 sm:flex-1">
                  <p className="text-body font-medium text-neutral-900">
                    {link.name ?? h("family.unknown")} · {kindLabel(link.kind, link.recordedOnMe)}
                  </p>
                  {link.phone && <p className="text-body-sm text-neutral-600">{link.phone}</p>}
                </div>
                {link.emergency && (
                  <Badge tone="warning" icon="phone">
                    {link.recordedOnMe ? h("family.emergency") : t("family.youAreEmergency")}
                  </Badge>
                )}
                {link.guardian && (
                  <Badge tone="info" icon="check">
                    {link.recordedOnMe ? h("family.guardian") : t("family.youAreGuardian")}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Notice tone="info">{t("correction", { church: church.name })}</Notice>
    </>
  );
}
