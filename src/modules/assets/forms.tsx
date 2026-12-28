import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Checkbox } from "@/modules/cms/ui";
import { CURRENCIES } from "@/modules/finance/model";
import { saveAsset, savePart, savePlan, saveReading, saveWork } from "./actions";
import { KIND_DEFAULTS, KINDS, OIL_LEVELS, PART_UNITS, STATES, UNITS, USAGES, USUAL_JOBS, WORK_KINDS, WORK_STATUSES, type Asset, type Part, type Plan, type Reading, type Work, type WorkKind, type WorkStatus } from "./model";

const shown = (value: number | string | null | undefined) => (value === null || value === undefined ? "" : String(value));
type Choice = { id: string; name: string };
const options = (rows: Choice[]) => rows.map((row) => <option key={row.id} value={row.id}>{row.name}</option>);

function AmountFields({ id, name, label, currencyLabel, amount, currency, helper }: { id: string; name: string; label: string; currencyLabel: string; amount: number | null | undefined; currency: string | null | undefined; helper?: string }) {
  return (
    <div className="grid grid-cols-[1fr_6.5rem] gap-3">
      <Input id={`${name}_${id}`} name={name} inputMode="decimal" label={label} defaultValue={shown(amount)} autoComplete="off" helper={helper} />
      <Select id={`currency_${name}_${id}`} name="currency" label={currencyLabel} defaultValue={currency ?? "USD"}>
        {CURRENCIES.map((value) => <option key={value}>{value}</option>)}
      </Select>
    </div>
  );
}

export async function AssetForm({ asset, hasReadings, branches, departments, formLabels }: { asset: Asset | null; hasReadings: boolean; branches: Choice[]; departments: Choice[]; formLabels: ActionFormLabels }) {
  const t = await getTranslations("assets");
  const f = (key: string) => t(`form.${key}` as "form.name");
  return (
    <ActionForm action={saveAsset.bind(null, asset?.id ?? null, asset ? {} : Object.fromEntries(USUAL_JOBS.map((key) => [key, t(`usual.${key}`)])))} labels={formLabels} submitLabel={asset ? f("save") : f("create")} connected warnOnLeave redirectTo={asset ? undefined : "/app/assets/{id}"}>
      <Input id="name" name="name" label={f("name")} defaultValue={asset?.name ?? ""} maxLength={160} required autoComplete="off" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select id="kind" name="kind" label={f("kind")} defaultValue={asset?.kind ?? ""}>
          {!asset && <option value="">{f("choose")}</option>}
          {KINDS.map((key) => <option key={key} value={key}>{t(`kinds.${key}`)}</option>)}
        </Select>
        <Select id="state" name="state" label={f("state")} defaultValue={asset?.state ?? "new"}>{STATES.map((key) => <option key={key} value={key}>{t(`states.${key}`)}</option>)}</Select>
        <Select id="branch_id" name="branch_id" label={f("branch")} defaultValue={asset?.branch_id ?? branches[0]?.id}>{options(branches)}</Select>
        <Input id="location" name="location" label={f("location")} defaultValue={asset?.location ?? ""} maxLength={300} autoComplete="off" />
        <Select id="ministry_id" name="ministry_id" label={f("department")} defaultValue={asset?.ministry_id ?? ""}><option value="">{f("none")}</option>{options(departments)}</Select>
        <Input id="lead" name="lead" label={f("lead")} defaultValue={asset?.lead ?? ""} maxLength={160} autoComplete="off" />
        <Input id="brand" name="brand" label={f("brand")} defaultValue={asset?.brand ?? ""} maxLength={160} autoComplete="off" />
        <Input id="model" name="model" label={f("model")} defaultValue={asset?.model ?? ""} maxLength={200} autoComplete="off" />
        <Input id="serial" name="serial" label={f("serial")} defaultValue={asset?.serial ?? ""} maxLength={120} autoComplete="off" />
        <Input id="quantity" name="quantity" inputMode="numeric" label={f("quantity")} defaultValue={String(asset?.quantity ?? 1)} required autoComplete="off" />
        <Input id="acquired_on" name="acquired_on" type="date" label={f("acquiredOn")} defaultValue={asset?.acquired_on ?? ""} />
        <AmountFields id="asset" name="value" label={f("value")} currencyLabel={f("currency")} amount={asset?.value} currency={asset?.currency} />
        <Input id="supplier" name="supplier" label={f("supplier")} defaultValue={asset?.supplier ?? ""} maxLength={160} autoComplete="off" />
        <Input id="warranty_until" name="warranty_until" type="date" label={f("warranty")} defaultValue={asset?.warranty_until ?? ""} />
        <Input id="life_years" name="life_years" inputMode="numeric" label={f("life")} defaultValue={shown(asset?.life_years)} helper={asset ? t("form.lifeNote", { years: KIND_DEFAULTS[asset.kind].life }) : undefined} autoComplete="off" />
      </div>
      <fieldset className="flex flex-col gap-3 rounded-md border border-neutral-200 p-4">
        <legend className="px-1 text-body font-semibold text-neutral-900">{f("meter")}</legend>
        <p className="text-body-sm text-neutral-600">{f("meterNote")}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select id="meter_unit" name="meter_unit" label={f("meterUnit")} defaultValue={asset?.meter_unit ?? ""}>
            <option value="">{f("noMeter")}</option>
            <option value="h">{f("hours")}</option>
            <option value="km">{f("kilometres")}</option>
          </Select>
          {hasReadings ? <input type="hidden" name="meter_start" value={shown(asset?.meter_start)} /> : <Input id="meter_start" name="meter_start" inputMode="decimal" label={f("meterStart")} defaultValue={shown(asset?.meter_start ?? 0)} autoComplete="off" />}
          <Input id="meter_since" name="meter_since" type="date" label={f("meterSince")} defaultValue={asset?.meter_since ?? ""} />
          <Input id="tank_litres" name="tank_litres" inputMode="decimal" label={f("tank")} defaultValue={shown(asset?.tank_litres)} autoComplete="off" />
          <Input id="power" name="power" label={f("power")} defaultValue={asset?.power ?? ""} maxLength={120} autoComplete="off" />
        </div>
      </fieldset>
      <Textarea id="notes" name="notes" label={f("notes")} defaultValue={asset?.description ?? ""} maxLength={2000} rows={5} />
      {!asset && <Checkbox id="usual" name="usual" label={f("usual")} helper={f("usualNote")} defaultChecked />}
    </ActionForm>
  );
}

export async function PlanForm({ asset, plan, formLabels }: { asset: Asset; plan: Plan | null; formLabels: ActionFormLabels }) {
  const t = await getTranslations("assets");
  const id = plan?.id ?? "new";
  const metered = asset.meter_unit !== null;
  const unit = asset.meter_unit === "km" ? t("form.kilometres") : t("form.hours");
  return (
    <ActionForm action={savePlan.bind(null, asset.id, plan?.id ?? null)} labels={formLabels} submitLabel={plan ? t("save") : t("add")} connected resetOnSuccess={!plan}>
      <Input id={`label_${id}`} name="label" label={t("plan.label")} defaultValue={plan?.label ?? ""} maxLength={200} required autoComplete="off" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid grid-cols-2 gap-3">
          <Input id={`every_${id}`} name="every" inputMode="numeric" label={t("plan.every")} defaultValue={shown(plan ? plan.every : 3)} autoComplete="off" />
          <Select id={`unit_${id}`} name="unit" label={t("plan.unit")} defaultValue={plan?.unit ?? "month"}>{UNITS.map((key) => <option key={key} value={key}>{t(`plan.units.${key}`)}</option>)}</Select>
        </div>
        {metered && <Input id={`every_meter_${id}`} name="every_meter" inputMode="numeric" label={t("plan.everyMeter", { unit })} helper={t("plan.everyMeterNote")} defaultValue={shown(plan?.every_meter)} autoComplete="off" />}
        <Input id={`last_on_${id}`} name="last_on" type="date" label={t("plan.lastOn")} helper={t("plan.lastOnNote")} defaultValue={plan?.last_on ?? ""} />
        {metered && <Input id={`last_meter_${id}`} name="last_meter" inputMode="decimal" label={t("plan.lastMeter")} defaultValue={shown(plan?.last_meter)} autoComplete="off" />}
        <AmountFields id={id} name="cost" label={t("plan.cost")} currencyLabel={t("form.currency")} amount={plan?.cost} currency={plan?.currency} helper={t("plan.costNote")} />
        <Input id={`lead_${id}`} name="lead" label={t("plan.lead")} defaultValue={plan ? (plan.lead ?? "") : (asset.lead ?? "")} maxLength={160} autoComplete="off" />
      </div>
      <Textarea id={`checklist_${id}`} name="checklist" label={t("plan.checklist")} helper={t("plan.checklistNote")} defaultValue={plan?.checklist.join("\n") ?? ""} rows={4} />
      {metered && <Checkbox id={`once_${id}`} name="once" label={t("plan.once")} defaultChecked={plan?.once ?? false} />}
      <Checkbox id={`active_${id}`} name="active" label={t("plan.active")} defaultChecked={plan?.active ?? true} />
    </ActionForm>
  );
}

/** A breakdown, a repair, a maintenance or an inspection. */
export async function WorkForm({ asset, work, plan, plans, parts, used, meter, today, draft, formLabels }: {
  asset: Asset; work: Work | null; plan: Plan | null; plans: Plan[]; parts: Part[]; used: { part_id: string; quantity: number }[]; meter: number; today: string; draft: { kind: WorkKind; status: WorkStatus; description: string; provider: string }; formLabels: ActionFormLabels;
}) {
  const t = await getTranslations("assets");
  const points = plan?.checklist ?? [];
  const quantity = new Map(used.map((row) => [row.part_id, row.quantity]));
  return (
    <ActionForm action={saveWork.bind(null, asset.id, work?.id ?? null, points.length)} labels={formLabels} submitLabel={t("save")} connected warnOnLeave redirectTo="/app/assets/{id}">
      <div className="grid gap-4 sm:grid-cols-3">
        <Select id="kind" name="kind" label={t("work.kind")} defaultValue={work?.kind ?? draft.kind}>{WORK_KINDS.map((key) => <option key={key} value={key}>{t(`workKinds.${key}`)}</option>)}</Select>
        <Select id="status" name="status" label={t("work.status")} defaultValue={work?.status ?? draft.status}>{WORK_STATUSES.map((key) => <option key={key} value={key}>{t(`statuses.${key}`)}</option>)}</Select>
        <Input id="on_date" name="on_date" type="date" label={t("work.date")} defaultValue={work?.on_date ?? today} required />
      </div>
      <Textarea id="description" name="description" label={t("work.description")} defaultValue={work?.description ?? draft.description} maxLength={2000} rows={3} required />
      {points.length > 0 && (
        <fieldset className="flex flex-col gap-2 rounded-md border border-neutral-200 p-4">
          <legend className="px-1 text-body font-semibold text-neutral-900">{t("work.checks")}</legend>
          {points.map((point, index) => <Checkbox key={index} id={`check_${index}`} name={`check_${index}`} label={point} defaultChecked={work?.checks.includes(index) ?? false} />)}
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Input id="provider" name="provider" label={t("work.provider")} defaultValue={work ? (work.provider ?? "") : draft.provider} maxLength={160} autoComplete="off" />
        <AmountFields id="work" name="cost" label={t("work.cost")} currencyLabel={t("form.currency")} amount={work?.cost} currency={work?.currency} helper={t("work.costNote")} />
        <Input id="stop_days" name="stop_days" inputMode="numeric" label={t("work.stopDays")} defaultValue={shown(work?.stop_days)} autoComplete="off" />
        {asset.meter_unit && <Input id="meter" name="meter" inputMode="decimal" label={t("work.meter", { unit: asset.meter_unit })} defaultValue={shown(work ? work.meter : meter)} autoComplete="off" />}
        {plans.length > 0 && (
          <Select id="plan_id" name="plan_id" label={t("work.plan")} defaultValue={plan?.id ?? ""}>
            <option value="">{t("form.none")}</option>
            {plans.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
          </Select>
        )}
      </div>
      {parts.length > 0 && (
        <fieldset className="flex flex-col gap-3 rounded-md border border-neutral-200 p-4">
          <legend className="px-1 text-body font-semibold text-neutral-900">{t("work.parts")}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {parts.map((part) => (
              <Input key={part.id} id={`part_${part.id}`} name={`part_${part.id}`} inputMode="decimal" label={`${part.name}${part.part_number ? ` (${part.part_number})` : ""}`} helper={t("work.inStock", { quantity: part.quantity, unit: t(`units.${part.unit as "piece"}`) })} defaultValue={shown(quantity.get(part.id))} autoComplete="off" />
            ))}
          </div>
        </fieldset>
      )}
      <div className="flex flex-col gap-2">
        <Checkbox id="repaired" name="repaired" label={t("work.repaired")} defaultChecked />
        <Checkbox id="already_paid" name="already_paid" label={t("work.alreadyPaid")} defaultChecked={work?.already_paid ?? false} />
        {points.length > 0 && <Checkbox id="anyway" name="anyway" label={t("work.anyway")} defaultChecked={false} />}
      </div>
    </ActionForm>
  );
}

/** One line of the running sheet: the meter, the hours, the fuel. */
export async function ReadingForm({ asset, reading, last, today, formLabels }: { asset: Asset; reading: Reading | null; last: Reading | null; today: string; formLabels: ActionFormLabels }) {
  const t = await getTranslations("assets");
  const id = reading?.id ?? asset.id;
  const hours = asset.meter_unit === "h";
  const r = (key: string) => t(`reading.${key}` as "reading.date");
  return (
    <ActionForm action={saveReading.bind(null, asset.id, reading?.id ?? null)} labels={formLabels} submitLabel={r("save")} connected resetOnSuccess={!reading}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input id={`r_date_${id}`} name="on_date" type="date" label={r("date")} defaultValue={reading?.on_date ?? today} required />
        <Input id={`r_meter_${id}`} name="meter" inputMode="decimal" label={t("reading.meter", { unit: asset.meter_unit ?? "h" })} defaultValue={shown(reading?.meter)} required autoComplete="off" />
        {hours && <Input id={`r_from_${id}`} name="started_at" type="time" label={r("from")} defaultValue={reading?.started_at ?? ""} />}
        {hours && <Input id={`r_to_${id}`} name="stopped_at" type="time" label={r("to")} defaultValue={reading?.stopped_at ?? ""} />}
        <Select id={`r_usage_${id}`} name="usage" label={r("usage")} defaultValue={reading?.usage ?? "service"}>{USAGES.map((key) => <option key={key} value={key}>{t(`usages.${key}`)}</option>)}</Select>
        <Input id={`r_operator_${id}`} name="operator" label={r("operator")} defaultValue={reading?.operator ?? ""} maxLength={160} autoComplete="off" />
        <Input id={`r_litres_${id}`} name="litres" inputMode="decimal" label={r("litres")} helper={asset.tank_litres ? t("reading.tank", { litres: asset.tank_litres }) : undefined} defaultValue={shown(reading?.litres)} autoComplete="off" />
        <AmountFields id={id} name="litre_price" label={r("price")} currencyLabel={t("form.currency")} amount={reading ? reading.litre_price : last?.litre_price} currency={reading ? reading.currency : last?.currency} />
        {hours && <Select id={`r_oil_${id}`} name="oil" label={r("oil")} defaultValue={reading?.oil ?? "normal"}>{OIL_LEVELS.map((key) => <option key={key} value={key}>{t(`oil.${key}`)}</option>)}</Select>}
      </div>
      {hours && (
        <>
          <input type="hidden" name="asks_checks" value="1" />
          <Checkbox id={`r_checks_${id}`} name="checks_done" label={r("checks")} helper={r("checksList")} defaultChecked={reading?.checks_done ?? true} />
        </>
      )}
      <Textarea id={`r_notes_${id}`} name="notes" label={r("notes")} defaultValue={reading?.notes ?? ""} maxLength={1000} rows={2} />
      {hours && <Checkbox id={`r_anyway_${id}`} name="anyway" label={r("anyway")} defaultChecked={false} />}
    </ActionForm>
  );
}

export async function PartForm({ part, assets, branches, formLabels, children }: { part: Part | null; assets: Asset[]; branches: Choice[]; formLabels: ActionFormLabels; children?: ReactNode }) {
  const t = await getTranslations("assets");
  const id = part?.id ?? "new";
  const p = (key: string) => t(`part.${key}` as "part.name");
  return (
    <ActionForm action={savePart.bind(null, part?.id ?? null)} labels={formLabels} submitLabel={part ? t("save") : t("add")} connected resetOnSuccess={!part}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input id={`p_name_${id}`} name="name" label={p("name")} defaultValue={part?.name ?? ""} maxLength={160} required autoComplete="off" />
        <Input id={`p_number_${id}`} name="part_number" label={p("number")} defaultValue={part?.part_number ?? ""} maxLength={120} autoComplete="off" />
        <Input id={`p_quantity_${id}`} name="quantity" inputMode="decimal" label={p("quantity")} defaultValue={shown(part?.quantity ?? 0)} required autoComplete="off" />
        <Select id={`p_unit_${id}`} name="unit" label={p("unit")} defaultValue={part?.unit ?? "piece"}>{PART_UNITS.map((key) => <option key={key} value={key}>{t(`units.${key}`)}</option>)}</Select>
        <Input id={`p_minimum_${id}`} name="minimum" inputMode="decimal" label={p("minimum")} helper={p("minimumNote")} defaultValue={shown(part ? part.minimum : 1)} autoComplete="off" />
        <AmountFields id={id} name="price" label={p("price")} currencyLabel={t("form.currency")} amount={part?.price} currency={part?.currency} />
        <Select id={`p_asset_${id}`} name="asset_id" label={p("for")} defaultValue={part?.asset_id ?? ""}><option value="">{p("forAll")}</option>{options(assets.map((asset) => ({ id: asset.id, name: `${asset.reference} · ${asset.name}` })))}</Select>
        <Input id={`p_supplier_${id}`} name="supplier" label={p("supplier")} defaultValue={part?.supplier ?? ""} maxLength={160} autoComplete="off" />
        {!part && (branches.length > 1 ? <Select id="p_branch" name="branch_id" label={t("form.branch")} defaultValue={branches[0]?.id}>{options(branches)}</Select> : <input type="hidden" name="branch_id" value={branches[0]?.id ?? ""} />)}
      </div>
      {children}
    </ActionForm>
  );
}
