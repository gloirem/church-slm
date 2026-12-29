import type { Metadata } from "next";
import { connection } from "next/server";
import { headers } from "next/headers";
import { Kpi } from "@/components/ui/charts";
import { cn } from "@/components/ui/cn";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { isLate, sortAssignments } from "@/modules/interviews/followup-model";
import { loadAccounts, loadAssignments, loadNeeds } from "@/modules/interviews/followup-queries";
import { AssignmentCard, CARE, CareTabs } from "@/modules/interviews/followup-views";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/members/celebrations";
import { requestOrigin } from "@/modules/website/site-files";

type Props = PageProps<"/[church]/[locale]/app/care/appointments/entrusted">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Suivis confiés" };
}

const VIEWS = { open: "En cours", late: "En retard", returned: "Rendus au pasteur", done: "Terminés" } as const;

/** Everyone entrusted to someone: what is late, what came back, the news of each. */
export default async function EntrustedPage({ searchParams }: Props) {
  const [query, church, locale, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  const seesAll = access.can("care.interviews.all");
  if (!access.can("care.appointments.manage") && !seesAll) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">Aperçu : les suivis s’ouvriront dès que la base de données sera reliée.</Notice>;
  await connection();
  const [accounts, needs, host] = await Promise.all([loadAccounts(access), loadNeeds(access), headers()]);
  const today = todayIn(church.timeZone);
  const all = sortAssignments(await loadAssignments(access, accounts), today);
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const view = (Object.keys(VIEWS) as (keyof typeof VIEWS)[]).find((key) => key === one(query.v)) ?? "open";
  const to = one(query.to);
  const inView = (key: keyof typeof VIEWS) => all.filter((row) => (key === "late" ? isLate(row, today) : row.status === key));
  const rows = inView(view).filter((row) => !to || row.assignee_profile_id === to);
  const carers = [...new Map(inView(view).map((row) => [row.assignee_profile_id, row.assignee])).entries()];
  const link = `${requestOrigin(church, host.get("host"))}${localizePath(locale, "/me/entrusted")}`;
  const chip = (href: string, label: string, active: boolean) => (
    <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn("flex min-h-10 items-center rounded-full border-[1.5px] px-3.5 text-body-sm font-bold", active ? "border-transparent text-white" : "border-neutral-300 bg-neutral-0 text-neutral-800 hover:bg-neutral-50")} style={active ? { background: "var(--button-fill)" } : undefined}>{label}</Link>
  );
  return (
    <>
      <PageHeader title="Suivis confiés" description="Les personnes que vous avez confiées à quelqu’un, et les nouvelles reçues. Visible par les pasteurs seulement." />
      <CareTabs current="entrusted" late={inView("late").length} />
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((key) => <Kpi key={key} label={VIEWS[key]} value={formatNumber(inView(key).length, locale)} tone={key === "late" && inView("late").length > 0 ? "bad" : undefined} />)}
      </dl>
      <Panel>
        <nav aria-label="Filtrer" className="flex flex-wrap gap-2">
          {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((key) => chip(`${CARE}/entrusted?v=${key}`, `${VIEWS[key]} · ${inView(key).length}`, view === key))}
        </nav>
        {carers.length > 1 && (
          <nav aria-label="Par personne" className="flex flex-wrap items-center gap-2">
            <span className="text-body-sm text-neutral-600">Confié à :</span>
            {chip(`${CARE}/entrusted?v=${view}`, "Tous", !to)}
            {carers.map(([id, name]) => chip(`${CARE}/entrusted?v=${view}&to=${id}`, name, to === id))}
          </nav>
        )}
        {rows.length === 0 ? (
          <p className="py-6 text-center text-body text-neutral-600">{all.length === 0 ? "Vous n’avez encore confié personne. Ouvrez une personne ou un groupe, puis « Confier »." : "Rien ici."}</p>
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            {rows.map((row) => <AssignmentCard key={row.id} row={row} today={today} formLabels={formLabels} link={link} canWithdraw={seesAll || row.assigned_by === access.userId} needName={needs.find((need) => need.id === row.need_id)?.name} />)}
          </ul>
        )}
      </Panel>
    </>
  );
}
