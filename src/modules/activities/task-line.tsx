import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Badge, type Tone } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/config";
import { formatShortDate } from "@/lib/format";
import { taskState, type Activity, type Task, type TaskState } from "./model";

const TONES: Record<TaskState, Tone> = { done: "success", late: "danger", today: "warning", soon: "neutral", undated: "neutral" };

/** One action: what, who, when. `done` is the button that ticks it, `more` what else can be done with it. */
export async function TaskLine({ task, activity, today, locale, done, more }: { task: Task; activity?: Activity; today: string; locale: Locale; done?: ReactNode; more?: ReactNode }) {
  const t = await getTranslations("activities");
  const { state, days } = taskState(task, today);
  return (
    <li className="flex gap-3 py-3">
      {done && <div className="shrink-0 print:hidden">{done}</div>}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <p className={`text-body ${task.done_on ? "text-neutral-600 line-through" : "font-medium text-neutral-900"}`}>{task.label}</p>
          <Badge tone={TONES[state]}>{t(`tasks.states.${state}`, { count: days })}</Badge>
        </div>
        <p className="text-body-sm text-neutral-600">
          {activity && <><Link href={`/app/activities/${activity.id}`} className="font-medium text-link">{activity.title}</Link> · </>}
          {[task.owner, task.done_on ? t("tasks.doneOn", { date: formatShortDate(task.done_on, locale, "UTC"), name: task.done_by_name ?? "—" }) : task.due_on && t("tasks.dueOn", { date: formatShortDate(task.due_on, locale, "UTC") }), task.reference].filter(Boolean).join(" · ")}
        </p>
        {more}
      </div>
    </li>
  );
}
