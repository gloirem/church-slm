import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { Select, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { writeNews } from "@/modules/interviews/followup-actions";
import { isLate } from "@/modules/interviews/followup-model";
import { loadMyEntrusted } from "@/modules/interviews/followup-queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn, whatsappLink } from "@/modules/members/celebrations";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("entrusted");
  return { title: t("title") };
}

/** The people a pastor entrusted to me: whom to reach, what is asked, and the news I send back. */
export default async function MyEntrustedPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("entrusted"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const rows = await loadMyEntrusted(access);
  if (!rows) return (<><PageHeader title={t("title")} /><Notice tone="error">{t("failed")}</Notice></>);
  const today = todayIn(church.timeZone);
  const open = rows.filter((row) => row.status === "open");
  const closed = rows.filter((row) => row.status !== "open");
  const day = (value: string) => formatLongDate(value.slice(0, 10), locale, "UTC");
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {open.length === 0 && <EmptyState title={t("none")} description={t("noneBody")} />}
      {open.map((row) => {
        const wa = whatsappLink(row.phone, "");
        const late = isLate(row, today);
        return (
          <Panel key={row.id} title={row.name} description={t("by", { name: row.by, date: day(row.created_at) })}>
            <div className="flex flex-wrap gap-1.5 empty:hidden">
              {row.need && <Badge tone="brand">{row.need}</Badge>}
              {row.due_on && <Badge tone={late ? "danger" : "info"}>{t(late ? "late" : "due", { date: day(row.due_on) })}</Badge>}
            </div>
            <p className="border-l-2 border-brand pl-3 text-body whitespace-pre-line text-neutral-900">{row.instruction}</p>
            {row.district && <p className="flex items-center gap-2 text-body-sm text-neutral-700"><Icon name="pin" className="size-4 shrink-0" />{row.district}</p>}
            {row.phone ? (
              <div className="flex flex-wrap gap-2">
                <a href={`tel:${row.phone.replace(/[^\d+]/g, "")}`} className={buttonClasses("secondary")}><Icon name="phone" className="size-4" />{t("call", { phone: row.phone })}</a>
                {wa && <a href={wa} target="_blank" rel="noreferrer" className={buttonClasses("secondary")}><Icon name="chat" className="size-4" />WhatsApp</a>}
              </div>
            ) : (
              <p className="text-body-sm text-neutral-600">{t("noPhone")}</p>
            )}
            {row.news.length > 0 && (
              <ul className="flex flex-col gap-2" aria-label={t("news")}>
                {row.news.map((entry) => (
                  <li key={entry.id} className={cn("rounded-xl p-3 text-body-sm", entry.mine ? "bg-neutral-50" : "bg-brand-soft")}>
                    <p className="whitespace-pre-line text-neutral-900">{entry.body}</p>
                    <p className="mt-1 text-caption text-neutral-600">{entry.mine ? t("me") : entry.by}, {day(entry.at)}</p>
                  </li>
                ))}
              </ul>
            )}
            <ActionForm action={writeNews.bind(null, row.id, null)} labels={formLabels} submitLabel={t("send")} connected resetOnSuccess>
              <Textarea id={`news_${row.id}`} name="body" rows={3} label={t("write")} placeholder={t("placeholder")} maxLength={2000} />
              <Select id={`step_${row.id}`} name="step" label={t("where")} defaultValue="">
                <option value="">{t("steps.open")}</option>
                <option value="done">{t("steps.done")}</option>
                <option value="returned">{t("steps.returned")}</option>
              </Select>
            </ActionForm>
          </Panel>
        );
      })}
      {closed.length > 0 && (
        <Panel title={t("closed")}>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {closed.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                <span className="text-body font-medium text-neutral-900">{row.name}</span>
                <Badge tone={row.status === "done" ? "success" : "neutral"}>{t(`steps.${row.status}`)}</Badge>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <p className="flex items-start gap-2 text-body-sm text-neutral-600"><Icon name="eyeOff" className="mt-0.5 size-4 shrink-0" />{t("discreet")}</p>
    </>
  );
}
