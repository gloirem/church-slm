import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { removeWork } from "@/modules/assets/actions";
import { WorkForm } from "@/modules/assets/forms";
import { isWorkKind, meterNow } from "@/modules/assets/model";
import { editsAssets, loadPartsUsed, loadRegister } from "@/modules/assets/queries";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assets");
  return { title: t("work.title") };
}

/** Records what was done, or what no longer works: `?plan=` for a planned job, `?id=` to open one, `?kind=` for a new one. */
export default async function AssetWorkPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query, church, t, formLabels] = await Promise.all([params, searchParams, getCurrentChurch(), getTranslations("assets"), getFormLabels()]);
  await connection();
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  if (!editsAssets(access)) return <NoAccess />;
  const register = await loadRegister(access);
  const asset = register.assets.find((row) => row.id === id);
  if (!asset) return <Notice tone="info">{t("notFound")} <Link href="/app/assets" className="font-semibold text-link">{t("back")}</Link></Notice>;
  const work = register.works.find((row) => row.id === query.id && row.asset_id === id) ?? null;
  const plans = register.plans.filter((plan) => plan.asset_id === id);
  const plan = plans.find((row) => row.id === (work ? work.plan_id : query.plan)) ?? null;
  const used = work ? await loadPartsUsed(access, work.id) : [];
  const parts = register.parts.filter((part) => !part.asset_id || part.asset_id === id || used.some((row) => row.part_id === part.id));
  const breakdown = query.kind === "repair" && !plan;
  const draft = { kind: plan ? ("preventive" as const) : isWorkKind(query.kind) ? query.kind : ("preventive" as const), status: breakdown ? ("reported" as const) : ("done" as const), description: plan?.label ?? "", provider: plan?.lead ?? asset.lead ?? "" };
  const sent = work && register.needs.some((need) => need.need_key === `intervention:${work.id}` && need.status === "sent");
  return (
    <>
      <p className="text-body-sm"><Link href={`/app/assets/${id}`} className="font-semibold text-link">← {asset.name}</Link></p>
      <PageHeader title={work ? t("work.title") : breakdown ? t("report.title") : plan ? t("markDone") : t("newWork")} description={`${asset.reference} · ${asset.name}`} />
      <Panel className="max-w-3xl">
        {sent && <Notice tone="info">{t("askedFinance")}</Notice>}
        <WorkForm asset={asset} work={work} plan={plan} plans={plans} parts={parts} used={used} meter={meterNow(asset, register)} today={todayIn(church.timeZone)} draft={draft} formLabels={formLabels} />
        {work && !sent && <ActionForm action={removeWork.bind(null, work.id)} labels={formLabels} submitLabel={t("remove")} variant="danger" connected quiet confirm={t("work.removeConfirm")} redirectTo={`/app/assets/${id}`} />}
      </Panel>
    </>
  );
}
