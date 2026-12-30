import { getTranslations } from "next-intl/server";
import { cn } from "@/components/ui/cn";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { CATEGORIES, CATEGORY_KEYS, stateOf, type Activity, type Speaker } from "@/modules/activities/model";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { removeProgramme, saveProgramme } from "./actions";

const span = (row: Pick<Activity, "starts_on" | "ends_on">, locale: Locale) => {
  const day = new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
  const from = new Date(`${row.starts_on}T00:00:00Z`);
  return row.ends_on === row.starts_on ? day.format(from) : day.formatRange(from, new Date(`${row.ends_on}T00:00:00Z`));
};
const speakersOf = (speakers: Speaker[], id: string) => [...new Set(speakers.filter((speaker) => speaker.activity_id === id).map((speaker) => speaker.name))].join(", ");

/** What it is, its theme, from when to when, who speaks. Nothing else is asked. */
async function ProgrammeForm({ row, speakers, branches, formLabels }: { row?: Activity; speakers: string; branches: { id: string; name: string }[]; formLabels: ActionFormLabels }) {
  const [t, a] = await Promise.all([getTranslations("planning.programme"), getTranslations("activities.categories")]);
  const id = row?.id ?? "new";
  return (
    <ActionForm action={saveProgramme.bind(null, row?.id ?? null)} labels={formLabels} submitLabel={t(row ? "save" : "add")} connected resetOnSuccess={!row}>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Input id={`pr_title_${id}`} name="title" label={t("name")} placeholder={t("namePlaceholder")} defaultValue={row?.title ?? ""} maxLength={160} autoComplete="off" required />
        <Select id={`pr_cat_${id}`} name="category" label={t("kind")} defaultValue={row?.category ?? "seminaire"}>
          {CATEGORY_KEYS.map((key) => <option key={key} value={key}>{a(key)}</option>)}
        </Select>
        <Input id={`pr_from_${id}`} name="starts_on" type="date" label={t("from")} defaultValue={row?.starts_on ?? ""} required />
        <Input id={`pr_to_${id}`} name="ends_on" type="date" label={t("to")} helper={t("toHelper")} defaultValue={row?.ends_on ?? ""} />
        <Input id={`pr_theme_${id}`} name="theme" label={t("theme")} optionalLabel={t("optional")} defaultValue={row?.theme ?? ""} maxLength={200} autoComplete="off" />
        <Input id={`pr_who_${id}`} name="speakers" label={t("speakers")} optionalLabel={t("optional")} helper={t("speakersHelper")} defaultValue={speakers} autoComplete="off" />
        <Input id={`pr_place_${id}`} name="place" label={t("place")} optionalLabel={t("optional")} defaultValue={row?.place ?? ""} maxLength={200} autoComplete="off" />
        {!row && branches.length > 1 ? (
          <Select id="pr_branch" name="branch_id" label={t("branch")} defaultValue={branches[0].id}>
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </Select>
        ) : <input type="hidden" name="branch_id" value={branches[0]?.id ?? ""} />}
      </div>
      <Textarea id={`pr_more_${id}`} name="description" rows={2} label={t("more")} optionalLabel={t("optional")} defaultValue={row?.description ?? ""} maxLength={2000} />
    </ActionForm>
  );
}

/** The church's year: seminars, retreats, feasts, month by month. The same records as in Activités. */
export async function ProgrammePanel({ activities, speakers, year, years, today, branches, locale, formLabels }: { activities: Activity[]; speakers: Speaker[]; year: number; years: number[]; today: string; branches: { id: string; name: string }[]; locale: Locale; formLabels: ActionFormLabels }) {
  const [t, a] = await Promise.all([getTranslations("planning.programme"), getTranslations("activities")]);
  const monthName = (month: string) => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
  const months = [...new Set(activities.map((row) => row.starts_on.slice(0, 7)))];
  return (
    <>
      {branches.length > 0 && (
        <Panel title={t("newTitle")} description={t("newBody")}>
          <ProgrammeForm speakers="" branches={branches} formLabels={formLabels} />
        </Panel>
      )}
      <Panel title={t("title", { year })} description={t("body")}>
        <nav aria-label={t("years")} className="flex flex-wrap gap-2">
          {years.map((value) => (
            <Link key={value} href={`/app/planning?v=programme&y=${value}`} aria-current={value === year ? "page" : undefined} className={cn("flex min-h-11 items-center rounded-full border-[1.5px] px-4 text-body-sm font-bold", value === year ? "border-transparent text-white" : "border-neutral-300 bg-neutral-0 text-neutral-800 hover:bg-neutral-50")} style={value === year ? { background: "var(--button-fill)" } : undefined}>{value}</Link>
          ))}
        </nav>
        {activities.length === 0 && <p className="text-body-sm text-neutral-600">{t(branches.length > 0 ? "none" : "noneRead")}</p>}
        {months.map((month) => (
          <section key={month} className="flex flex-col gap-2">
            <h3 className="text-body-sm font-semibold text-neutral-600 first-letter:uppercase">{monthName(month)}</h3>
            <ul className="flex flex-col divide-y divide-neutral-200">
              {activities.filter((row) => row.starts_on.startsWith(month)).map((row) => {
                const state = stateOf(row, today);
                const who = speakersOf(speakers, row.id);
                return (
                  <li key={row.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                    <span aria-hidden className="mt-1.5 size-3 shrink-0 rounded-full" style={{ background: CATEGORIES[row.category] }} />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <p className={cn("text-body font-semibold text-neutral-900", state === "cancelled" && "line-through")}>{row.title}</p>
                      <p className="text-body-sm text-neutral-700">{[span(row, locale), a(`categories.${row.category}`), row.place].filter(Boolean).join(" · ")}</p>
                      {row.theme && <p className="text-body-sm text-neutral-900">{t("themeLine", { theme: row.theme })}</p>}
                      {who && <p className="text-body-sm text-neutral-900">{t("speakersLine", { names: who })}</p>}
                      {(state !== "upcoming" || row.dates_to_confirm || row.proposed) && (
                        <div className="flex flex-wrap gap-2">
                          {state !== "upcoming" && <Badge tone={state === "ongoing" ? "success" : "neutral"}>{t(`states.${state}`)}</Badge>}
                          {row.dates_to_confirm && <Badge tone="warning">{t("datesToConfirm")}</Badge>}
                          {row.proposed && <Badge tone="info">{t("proposed")}</Badge>}
                        </div>
                      )}
                      {branches.length > 0 && row.status !== "done" && (
                        <details>
                          <summary className="flex min-h-11 w-max cursor-pointer items-center text-body-sm font-semibold text-link">{t("edit")}</summary>
                          <div className="mt-2 flex flex-col gap-4 rounded-xl border border-neutral-200 p-4">
                            <ProgrammeForm row={row} speakers={who} branches={branches} formLabels={formLabels} />
                            <div className="flex flex-wrap items-center gap-3 border-t border-neutral-200 pt-3">
                              <Link href={`/app/activities/${row.id}`} className="flex min-h-11 items-center text-body-sm font-semibold text-link underline underline-offset-4">{t("full")}</Link>
                              <ActionForm action={removeProgramme.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" confirm={t("removeConfirm", { name: row.title })} connected quiet />
                            </div>
                          </div>
                        </details>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </Panel>
    </>
  );
}

/** What the church has on in the days shown by the agenda. */
export async function ChurchDays({ activities, locale }: { activities: Activity[]; locale: Locale }) {
  const t = await getTranslations("planning.programme");
  if (activities.length === 0) return null;
  return (
    <Panel title={t("soon")}>
      <ul className="flex flex-col divide-y divide-neutral-200">
        {activities.map((row) => (
          <li key={row.id} className="py-2 first:pt-0 last:pb-0 text-body-sm text-neutral-700"><span className="font-semibold text-neutral-900">{row.title}</span> · {span(row, locale)}</li>
        ))}
      </ul>
    </Panel>
  );
}
