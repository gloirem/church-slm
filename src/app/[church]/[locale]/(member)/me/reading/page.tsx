import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { StatTile } from "@/components/ui/stat-tile";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { MEMBER_HOME } from "@/modules/portal/model";
import { completeDay, joinPlan, saveReflection, setSharing } from "@/modules/reading/actions";
import { dayDate, todayIn } from "@/modules/reading/model";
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
  const mine = await loadMyReading(church.slug, today);
  if (mine.state === "preview" || mine.state === "signedOut") return null;
  const back = (
    <Link href={MEMBER_HOME} className={buttonClasses("secondary")}>
      {t("back")}
    </Link>
  );
  const words = (list: { id: string; body: string; created_at: string }[]) =>
    list.length > 0 && (
      <Panel title={t("words.title")}>
        <ul className="flex flex-col divide-y divide-neutral-200">
          {list.map((word) => (
            <li key={word.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
              <p className="text-body text-neutral-900">{word.body}</p>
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
        {mine.plans.length === 0 ? (
          <EmptyState title={t("noPlan")} description={t("noPlanBody", { church: church.name })} />
        ) : (
          mine.plans.map((plan) => (
            <Panel key={plan.id} title={plan.title} description={plan.description ?? undefined}>
              <p className="text-body-sm text-neutral-600">{t("starts", { date: formatLongDate(plan.starts_on, locale, "UTC") })}</p>
              <ActionForm action={joinPlan.bind(null, plan.id)} labels={formLabels} submitLabel={t("join")} connected quiet />
              <p className="text-body-sm text-neutral-600">{t("joinNote")}</p>
            </Panel>
          ))
        )}
        {words(mine.words)}
      </>
    );
  }

  const { plan, enrollment, days, done, todayDay, reflections } = mine;
  const isDone = (day: number) => done.includes(day);
  const todays = days.find((day) => day.day_number === todayDay) ?? null;
  const week = Array.from({ length: 7 }, (_, index) => todayDay - 6 + index).filter((day) => day >= 1 && day <= days.length);
  const toPickUp = days.filter((day) => day.day_number < todayDay && !isDone(day.day_number)).slice(-7).reverse();
  const reading = (day: { day_number: number; reference: string; note: string | null }, main: boolean) => (
    <div key={day.day_number} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <p className="text-body-sm text-neutral-600">
          {t("day", { number: day.day_number })} · {formatLongDate(dayDate(plan.starts_on, day.day_number), locale, "UTC")}
        </p>
        <p className={main ? "text-h2 font-semibold text-neutral-900" : "text-body font-semibold text-neutral-900"}>{day.reference}</p>
        {day.note && <p className="text-body text-neutral-600">{day.note}</p>}
      </div>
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
      <Panel>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5">
          <StatTile label={t("streak")} value={formatNumber(mine.streak, locale)} noDataLabel="—" />
          <StatTile label={t("total")} value={`${formatNumber(done.length, locale)} / ${formatNumber(days.length, locale)}`} noDataLabel="—" />
        </dl>
        {week.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label={t("week")}>
            {week.map((day) => (
              <li key={day} className="flex min-w-11 flex-col items-center gap-1 rounded-md border border-neutral-200 px-2 py-1.5">
                <span className="text-caption text-neutral-600">{formatLongDate(dayDate(plan.starts_on, day), locale, "UTC").slice(0, 3)}</span>
                {isDone(day) ? <Icon name="check" className="size-4 text-success" /> : <span aria-hidden="true" className="size-3 rounded-full border-2 border-neutral-400" />}
                <span className="sr-only">{isDone(day) ? t("done") : day === todayDay ? t("todayOpen") : t("toPickUp")}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={t("today")}>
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

      <Panel title={t("sharing.title")} description={enrollment.share_progress ? t("sharing.on") : t("sharing.off")}>
        <ActionForm action={setSharing.bind(null, enrollment.id, !enrollment.share_progress)} labels={formLabels} submitLabel={enrollment.share_progress ? t("sharing.stop") : t("sharing.start")} variant="secondary" connected quiet />
        <p className="text-body-sm text-neutral-600">{t("sharing.note")}</p>
      </Panel>
    </>
  );
}
