import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import QRCode from "qrcode";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatNumber } from "@/lib/format";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { correctAttendance, importAttendance, saveCounts, saveRoster, setSessionStatus } from "@/modules/attendance/actions";
import { loadSession } from "@/modules/attendance/queries";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { ServicePlanning } from "@/modules/operations/planning";
import { requestOrigin } from "@/modules/website/site-files";
import { DeleteRecord } from "@/modules/recycle/delete-record";

type Props = PageProps<"/[church]/[locale]/app/attendance/[id]">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("attendance");
  return { title: t("title") };
}

/** One session: tick who is present, enter the head counts, close; once closed, corrections with a reason. */
export default async function AttendanceSessionPage({ params, searchParams }: Props) {
  const [{ id }, query, church, locale, t, formLabels] = await Promise.all([
    params,
    searchParams,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("attendance"),
    getFormLabels(),
  ]);
  if (!UUID_SCHEMA.safeParse(id).success) notFound();
  const access = await getMembersAccess(church.slug);
  if (!access.can("attendance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;

  const raw = Array.isArray(query.q) ? query.q[0] : query.q;
  const search = (raw ?? "").trim().slice(0, 80);
  const record = await loadSession(access, id, search);
  if (!record) notFound();
  const { session, roster, corrections } = record;
  const open = session.status === "open";
  const canRecord = access.branchesFor("attendance.record").some((branch) => branch.id === session.branch_id);
  const canManage = access.branchesFor("attendance.manage").some((branch) => branch.id === session.branch_id);
  const counts = [session.count_men, session.count_women, session.count_children];
  const counted = counts.some((value) => value !== null) ? counts.reduce<number>((sum, value) => sum + (value ?? 0), 0) : null;
  const checkInUrl = `${requestOrigin(church, (await headers()).get("host"))}${localizePath(locale, `/me/check-in/${session.checkin_code}`)}`;
  const qr = open && canRecord ? await QRCode.toString(checkInUrl, { type: "svg", margin: 1, width: 200 }) : null;

  return (
    <>
      <PageHeader
        eyebrow={formatLongDate(session.held_on, locale, "UTC")}
        title={session.title}
        actions={
          <Link href="/app/attendance" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={open ? "info" : "neutral"} icon={open ? "clock" : "check"}>
          {t(open ? "open" : "closed")}
        </Badge>
        <p className="text-body font-medium text-neutral-900">
          {t("list.named", { count: formatNumber(record.present, locale) })}
          {counted !== null && ` · ${t("list.counted", { count: formatNumber(counted, locale) })}`}
        </p>
      </div>
      {!open && <Notice tone="pending">{t("closedNotice")}</Notice>}

      <Panel title={t("roster.title")} description={open ? t("roster.body") : undefined}>
        <form method="get" role="search" aria-label={t("roster.find")} className="grid items-end gap-4 md:grid-cols-[1fr_auto]">
          <Input id="q" name="q" type="search" label={t("roster.find")} helper={t("roster.findHelper")} defaultValue={search} maxLength={80} />
          <button type="submit" className={buttonClasses("secondary")}>
            <Icon name="search" className="size-4" />
            {t("roster.findSubmit")}
          </button>
        </form>
        {roster.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("roster.none")}</p>
        ) : open && canRecord ? (
          <ActionForm action={saveRoster.bind(null, session.id)} labels={formLabels} submitLabel={t("roster.save")} connected>
            <ul className="grid gap-x-6 sm:grid-cols-2">
              {roster.map((person) => (
                <li key={person.personId} className="border-b border-neutral-200">
                  <input type="hidden" name="shown" value={person.personId} />
                  <label htmlFor={`p_${person.personId}`} className="flex min-h-11 items-center gap-3 py-2 text-body text-neutral-900">
                    <input id={`p_${person.personId}`} name="present" type="checkbox" value={person.personId} defaultChecked={person.present} className="size-5 shrink-0 accent-(--brand-primary)" />
                    <span className="min-w-0 flex-1">{person.name}</span>
                    {person.type === "visitor" && <span className="text-body-sm text-neutral-600">{t("roster.visitor")}</span>}
                    {person.self && <span className="text-body-sm text-neutral-600">{t("roster.self")}</span>}
                  </label>
                </li>
              ))}
            </ul>
          </ActionForm>
        ) : (
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {roster
              .filter((person) => person.present)
              .map((person) => (
                <li key={person.personId} className="flex items-center gap-2 border-b border-neutral-200 py-2 text-body text-neutral-900">
                  <Icon name="check" className="size-4" />
                  {person.name}
                </li>
              ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t("counts.title")} description={t("counts.body")}>
          <ActionForm action={saveCounts.bind(null, session.id)} labels={formLabels} submitLabel={t("counts.save")} connected allowed={canRecord && (open || canManage)}>
            <div className="grid grid-cols-2 gap-4">
              {(["count_men", "count_women", "count_children", "count_first_time"] as const).map((field) => (
                <Input key={field} id={field} name={field} type="number" inputMode="numeric" min={0} max={99999} label={t(`counts.${field}`)} defaultValue={session[field] ?? ""} />
              ))}
            </div>
          </ActionForm>
        </Panel>

        {qr && (
          <Panel title={t("self.title")} description={t("self.body")}>
            <div className="w-52 rounded-md border border-neutral-200 bg-neutral-0 p-2" role="img" aria-label={t("self.qr")} dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="text-body-sm break-all text-neutral-600">{checkInUrl}</p>
          </Panel>
        )}
      </div>

      {canRecord && open && (
        <Panel title={t("import.title")} description={t("import.body")}>
          <ActionForm action={importAttendance.bind(null, session.id)} labels={{ ...formLabels, fields: { ...formLabels.fields, unknown: t("import.unknown") } }} submitLabel={t("import.submit")} variant="secondary" connected resetOnSuccess>
            <Textarea id="numbers" name="numbers" rows={4} label={t("import.numbers")} required />
          </ActionForm>
        </Panel>
      )}

      <ServicePlanning access={access} session={session} today={session.held_on} />

      {canRecord && open && (
        <Panel title={t("close.title")} description={t("close.body")}>
          <ActionForm action={setSessionStatus.bind(null, session.id, "closed")} labels={formLabels} submitLabel={t("close.submit")} variant="secondary" confirm={t("close.confirm")} connected />
        </Panel>
      )}

      {!open && canManage && (
        <Panel title={t("correct.title")} description={t("correct.body")}>
          <ActionForm action={correctAttendance.bind(null, session.id)} labels={formLabels} submitLabel={t("correct.submit")} connected resetOnSuccess>
            <Select id="person_id" name="person_id" label={t("correct.person")} helper={t("correct.personHelper")} defaultValue="" required>
              <option value="" disabled>
                —
              </option>
              {roster.map((person) => (
                <option key={person.personId} value={person.personId}>
                  {person.name} {person.present ? `(${t("correct.isPresent")})` : ""}
                </option>
              ))}
            </Select>
            <Select id="present" name="present" label={t("correct.action")} defaultValue="1" required>
              <option value="1">{t("correct.add")}</option>
              <option value="0">{t("correct.remove")}</option>
            </Select>
            <Input id="reason" name="reason" label={t("correct.reason")} maxLength={300} required />
          </ActionForm>
          <ActionForm action={setSessionStatus.bind(null, session.id, "open")} labels={formLabels} submitLabel={t("correct.reopen")} variant="ghost" confirm={t("correct.reopenConfirm")} connected quiet />
        </Panel>
      )}

      {corrections.length > 0 && (
        <Panel title={t("corrections.title")}>
          <ol className="flex flex-col divide-y divide-neutral-200">
            {corrections.map((entry) => (
              <li key={entry.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <p className="text-body font-medium text-neutral-900">
                  {t(entry.action === "add" ? "corrections.added" : "corrections.removed", { name: entry.name ?? "—" })}
                </p>
                <p className="text-body-sm text-neutral-600">
                  {formatLongDate(entry.created_at.slice(0, 10), locale, "UTC")} · {entry.reason}
                </p>
              </li>
            ))}
          </ol>
        </Panel>
      )}
      <DeleteRecord kind="service" id={session.id} allowed={access.can("attendance.manage")} redirectTo="/app/attendance" />
    </>
  );
}
