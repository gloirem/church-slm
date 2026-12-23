import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { getCurrentChurch } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { Checkbox, getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { saveMobileNumber } from "@/modules/finance/mobile-actions";
import { isOperator, OPERATOR_NAMES, OPERATORS, spacedPhone } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { loadMobileNumbers } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance.mobile");
  return { title: t("title") };
}

/** The numbers on which the church receives gifts by mobile money. */
export default async function FinanceMobilePage() {
  const [church, t, f, formLabels] = await Promise.all([getCurrentChurch(), getTranslations("finance.mobile"), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.manage")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{f("preview")}</Notice>;
  await connection();
  const { numbers, branches } = await loadMobileNumbers(access);
  const branchName = new Map(branches.map((branch) => [branch.id, branch.name]));
  const fields = (id: string, row?: (typeof numbers)[number]) => (
    <>
      {row ? (
        <>
          <input type="hidden" name="branch_id" value={row.branch_id} />
          <input type="hidden" name="provider" value={row.provider} />
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Select id={`provider_${id}`} name="provider" label={t("operator")} defaultValue={OPERATORS.find((operator) => !numbers.some((item) => item.provider === operator)) ?? OPERATORS[0]}>
            {OPERATORS.map((operator) => <option key={operator} value={operator}>{OPERATOR_NAMES[operator]}</option>)}
          </Select>
          <Select id={`branch_id_${id}`} name="branch_id" label={t("branch")} defaultValue={branches[0]?.id}>
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </Select>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Input id={`phone_${id}`} name="phone" type="tel" label={t("phone")} helper={t("phoneHelp")} defaultValue={row ? spacedPhone(row.phone) : ""} autoComplete="off" required />
        <Input id={`holder_${id}`} name="holder" label={t("holder")} helper={t("holderHelp")} defaultValue={row?.holder ?? ""} maxLength={80} autoComplete="off" required />
      </div>
      <Checkbox id={`is_active_${id}`} name="is_active" label={t("active")} defaultChecked={row?.is_active ?? true} />
    </>
  );
  return (
    <>
      <PageHeader title={t("title")} description={t("body")} />
      <FinanceNav current="mobile" access={access} />
      <Notice tone="info" title={t("safeTitle")}>{t("safeBody")}</Notice>
      <Panel title={t("list")}>
        {numbers.length === 0 ? (
          <EmptyState title={t("none")} description={t("noneBody")} />
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {numbers.map((row) => (
              <li key={row.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-body font-semibold text-neutral-900">{isOperator(row.provider) ? OPERATOR_NAMES[row.provider] : row.provider}</p>
                    <p className="text-body-lg font-bold tabular-nums text-neutral-900">{spacedPhone(row.phone)}</p>
                    <p className="text-body-sm text-neutral-600">{row.holder} · {branchName.get(row.branch_id)}</p>
                  </div>
                  <Badge tone={row.is_active ? "success" : "neutral"}>{t(row.is_active ? "shown" : "hidden")}</Badge>
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("change")}</summary>
                  <ActionForm action={saveMobileNumber} labels={formLabels} submitLabel={t("save")} confirm={t("confirm")} connected className="mt-4 flex flex-col gap-4">
                    {fields(row.id, row)}
                  </ActionForm>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={t("add")}>
        <ActionForm action={saveMobileNumber} labels={formLabels} submitLabel={t("save")} connected resetOnSuccess className="flex flex-col gap-4">
          {fields("new")}
        </ActionForm>
      </Panel>
    </>
  );
}
