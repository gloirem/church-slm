import { getTranslations } from "next-intl/server";
import { HBars, Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { formatDayAndMonth, formatNumber } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import { addResource, setOnlineForm, setResourceActive } from "./actions";
import type { loadDigital } from "./extension-queries";
import { LANGUAGES, REFERRAL_SOURCES, RESOURCE_KINDS } from "./model";

type Data = NonNullable<Awaited<ReturnType<typeof loadDigital>>>;
type Labels = Parameters<typeof ActionForm>[0]["labels"];

/** Digital evangelism: online answer forms per campaign, where answers come from, and the content library. */
export async function DigitalView({ access, data, year, locale, today, formLabels, origin }: { access: MembersAccess; data: Data; year: number; locale: Locale; today: string; formLabels: Labels; origin: string }) {
  const t = await getTranslations("evangelism");
  const manageBranches = access.branchesFor("evangelism.manage");
  const canManage = manageBranches.length > 0;
  const day = (value: string) => formatDayAndMonth(value, locale);
  const campaignTitle = new Map(data.campaigns.map((row) => [row.id, row.title]));
  const sources = REFERRAL_SOURCES.map((key) => [key, data.bySource[key] ?? 0] as const).filter(([, value]) => value > 0);

  return (
    <>
      {data.online !== null && (
        <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
          <dl className="grid grid-cols-1 gap-3 [&>*]:min-w-0">
            <Kpi label={t("digital.online", { year })} value={formatNumber(data.online, locale)} note={t("digital.onlineNote")} />
          </dl>
          <Panel title={t("digital.sources")} description={t("digital.sourcesBody")} className="xl:col-span-2">
            {sources.length === 0 ? <p className="text-body-sm text-neutral-600">{t("digital.noSources")}</p> : <HBars rows={sources.map(([key, value]) => ({ label: t(`sources.${key}`), value }))} format={(value) => formatNumber(value, locale)} />}
          </Panel>
        </div>
      )}

      <Panel title={t("digital.forms")} description={t("digital.formsBody")}>
        <Notice tone="info">{t("digital.formsPrivacy")}</Notice>
        {data.campaigns.length === 0 ? <p className="text-body-sm text-neutral-600">{t("digital.noCampaigns")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.campaigns.map((row) => {
              const manage = manageBranches.some((branch) => branch.id === row.branch_id);
              const open = row.online_form && row.status === "approved" && row.starts_on <= today && row.ends_on >= today;
              const url = row.public_code ? `${origin}/${locale}/respond/${row.public_code}` : null;
              return (
                <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <span className="block font-medium text-neutral-900">{row.title}</span>
                    <span className="text-caption text-neutral-600">{t(`categories.${row.category}`)} · {day(row.starts_on)} – {day(row.ends_on)}</span>
                    {row.online_form && url && <span className="mt-1 block break-all text-caption text-primary-700"><a href={url} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">{url}</a></span>}
                  </div>
                  <span className="flex flex-wrap items-center gap-1">
                    <Badge tone={open ? "success" : row.online_form ? "warning" : "neutral"}>{open ? t("digital.formOpen") : row.online_form ? t("digital.formOutside") : t("digital.formOff")}</Badge>
                    {manage && row.status === "approved" && (
                      <ActionForm action={setOnlineForm.bind(null, row.id, !row.online_form)} labels={formLabels} submitLabel={row.online_form ? t("digital.closeForm") : t("digital.openForm")} variant={row.online_form ? "ghost" : "secondary"} connected quiet />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel title={t("library.title")} description={t("library.body")}>
        {data.resources.length === 0 ? <p className="text-body-sm text-neutral-600">{t("library.none")}</p> : (
          <ul className="grid gap-3 md:grid-cols-2">
            {data.resources.map((row) => (
              <li key={row.id} className={`rounded-md border border-neutral-200 p-3 text-body-sm ${row.active ? "" : "opacity-60"}`}>
                <p className="font-medium text-neutral-900">
                  <a href={row.url} target="_blank" rel="noreferrer" className="hover:text-primary-700">{row.title}</a>
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  <Badge tone="info">{t(`resourceKinds.${row.kind}`)}</Badge>
                  {row.language && <Badge>{t(`languages.${row.language}`)}</Badge>}
                  {row.campaign_id && campaignTitle.get(row.campaign_id) && <Badge>{campaignTitle.get(row.campaign_id)}</Badge>}
                  {!row.active && <Badge>{t("library.archived")}</Badge>}
                </div>
                {row.description && <p className="mt-1 text-neutral-700">{row.description}</p>}
                {canManage && (
                  <div className="mt-2">
                    <ActionForm action={setResourceActive.bind(null, row.id, !row.active)} labels={formLabels} submitLabel={row.active ? t("library.archive") : t("library.restore")} variant="ghost" connected quiet />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManage && (
          <details>
            <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("library.add")}</summary>
            <ActionForm action={addResource} labels={formLabels} submitLabel={t("library.addSubmit")} variant="secondary" connected resetOnSuccess>
              <div className="grid gap-3 md:grid-cols-3">
                <Input id="rs_title" name="title" label={t("fields.title")} minLength={2} maxLength={160} required className="md:col-span-2" />
                <Select id="rs_kind" name="kind" label={t("library.kind")} defaultValue="video">
                  {RESOURCE_KINDS.map((kind) => <option key={kind} value={kind}>{t(`resourceKinds.${kind}`)}</option>)}
                </Select>
                <Input id="rs_url" name="url" type="url" label={t("library.url")} placeholder="https://" maxLength={600} required className="md:col-span-2" />
                <Select id="rs_lang" name="language" label={t("field.language")} defaultValue="">
                  <option value="">—</option>
                  {LANGUAGES.map((language) => <option key={language} value={language}>{t(`languages.${language}`)}</option>)}
                </Select>
                <Select id="rs_camp" name="campaign_id" label={t("field.campaign")} defaultValue="" className="md:col-span-3">
                  <option value="">—</option>
                  {data.campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.title}</option>)}
                </Select>
              </div>
              <Textarea id="rs_desc" name="description" label={t("fields.description")} maxLength={1000} rows={2} />
            </ActionForm>
          </details>
        )}
      </Panel>
    </>
  );
}
