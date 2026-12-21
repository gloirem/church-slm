import { getTranslations } from "next-intl/server";
import { HBars, Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import { decideMessage, recordConsent, saveCommsSettings, saveMessage, saveTemplate } from "./actions";
import { AUDIENCES, CAPTURE_METHODS, PERSON_TYPES, TOPICS } from "./model";
import type { loadComms } from "./queries";

type Data = NonNullable<Awaited<ReturnType<typeof loadComms>>>;
type Labels = Parameters<typeof ActionForm>[0]["labels"];
type T = Awaited<ReturnType<typeof getTranslations<"comms">>>;
export interface CommsView {
  access: MembersAccess;
  data: Data;
  locale: Locale;
  timeZone: string;
  formLabels: Labels;
  query: Record<string, string | string[] | undefined>;
}
export const TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  draft: "neutral", submitted: "warning", approved: "info", returned: "danger", sent: "success", cancelled: "neutral",
  queued: "info", sending: "info", failed: "danger", skipped: "neutral",
};
const str = (value: unknown) => (typeof value === "string" ? value : "");

export function when(value: string | null, locale: Locale, timeZone: string) {
  return value ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(value)) : "—";
}

type Message = Data["messages"][number];
export function audienceLine(t: T, message: Pick<Message, "audience" | "branch_id" | "person_types">, branches: { id: string; name: string }[], name?: string | null) {
  const branch = branches.find((row) => row.id === message.branch_id)?.name;
  const base = t(`audiences.${message.audience}`);
  if (message.audience === "branch") return `${base} · ${branch ?? "—"}`;
  if (message.audience === "church") return `${base} · ${message.person_types.map((type) => t(`personTypes.${type}`)).join(", ")}`;
  return name ? `${base} · ${name}` : base;
}

/** The message form, for a new message or a draft being corrected. */
export async function MessageFields({
  message,
  audiences,
  branches,
  people,
  chosen,
  timeZone,
  template,
}: {
  message: Partial<Message> | null;
  audiences: Data["audiences"];
  branches: { id: string; name: string }[];
  people: { id: string; name: string }[];
  chosen: { id: string; name: string }[];
  timeZone: string;
  template?: { topic: string; subject: string; body: string } | null;
}) {
  const t = await getTranslations("comms");
  const id = message?.id ?? "new";
  const local = message?.scheduled_for
    ? new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(message.scheduled_for)).split(" ")
    : ["", ""];
  const channels = message?.channels ?? ["in_app"];
  const types = message?.person_types ?? ["member", "staff"];
  const pickable = [...chosen, ...people.filter((row) => !chosen.some((c) => c.id === row.id))];
  return (
    <>
      <input type="hidden" name="time_zone" value={timeZone} />
      <div className="grid gap-3 md:grid-cols-2">
        <Select id={`m_aud_${id}`} name="audience" label={t("fields.audience")} defaultValue={message?.audience ?? "church"}>
          {AUDIENCES.map((value) => <option key={value} value={value}>{t(`audiences.${value}`)}</option>)}
        </Select>
        <Select id={`m_topic_${id}`} name="topic" label={t("fields.topic")} defaultValue={message?.topic ?? template?.topic ?? "announcements"}>
          {TOPICS.map((value) => <option key={value} value={value}>{t(`topics.${value}`)}</option>)}
        </Select>
        <Select id={`m_branch_${id}`} name="branch_id" label={t("fields.branchIf")} defaultValue={message?.branch_id ?? ""}>
          <option value="">—</option>
          {branches.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </Select>
        <Select id={`m_min_${id}`} name="ministry_id" label={t("fields.ministryIf")} defaultValue={message?.ministry_id ?? ""}>
          <option value="">—</option>
          {audiences.ministries.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </Select>
        <Select id={`m_grp_${id}`} name="group_id" label={t("fields.groupIf")} defaultValue={message?.group_id ?? ""}>
          <option value="">—</option>
          {audiences.groups.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </Select>
        <Select id={`m_cls_${id}`} name="class_id" label={t("fields.classIf")} defaultValue={message?.class_id ?? ""}>
          <option value="">—</option>
          {audiences.classes.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </Select>
      </div>
      <fieldset className="flex flex-col gap-1 text-body-sm">
        <legend className="font-semibold text-neutral-900">{t("fields.personTypes")}</legend>
        <span className="flex flex-wrap gap-4">
          {PERSON_TYPES.map((value) => (
            <label key={value} className="flex items-center gap-2"><input type="checkbox" name="person_types" value={value} defaultChecked={types.includes(value)} className="size-4" /> {t(`personTypes.${value}`)}</label>
          ))}
        </span>
      </fieldset>
      {pickable.length > 0 && (
        <fieldset className="flex flex-col gap-1 text-body-sm">
          <legend className="font-semibold text-neutral-900">{t("fields.people")}</legend>
          <span className="flex flex-wrap gap-4">
            {pickable.map((row) => (
              <label key={row.id} className="flex items-center gap-2"><input type="checkbox" name="people" value={row.id} defaultChecked={chosen.some((c) => c.id === row.id)} className="size-4" /> {row.name}</label>
            ))}
          </span>
        </fieldset>
      )}
      <Input id={`m_subj_${id}`} name="subject" label={t("fields.subject")} defaultValue={message?.subject ?? template?.subject ?? ""} maxLength={160} required />
      <Textarea id={`m_body_${id}`} name="body" label={t("fields.body")} helper={t("fields.bodyHelp")} defaultValue={message?.body ?? template?.body ?? ""} maxLength={8000} rows={7} required />
      <fieldset className="flex flex-col gap-1 text-body-sm">
        <legend className="font-semibold text-neutral-900">{t("fields.channels")}</legend>
        <span className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2"><input type="checkbox" name="channels" value="in_app" defaultChecked={channels.includes("in_app")} className="size-4" /> {t("channels.in_app")}</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="channels" value="email" defaultChecked={channels.includes("email")} className="size-4" /> {t("channels.email")}</label>
          <span className="text-neutral-500">{t("channels.later")}</span>
        </span>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input id={`m_date_${id}`} name="send_date" type="date" label={t("fields.sendDate")} defaultValue={local[0] ?? ""} />
        <Input id={`m_time_${id}`} name="send_time" type="time" label={t("fields.sendTime")} defaultValue={local[1] ?? ""} />
      </div>
      <p className="text-caption text-neutral-600">{t("fields.rules")}</p>
    </>
  );
}

export async function OverviewView({ data, locale, timeZone, access }: CommsView) {
  const t = await getTranslations("comms");
  const d = data.dashboard;
  if (!d) return <Notice tone="info">{t("overview.none")}</Notice>;
  const n = (value: number) => formatNumber(value, locale);
  const get = (key: string) => d.deliveries[key] ?? 0;
  const branches = access.branches;
  return (
    <>
      {!d.provider_ready || !d.email_enabled ? (
        <Notice tone="pending" title={t("overview.emailOffTitle")}>{!d.provider_ready ? t("overview.noProvider") : t("overview.emailOff")}</Notice>
      ) : (
        <Notice tone="success">{t("overview.emailOn", { sender: data.settings?.from_email ?? "" })}</Notice>
      )}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("kpi.waiting")} value={n(d.waiting_approval)} tone={d.waiting_approval ? "warn" : "neutral"} note={d.scheduled ? t("kpi.scheduled", { count: d.scheduled }) : undefined} />
        <Kpi label={t("kpi.sent")} value={n(d.sent_30d)} />
        <Kpi label={t("kpi.withLogin")} value={n(d.reachable.with_login)} note={t("kpi.ofPeople", { count: d.reachable.people })} />
        <Kpi label={t("kpi.withEmail")} value={n(d.reachable.with_email)} note={t("kpi.ofPeople", { count: d.reachable.people })} />
      </dl>
      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("overview.deliveries")} description={t("overview.deliveriesBody")}>
          <HBars format={n} rows={[
            { label: t("overview.inApp"), value: get("in_app:sent") },
            { label: t("overview.emailSent"), value: get("email:sent") },
            { label: t("overview.emailWaiting"), value: get("email:queued") + get("email:sending") },
            { label: t("overview.emailFailed"), value: get("email:failed") },
          ]} />
          {Object.keys(d.skipped).length > 0 && (
            <ul className="flex flex-col gap-1 text-body-sm text-neutral-700">
              {Object.entries(d.skipped).map(([reason, count]) => <li key={reason}>{t(`skip.${reason}`)} · {n(count)}</li>)}
            </ul>
          )}
        </Panel>
        <Panel title={t("overview.optIns")} description={t("overview.optInsBody")}>
          <HBars format={n} rows={TOPICS.map((topic) => ({ label: t(`topics.${topic}`), value: d.opt_ins[topic] ?? 0, of: d.reachable.with_email }))} />
        </Panel>
      </div>
      <Panel title={t("overview.recent")}>
        <MessageList t={t} messages={data.messages.slice(0, 8)} locale={locale} timeZone={timeZone} branches={branches} />
      </Panel>
    </>
  );
}

function MessageList({ t, messages, locale, timeZone, branches }: { t: T; messages: Message[]; locale: Locale; timeZone: string; branches: { id: string; name: string }[] }) {
  if (messages.length === 0) return <p className="text-body-sm text-neutral-600">{t("messages.none")}</p>;
  return (
    <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
      {messages.map((row) => (
        <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span className="min-w-0">
            <Link href={`/app/communications/${row.id}`} className="font-medium text-link">{row.subject}</Link>
            <span className="block text-caption text-neutral-600">
              {[audienceLine(t, row, branches), t(`topics.${row.topic}`), row.channels.map((c) => t(`channels.${c}`)).join(" + "), row.author_name,
                row.sent_at ? when(row.sent_at, locale, timeZone) : row.scheduled_for ? t("messages.planned", { when: when(row.scheduled_for, locale, timeZone) }) : null,
                row.recipients !== null ? t("messages.recipients", { count: row.recipients }) : null].filter(Boolean).join(" · ")}
            </span>
          </span>
          <Badge tone={TONE[row.status]}>{t(`status.${row.status}`)}</Badge>
        </li>
      ))}
    </ul>
  );
}

export async function MessagesView({ data, locale, timeZone, formLabels, access, query }: CommsView) {
  const t = await getTranslations("comms");
  const template = data.templates.find((row) => row.id === str(query.template)) ?? null;
  const people = data.people.map((row) => ({ id: row.id, name: `${row.first_name} ${row.last_name}` }));
  return (
    <>
      <Panel title={t("messages.new")} description={t("messages.newBody")}>
        {data.templates.filter((row) => row.active).length > 0 && (
          <p className="flex flex-wrap gap-3 text-body-sm">
            <span className="text-neutral-600">{t("messages.fromTemplate")}</span>
            {data.templates.filter((row) => row.active).map((row) => <Link key={row.id} href={`/app/communications?tab=messages&template=${row.id}`} className="font-medium text-link">{row.name}</Link>)}
          </p>
        )}
        <form className="flex flex-wrap items-end gap-2" action="">
          <input type="hidden" name="tab" value="messages" />
          <div className="min-w-56 flex-1"><Input id="m_pq" name="pq" label={t("messages.findPeople")} defaultValue={str(query.pq)} /></div>
          <button type="submit" className="rounded-md border border-neutral-400 px-3 py-2.5 text-body-sm font-medium">{t("search")}</button>
        </form>
        <ActionForm action={saveMessage.bind(null, null)} labels={formLabels} submitLabel={t("messages.saveDraft")} variant="primary" connected resetOnSuccess>
          <MessageFields message={null} audiences={data.audiences} branches={access.branchesFor("comms.send").length ? access.branchesFor("comms.send") : access.branches} people={people} chosen={[]} timeZone={timeZone} template={template} />
        </ActionForm>
      </Panel>
      <Panel title={t("messages.title", { count: data.messages.length })}>
        <MessageList t={t} messages={data.messages} locale={locale} timeZone={timeZone} branches={access.branches} />
      </Panel>
    </>
  );
}

export async function ApprovalsView({ data, locale, timeZone, formLabels, access }: CommsView) {
  const t = await getTranslations("comms");
  const waiting = data.messages.filter((row) => row.status === "submitted");
  return (
    <Panel title={t("approvals.title", { count: waiting.length })} description={t("approvals.body")}>
      {waiting.length === 0 ? <p className="text-body-sm text-neutral-600">{t("approvals.none")}</p> : (
        <ul className="flex flex-col divide-y divide-neutral-200">
          {waiting.map((row) => (
            <li key={row.id} className="flex flex-col gap-2 py-3 text-body-sm">
              <span className="font-medium"><Link href={`/app/communications/${row.id}`} className="text-link">{row.subject}</Link></span>
              <span className="text-caption text-neutral-600">{[audienceLine(t, row, access.branches), t(`topics.${row.topic}`), row.channels.map((c) => t(`channels.${c}`)).join(" + "), row.author_name, when(row.submitted_at, locale, timeZone)].join(" · ")}</span>
              <p className="max-h-40 overflow-y-auto whitespace-pre-line rounded-md bg-neutral-50 p-2 text-neutral-700">{row.body}</p>
              {row.created_by === access.userId ? <p className="text-caption text-neutral-600">{t("approvals.own")}</p> : (
                <ActionForm action={decideMessage.bind(null, row.id)} labels={formLabels} submitLabel={t("approvals.record")} variant="secondary" connected>
                  <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
                    <Select id={`d_${row.id}`} name="decision" label={t("approvals.decision")} defaultValue="approved">
                      <option value="approved">{t("approvals.approve")}</option>
                      <option value="returned">{t("approvals.return")}</option>
                    </Select>
                    <Input id={`dr_${row.id}`} name="reason" label={t("approvals.reason")} maxLength={500} />
                  </div>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export async function TemplatesView({ data, formLabels, access }: CommsView) {
  const t = await getTranslations("comms");
  const canManage = access.can("comms.manage");
  const fields = (row: Data["templates"][number] | null) => {
    const id = row?.id ?? "new";
    return (
      <>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input id={`tp_n_${id}`} name="name" label={t("templates.name")} defaultValue={row?.name ?? ""} maxLength={80} required />
          <Select id={`tp_t_${id}`} name="topic" label={t("fields.topic")} defaultValue={row?.topic ?? "announcements"}>
            {TOPICS.map((value) => <option key={value} value={value}>{t(`topics.${value}`)}</option>)}
          </Select>
        </div>
        <Input id={`tp_s_${id}`} name="subject" label={t("fields.subject")} defaultValue={row?.subject ?? ""} maxLength={160} required />
        <Textarea id={`tp_b_${id}`} name="body" label={t("fields.body")} defaultValue={row?.body ?? ""} maxLength={8000} rows={5} required />
        <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="active" defaultChecked={row?.active ?? true} className="size-4" /> {t("templates.active")}</label>
      </>
    );
  };
  return (
    <>
      <Panel title={t("templates.title")} description={t("templates.body")}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.templates.map((row) => (
            <li key={row.id} className="py-2">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                  <span><span className="font-medium">{row.name}</span> <span className="text-caption text-neutral-600">· {t(`topics.${row.topic}`)}</span></span>
                  {!row.active && <Badge tone="neutral">{t("templates.inactive")}</Badge>}
                </summary>
                {canManage ? (
                  <ActionForm action={saveTemplate.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="ghost" connected>{fields(row)}</ActionForm>
                ) : <p className="whitespace-pre-line text-neutral-700">{row.body}</p>}
              </details>
            </li>
          ))}
          {data.templates.length === 0 && <li className="py-2 text-neutral-600">{t("templates.none")}</li>}
        </ul>
      </Panel>
      {canManage && (
        <Panel title={t("templates.add")}>
          <ActionForm action={saveTemplate.bind(null, null)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>{fields(null)}</ActionForm>
        </Panel>
      )}
    </>
  );
}

export async function ConsentsView({ data, locale, timeZone, formLabels, access, query }: CommsView) {
  const t = await getTranslations("comms");
  const canManage = access.can("comms.manage");
  const latest = (personId: string, topic: string) => data.consents.find((row) => row.person_id === personId && row.topic === topic && row.channel === "email");
  return (
    <Panel title={t("consents.title")} description={t("consents.body")}>
      <form className="flex flex-wrap items-end gap-2" action="">
        <input type="hidden" name="tab" value="consents" />
        <div className="min-w-56 flex-1"><Input id="c_pq" name="pq" label={t("consents.find")} defaultValue={str(query.pq)} /></div>
        <button type="submit" className="rounded-md border border-neutral-400 px-3 py-2.5 text-body-sm font-medium">{t("search")}</button>
      </form>
      {str(query.pq).trim().length >= 2 && data.people.length === 0 && <p className="text-body-sm text-neutral-600">{t("consents.noneFound")}</p>}
      <ul className="flex flex-col divide-y divide-neutral-200">
        {data.people.map((person) => (
          <li key={person.id} className="flex flex-col gap-2 py-3 text-body-sm">
            <span className="font-medium">{person.first_name} {person.last_name} <span className="text-caption font-normal text-neutral-600">· {person.email ?? t("consents.noEmail")}</span></span>
            <span className="flex flex-wrap gap-2">
              {TOPICS.map((topic) => {
                const row = latest(person.id, topic);
                return <Badge key={topic} tone={row?.status === "granted" ? "success" : "neutral"}>{t(`topics.${topic}`)} · {row?.status === "granted" ? t("consents.yes") : t("consents.no")}</Badge>;
              })}
            </span>
            {data.consents.filter((row) => row.person_id === person.id).slice(0, 3).map((row, index) => (
              <span key={index} className="text-caption text-neutral-600">{when(row.recorded_at, locale, timeZone)} · {t(`topics.${row.topic}`)} · {t(`consents.status.${row.status}`)} · {t(`consents.via.${row.captured_via}`)}{row.recorded_by_name ? ` · ${row.recorded_by_name}` : ""}</span>
            ))}
            {canManage && (
              <details>
                <summary className="cursor-pointer text-caption text-link">{t("consents.record")}</summary>
                <ActionForm action={recordConsent.bind(null, person.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Select id={`ct_${person.id}`} name="topic" label={t("fields.topic")} defaultValue="announcements">
                      {TOPICS.map((value) => <option key={value} value={value}>{t(`topics.${value}`)}</option>)}
                    </Select>
                    <Select id={`cg_${person.id}`} name="granted" label={t("consents.answer")} defaultValue="yes">
                      <option value="yes">{t("consents.yes")}</option>
                      <option value="no">{t("consents.no")}</option>
                    </Select>
                    <Select id={`cv_${person.id}`} name="captured_via" label={t("consents.how")} defaultValue="paper_form">
                      {CAPTURE_METHODS.map((value) => <option key={value} value={value}>{t(`consents.via.${value}`)}</option>)}
                    </Select>
                  </div>
                </ActionForm>
              </details>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export async function SettingsView({ data, formLabels, access }: CommsView) {
  const t = await getTranslations("comms");
  const s = data.settings;
  const canManage = access.can("comms.manage");
  return (
    <>
      <Panel title={t("settings.title")} description={t("settings.body")}>
        {!canManage && <Notice tone="info">{t("settings.readOnly")}</Notice>}
        <ActionForm action={saveCommsSettings} labels={formLabels} submitLabel={t("save")} variant="primary" connected>
          <fieldset disabled={!canManage} className="flex flex-col gap-3">
            <div className="grid gap-3 md:grid-cols-2">
              <Input id="cs_name" name="sender_name" label={t("settings.senderName")} defaultValue={s?.sender_name ?? ""} maxLength={80} required />
              <Input id="cs_from" name="from_email" type="email" label={t("settings.fromEmail")} helper={t("settings.fromHelp")} defaultValue={s?.from_email ?? ""} maxLength={200} />
              <Input id="cs_reply" name="reply_to" type="email" label={t("settings.replyTo")} defaultValue={s?.reply_to ?? ""} maxLength={200} />
              <Input id="cs_site" name="site_url" type="url" label={t("settings.siteUrl")} helper={t("settings.siteHelp")} defaultValue={s?.site_url ?? ""} placeholder="https://" maxLength={200} />
              <Input id="cs_cap" name="daily_cap" type="number" min={1} max={100000} label={t("settings.cap")} helper={t("settings.capHelp")} defaultValue={String(s?.daily_email_cap ?? 100)} required />
            </div>
            <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="email_enabled" defaultChecked={s?.email_enabled ?? false} className="size-4" /> {t("settings.emailEnabled")}</label>
          </fieldset>
        </ActionForm>
      </Panel>
      <Panel title={t("settings.providerTitle")} description={t("settings.providerBody")}>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-body-sm text-neutral-700">
          <li>{t("settings.step1")}</li>
          <li>{t("settings.step2")}</li>
          <li>{t("settings.step3")}</li>
          <li>{t("settings.step4")}</li>
        </ol>
        <pre className="overflow-x-auto rounded-md bg-neutral-100 p-3 text-caption">select vault.create_secret(&apos;re_…&apos;, &apos;resend_api_key&apos;);</pre>
        <p className="text-caption text-neutral-600">{t("settings.later")}</p>
      </Panel>
    </>
  );
}
