import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { createSession } from "@/modules/attendance/actions";
import { loadSessions } from "@/modules/attendance/queries";
import { SESSION_KINDS } from "@/modules/attendance/schemas";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("attendance");
  return { title: t("title") };
}

/** Attendance: the sessions of the church, most recent first, and a form to open one. */
export default async function AttendancePage() {
  const [church, locale, t, formLabels] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("attendance"),
    getFormLabels(),
  ]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("attendance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const sessions = await loadSessions(access, 1);
  const recordIn = access.branchesFor("attendance.record");

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <nav aria-label={t("tools")} className="flex flex-wrap gap-2">
        {(["dashboard", "volunteers", "facilities", "tasks"] as const).map((tool) => (
          <Link key={tool} href={`/app/attendance/${tool}`} className={buttonClasses("secondary")}>
            {t(`toolLinks.${tool}`)}
          </Link>
        ))}
      </nav>
      {recordIn.length > 0 && (
        <Panel title={t("new.title")} description={t("new.body")}>
          <ActionForm action={createSession} labels={formLabels} submitLabel={t("new.submit")} connected redirectTo="/app/attendance/{id}">
            <Input id="title" name="title" label={t("new.name")} helper={t("new.nameHelper")} maxLength={120} required autoComplete="off" />
            <div className="grid gap-4 md:grid-cols-2">
              <Select id="kind" name="kind" label={t("new.kind")} defaultValue="service" required>
                {SESSION_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`kinds.${kind}`)}
                  </option>
                ))}
              </Select>
              <Select id="branch_id" name="branch_id" label={t("new.branch")} defaultValue={recordIn[0].id} required>
                {recordIn.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </Select>
              <Input id="held_on" name="held_on" type="date" label={t("new.date")} defaultValue={todayIn(church.timeZone)} required />
              <Input id="starts_at" name="starts_at" type="time" label={t("new.time")} optionalLabel={t("optional")} />
            </div>
          </ActionForm>
        </Panel>
      )}

      {sessions.failed ? (
        <Notice tone="error">{t("failed")}</Notice>
      ) : sessions.rows.length === 0 ? (
        <EmptyState title={t("list.empty")} description={t("list.emptyBody")} />
      ) : (
        <Card className="p-4 md:p-6">
          <ul className="flex flex-col divide-y divide-neutral-200">
            {sessions.rows.map((row) => (
              <li key={row.session_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Link href={`/app/attendance/${row.session_id}`} className="text-body font-semibold text-link underline underline-offset-4">
                    {row.title}
                  </Link>
                  <p className="text-body-sm text-neutral-600">
                    {[formatLongDate(row.held_on, locale, "UTC"), t(`kinds.${SESSION_KINDS.find((kind) => kind === row.kind) ?? "other"}`), row.branch_name].join(" · ")}
                  </p>
                </div>
                <p className="text-body-sm text-neutral-900 tabular-nums">
                  {t("list.named", { count: formatNumber(Number(row.present), locale) })}
                  {row.counted !== null && ` · ${t("list.counted", { count: formatNumber(row.counted, locale) })}`}
                </p>
                <Badge tone={row.status === "open" ? "info" : "neutral"} icon={row.status === "open" ? "clock" : "check"}>
                  {t(row.status === "open" ? "open" : "closed")}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
