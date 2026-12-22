import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { StatTile } from "@/components/ui/stat-tile";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { Checkbox, getFormLabels, Panel } from "@/modules/cms/ui";
import { MEMBER_HOME } from "@/modules/portal/model";
import { completeDay, joinPlan, savePreferences, saveReflection, setSharing } from "@/modules/reading/actions";
import { completionPercent, dayDate, dayStatus, isPlanKind, messageFor, todayIn, type DayStatus } from "@/modules/reading/model";
import { loadMyReading } from "@/modules/reading/queries";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("portal.reading");
  return { title: t("title") };
}

/**
 * The reader's own journey. A reading counts only when the reader says so; an
 * open past day is "to pick up", never "missed"; the reflection is theirs alone.
 */
export default async function MyReadingPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("portal.reading"), getFormLabels()]);
  // Today depends on the moment of the request: nothing below is prerendered.
  await connection();
  const today = todayIn(church.timeZone);
  const mine = await loadMyReading(church.slug, today, church.timeZone);
  if (mine.state === "preview" || mine.state === "signedOut") return null;
  const back = (
    <Link href={MEMBER_HOME} className={buttonClasses("secondary")}>
      {t("back")}
    </Link>
  );
  const formation = (
    <Link href="/me/formation" className={buttonClasses("secondary")}>
      {t("formationLink")}
    </Link>
  );
  // A plain link: opening it makes a one-time pass, so it must never be fetched ahead.
  const bibleApp = church.bibleApp && (
    <Panel title={t("app.title")} description={t("app.body")}>
      <div>
        <a href={`/${locale}/me/reading/app`} target="_blank" rel="noopener" className={buttonClasses("primary")}>
          {t("app.open")}
        </a>
      </div>
    </Panel>
  );
  const words = (list: { id: string; body: string; body_en: string | null; created_at: string }[]) =>
    list.length > 0 && (
      <Panel title={t("words.title")}>
        <ul className="flex flex-col divide-y divide-neutral-200">
          {list.map((word) => (
            <li key={word.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
              <p className="text-body text-neutral-900">{messageFor(word, locale)}</p>
              <p className="text-body-sm text-neutral-600">{formatLongDate(word.created_at.slice(0, 10), locale, "UTC")}</p>
            </li>
          ))}
        </ul>
      </Panel>
    );

  if (mine.state === "noRecord") {
    return (
      <>
        <PageHeader title={t("title")} actions={back} />
        <EmptyState title={t("noRecord")} />
      </>
    );
  }
  if (mine.state === "choose") {
    return (
      <>
        <PageHeader title={t("title")} description={t("chooseBody")} actions={back} />
        {bibleApp}
        {mine.plans.length === 0 ? (
          <EmptyState title={t("noPlan")} description={t("noPlanBody", { church: church.name })} />
        ) : (
          mine.plans.map((plan) => (
            <Panel key={plan.id} title={plan.title} description={plan.description ?? undefined}>
              <p className="text-body-sm text-neutral-600">
                {t(`kinds.${isPlanKind(plan.kind) ? plan.kind : "custom"}`)} · {t("starts", { date: formatLongDate(plan.starts_on, locale, "UTC") })}
                {plan.translation && ` · ${plan.translation}`}
              </p>
              <ActionForm action={joinPlan.bind(null, plan.id)} labels={formLabels} submitLabel={t("join")} connected quiet />
              <p className="text-body-sm text-neutral-600">{t("joinNote")}</p>
            </Panel>
          ))
        )}
        {words(mine.words)}
        <div>{formation}</div>
      </>
    );
  }

  const { plan, enrollment, days, done, todayDay, reflections } = mine;
  const isDone = (day: number) => done.includes(day);
  const doneSet = new Set(done);
  const notedSet = new Set(reflections.keys());
  const statusOf = (day: number) => dayStatus(day, todayDay, doneSet, notedSet);
  const percent = completionPercent(done.length, days.length);
  const prefs = mine.preferences;
  // The calendar: three weeks back, two ahead, within the plan.
  const calendar = Array.from({ length: 35 }, (_, index) => todayDay - 20 + index).filter((day) => day >= 1 && day <= days.length);
  const cell: Record<DayStatus, string> = {
    completed: "border-success bg-success text-white",
    inProgress: "border-brand bg-surface text-neutral-900",
    missed: "border-neutral-400 border-dashed bg-surface text-neutral-600",
    notStarted: "border-neutral-200 bg-surface text-neutral-600",
  };
  const todays = days.find((day) => day.day_number === todayDay) ?? null;
  const toPickUp = days.filter((day) => day.day_number < todayDay && !isDone(day.day_number)).slice(-7).reverse();
  const reading = (day: { day_number: number; reference: string; note: string | null; reflection_question?: string | null; prayer_point?: string | null; devotional?: string | null }, main: boolean) => (
    <div key={day.day_number} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <p className="text-body-sm text-neutral-600">
          {t("day", { number: day.day_number })} · {formatLongDate(dayDate(plan.starts_on, day.day_number), locale, "UTC")}
        </p>
        <p className={main ? "text-h2 font-semibold text-neutral-900" : "text-body font-semibold text-neutral-900"}>{day.reference}</p>
        {day.note && <p className="text-body text-neutral-600">{day.note}</p>}
        {main && plan.translation && <p className="text-body-sm text-neutral-600">{t("translation", { name: plan.translation })}</p>}
      </div>
      {main && day.devotional && (
        <div className="flex flex-col gap-1 rounded-md border border-neutral-200 p-3">
          <p className="text-body-sm font-semibold text-neutral-900">{t("devotional")}</p>
          <p className="text-body whitespace-pre-line text-neutral-900">{day.devotional}</p>
        </div>
      )}
      {main && day.reflection_question && (
        <p className="text-body text-neutral-900">
          <span className="font-semibold">{t("question")}</span> {day.reflection_question}
        </p>
      )}
      {main && day.prayer_point && (
        <p className="text-body text-neutral-900">
          <span className="font-semibold">{t("prayer")}</span> {day.prayer_point}
        </p>
      )}
      {isDone(day.day_number) ? (
        <div>
          <Badge tone="success" icon="check">
            {t("done")}
          </Badge>
        </div>
      ) : (
        <ActionForm action={completeDay.bind(null, enrollment.id, day.day_number)} labels={formLabels} submitLabel={t("finish")} variant={main ? "primary" : "secondary"} connected quiet />
      )}
    </div>
  );

  return (
    <>
      <PageHeader eyebrow={t("title")} title={plan.title} actions={back} />
      {mine.ownPace && bibleApp}
      <Panel>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5">
          <StatTile label={t("streak")} value={formatNumber(mine.streak, locale)} noDataLabel="—" />
          <StatTile label={t("total")} value={`${formatNumber(done.length, locale)} / ${formatNumber(days.length, locale)}`} noDataLabel="—" />
        </dl>
        <div className="flex flex-col gap-1">
          <div className="h-3 w-full overflow-hidden rounded-full bg-neutral-200" role="img" aria-label={t("progress", { percent })}>
            <div className="h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />
          </div>
          <p className="text-body-sm text-neutral-600">{t("progress", { percent })}</p>
        </div>
        {calendar.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-body-sm font-semibold text-neutral-900">{t("calendar")}</p>
            <ol className="grid grid-cols-7 gap-1.5">
              {calendar.map((day) => {
                const status = statusOf(day);
                return (
                  <li key={day} className={`flex aspect-square flex-col items-center justify-center rounded-md border text-caption tabular-nums ${cell[status]} ${day === todayDay ? "ring-2 ring-brand ring-offset-1" : ""}`}>
                    <span aria-hidden="true">{mine.ownPace ? day : Number(dayDate(plan.starts_on, day).slice(8))}</span>
                    {status === "completed" && <Icon name="check" className="size-3" />}
                    <span className="sr-only">
                      {formatLongDate(dayDate(plan.starts_on, day), locale, "UTC")} : {t(`statuses.${status}`)}
                    </span>
                  </li>
                );
              })}
            </ol>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-neutral-600">
              {(["completed", "inProgress", "missed", "notStarted"] as const).map((status) => (
                <li key={status} className="flex items-center gap-1.5">
                  <span aria-hidden="true" className={`size-3 rounded-sm border ${cell[status]}`} />
                  {t(`statuses.${status}`)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>

      <Panel title={mine.ownPace ? t("next") : t("today")}>
        {todayDay < 1 ? (
          <Notice tone="info">{t("notStarted", { date: formatLongDate(plan.starts_on, locale, "UTC") })}</Notice>
        ) : !todays ? (
          <Notice tone="success">{t("finished")}</Notice>
        ) : (
          <>
            {reading(todays, true)}
            <ActionForm action={saveReflection.bind(null, enrollment.id, todays.day_number)} labels={formLabels} submitLabel={t("reflection.save")} variant="secondary" connected quiet>
              <Textarea id="body" name="body" rows={4} label={t("reflection.label")} helper={t("reflection.private")} defaultValue={reflections.get(todays.day_number) ?? ""} maxLength={2000} />
            </ActionForm>
          </>
        )}
      </Panel>

      {toPickUp.length > 0 && (
        <Panel title={t("pickUp.title")} description={t("pickUp.body")}>
          <div className="flex flex-col divide-y divide-neutral-200 [&>*]:py-4 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">{toPickUp.map((day) => reading(day, false))}</div>
        </Panel>
      )}

      {words(mine.words)}

      {mine.history.length > 0 && (
        <Panel title={t("history.title")}>
          <ol className="flex flex-col divide-y divide-neutral-200">
            {mine.history.map((row) => (
              <li key={row.day_number} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                <span className="text-body text-neutral-900">
                  {t("day", { number: row.day_number })} · {days.find((day) => day.day_number === row.day_number)?.reference ?? ""}
                </span>
                <span className="text-body-sm text-neutral-600">{t("history.on", { date: formatLongDate(row.completed_at.slice(0, 10), locale, "UTC") })}</span>
              </li>
            ))}
          </ol>
        </Panel>
      )}

      <Panel title={t("preferences.title")} description={t("preferences.body")}>
        <ActionForm action={savePreferences} labels={formLabels} submitLabel={t("preferences.save")} variant="secondary" connected>
          <Checkbox id="auto_messages" name="auto_messages" label={t("preferences.auto")} helper={t("preferences.autoHelper")} defaultChecked={prefs?.auto_messages ?? true} />
          <Input id="reminder_time" name="reminder_time" type="time" label={t("preferences.time")} helper={t("preferences.timeHelper")} optionalLabel={t("preferences.optional")} defaultValue={prefs?.reminder_time?.slice(0, 5) ?? ""} />
          <Checkbox id="channel_email" name="channel_email" label={t("preferences.email")} defaultChecked={prefs?.channel_email ?? false} />
          <Checkbox id="channel_whatsapp" name="channel_whatsapp" label={t("preferences.whatsapp")} defaultChecked={prefs?.channel_whatsapp ?? false} />
          <Checkbox id="channel_push" name="channel_push" label={t("preferences.push")} defaultChecked={prefs?.channel_push ?? false} />
        </ActionForm>
        <p className="text-body-sm text-neutral-600">{t("preferences.note")}</p>
      </Panel>

      <div>{formation}</div>

      <Panel title={t("sharing.title")} description={enrollment.share_progress ? t("sharing.on") : t("sharing.off")}>
        <ActionForm action={setSharing.bind(null, enrollment.id, !enrollment.share_progress)} labels={formLabels} submitLabel={enrollment.share_progress ? t("sharing.stop") : t("sharing.start")} variant="secondary" connected quiet />
        <p className="text-body-sm text-neutral-600">{t("sharing.note")}</p>
      </Panel>
    </>
  );
}
