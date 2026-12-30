import { getTranslations } from "next-intl/server";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/components/ui/cn";
import { Link } from "@/i18n/navigation";
import type { MyWorkspace } from "@/modules/admin/my-workspace";
import type { MembersAccess } from "@/modules/members/access";

interface TodoData {
  interviews_due: number;
  my_tasks: number;
  applications: number;
  facts: Record<string, boolean>;
}

/** Personal to-do and first-steps facts, plus what waits in the divisions this person follows. */
export async function loadHomeHelp(access: MembersAccess, churchToday: string) {
  if (!access.supabase || !access.organizationId) return null;
  const today = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const [todo, board, entrusted, calls] = await Promise.all([
    access.supabase.rpc("my_todo", { p_organization_id: access.organizationId }),
    access.supabase.rpc("gov_dashboard", { p_organization_id: access.organizationId, p_branch_id: null, p_from: from, p_to: today }),
    access.supabase.rpc("my_entrusted", { p_organization_id: access.organizationId }),
    // The pastor's own list; empty for everybody else.
    access.can("planning.calendar") ? access.supabase.from("pastor_call_reminders").select("id", { count: "exact", head: true }).eq("organization_id", access.organizationId).is("done_at", null).lte("call_on", churchToday) : null,
  ]);
  if (todo.error || !todo.data) return null;
  const attention = Array.isArray((board.data as { attention?: unknown } | null)?.attention)
    ? ((board.data as { attention: { key: string; count: number | string; href: string }[] }).attention)
    : [];
  const waiting = (Array.isArray(entrusted.data) ? (entrusted.data as { status: string }[]) : []).filter((row) => row.status === "open").length;
  return { todo: todo.data as unknown as TodoData, attention, entrusted: waiting, calls: calls?.count ?? 0 };
}

type FirstStep = { key: string; fact: string; href: string };

/** The first steps for what this person does, chosen from the rights they hold. */
export function firstStepsFor(held: ReadonlySet<string>, leadsDepartment: boolean): { list: string; steps: FirstStep[] } | null {
  if (held.has("access.manage")) {
    return {
      list: "admin",
      steps: [
        { key: "churches", fact: "branch_details", href: "/app/admin/churches" },
        { key: "pastors", fact: "pastors", href: "/app/admin/settings" },
        { key: "invite", fact: "other_accounts", href: "/app/admin" },
        { key: "financeImport", fact: "finance", href: "/app/finance/import" },
        { key: "service", fact: "service", href: "/app/attendance" },
      ],
    };
  }
  if (held.has("care.interviews.all") || held.has("care.appointments.manage")) {
    return {
      list: "pastor",
      steps: [
        { key: "interview", fact: "interview", href: "/app/care/appointments/new" },
        { key: "preaching", fact: "preaching", href: "/app/planning?v=preaching" },
        { key: "readingPlan", fact: "reading_plan", href: "/app/reading" },
        { key: "service", fact: "service", href: "/app/attendance" },
      ],
    };
  }
  if (held.has("finance.enter") || held.has("finance.manage")) {
    return {
      list: "finance",
      steps: [
        { key: "financeImport", fact: "finance", href: "/app/finance/import" },
        { key: "incomeSheet", fact: "income_sheet", href: "/app/finance/income" },
        { key: "budget", fact: "budget", href: "/app/finance/budget" },
      ],
    };
  }
  if (held.has("persons.create")) {
    return {
      list: "secretary",
      steps: [
        { key: "memberPhone", fact: "member_phone", href: "/app/members" },
        { key: "visitor", fact: "visitor", href: "/app/visitors/new" },
        { key: "service", fact: "service", href: "/app/attendance" },
      ],
    };
  }
  if (leadsDepartment) {
    return {
      list: "department",
      steps: [
        { key: "ministryAttendance", fact: "ministry_attendance", href: "/app/ministries" },
        { key: "ministryReport", fact: "ministry_report", href: "/app/ministries" },
      ],
    };
  }
  return null;
}

/** "À faire aujourd'hui": everything waiting for this person, each one click away. */
export async function TodoCard({ data, celebrations }: { data: NonNullable<Awaited<ReturnType<typeof loadHomeHelp>>>; celebrations: number }) {
  const [t, g] = await Promise.all([getTranslations("dashboard.todo"), getTranslations("governance.attention")]);
  const rows: { key: string; label: string; count: string; href: string }[] = [];
  if (data.calls > 0) rows.push({ key: "calls", label: t("calls"), count: String(data.calls), href: "/app/planning?v=calls" });
  if (data.todo.interviews_due > 0) rows.push({ key: "interviews", label: t("interviews"), count: String(data.todo.interviews_due), href: "/app/care/appointments" });
  if (data.entrusted > 0) rows.push({ key: "entrusted", label: t("entrusted"), count: String(data.entrusted), href: "/me/entrusted" });
  if (data.todo.my_tasks > 0) rows.push({ key: "tasks", label: t("tasks"), count: String(data.todo.my_tasks), href: "/me" });
  if (data.todo.applications > 0) rows.push({ key: "applications", label: t("applications"), count: String(data.todo.applications), href: "/app/members/applications" });
  for (const item of data.attention) {
    if (g.has(item.key)) rows.push({ key: item.key, label: g(item.key), count: String(item.count), href: item.href });
  }
  if (celebrations > 0) rows.push({ key: "celebrations", label: t("celebrations"), count: String(celebrations), href: "/app/members/celebrations" });

  return (
    <section data-tour="todo" className="rounded-[24px] border border-neutral-200 bg-neutral-0 p-4 shadow-elev-1 md:p-6">
      <h2 className="font-display text-h3 font-bold text-neutral-900">{t("title")}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 flex items-center gap-2 text-body text-neutral-700">
          <Icon name="check" className="size-5 text-success" />
          {t("none")}
        </p>
      ) : (
        <ul className="mt-3 grid gap-2 md:grid-cols-2">
          {rows.map((row) => (
            <li key={row.key}>
              <Link href={row.href} className="flex min-h-12 items-center gap-3 rounded-2xl border border-neutral-200 px-4 py-2 hover:border-brand/40 hover:bg-brand-soft">
                <span className="flex min-w-8 items-center justify-center rounded-full bg-brand px-2 py-0.5 text-body-sm font-bold text-white">{row.count}</span>
                <span className="flex-1 text-body font-medium text-neutral-900">{row.label}</span>
                <Icon name="chevron" className="size-4 text-neutral-400" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** "Premiers pas": the few things to do first for this person's work; each ticks itself when done. */
export async function FirstStepsCard({ me, facts }: { me: MyWorkspace; facts: Record<string, boolean> }) {
  const plan = firstStepsFor(me.held, me.departments.some((department) => department.role === "leader"));
  if (!plan) return null;
  const done = plan.steps.filter((step) => facts[step.fact]).length;
  if (done === plan.steps.length) return null;
  const t = await getTranslations("dashboard.firstSteps");
  return (
    <section className="rounded-[24px] border border-brand/40 bg-brand-soft p-4 md:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-h3 font-bold text-neutral-900">{t("title")}</h2>
        <p className="text-body-sm font-semibold text-brand">{t("progress", { done, total: plan.steps.length })}</p>
      </div>
      <p className="mt-1 text-body-sm text-neutral-700">{t(`intro.${plan.list}`)}</p>
      <ol className="mt-3 flex flex-col gap-2">
        {plan.steps.map((step, index) => {
          const ok = facts[step.fact] === true;
          return (
            <li key={step.key}>
              <Link href={step.href} className={cn("flex min-h-12 items-center gap-3 rounded-2xl bg-neutral-0 px-4 py-2 hover:ring-2 hover:ring-brand/40", ok && "opacity-70")}>
                <span aria-hidden className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-body-sm font-bold", ok ? "bg-success text-white" : "border-2 border-brand/40 text-brand")}>
                  {ok ? <Icon name="check" className="size-4" /> : index + 1}
                </span>
                <span className={cn("flex-1 text-body text-neutral-900", ok && "line-through")}>{t(`steps.${step.key}`)}</span>
                {ok ? <span className="sr-only">{t("done")}</span> : <Icon name="chevron" className="size-4 text-neutral-400" />}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
