import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatNumber, formatShortDate, formatTime } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import {
  addAgendaItem, addDocumentVersion, addMeetingAction, addResolution, approveDocumentVersion, approveMinutes, archiveDocument, closeMeeting, createDocument,
  dropDocumentDraft, inviteToMeeting, markAttendance, removeAgendaItem, removeResolution, saveAgendaNotes, saveMeeting, saveMinutes, setDocumentReaders,
  uninviteFromMeeting, updateDocument, updateMeetingAction,
} from "./actions";
import { OpenFileButton } from "./client";
import { ACCESS_LEVELS, ATTENDANCE, DOC_KINDS, DOC_TONE, dueSoon, INVITEE_ROLES, MEETING_BODIES, MEETING_TONE, OUTCOMES } from "./model";
import type { GovDocument, loadDocuments, loadMeetings } from "./queries";
import type { GovContext } from "./views";
import { DeleteRecord } from "@/modules/recycle/delete-record";

type Docs = NonNullable<Awaited<ReturnType<typeof loadDocuments>>>;
type Meetings = NonNullable<Awaited<ReturnType<typeof loadMeetings>>>;

const href = (tab: string, extra: Record<string, string> = {}) => `/app/governance?${new URLSearchParams({ tab, ...extra }).toString()}`;

function localParts(value: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

// Documents -------------------------------------------------------------------------------------------

function DocFields({ t, doc }: { t: Awaited<ReturnType<typeof getTranslations<"governance">>>; doc?: GovDocument }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Input id={`doc_title_${doc?.id ?? "new"}`} name="title" label={t("docs.title")} defaultValue={doc?.title} required maxLength={200} />
      <Select id={`doc_access_${doc?.id ?? "new"}`} name="access_level" label={t("docs.access")} helper={t("docs.accessHelper")} defaultValue={doc?.access_level ?? "leaders"}>
        {ACCESS_LEVELS.map((level) => <option key={level} value={level}>{t(`docs.levels.${level}`)}</option>)}
      </Select>
      <Input id={`doc_effective_${doc?.id ?? "new"}`} name="effective_on" type="date" label={t("docs.effective")} defaultValue={doc?.effective_on ?? ""} />
      <Input id={`doc_review_${doc?.id ?? "new"}`} name="review_on" type="date" label={t("docs.review")} helper={t("docs.reviewHelper")} defaultValue={doc?.review_on ?? ""} />
      <Input id={`doc_expires_${doc?.id ?? "new"}`} name="expires_on" type="date" label={t("docs.expires")} defaultValue={doc?.expires_on ?? ""} />
      <Input id={`doc_owner_${doc?.id ?? "new"}`} name="owner_name" label={t("docs.owner")} defaultValue={doc?.owner_name ?? ""} maxLength={120} />
      <div className="md:col-span-2">
        <Textarea id={`doc_description_${doc?.id ?? "new"}`} name="description" label={t("docs.description")} defaultValue={doc?.description ?? ""} maxLength={2000} rows={2} />
      </div>
    </div>
  );
}

export async function DocumentsView({ context, data }: { context: GovContext; data: Docs }) {
  const t = await getTranslations("governance");
  const { locale, today, formLabels, access } = context;
  const canManage = access.can("governance.manage");
  const day = (value: string) => formatShortDate(value, locale, "UTC");

  if (data.selected) return DocumentDetail({ context, data, doc: data.selected, t });

  const active = data.documents.filter((doc) => doc.status !== "archived");
  const reviews = active.filter((doc) => dueSoon(doc.review_on, today, 30));
  const expiring = active.filter((doc) => dueSoon(doc.expires_on, today, 30));
  const waiting = active.filter((doc) => data.withDraft.has(doc.id));
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("docs.kpiApproved")} value={formatNumber(active.filter((doc) => doc.status === "approved").length, locale)} />
        <Kpi label={t("docs.kpiWaiting")} value={formatNumber(waiting.length, locale)} tone={waiting.length ? "warn" : "neutral"} />
        <Kpi label={t("docs.kpiReview")} value={formatNumber(reviews.length, locale)} tone={reviews.length ? "warn" : "neutral"} />
        <Kpi label={t("docs.kpiExpiring")} value={formatNumber(expiring.length, locale)} tone={expiring.length ? "bad" : "neutral"} />
      </dl>
      {canManage && (
        <Panel title={t("docs.newTitle")} description={t("docs.newBody")}>
          <ActionForm action={createDocument} labels={formLabels} submitLabel={t("docs.create")} redirectTo={href("documents", { doc: "{id}" })} connected>
            <div className="grid gap-4 md:grid-cols-2">
              <Select id="doc_kind_new" name="kind" label={t("docs.kind")} defaultValue="policy">
                {DOC_KINDS.map((kind) => <option key={kind} value={kind}>{t(`docKinds.${kind}`)}</option>)}
              </Select>
              <Select id="doc_branch_new" name="branch_id" label={t("docs.church")} defaultValue="">
                <option value="">{t("docs.churchWide")}</option>
                {access.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </Select>
            </div>
            <DocFields t={t} />
          </ActionForm>
        </Panel>
      )}
      <Panel title={t("docs.registerTitle")} description={canManage ? t("docs.registerManager") : t("docs.registerReader")}>
        {data.documents.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("docs.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {data.documents.map((doc) => {
              const review = dueSoon(doc.review_on, today, 30);
              const expiry = dueSoon(doc.expires_on, today, 30);
              return (
                <li key={doc.id}>
                  <Link href={href("documents", { doc: doc.id })} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-3 hover:bg-neutral-50">
                    <span className="min-w-0">
                      <span className="font-semibold text-neutral-900">{doc.title}</span>
                      <span className="block text-body-sm text-neutral-600">
                        {doc.reference} · {t(`docKinds.${doc.kind as "policy"}`)} · {t(`docs.levels.${doc.access_level as "members"}`)}
                        {doc.current_version ? ` · ${t("docs.version", { version: doc.current_version })}` : ""}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      {review && doc.status !== "archived" && <Badge tone={review === "past" ? "danger" : "warning"}>{t("docs.reviewDue", { date: day(doc.review_on!) })}</Badge>}
                      {expiry && doc.status !== "archived" && <Badge tone={expiry === "past" ? "danger" : "warning"}>{expiry === "past" ? t("docs.expired", { date: day(doc.expires_on!) }) : t("docs.expiresOn", { date: day(doc.expires_on!) })}</Badge>}
                      {data.withDraft.has(doc.id) && <Badge tone="warning">{t("docs.draftWaiting")}</Badge>}
                      <Badge tone={DOC_TONE[doc.status] ?? "neutral"}>{t(`docs.statuses.${doc.status as "draft"}`)}</Badge>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}

async function DocumentDetail({ context, data, doc, t }: { context: GovContext; data: Docs; doc: GovDocument; t: Awaited<ReturnType<typeof getTranslations<"governance">>> }) {
  const { locale, timeZone, formLabels, access } = context;
  const canManage = access.can("governance.manage");
  const canApprove = access.can("governance.approve");
  const day = (value: string) => formatShortDate(value, locale, "UTC");
  const stamp = (value: string) => `${formatShortDate(value, locale, timeZone)} ${formatTime(value, locale, timeZone)}`;
  const current = data.versions.find((version) => version.status === "approved") ?? null;
  const draft = data.versions.find((version) => version.status === "draft") ?? null;
  const fileLabels = { label: t("docs.openFile"), failedLabel: t("docs.fileFailed") };
  return (
    <>
      <div>
        <Link href={href("documents")} className={buttonClasses("secondary")}>{t("docs.back")}</Link>
      </div>
      <Panel title={doc.title} description={doc.description ?? undefined}>
        <div className="flex flex-wrap gap-2">
          <Badge tone={DOC_TONE[doc.status] ?? "neutral"}>{t(`docs.statuses.${doc.status as "draft"}`)}</Badge>
          <Badge tone="neutral">{t(`docs.levels.${doc.access_level as "members"}`)}</Badge>
        </div>
        <dl className="grid gap-x-6 gap-y-3 text-body-sm sm:grid-cols-3">
          <Fact label={t("docs.reference")} value={doc.reference} />
          <Fact label={t("docs.kind")} value={t(`docKinds.${doc.kind as "policy"}`)} />
          <Fact label={t("docs.current")} value={doc.current_version ? t("docs.version", { version: doc.current_version }) : t("docs.noVersion")} />
          <Fact label={t("docs.effective")} value={doc.effective_on ? day(doc.effective_on) : null} />
          <Fact label={t("docs.review")} value={doc.review_on ? day(doc.review_on) : null} />
          <Fact label={t("docs.expires")} value={doc.expires_on ? day(doc.expires_on) : null} />
          <Fact label={t("docs.owner")} value={doc.owner_name} />
        </dl>
      </Panel>

      {current ? (
        <Panel title={t("docs.currentTitle", { version: current.version })} description={t("docs.approvedBy", { name: current.approved_by_name ?? "", date: stamp(current.approved_at!) })}>
          {current.body && <div className="whitespace-pre-line text-body text-neutral-900">{current.body}</div>}
          {current.storage_path && <div><OpenFileButton versionId={current.id} {...fileLabels} /></div>}
        </Panel>
      ) : (
        <Notice tone="info">{t("docs.notYetApproved")}</Notice>
      )}

      {draft && (canManage || canApprove) && (
        <Panel title={t("docs.draftTitle", { version: draft.version })} description={t("docs.draftBy", { name: draft.author_name, date: stamp(draft.created_at) })}>
          {draft.note && <p className="text-body-sm text-neutral-700">{t("docs.changeNote", { note: draft.note })}</p>}
          {draft.body && <div className="max-h-96 overflow-y-auto whitespace-pre-line rounded-md border border-neutral-200 p-3 text-body text-neutral-900">{draft.body}</div>}
          {draft.storage_path && <div><OpenFileButton versionId={draft.id} {...fileLabels} /></div>}
          <div className="flex flex-wrap gap-3">
            {canApprove && draft.author_profile_id !== access.userId && (
              <ActionForm action={approveDocumentVersion.bind(null, draft.id)} labels={formLabels} submitLabel={t("docs.approve")} confirm={t("docs.approveConfirm")} connected />
            )}
            {canApprove && draft.author_profile_id === access.userId && <p className="text-body-sm text-neutral-600">{t("docs.ownDraft")}</p>}
            {canManage && <ActionForm action={dropDocumentDraft.bind(null, draft.id)} labels={formLabels} submitLabel={t("docs.dropDraft")} variant="secondary" confirm={t("docs.dropConfirm")} connected />}
          </div>
        </Panel>
      )}

      {canManage && doc.status !== "archived" && !draft && (
        <Panel title={t("docs.newVersionTitle")} description={t("docs.newVersionBody")}>
          <ActionForm action={addDocumentVersion.bind(null, doc.id)} labels={formLabels} submitLabel={t("docs.addVersion")} resetOnSuccess connected>
            <Input id="ver_note" name="note" label={t("docs.versionNote")} helper={t("docs.versionNoteHelper")} maxLength={1000} />
            <Textarea id="ver_body" name="body" label={t("docs.body")} helper={t("docs.bodyHelper")} rows={8} defaultValue={current?.body ?? ""} />
            <Input id="ver_file" name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.docx" label={t("docs.file")} helper={t("docs.fileHelper")} />
          </ActionForm>
        </Panel>
      )}

      <Panel title={t("docs.historyTitle")}>
        {data.versions.length === 0 ? <p className="text-body-sm text-neutral-600">{t("docs.noVersions")}</p> : (
          <ol className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.versions.map((version) => (
              <li key={version.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="font-medium text-neutral-900">{t("docs.version", { version: version.version })}</span>
                  <span className="text-neutral-600"> · {t("docs.writtenBy", { name: version.author_name, date: stamp(version.created_at) })}</span>
                  {version.approved_at && <span className="text-neutral-600"> · {t("docs.approvedBy", { name: version.approved_by_name ?? "", date: stamp(version.approved_at) })}</span>}
                  {version.note && <span className="block text-neutral-700">{version.note}</span>}
                </span>
                <span className="flex items-center gap-2">
                  {version.storage_path && version.status !== "draft" && <OpenFileButton versionId={version.id} {...fileLabels} />}
                  <Badge tone={DOC_TONE[version.status] ?? "neutral"}>{t(`docs.versionStatuses.${version.status as "draft"}`)}</Badge>
                </span>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      {canManage && doc.status !== "archived" && (
        <>
          {doc.access_level === "restricted" && (
            <Panel title={t("docs.readersTitle")} description={t("docs.readersBody")}>
              <ActionForm action={setDocumentReaders.bind(null, doc.id)} labels={formLabels} submitLabel={t("docs.saveReaders")} connected>
                <fieldset className="grid gap-2 sm:grid-cols-2">
                  <legend className="sr-only">{t("docs.readersTitle")}</legend>
                  {data.staff.map((person) => (
                    <label key={person.id} className="flex min-h-11 items-center gap-3 text-body-sm text-neutral-900">
                      <input type="checkbox" name="reader" value={person.id} defaultChecked={data.readers.includes(person.id)} className="size-5 accent-[var(--color-brand)]" />
                      {person.name}
                    </label>
                  ))}
                </fieldset>
              </ActionForm>
            </Panel>
          )}
          <Panel title={t("docs.editTitle")}>
            <ActionForm action={updateDocument.bind(null, doc.id)} labels={formLabels} submitLabel={t("docs.save")} connected>
              <DocFields t={t} doc={doc} />
            </ActionForm>
            <div className="border-t border-neutral-200 pt-4">
              <ActionForm action={archiveDocument.bind(null, doc.id)} labels={formLabels} submitLabel={t("docs.archive")} variant="secondary" confirm={t("docs.archiveConfirm")} connected />
            </div>
          </Panel>
        </>
      )}
      <DeleteRecord kind="document" id={doc.id} allowed={canManage} redirectTo="/app/governance?tab=documents" />
    </>
  );
}

function Fact({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex flex-col">
      <dt className="text-neutral-600">{label}</dt>
      <dd className="break-words text-neutral-900">{value ?? "—"}</dd>
    </div>
  );
}

// Meetings --------------------------------------------------------------------------------------------

export async function MeetingsView({ context, data }: { context: GovContext; data: Meetings }) {
  const t = await getTranslations("governance");
  const { locale, timeZone, formLabels, access, today } = context;
  const canManage = access.can("governance.manage");
  const stamp = (value: string) => `${formatShortDate(value, locale, timeZone)} ${formatTime(value, locale, timeZone)}`;
  if (data.selected) return MeetingDetail({ context, data, t });

  const now = new Date().toISOString();
  const upcoming = data.meetings.filter((m) => m.status === "planned").sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const past = data.meetings.filter((m) => m.status !== "planned");
  const toApprove = data.meetings.filter((m) => m.minutes_status === "draft");
  const openActions = data.actions.filter((a) => a.status === "open");
  const late = openActions.filter((a) => a.due_on && a.due_on < today);
  const line = (m: (typeof data.meetings)[number]) => (
    <li key={m.id}>
      <Link href={href("meetings", { meeting: m.id })} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-3 hover:bg-neutral-50">
        <span className="min-w-0">
          <span className="font-semibold text-neutral-900">{m.title}</span>
          <span className="block text-body-sm text-neutral-600">{t(`bodies.${m.body as "board"}`)} · {stamp(m.starts_at)}{m.location ? ` · ${m.location}` : ""}</span>
        </span>
        <span className="flex flex-wrap gap-2">
          {m.confidential && <Badge tone="info">{t("meetings.confidential")}</Badge>}
          {m.status === "held" && <Badge tone={MEETING_TONE[m.minutes_status]}>{t(`meetings.minutesStatuses.${m.minutes_status as "none"}`)}</Badge>}
          <Badge tone={MEETING_TONE[m.status]}>{t(`meetings.statuses.${m.status as "planned"}`)}</Badge>
        </span>
      </Link>
    </li>
  );
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("meetings.kpiUpcoming")} value={formatNumber(upcoming.filter((m) => m.starts_at >= now).length, locale)} />
        <Kpi label={t("meetings.kpiMinutes")} value={formatNumber(toApprove.length, locale)} tone={toApprove.length ? "warn" : "neutral"} />
        <Kpi label={t("meetings.kpiActions")} value={formatNumber(openActions.length, locale)} />
        <Kpi label={t("meetings.kpiLate")} value={formatNumber(late.length, locale)} tone={late.length ? "bad" : "neutral"} />
      </dl>
      {canManage && (
        <Panel title={t("meetings.newTitle")} description={t("meetings.newBody")}>
          <MeetingForm t={t} timeZone={timeZone} branches={access.branches} action={saveMeeting.bind(null, null)} formLabels={formLabels} submit={t("meetings.create")} />
        </Panel>
      )}
      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("meetings.upcomingTitle")}>
          {upcoming.length === 0 ? <p className="text-body-sm text-neutral-600">{t("meetings.noneUpcoming")}</p> : <ul className="flex flex-col divide-y divide-neutral-200">{upcoming.map(line)}</ul>}
        </Panel>
        <Panel title={t("meetings.actionsTitle")} description={t("meetings.actionsBody")}>
          {openActions.length === 0 ? <p className="text-body-sm text-neutral-600">{t("meetings.noActions")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {openActions.slice(0, 30).map((a) => (
                <li key={a.id} className="py-2">
                  <Link href={href("meetings", { meeting: a.meeting_id })} className="font-medium text-link hover:underline">{a.title}</Link>
                  <span className="block text-neutral-600">
                    {a.name ?? t("meetings.unassigned")}
                    {a.due_on ? ` · ${t("meetings.due", { date: formatShortDate(a.due_on, locale, "UTC") })}` : ""}
                    {a.due_on && a.due_on < today ? ` · ${t("meetings.late")}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title={t("meetings.pastTitle")}>
        {past.length === 0 ? <p className="text-body-sm text-neutral-600">{t("meetings.nonePast")}</p> : <ul className="flex flex-col divide-y divide-neutral-200">{past.map(line)}</ul>}
      </Panel>
    </>
  );
}

function MeetingForm({ t, timeZone, branches, action, formLabels, submit, meeting }: {
  t: Awaited<ReturnType<typeof getTranslations<"governance">>>; timeZone: string; branches: { id: string; name: string }[];
  action: (formData: FormData) => Promise<import("@/modules/cms/actions").ActionResult>; formLabels: GovContext["formLabels"]; submit: string; meeting?: Meetings["meetings"][number];
}) {
  const start = meeting ? localParts(meeting.starts_at, timeZone) : null;
  const end = meeting?.ends_at ? localParts(meeting.ends_at, timeZone) : null;
  const key = meeting?.id ?? "new";
  return (
    <ActionForm action={action} labels={formLabels} submitLabel={submit} redirectTo={meeting ? undefined : href("meetings", { meeting: "{id}" })} connected>
      <input type="hidden" name="zone" value={timeZone} />
      <div className="grid gap-4 md:grid-cols-2">
        <Input id={`m_title_${key}`} name="title" label={t("meetings.title")} defaultValue={meeting?.title} required maxLength={200} />
        <Select id={`m_body_${key}`} name="body" label={t("meetings.body")} defaultValue={meeting?.body ?? "board"}>
          {MEETING_BODIES.map((body) => <option key={body} value={body}>{t(`bodies.${body}`)}</option>)}
        </Select>
        <Input id={`m_date_${key}`} name="date" type="date" label={t("meetings.date")} defaultValue={start?.date} required />
        <div className="grid grid-cols-2 gap-3">
          <Input id={`m_time_${key}`} name="time" type="time" label={t("meetings.start")} defaultValue={start?.time ?? "09:00"} required />
          <Input id={`m_end_${key}`} name="end_time" type="time" label={t("meetings.end")} defaultValue={end?.time ?? ""} />
        </div>
        <Input id={`m_location_${key}`} name="location" label={t("meetings.location")} defaultValue={meeting?.location ?? ""} maxLength={200} />
        <Input id={`m_link_${key}`} name="online_link" type="url" label={t("meetings.link")} defaultValue={meeting?.online_link ?? ""} placeholder="https://" />
        <Select id={`m_branch_${key}`} name="branch_id" label={t("docs.church")} defaultValue={meeting?.branch_id ?? ""}>
          <option value="">{t("docs.churchWide")}</option>
          {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </Select>
        <Input id={`m_quorum_${key}`} name="quorum" inputMode="numeric" label={t("meetings.quorum")} helper={t("meetings.quorumHelper")} defaultValue={meeting?.quorum ?? ""} />
        <label className="flex min-h-11 items-center gap-3 text-body-sm text-neutral-900 md:col-span-2">
          <input type="checkbox" name="confidential" defaultChecked={meeting?.confidential ?? false} className="size-5 accent-[var(--color-brand)]" />
          {t("meetings.confidentialField")}
        </label>
      </div>
    </ActionForm>
  );
}

async function MeetingDetail({ context, data, t }: { context: GovContext; data: Meetings; t: Awaited<ReturnType<typeof getTranslations<"governance">>> }) {
  const { locale, timeZone, formLabels, access } = context;
  const m = data.selected!;
  const canManage = access.can("governance.manage");
  const canApprove = access.can("governance.approve");
  const stamp = (value: string) => `${formatShortDate(value, locale, timeZone)} ${formatTime(value, locale, timeZone)}`;
  const started = new Date(m.starts_at).getTime() <= new Date().getTime() + 3_600_000;
  const open = m.status !== "cancelled" && m.minutes_status !== "approved";
  const present = data.invitees.filter((i) => i.attendance === "present").length;
  const actions = data.actions.filter((a) => a.meeting_id === m.id);
  return (
    <>
      <div>
        <Link href={href("meetings")} className={buttonClasses("secondary")}>{t("meetings.back")}</Link>
      </div>
      <Panel title={m.title}>
        <div className="flex flex-wrap gap-2">
          <Badge tone={MEETING_TONE[m.status]}>{t(`meetings.statuses.${m.status as "planned"}`)}</Badge>
          {m.status === "held" && <Badge tone={MEETING_TONE[m.minutes_status]}>{t(`meetings.minutesStatuses.${m.minutes_status as "none"}`)}</Badge>}
          {m.confidential && <Badge tone="info">{t("meetings.confidential")}</Badge>}
        </div>
        <dl className="grid gap-x-6 gap-y-3 text-body-sm sm:grid-cols-3">
          <Fact label={t("meetings.body")} value={t(`bodies.${m.body as "board"}`)} />
          <Fact label={t("meetings.when")} value={`${stamp(m.starts_at)}${m.ends_at ? ` – ${formatTime(m.ends_at, locale, timeZone)}` : ""}`} />
          <Fact label={t("meetings.location")} value={m.location} />
          <Fact label={t("meetings.organiser")} value={m.organiser_name} />
          <Fact label={t("meetings.quorum")} value={m.quorum ? t("meetings.quorumState", { present, quorum: m.quorum }) : null} />
          {m.online_link && <div className="flex flex-col"><dt className="text-neutral-600">{t("meetings.link")}</dt><dd><a href={m.online_link} className="break-all text-link underline" rel="noopener noreferrer" target="_blank">{m.online_link}</a></dd></div>}
        </dl>
        {m.cancel_reason && <Notice tone="info" title={t("meetings.cancelledTitle")}>{m.cancel_reason}</Notice>}
        {m.status === "held" && m.quorum !== null && present < m.quorum && <Notice tone="pending">{t("meetings.noQuorum", { present, quorum: m.quorum })}</Notice>}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("meetings.inviteesTitle")} description={t("meetings.inviteesBody")}>
          {data.invitees.length === 0 ? <p className="text-body-sm text-neutral-600">{t("meetings.noInvitees")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {data.invitees.map((i) => (
                <li key={i.id} className="flex flex-col gap-2 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span><span className="font-medium text-neutral-900">{i.name}</span><span className="text-neutral-600"> · {t(`inviteeRoles.${i.role as "member"}`)}</span></span>
                    <span className="flex gap-2">
                      <Badge tone={MEETING_TONE[i.answer]}>{t(`meetings.answers.${i.answer as "invited"}`)}</Badge>
                      {i.attendance && <Badge tone={MEETING_TONE[i.attendance]}>{t(`meetings.attendance.${i.attendance as "present"}`)}</Badge>}
                    </span>
                  </div>
                  {canManage && (
                    <div className="flex flex-wrap gap-2">
                      {open && started && ATTENDANCE.filter((a) => a !== i.attendance).map((a) => (
                        <ActionForm key={a} action={markAttendance.bind(null, i.id, a)} labels={formLabels} submitLabel={t(`meetings.mark.${a}`)} variant="secondary" connected quiet />
                      ))}
                      {m.status === "planned" && <ActionForm action={uninviteFromMeeting.bind(null, i.id)} labels={formLabels} submitLabel={t("meetings.uninvite")} variant="secondary" connected quiet />}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canManage && m.status === "planned" && (
            <ActionForm action={inviteToMeeting.bind(null, m.id)} labels={formLabels} submitLabel={t("meetings.invite")} resetOnSuccess connected>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select id="inv_person" name="person_id" label={t("meetings.person")} defaultValue="">
                  <option value="" disabled>{t("meetings.choose")}</option>
                  {data.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                </Select>
                <Select id="inv_role" name="role" label={t("meetings.role")} defaultValue="member">
                  {INVITEE_ROLES.map((role) => <option key={role} value={role}>{t(`inviteeRoles.${role}`)}</option>)}
                </Select>
              </div>
            </ActionForm>
          )}
        </Panel>

        <Panel title={t("meetings.agendaTitle")}>
          {data.agenda.length === 0 ? <p className="text-body-sm text-neutral-600">{t("meetings.noAgenda")}</p> : (
            <ol className="flex flex-col gap-4 text-body-sm">
              {data.agenda.map((item, index) => (
                <li key={item.id} className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span><span className="font-medium text-neutral-900">{index + 1}. {item.title}</span>{item.presenter && <span className="text-neutral-600"> · {item.presenter}</span>}</span>
                    {canManage && m.status === "planned" && <ActionForm action={removeAgendaItem.bind(null, item.id)} labels={formLabels} submitLabel={t("meetings.remove")} variant="secondary" connected quiet />}
                  </div>
                  {canManage && open && m.status === "held" ? (
                    <ActionForm action={saveAgendaNotes.bind(null, item.id)} labels={formLabels} submitLabel={t("meetings.saveNotes")} variant="secondary" connected>
                      <Textarea id={`notes_${item.id}`} name="notes" label={t("meetings.notes")} defaultValue={item.notes ?? ""} rows={2} maxLength={10000} />
                    </ActionForm>
                  ) : item.notes ? <p className="whitespace-pre-line text-neutral-700">{item.notes}</p> : null}
                </li>
              ))}
            </ol>
          )}
          {canManage && open && (
            <ActionForm action={addAgendaItem.bind(null, m.id)} labels={formLabels} submitLabel={t("meetings.addItem")} resetOnSuccess connected>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input id="agenda_title" name="title" label={t("meetings.itemTitle")} required maxLength={300} />
                <Input id="agenda_presenter" name="presenter" label={t("meetings.presenter")} maxLength={120} />
              </div>
            </ActionForm>
          )}
        </Panel>
      </div>

      {canManage && m.status === "planned" && (
        <Panel title={t("meetings.afterTitle")}>
          {started ? (
            <ActionForm action={closeMeeting.bind(null, m.id, "held")} labels={formLabels} submitLabel={t("meetings.markHeld")} connected>
              <p className="text-body-sm text-neutral-700">{t("meetings.markHeldBody")}</p>
            </ActionForm>
          ) : <p className="text-body-sm text-neutral-600">{t("meetings.notStarted")}</p>}
          <details className="border-t border-neutral-200 pt-4">
            <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("meetings.moreActions")}</summary>
            <div className="mt-4 flex flex-col gap-6">
              <MeetingForm t={t} timeZone={timeZone} branches={access.branches} action={saveMeeting.bind(null, m.id)} formLabels={formLabels} submit={t("meetings.save")} meeting={m} />
              <ActionForm action={closeMeeting.bind(null, m.id, "cancelled")} labels={formLabels} submitLabel={t("meetings.cancel")} variant="secondary" confirm={t("meetings.cancelConfirm")} connected>
                <Input id="cancel_reason" name="reason" label={t("meetings.cancelReason")} required maxLength={500} />
              </ActionForm>
            </div>
          </details>
        </Panel>
      )}

      {m.status === "held" && (
        <Panel title={t("meetings.minutesTitle")} description={m.minutes_status === "approved" ? t("meetings.minutesApproved", { name: m.minutes_approved_by_name ?? "", date: stamp(m.minutes_approved_at!) }) : m.minutes_by_name ? t("meetings.minutesBy", { name: m.minutes_by_name }) : undefined}>
          {canManage && m.minutes_status !== "approved" ? (
            <ActionForm action={saveMinutes.bind(null, m.id)} labels={formLabels} submitLabel={t("meetings.saveMinutes")} connected>
              <Textarea id="minutes" name="minutes" label={t("meetings.minutesField")} helper={t("meetings.minutesHelper")} defaultValue={m.minutes ?? ""} rows={10} maxLength={100000} />
            </ActionForm>
          ) : m.minutes ? <div className="whitespace-pre-line text-body text-neutral-900">{m.minutes}</div> : <p className="text-body-sm text-neutral-600">{t("meetings.noMinutes")}</p>}
          {canApprove && m.minutes_status === "draft" && (m.minutes_by === access.userId ? (
            <p className="text-body-sm text-neutral-600">{t("meetings.ownMinutes")}</p>
          ) : (
            <ActionForm action={approveMinutes.bind(null, m.id)} labels={formLabels} submitLabel={t("meetings.approveMinutes")} confirm={t("meetings.approveConfirm")} connected />
          ))}
        </Panel>
      )}

      {m.status === "held" && (
        <Panel title={t("meetings.resolutionsTitle")}>
          {data.resolutions.length === 0 ? <p className="text-body-sm text-neutral-600">{t("meetings.noResolutions")}</p> : (
            <ul className="flex flex-col gap-4">
              {data.resolutions.map((r) => (
                <li key={r.id} className="flex flex-col gap-1 rounded-lg border border-neutral-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-900">{r.number} · {r.title}</span>
                    <Badge tone={MEETING_TONE[r.outcome]}>{t(`outcomes.${r.outcome as "adopted"}`)}</Badge>
                  </div>
                  <p className="whitespace-pre-line text-body-sm text-neutral-900">{r.text}</p>
                  {(r.votes_for !== null || r.votes_against !== null || r.votes_abstain !== null) && (
                    <p className="text-caption text-neutral-600">{t("meetings.votes", { for: r.votes_for ?? 0, against: r.votes_against ?? 0, abstain: r.votes_abstain ?? 0 })}</p>
                  )}
                  {canManage && open && <div><ActionForm action={removeResolution.bind(null, r.id)} labels={formLabels} submitLabel={t("meetings.remove")} variant="secondary" confirm={t("meetings.removeResolutionConfirm")} connected quiet /></div>}
                </li>
              ))}
            </ul>
          )}
          {canManage && open && (
            <ActionForm action={addResolution.bind(null, m.id)} labels={formLabels} submitLabel={t("meetings.addResolution")} resetOnSuccess connected>
              <Input id="res_title" name="title" label={t("meetings.resolutionTitle")} required maxLength={300} />
              <Textarea id="res_text" name="text" label={t("meetings.resolutionText")} required rows={3} maxLength={10000} />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Input id="res_for" name="votes_for" inputMode="numeric" label={t("meetings.for")} />
                <Input id="res_against" name="votes_against" inputMode="numeric" label={t("meetings.against")} />
                <Input id="res_abstain" name="votes_abstain" inputMode="numeric" label={t("meetings.abstain")} />
                <Select id="res_outcome" name="outcome" label={t("meetings.outcome")} defaultValue="adopted">
                  {OUTCOMES.map((o) => <option key={o} value={o}>{t(`outcomes.${o}`)}</option>)}
                </Select>
              </div>
            </ActionForm>
          )}
        </Panel>
      )}

      {m.status !== "cancelled" && (
        <Panel title={t("meetings.meetingActionsTitle")}>
          {actions.length === 0 ? <p className="text-body-sm text-neutral-600">{t("meetings.noActions")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {actions.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <span className="font-medium text-neutral-900">{a.title}</span>
                    <span className="block text-neutral-600">
                      {a.name ?? t("meetings.unassigned")}{a.due_on ? ` · ${t("meetings.due", { date: formatShortDate(a.due_on, locale, "UTC") })}` : ""}
                      {a.done_by_name ? ` · ${t("meetings.closedBy", { name: a.done_by_name })}` : ""}
                    </span>
                    {a.done_note && <span className="block text-neutral-700">{a.done_note}</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge tone={MEETING_TONE[a.status]}>{t(`meetings.actionStatuses.${a.status as "open"}`)}</Badge>
                    {canManage && a.status === "open" && <ActionForm action={updateMeetingAction.bind(null, a.id, "done")} labels={formLabels} submitLabel={t("meetings.done")} variant="secondary" connected quiet />}
                    {canManage && a.status === "open" && <ActionForm action={updateMeetingAction.bind(null, a.id, "cancelled")} labels={formLabels} submitLabel={t("meetings.cancelAction")} variant="secondary" connected quiet />}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {canManage && (
            <ActionForm action={addMeetingAction.bind(null, m.id)} labels={formLabels} submitLabel={t("meetings.addAction")} resetOnSuccess connected>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input id="act_title" name="title" label={t("meetings.actionTitle")} required maxLength={300} />
                <Select id="act_person" name="person_id" label={t("meetings.responsible")} defaultValue="">
                  <option value="">{t("meetings.unassigned")}</option>
                  {(data.people.length ? data.people : data.invitees.map((i) => ({ id: i.person_id, name: i.name }))).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                </Select>
                <Select id="act_resolution" name="resolution_id" label={t("meetings.linkedResolution")} defaultValue="">
                  <option value="">—</option>
                  {data.resolutions.map((r) => <option key={r.id} value={r.id}>{r.number} · {r.title}</option>)}
                </Select>
                <Input id="act_due" name="due_on" type="date" label={t("meetings.dueField")} />
              </div>
            </ActionForm>
          )}
        </Panel>
      )}
      <DeleteRecord kind="meeting" id={m.id} allowed={access.can("governance.manage")} redirectTo="/app/governance?tab=meetings" />
    </>
  );
}
