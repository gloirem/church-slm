import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { FileButtons } from "@/components/ui/file-buttons";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatMoney, formatNumber, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActivityForm } from "@/modules/activities/activity-form";
import { createStandardTasks, removeActivity, removeLine, removeTask, reopenActivity, requestFunds, saveLine, saveResults, saveTask, setTaskDone } from "@/modules/activities/actions";
import { CalendarDownload } from "@/modules/activities/client";
import { calendarFile, daysBetween, daysWithoutSpeaker, fundsOf, lengthOf, stateOf, sumLines, taskState, yearOf } from "@/modules/activities/model";
import { editsCalendar, loadActivities, loadActivityLog, loadActivityParts, seesCalendar, seesFunds } from "@/modules/activities/queries";
import { TaskLine } from "@/modules/activities/task-line";
import { calendarEntries, Dot, LogList, period, STATE_TONES } from "@/modules/activities/views";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { CURRENCIES, isRequestStatus } from "@/modules/finance/model";
import { PrintButton } from "@/modules/finance/print-button";
import { loadAccountNames } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("activities");
  return { title: t("one") };
}

/** One activity from the first idea to the review: sheet, budget, actions, finance, results. */
export default async function ActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, church, locale, t, finance, formLabels] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("activities"), getTranslations("finance"), getFormLabels()]);
  await connection();
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  if (!seesCalendar(access)) return <NoAccess />;
  const today = todayIn(church.timeZone);
  const activity = (await loadActivities(access)).find((row) => row.id === id);
  if (!activity) return <Notice tone="info">{t("notFound")} <Link href="/app/activities" className="font-semibold text-link">{t("back")}</Link></Notice>;
  const canEdit = editsCalendar(access);
  const funds = seesFunds(access);
  const canAsk = (canEdit || access.can("finance.request")) && activity.status !== "cancelled";
  const [{ lines, tasks, speakers, requests }, log, accounts] = await Promise.all([loadActivityParts(access, [id]), loadActivityLog(access, id), canAsk ? loadAccountNames(access) : []]);

  const state = stateOf(activity, today);
  const out = sumLines(lines, "out");
  const income = sumLines(lines, "in");
  const { paid, engaged } = fundsOf(requests);
  const left = Math.round((out - paid - engaged) * 100) / 100;
  const free = daysWithoutSpeaker(activity, speakers);
  const late = tasks.filter((task) => taskState(task, today).state === "late").length;
  const done = tasks.filter((task) => task.done_on).length;
  const started = activity.starts_on <= today;
  const cost = activity.result_cost === null ? (paid > 0 ? paid : null) : Number(activity.result_cost);
  const usd = (value: number) => formatMoney(value, "USD", locale);
  const day = (date: string) => formatShortDate(date, locale, "UTC");
  const advance = tasks.find((task) => !task.done_on && /d[ée]caissement/i.test(task.label));
  const expenses = lines.filter((line) => line.direction === "out");
  const details = ([["goal", activity.goal], ["description", activity.description], ["theme", activity.theme], ["place", activity.place], ["audience", activity.audience], ["lead", activity.lead], ["expected", activity.expected === null ? null : formatNumber(activity.expected, locale)], ["notes", activity.notes]] as const).filter(([, value]) => value);

  const lineTable = (direction: "in" | "out") => {
    const rows = lines.filter((line) => line.direction === direction);
    return (
      <div className="flex flex-col gap-3">
        <h3 className="text-body font-semibold text-neutral-900">{t(`lines.${direction}`)}</h3>
        {rows.length === 0 && <p className="text-body-sm text-neutral-600">{t(`lines.${direction}None`)}</p>}
        <ul className="flex flex-col divide-y divide-neutral-200">
          {rows.map((line) => (
            <li key={line.id} className="py-2">
              <div className="flex justify-between gap-3 text-body">
                <span className="min-w-0 text-neutral-900">{line.label}</span>
                <span className="font-semibold whitespace-nowrap tabular-nums">{usd(line.amount)}</span>
              </div>
              {canEdit && (
                <details className="print:hidden">
                  <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{t("edit")}</summary>
                  <div className="flex flex-col gap-3 py-2">
                    <ActionForm action={saveLine.bind(null, id, line.id, direction)} labels={formLabels} submitLabel={t("save")} connected quiet>
                      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
                        <Input id={`label_${line.id}`} name="label" label={t("lines.label")} defaultValue={line.label} maxLength={160} required autoComplete="off" />
                        <Input id={`amount_${line.id}`} name="amount" inputMode="decimal" label={t("lines.amount")} defaultValue={String(line.amount)} required autoComplete="off" />
                      </div>
                    </ActionForm>
                    <ActionForm action={removeLine.bind(null, line.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet confirm={t("lines.removeConfirm", { label: line.label })} />
                  </div>
                </details>
              )}
            </li>
          ))}
          {rows.length > 0 && (
            <li className="flex justify-between gap-3 py-2 text-body font-semibold">
              <span>{t("table.total")}</span>
              <span className="tabular-nums">{usd(direction === "out" ? out : income)}</span>
            </li>
          )}
        </ul>
        {canEdit && (
          <details open={rows.length === 0 && direction === "out"} className="print:hidden">
            <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{t(`lines.${direction}Add`)}</summary>
            <ActionForm action={saveLine.bind(null, id, null, direction)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected quiet resetOnSuccess className="pt-2">
              <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
                <Input id={`label_${direction}`} name="label" label={t("lines.label")} maxLength={160} required autoComplete="off" />
                <Input id={`amount_${direction}`} name="amount" inputMode="decimal" label={t("lines.amount")} required autoComplete="off" />
              </div>
            </ActionForm>
          </details>
        )}
      </div>
    );
  };

  return (
    <>
      <p className="text-body-sm print:hidden"><Link href={`/app/activities?year=${yearOf(activity)}`} className="font-semibold text-link">← {t("backTo", { year: yearOf(activity) })}</Link></p>
      <PageHeader title={activity.title} description={`${period(activity, locale)} · ${t("days", { count: lengthOf(activity) })}`} actions={
        <div className="flex flex-wrap gap-2 print:hidden">
          {activity.status !== "cancelled" && <CalendarDownload label={t("download")} name={`${activity.title.replace(/[\\/:*?"<>|«»]/g, "").trim()}.ics`} content={calendarFile(activity.title, calendarEntries([activity], { lines, speakers }, t, locale), today)} />}
          <FileButtons locale={locale} path="/app/activities/file" query={{ id }} labels={{ pptx: t("file.pptx"), pdf: t("file.pdf"), busy: t("file.busy"), failed: t("file.failed") }} />
          <PrintButton label={t("print")} />
        </div>
      } />
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 pr-1 text-body-sm text-neutral-700"><Dot category={activity.category} />{t(`categories.${activity.category}`)}</span>
        <Badge tone={STATE_TONES[state]}>{t(`states.${state}`)}</Badge>
        {activity.proposed && <Badge tone="brand">{t("proposed")}</Badge>}
        {activity.dates_to_confirm && <Badge tone="warning">{t("toConfirm")}</Badge>}
      </div>
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label={t("kpi.start")} value={state === "upcoming" ? t("inDays", { count: daysBetween(today, activity.starts_on) }) : t(`states.${state}`)} />
        <Kpi label={t("kpi.budget")} value={usd(out)} note={income > 0 ? t("kpi.net", { income: usd(income), net: usd(out - income) }) : undefined} />
        <Kpi label={t("kpi.tasks")} value={`${done}/${tasks.length}`} note={late > 0 ? t("kpi.late", { count: late }) : t("kpi.noLate")} tone={late > 0 ? "bad" : "good"} />
        {funds ? <Kpi label={t("kpi.paid")} value={usd(paid)} note={t("kpi.engaged", { amount: usd(engaged) })} /> : <Kpi label={t("form.expected")} value={activity.expected === null ? "—" : formatNumber(activity.expected, locale)} />}
      </dl>

      <div className="grid gap-6 xl:grid-cols-2 xl:items-start [&>*]:min-w-0">
        <div className="flex flex-col gap-6">
          <Panel title={t("sheet")}>
            {details.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("sheetEmpty")}</p>
            ) : (
              <dl className="flex flex-col gap-3">
                {details.map(([key, value]) => (
                  <div key={key}>
                    <dt className="text-body-sm text-neutral-600">{t(`form.${key}`)}</dt>
                    <dd className="text-body whitespace-pre-line text-neutral-900">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {speakers.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="text-body font-semibold text-neutral-900">{t("form.speakers")}</h3>
                <ul className="flex flex-col divide-y divide-neutral-200">
                  {speakers.map((speaker) => (
                    <li key={speaker.id} className="flex flex-wrap justify-between gap-x-4 py-2 text-body">
                      <span className="font-medium text-neutral-900">{speaker.name}{speaker.topic && <span className="block text-body-sm font-normal text-neutral-600">{speaker.topic}</span>}</span>
                      <span className="text-body-sm text-neutral-700">{speaker.from_on && speaker.to_on ? period({ starts_on: speaker.from_on, ends_on: speaker.to_on }, locale) : t("noPeriod")}{speaker.contact && <span className="block text-neutral-600">{speaker.contact}</span>}</span>
                    </li>
                  ))}
                </ul>
                {free.length > 0 && <Notice tone="pending">{t("daysFree", { count: free.length, days: free.slice(0, 6).map(day).join(", ") + (free.length > 6 ? "…" : "") })}</Notice>}
              </div>
            )}
            {canEdit && (
              <details className="print:hidden">
                <summary className="w-max cursor-pointer py-2 text-body-sm font-semibold text-link">{t("editSheet")}</summary>
                <div className="flex flex-col gap-5 pt-3">
                  <ActivityForm key={activity.starts_on} activity={activity} speakers={speakers} branches={[]} formLabels={formLabels} />
                  {requests.length === 0 && <ActionForm action={removeActivity.bind(null, id)} labels={formLabels} submitLabel={t("delete")} variant="danger" connected quiet confirm={t("deleteConfirm", { title: activity.title })} redirectTo="/app/activities" />}
                </div>
              </details>
            )}
          </Panel>
          <Panel title={t("lines.title")} description={t("lines.body")}>
            {lineTable("out")}
            {lineTable("in")}
          </Panel>
        </div>

        <div className="flex flex-col gap-6">
          <Panel title={t("tasks.title")} description={t("tasks.body")}>
            {tasks.length === 0 ? (
              <>
                <p className="text-body-sm text-neutral-600">{t("tasks.none")}</p>
                {canEdit && <ActionForm action={createStandardTasks.bind(null, id)} labels={formLabels} submitLabel={t("tasks.standard")} variant="secondary" connected quiet />}
              </>
            ) : (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {tasks.map((task) => (
                  <TaskLine
                    key={task.id}
                    task={task}
                    today={today}
                    locale={locale}
                    done={canEdit ? <ActionForm action={setTaskDone.bind(null, task.id, !task.done_on)} labels={formLabels} submitLabel={task.done_on ? t("tasks.untick") : t("tasks.tick")} icon="check" iconOnly variant={task.done_on ? "primary" : "secondary"} connected quiet /> : null}
                    more={canEdit && (
                      <details className="print:hidden">
                        <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{t("edit")}</summary>
                        <div className="flex flex-col gap-3 py-2">
                          <ActionForm action={saveTask.bind(null, id, task.id)} labels={formLabels} submitLabel={t("save")} connected quiet>
                            <Input id={`t_label_${task.id}`} name="label" label={t("tasks.label")} defaultValue={task.label} maxLength={200} required autoComplete="off" />
                            <div className="grid gap-3 sm:grid-cols-2">
                              <Input id={`t_owner_${task.id}`} name="owner" label={t("tasks.owner")} defaultValue={task.owner ?? ""} maxLength={160} autoComplete="off" />
                              <Input id={`t_due_${task.id}`} name="due_on" type="date" label={t("tasks.due")} defaultValue={task.due_on ?? ""} />
                            </div>
                          </ActionForm>
                          <ActionForm action={removeTask.bind(null, task.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet confirm={t("tasks.removeConfirm", { label: task.label })} />
                        </div>
                      </details>
                    )}
                  />
                ))}
              </ul>
            )}
            {canEdit && (
              <details className="print:hidden">
                <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{t("tasks.add")}</summary>
                <ActionForm action={saveTask.bind(null, id, null)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected quiet resetOnSuccess className="pt-2">
                  <Input id="t_label" name="label" label={t("tasks.label")} maxLength={200} required autoComplete="off" />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input id="t_owner" name="owner" label={t("tasks.owner")} maxLength={160} autoComplete="off" />
                    <Input id="t_due" name="due_on" type="date" label={t("tasks.due")} />
                  </div>
                </ActionForm>
              </details>
            )}
          </Panel>

          {(funds || canAsk) && (
            <Panel title={t("funds.title")} description={t("funds.body")}>
              {funds && (
                <dl className="flex flex-col gap-1.5 text-body tabular-nums">
                  {([["planned", out], ["paid", paid], ["engaged", engaged]] as const).map(([key, value]) => (
                    <div key={key} className="flex justify-between gap-3"><dt className="text-neutral-700">{t(`funds.${key}`)}</dt><dd className="font-semibold">{usd(value)}</dd></div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-neutral-200 pt-1.5"><dt className="font-semibold">{left < 0 ? t("funds.over") : t("funds.left")}</dt><dd className={`font-semibold ${left < 0 ? "text-danger-ink" : ""}`}>{usd(Math.abs(left))}</dd></div>
                </dl>
              )}
              {requests.length > 0 && (
                <ul className="flex flex-col divide-y divide-neutral-200">
                  {requests.map((request) => (
                    <li key={request.request_id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2.5 text-body-sm">
                      <span className="min-w-0"><strong className="font-semibold text-neutral-900">{request.reference}</strong> · {request.subject}</span>
                      <span className="flex items-center gap-2 tabular-nums">{formatMoney(request.amount, request.currency === "CDF" ? "CDF" : "USD", locale)}<Badge tone={request.status === "paid" ? "success" : request.status === "rejected" ? "danger" : "info"}>{isRequestStatus(request.status) ? finance(`requests.status.${request.status}`) : request.status}</Badge></span>
                    </li>
                  ))}
                </ul>
              )}
              {canAsk && accounts.length > 0 && (
                <details className="print:hidden">
                  <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{t("funds.ask")}</summary>
                  <ActionForm key={requests.length} action={requestFunds.bind(null, id)} labels={formLabels} submitLabel={t("funds.send")} connected className="pt-2">
                    <Input id="f_subject" name="subject" label={finance("requests.subject")} defaultValue={t(advance ? "funds.subjectAdvance" : "funds.subjectOther", { title: activity.title, year: yearOf(activity) })} maxLength={160} required autoComplete="off" />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input id="f_amount" name="amount" inputMode="decimal" label={finance("record.amount")} defaultValue={left > 0 ? String(left) : ""} required autoComplete="off" />
                      <Select id="f_currency" name="currency" label={finance("record.currency")} defaultValue="USD">{CURRENCIES.map((currency) => <option key={currency}>{currency}</option>)}</Select>
                      <Select id="f_account" name="account_id" label={t("funds.account")} defaultValue={accounts[0]?.id}>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</Select>
                      <Input id="f_due" name="due_on" type="date" label={t("funds.dueOn")} defaultValue={advance?.due_on && advance.due_on >= today ? advance.due_on : ""} />
                    </div>
                    <Textarea
                      id="f_justification"
                      name="justification"
                      label={finance("requests.justification")}
                      defaultValue={`${t("funds.reason", { title: activity.title, period: period(activity, locale) })}${expenses.length > 0 ? ` ${expenses.map((line) => `${line.label} ${usd(line.amount)}`).join(" ; ")}` : ""}`.slice(0, 600)}
                      maxLength={600}
                      rows={5}
                      required
                    />
                  </ActionForm>
                </details>
              )}
            </Panel>
          )}

          {(started || activity.status === "done") && activity.status !== "cancelled" && (
            <Panel title={t("results.title")} description={activity.status === "done" && activity.closed_on ? t("results.closed", { date: formatLongDate(activity.closed_on, locale, "UTC"), name: activity.closed_by_name ?? "—" }) : t("results.body")}>
              {activity.status === "done" && (
                <dl className="flex flex-col gap-2 text-body">
                  <div><dt className="text-body-sm text-neutral-600">{t("results.participants")}</dt><dd>{activity.result_participants === null ? "—" : formatNumber(activity.result_participants, locale)}{activity.expected ? ` · ${t("results.of", { count: activity.expected })}` : ""}</dd></div>
                  <div><dt className="text-body-sm text-neutral-600">{t("results.new")}</dt><dd>{activity.result_new === null ? "—" : formatNumber(activity.result_new, locale)}</dd></div>
                  <div><dt className="text-body-sm text-neutral-600">{t("results.cost")}</dt><dd>{cost === null ? "—" : usd(cost)}{cost !== null && out > 0 ? ` · ${t(cost > out ? "results.above" : "results.within", { amount: usd(Math.abs(cost - out)) })}` : ""}{cost !== null && activity.result_participants ? ` · ${t("results.each", { amount: usd(Math.round((cost / activity.result_participants) * 100) / 100) })}` : ""}</dd></div>
                  {activity.result_good && <div><dt className="text-body-sm text-neutral-600">{t("results.good")}</dt><dd className="whitespace-pre-line">{activity.result_good}</dd></div>}
                  {activity.result_improve && <div><dt className="text-body-sm text-neutral-600">{t("results.improve")}</dt><dd className="whitespace-pre-line">{activity.result_improve}</dd></div>}
                </dl>
              )}
              {canEdit && (
                <details open={activity.status !== "done"} className="print:hidden">
                  <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{t("results.write")}</summary>
                  <div className="flex flex-col gap-4 pt-2">
                    <ActionForm action={saveResults.bind(null, id, activity.status !== "done")} labels={formLabels} submitLabel={activity.status === "done" ? t("save") : t("results.close")} connected>
                      <div className="grid gap-4 sm:grid-cols-3">
                        <Input id="participants" name="participants" inputMode="numeric" label={t("results.participants")} defaultValue={activity.result_participants === null ? "" : String(activity.result_participants)} autoComplete="off" />
                        <Input id="new" name="new" inputMode="numeric" label={t("results.new")} defaultValue={activity.result_new === null ? "" : String(activity.result_new)} autoComplete="off" />
                        <Input id="cost" name="cost" inputMode="decimal" label={t("results.cost")} defaultValue={cost === null ? "" : String(cost)} autoComplete="off" />
                      </div>
                      <Textarea id="good" name="good" label={t("results.good")} defaultValue={activity.result_good ?? ""} maxLength={2000} rows={3} />
                      <Textarea id="improve" name="improve" label={t("results.improve")} defaultValue={activity.result_improve ?? ""} maxLength={2000} rows={3} />
                    </ActionForm>
                    {activity.status === "done" && <ActionForm action={reopenActivity.bind(null, id)} labels={formLabels} submitLabel={t("results.reopen")} variant="secondary" connected quiet />}
                  </div>
                </details>
              )}
            </Panel>
          )}
        </div>
      </div>
      <details className="print:hidden">
        <summary className="cursor-pointer py-2 text-body-sm font-semibold text-link">{t("log.title")}</summary>
        <Panel className="mt-2"><LogList rows={log} locale={locale} timeZone={church.timeZone} /></Panel>
      </details>
    </>
  );
}
