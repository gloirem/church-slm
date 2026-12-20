import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Textarea } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { MEMBER_HOME } from "@/modules/portal/model";
import { checkInStep, joinProgramme, leaveProgramme } from "@/modules/reading/actions";
import { DEVOTIONAL_KINDS, FORMATION_KINDS, oneOfKind, todayIn } from "@/modules/reading/model";
import { loadMyFormation } from "@/modules/reading/queries";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("portal.formation");
  return { title: t("title") };
}

/** The member's formation: the church's devotionals and the programmes they chose to follow. Their check-ins and notes are theirs alone. */
export default async function MyFormationPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("portal.formation"), getFormLabels()]);
  await connection();
  const today = todayIn(church.timeZone);
  const mine = await loadMyFormation(church.slug, locale);
  if (mine.state === "preview" || mine.state === "signedOut") return null;
  const back = (
    <Link href={MEMBER_HOME} className={buttonClasses("secondary")}>
      {t("back")}
    </Link>
  );
  if (mine.state === "noRecord") {
    return (
      <>
        <PageHeader title={t("title")} actions={back} />
        <EmptyState title={t("noRecord")} />
      </>
    );
  }
  const devotionals = mine.devotionals.filter((item) => item.publish_on <= today).slice(0, 10);

  return (
    <>
      <PageHeader title={t("title")} description={t("body")} actions={back} />

      <Panel title={t("devotionals.title")}>
        {devotionals.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("devotionals.none", { church: church.name })}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {devotionals.map((item, index) => (
              <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                <details open={index === 0}>
                  <summary className="cursor-pointer">
                    <span className="text-body font-semibold text-neutral-900">{item.title}</span>
                    <span className="block text-body-sm text-neutral-600">
                      {t(`devotionals.kinds.${oneOfKind(DEVOTIONAL_KINDS, item.kind, "daily")}`)} · {formatLongDate(item.publish_on, locale, "UTC")}
                      {item.scripture_ref && ` · ${item.scripture_ref}`}
                    </span>
                  </summary>
                  <div className="mt-3 flex flex-col gap-3">
                    {item.body && <p className="text-body whitespace-pre-line text-neutral-900">{item.body}</p>}
                    {item.reflection_questions && (
                      <div className="flex flex-col gap-1">
                        <p className="text-body-sm font-semibold text-neutral-900">{t("devotionals.questions")}</p>
                        <p className="text-body whitespace-pre-line text-neutral-900">{item.reflection_questions}</p>
                      </div>
                    )}
                    {(item.audio_url || item.video_url) && (
                      <p className="flex flex-wrap gap-3">
                        {item.audio_url && (
                          <a href={item.audio_url} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary")}>
                            {t("devotionals.listen")}
                          </a>
                        )}
                        {item.video_url && (
                          <a href={item.video_url} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary")}>
                            {t("devotionals.watch")}
                          </a>
                        )}
                      </p>
                    )}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {mine.programmes.length === 0 ? (
        <Panel title={t("programmes.title")}>
          <p className="text-body-sm text-neutral-600">{t("programmes.none", { church: church.name })}</p>
        </Panel>
      ) : (
        mine.programmes.map((programme) => {
          const done = programme.steps.filter((step) => step.checkin).length;
          return (
            <Panel key={programme.id} title={programme.title} description={programme.description ?? undefined}>
              <p className="text-body-sm text-neutral-600">
                {t(`programmes.kinds.${oneOfKind(FORMATION_KINDS, programme.kind, "prayer")}`)}
                {programme.starts_on && ` · ${formatLongDate(programme.starts_on, locale, "UTC")}`}
                {programme.ends_on && ` – ${formatLongDate(programme.ends_on, locale, "UTC")}`}
                {programme.participantId && ` · ${t("programmes.progress", { done, total: programme.steps.length })}`}
              </p>
              {!programme.participantId ? (
                <>
                  <ol className="flex list-decimal flex-col gap-1 pl-5 text-body text-neutral-900">
                    {programme.steps.map((step) => (
                      <li key={step.id}>{step.title}</li>
                    ))}
                  </ol>
                  <ActionForm action={joinProgramme.bind(null, programme.id)} labels={formLabels} submitLabel={t("programmes.join")} connected quiet />
                  <p className="text-body-sm text-neutral-600">{t("programmes.joinNote")}</p>
                </>
              ) : (
                <>
                  <ol className="flex flex-col divide-y divide-neutral-200">
                    {programme.steps.map((step, index) => (
                      <li key={step.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                        <p className="text-body font-medium text-neutral-900">
                          {index + 1}. {step.title}
                        </p>
                        {step.instructions && <p className="text-body whitespace-pre-line text-neutral-600">{step.instructions}</p>}
                        {step.checkin ? (
                          <>
                            <div>
                              <Badge tone="success" icon="check">
                                {t("programmes.done", { date: formatLongDate(step.checkin.done_at.slice(0, 10), locale, "UTC") })}
                              </Badge>
                            </div>
                            {step.checkin.note && <p className="text-body-sm text-neutral-600">{step.checkin.note}</p>}
                          </>
                        ) : (
                          <ActionForm action={checkInStep.bind(null, programme.participantId ?? "", step.id)} labels={formLabels} submitLabel={t("programmes.checkIn")} variant="secondary" connected quiet>
                            <Textarea id={`n_${step.id}`} name="note" rows={2} label={t("programmes.note")} helper={t("programmes.notePrivate")} optionalLabel={t("programmes.optional")} maxLength={1000} />
                          </ActionForm>
                        )}
                      </li>
                    ))}
                  </ol>
                  <ActionForm action={leaveProgramme.bind(null, programme.participantId)} labels={formLabels} submitLabel={t("programmes.leave")} variant="ghost" confirm={t("programmes.leaveConfirm")} connected quiet />
                </>
              )}
            </Panel>
          );
        })
      )}
    </>
  );
}
