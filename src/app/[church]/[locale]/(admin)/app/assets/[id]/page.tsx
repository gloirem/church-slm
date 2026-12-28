import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { removeAsset, removePlan } from "@/modules/assets/actions";
import { AssetPhoto } from "@/modules/assets/client";
import { AssetForm, PlanForm, ReadingForm } from "@/modules/assets/forms";
import { bought, isAway, KIND_DEFAULTS, planStatus, readingsOf, sumMoney, valueToday } from "@/modules/assets/model";
import { editsAssets, loadAssetPhoto, loadDepartments, loadRegister, seesAssets } from "@/modules/assets/queries";
import { assetTexts } from "@/modules/assets/texts";
import { MeterSummary, PLAN_TONES, ReadingList, STATE_TONES, workHref, WorkList, type AssetView } from "@/modules/assets/views";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { loadBranchChoices } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assets");
  return { title: t("one") };
}

/** One asset: what it is, what it is worth, how it is kept working, what happened to it. */
export default async function AssetPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, church, locale, formLabels] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getFormLabels()]);
  const x = await assetTexts(locale);
  await connection();
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{x.t("preview")}</Notice>;
  if (!seesAssets(access)) return <NoAccess />;
  const [register, photo, branches, departments] = await Promise.all([loadRegister(access), loadAssetPhoto(access, id), loadBranchChoices(access), loadDepartments(access)]);
  const asset = register.assets.find((row) => row.id === id);
  if (!asset) return <Notice tone="info">{x.t("notFound")} <Link href="/app/assets?tab=register" className="font-semibold text-link">{x.t("back")}</Link></Notice>;
  const today = todayIn(church.timeZone);
  const canEdit = editsAssets(access);
  const view: AssetView = { register, x, today, locale, formLabels, canEdit, canSend: access.can("logistics.manage"), branches };
  const plans = register.plans.filter((plan) => plan.asset_id === id);
  const works = register.works.filter((work) => work.asset_id === id && work.status !== "cancelled");
  const readings = readingsOf(register, id);
  const life = asset.life_years ?? KIND_DEFAULTS[asset.kind].life;
  const facts = ([
    ["branch", branches.find((branch) => branch.id === asset.branch_id)?.name], ["location", asset.location], ["department", departments.find((row) => row.id === asset.ministry_id)?.name], ["lead", asset.lead], ["brand", asset.brand], ["model", asset.model],
    ["serial", asset.serial], ["quantity", String(asset.quantity)], ["acquiredOn", asset.acquired_on && x.day(asset.acquired_on)], ["value", asset.value ? x.money(bought(asset), asset.currency) : null],
    ["valueToday", asset.value && asset.acquired_on ? `${x.money(valueToday(asset, today), asset.currency)} (${x.t("form.lifeOf", { years: life })})` : null], ["supplier", asset.supplier], ["warranty", asset.warranty_until && x.day(asset.warranty_until)], ["power", asset.power],
    ["tank", asset.tank_litres ? `${x.number(asset.tank_litres)}\u00a0L` : null], ["spent", works.some((work) => work.cost) ? x.total(sumMoney(works, (work) => work.cost ?? 0)) : null],
  ] as const).filter(([, value]) => value);
  return (
    <>
      <p className="text-body-sm print:hidden"><Link href="/app/assets?tab=register" className="font-semibold text-link">← {x.t("back")}</Link></p>
      <PageHeader title={asset.name} description={`${asset.reference} · ${x.t(`kinds.${asset.kind}`)}`} actions={canEdit ? <><Link href={workHref(id, { kind: "repair" })} className={buttonClasses("secondary")}>{x.t("report.title")}</Link><Link href={workHref(id, { kind: "preventive" })} className={buttonClasses("primary")}>{x.t("newWork")}</Link></> : undefined} />
      <div className="flex flex-wrap gap-2"><Badge tone={STATE_TONES[asset.state]}>{x.t(`states.${asset.state}`)}</Badge></div>
      <div className="grid gap-6 xl:grid-cols-2 xl:items-start [&>*]:min-w-0">
        <div className="flex flex-col gap-6">
          <Panel title={x.t("sheetTitle")}>
            <AssetPhoto assetId={id} photo={photo} name={asset.name} canEdit={canEdit} labels={{ add: x.t("photo.add"), change: x.t("photo.change"), remove: x.t("photo.remove"), saving: x.t("photo.saving"), failed: x.t("photo.failed"), removeConfirm: x.t("photo.removeConfirm") }} />
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {facts.map(([key, value]) => <div key={key} className="min-w-0"><dt className="text-body-sm text-neutral-600">{x.t(`form.${key}`)}</dt><dd className="text-body break-words text-neutral-900">{value}</dd></div>)}
            </dl>
            {asset.description && <div><p className="text-body-sm text-neutral-600">{x.t("form.notes")}</p><p className="text-body whitespace-pre-line text-neutral-900">{asset.description}</p></div>}
            {canEdit && (
              <details className="print:hidden">
                <summary className="w-max cursor-pointer py-2 text-body-sm font-semibold text-link">{x.t("editSheet")}</summary>
                <div className="flex flex-col gap-5 pt-3">
                  <AssetForm key={`${asset.state}${readings.length > 0}`} asset={asset} hasReadings={readings.length > 0} branches={branches} departments={departments} formLabels={formLabels} />
                  <ActionForm action={removeAsset.bind(null, id)} labels={formLabels} submitLabel={x.t("delete")} variant="danger" connected quiet confirm={x.t("deleteConfirm", { name: asset.name })} redirectTo="/app/assets?tab=register" />
                </div>
              </details>
            )}
          </Panel>
          {asset.meter_unit && (
            <Panel title={x.t("tabs.meters")}>
              <MeterSummary view={view} asset={asset} />
              <Link href={`/app/assets/${id}/sheet`} className={buttonClasses("secondary", "self-start print:hidden")}>{x.t("sheet.open")}</Link>
              {canEdit && !isAway(asset.state) && (
                <details className="print:hidden">
                  <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{x.t("meters.add")}</summary>
                  <div className="pt-2"><ReadingForm asset={asset} reading={null} last={readings.at(-1) ?? null} today={today} formLabels={formLabels} /></div>
                </details>
              )}
              <ReadingList view={view} asset={asset} max={6} />
            </Panel>
          )}
        </div>
        <div className="flex flex-col gap-6">
          <Panel title={x.t("tabs.upkeep")}>
            {plans.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{x.t("plan.none")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {plans.map((plan) => {
                  const status = planStatus(plan, asset, register, today);
                  return (
                    <li key={plan.id} className="flex flex-col gap-1.5 py-3">
                      <p className="text-body font-medium text-neutral-900">{plan.label}</p>
                      <p className="text-body-sm text-neutral-600">{[x.rhythm(plan, asset), plan.last_on ? x.t("lastTime", { date: x.day(plan.last_on) }) : x.t("neverDone"), plan.lead].filter(Boolean).join(" · ")}</p>
                      <span>{!plan.active && !plan.done_on ? <Badge tone="neutral">{x.t("plan.stopped")}</Badge> : <Badge tone={PLAN_TONES[status.tone]}>{x.status(status, asset)}</Badge>}</span>
                      {canEdit && (
                        <div className="flex flex-wrap items-start gap-x-6 print:hidden">
                          {plan.active && !plan.done_on && <Link href={workHref(id, { plan: plan.id })} className="py-1 text-body-sm font-semibold text-link">{x.t("markDone")}</Link>}
                          <details className="open:w-full">
                            <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{x.t("edit")}</summary>
                            <div className="flex flex-col gap-3 py-2">
                              <PlanForm key={plan.last_on} asset={asset} plan={plan} formLabels={formLabels} />
                              <ActionForm action={removePlan.bind(null, plan.id)} labels={formLabels} submitLabel={x.t("remove")} variant="ghost" connected quiet confirm={x.t("plan.removeConfirm", { label: plan.label })} />
                            </div>
                          </details>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {canEdit && (
              <details className="print:hidden">
                <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{x.t("plan.new")}</summary>
                <div className="pt-2"><PlanForm asset={asset} plan={null} formLabels={formLabels} /></div>
              </details>
            )}
          </Panel>
          <Panel title={x.t("history")}><WorkList view={view} assetId={id} /></Panel>
          {access.can("governance.view") && <Link href={`/app/governance?tab=assets&asset=${id}`} className="w-max text-body-sm font-semibold text-link">{x.t("openTitles")}</Link>}
        </div>
      </div>
    </>
  );
}
