import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Badge, type Tone } from "@/components/ui/status-chip";
import { formatShortDate, formatTime } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getCmsAccess } from "@/modules/cms/access";
import { ActionForm } from "@/modules/cms/action-form";
import { updateInquiry } from "@/modules/cms/actions";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cms.areas");
  return { title: t("inquiries") };
}

const STATUSES = ["new", "in_progress", "closed"] as const;
const TONES: Record<string, Tone> = { new: "warning", in_progress: "info", closed: "neutral" };
const LINK = "font-medium text-brand underline underline-offset-4";

export default async function InquiriesPage() {
  const [church, locale, t, formLabels] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("cms"),
    getFormLabels(),
  ]);
  const access = await getCmsAccess(church.slug);
  if (!access.can("inquiries.view")) return <NoAccess />;
  const inquiries = await access.source.inquiries();
  const canManage = access.can("inquiries.manage");

  return (
    <>
      <PageHeader title={t("areas.inquiries")} description={t("overview.about.inquiries")} />
      {inquiries.length === 0 && <EmptyState title={t("inquiries.empty")} description={t("inquiries.emptyBody")} />}
      {inquiries.map((inquiry) => (
        <Panel key={inquiry.id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-h3 font-semibold">{inquiry.name}</h2>
              <p className="text-body-sm text-neutral-600">
                <time dateTime={inquiry.created_at}>
                  {formatShortDate(inquiry.created_at, locale, church.timeZone)} ·{" "}
                  {formatTime(inquiry.created_at, locale, church.timeZone)}
                </time>
                {inquiry.preferred_locale && ` · ${inquiry.preferred_locale.toUpperCase()}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge tone="brand">{t(`inquiries.kinds.${inquiry.kind}`)}</Badge>
              <Badge tone={TONES[inquiry.status]}>{t(`inquiries.statuses.${inquiry.status}`)}</Badge>
            </div>
          </div>
          {inquiry.message && <p className="text-body whitespace-pre-line text-neutral-900">{inquiry.message}</p>}
          <ul className="flex flex-wrap gap-x-6 gap-y-1 text-body-sm">
            {inquiry.phone && (
              <li>
                <a href={`tel:${inquiry.phone.replace(/[^+\d]/g, "")}`} className={LINK}>
                  {inquiry.phone}
                </a>
              </li>
            )}
            {inquiry.email && (
              <li>
                <a href={`mailto:${inquiry.email}`} className={LINK}>
                  {inquiry.email}
                </a>
              </li>
            )}
          </ul>
          {canManage && (
            <ActionForm
              action={updateInquiry.bind(null, inquiry.id)}
              labels={formLabels}
              submitLabel={t("inquiries.update")}
              variant="secondary"
              connected={access.connected}
              className="border-t border-neutral-200 pt-4"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Select id={`status-${inquiry.id}`} name="status" label={t("inquiries.status")} defaultValue={inquiry.status}>
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {t(`inquiries.statuses.${status}`)}
                    </option>
                  ))}
                </Select>
                <Select id={`assign-${inquiry.id}`} name="assign" label={t("inquiries.handler")} defaultValue="keep">
                  <option value="keep">
                    {inquiry.handled_by
                      ? inquiry.handled_by === access.userId
                        ? t("inquiries.handledByMe")
                        : t("inquiries.handledByOther")
                      : t("inquiries.unassigned")}
                  </option>
                  {inquiry.handled_by !== access.userId && <option value="me">{t("inquiries.assignMe")}</option>}
                  {inquiry.handled_by && <option value="none">{t("inquiries.release")}</option>}
                </Select>
              </div>
            </ActionForm>
          )}
        </Panel>
      ))}
    </>
  );
}
