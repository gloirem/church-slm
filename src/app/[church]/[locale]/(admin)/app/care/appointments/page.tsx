import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NoAccess, Panel } from "@/modules/cms/ui";
import { interviewName, loadInterviews } from "@/modules/interviews/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/members/celebrations";

type Props = PageProps<"/[church]/[locale]/app/care/appointments">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("interviews");
  return { title: t("title") };
}

const fold = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** The register of pastoral interviews, as in SLM App v7.5. */
export default async function InterviewsPage({ searchParams }: Props) {
  const [query, church, locale, t] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("interviews")]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("care.appointments.manage") && !access.can("care.interviews.all")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const rows = await loadInterviews(access);
  const today = todayIn(church.timeZone);
  const search = typeof query.q === "string" ? query.q.trim() : "";
  const shown = (rows ?? []).filter((row) => !search || fold(`${interviewName(row)} ${row.counselor_name ?? ""} ${row.topic ?? ""}`).includes(fold(search)));
  const month = today.slice(0, 7);
  const inTwoWeeks = new Date(Date.parse(`${today}T00:00:00Z`) + 14 * 86_400_000).toISOString().slice(0, 10);
  const due = (rows ?? []).filter((row) => row.next_followup_on && row.next_followup_on >= today && row.next_followup_on <= inTwoWeeks).sort((a, b) => (a.next_followup_on ?? "").localeCompare(b.next_followup_on ?? ""));
  const people = new Set((rows ?? []).map((row) => row.person_id ?? `name:${fold(row.external_name ?? "")}`)).size;
  const date = (value: string) => formatLongDate(value, locale, "UTC");

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Link href="/app/care/appointments/new" className={buttonClasses("primary")}>
            <Icon name="plus" className="size-4" />
            {t("new")}
          </Link>
        }
      />
      <Notice tone="info">{t("confidential")}</Notice>
      {rows === null && <Notice tone="error">{t("failed")}</Notice>}

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3 md:gap-4">
        <Kpi icon="chat" label={t("stats.month")} value={formatNumber((rows ?? []).filter((row) => row.interview_on.startsWith(month)).length, locale)} />
        <Kpi icon="calendar" label={t("stats.due")} value={formatNumber(due.length, locale)} />
        <Kpi icon="users" label={t("stats.people")} value={formatNumber(people, locale)} />
      </dl>

      {due.length > 0 && (
        <Panel title={t("due.title")}>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {due.slice(0, 8).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                <span className="text-body-sm font-semibold text-neutral-900">{interviewName(row)}</span>
                <span className="text-caption text-neutral-600">{date(row.next_followup_on ?? "")}{row.counselor_name ? ` · ${row.counselor_name}` : ""}</span>
                <Link href={`/app/care/appointments/${row.id}`} className="text-body-sm font-semibold text-link underline underline-offset-4">
                  {t("open")}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title={t("register")}>
        <form className="flex flex-wrap gap-2" role="search">
          <label className="sr-only" htmlFor="q">{t("search")}</label>
          <input id="q" name="q" defaultValue={search} placeholder={t("search")} className="min-w-0 flex-1 rounded-full border border-neutral-300 bg-white px-4 py-2.5 text-body-sm" />
          <button type="submit" className={buttonClasses("secondary")}>
            <Icon name="search" className="size-4" />
            {t("find")}
          </button>
        </form>
        {shown.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <p className="text-body font-semibold text-neutral-800">{search ? t("noMatch") : t("empty")}</p>
            {!search && <p className="max-w-xl text-body-sm text-neutral-600">{t("emptyBody")}</p>}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-body-sm">
              <thead>
                <tr className="border-b border-neutral-300 text-neutral-600">
                  <th scope="col" className="py-2 pr-3 font-medium">{t("cols.date")}</th>
                  <th scope="col" className="py-2 pr-3 font-medium">{t("cols.person")}</th>
                  <th scope="col" className="py-2 pr-3 font-medium">{t("cols.counselor")}</th>
                  <th scope="col" className="py-2 pr-3 font-medium">{t("cols.next")}</th>
                  <th scope="col" className="py-2 font-medium"><span className="sr-only">{t("cols.sheet")}</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <tr key={row.id} className="border-b border-neutral-200 align-top">
                    <td className="py-2.5 pr-3 whitespace-nowrap text-neutral-800">
                      {date(row.interview_on)}
                      {row.interview_time ? ` · ${row.interview_time.slice(0, 5)}` : ""}
                    </td>
                    <th scope="row" className="py-2.5 pr-3 font-semibold text-neutral-900">
                      {interviewName(row)}
                      {!row.person_id && (
                        <span className="ml-2 align-middle">
                          <Badge>{t("notMember")}</Badge>
                        </span>
                      )}
                      {row.topic && <span className="block text-caption font-normal text-neutral-600">{row.topic}</span>}
                    </th>
                    <td className="py-2.5 pr-3 text-neutral-700">{row.counselor_name ?? "—"}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-neutral-700">{row.next_followup_on ? date(row.next_followup_on) : "—"}</td>
                    <td className="py-2.5 text-right">
                      <Link href={`/app/care/appointments/${row.id}`} className={buttonClasses(Object.keys(row.sheet ?? {}).length ? "secondary" : "ghost")}>
                        <Icon name="file" className="size-4" />
                        {t("sheet")}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
