import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { HBars, Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge, type Tone } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/config";
import { formatMonthYear } from "@/lib/format";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { circuitFor, CURRENCIES, STEP_KEYS, supplierPurchases, supplierState, type SupplierPayment, type Thresholds } from "@/modules/finance/model";
import { removePart, removeReading, reportBreakdown, saveNeed, setNeedAside, type NeedRef } from "./actions";
import { PartForm, ReadingForm } from "./forms";
import {
  alerts, bought, dueJobs, findNeeds, fuelNeed, fuelOf, isAway, KINDS, lowParts, metered, meterByMonth, meterNow, meterRate, openRepairs, readingsOf, STATES, sumMoney, valueToday,
  type Asset, type DueJob, type Kind, type PlanTone, type Register, type State, type WorkStatus,
} from "./model";
import type { AssetTexts } from "./texts";

export const STATE_TONES: Record<State, Tone> = { new: "success", ordered: "info", good: "success", worn: "warning", broken: "danger", out_of_service: "danger", lost: "neutral", sold: "neutral" };
export const PLAN_TONES: Record<PlanTone, Tone> = { past: "neutral", late: "danger", soon: "warning", ok: "neutral" };
export const WORK_TONES: Record<WorkStatus, Tone> = { reported: "danger", planned: "info", ongoing: "warning", done: "success", cancelled: "neutral" };
export interface AssetView {
  register: Register; x: AssetTexts; today: string; locale: Locale; formLabels: ActionFormLabels; canEdit: boolean; canSend: boolean; branches: { id: string; name: string }[];
}
export const assetHref = (id: string) => `/app/assets/${id}`;
export const workHref = (assetId: string, query: Record<string, string>) => `/app/assets/${assetId}/work?${new URLSearchParams(query)}`;
const linkStyle = "font-semibold text-neutral-900 underline-offset-2 hover:underline";

/** One maintenance job: when, what, on which asset, and the button that records it. */
export function JobLine({ job, view, showAsset = true }: { job: DueJob; view: AssetView; showAsset?: boolean }) {
  const { x, canEdit } = view;
  const { plan, asset, status } = job;
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
      <div className="min-w-0">
        <p className="text-body font-medium text-neutral-900">{plan.label}</p>
        <p className="text-body-sm text-neutral-600">
          {showAsset && <><Link href={assetHref(asset.id)} className="font-medium text-link">{asset.name}</Link> · </>}
          {[x.rhythm(plan, asset), plan.last_on ? x.t("lastTime", { date: x.day(plan.last_on) }) + (plan.last_meter !== null ? ` (${x.meter(plan.last_meter, asset)})` : "") : x.t("neverDone"), plan.lead].filter(Boolean).join(" · ")}
        </p>
        <span className="mt-1 inline-block"><Badge tone={PLAN_TONES[status.tone]}>{x.status(status, asset)}</Badge></span>
      </div>
      {canEdit && <Link href={workHref(asset.id, { plan: plan.id })} className={buttonClasses("secondary", "min-h-10 px-4 py-1.5 text-body-sm print:hidden")}>{x.t("markDone")}</Link>}
    </li>
  );
}

export function Overview({ view }: { view: AssetView }) {
  const { register, x, today } = view;
  const live = register.assets.filter((asset) => !isAway(asset.state));
  const jobs = dueJobs(register, today);
  const late = jobs.filter((job) => job.status.tone === "late").length;
  const soon = jobs.filter((job) => job.status.days >= 0 && job.status.days <= 30).length;
  const down = live.filter((asset) => asset.state === "broken" || asset.state === "out_of_service");
  const year = register.works.filter((work) => work.on_date.startsWith(today.slice(0, 4)) && work.status !== "cancelled");
  const cost = sumMoney(year, (work) => work.cost ?? 0);
  return (
    <dl className="grid grid-cols-2 gap-3 xl:grid-cols-5 print:hidden">
      <Kpi label={x.t("kpi.assets")} value={x.number(live.length)} note={x.t("kpi.units", { count: live.reduce((sum, asset) => sum + asset.quantity, 0) })} />
      <Kpi label={x.t("kpi.value")} value={x.total(sumMoney(live, bought))} note={x.t("kpi.valueToday", { amount: x.total(sumMoney(live, (asset) => valueToday(asset, today))) })} />
      <Kpi label={x.t("kpi.down")} value={x.number(down.length)} note={down.length > 0 ? down.map((asset) => asset.name).join(", ") : x.t("kpi.allWork")} tone={down.length > 0 ? "bad" : "good"} />
      <Kpi label={x.t("kpi.late")} value={x.number(late)} note={x.t("kpi.soon", { count: soon })} tone={late > 0 ? "bad" : "neutral"} />
      <Kpi label={x.t("kpi.cost", { year: today.slice(0, 4) })} value={cost.USD > 0 || cost.CDF === 0 ? x.money(cost.USD, "USD") : x.money(cost.CDF, "CDF")} note={cost.USD > 0 && cost.CDF > 0 ? x.t("kpi.plus", { amount: x.money(cost.CDF, "CDF") }) : x.t("kpi.works", { count: year.length })} />
    </dl>
  );
}

export function DashboardTab({ view, needs }: { view: AssetView; needs: number }) {
  const { register, x, today, formLabels } = view;
  const live = register.assets.filter((asset) => !isAway(asset.state));
  const jobs = dueJobs(register, today).filter((job) => job.status.days <= 30);
  const repairs = openRepairs(register);
  const byId = new Map(register.assets.map((asset) => [asset.id, asset]));
  const count = <T,>(rows: Asset[], key: (asset: Asset) => T) => [...rows.reduce((map, asset) => map.set(key(asset), (map.get(key(asset)) ?? 0) + 1), new Map<T, number>())].sort((a, b) => b[1] - a[1]);
  const alertLine = (alert: ReturnType<typeof alerts>[number], index: number) => {
    const line = (tone: Tone, label: string, title: string, body: string, href: string) => (
      <li key={index} className="flex items-start gap-3 py-3">
        <Badge tone={tone}>{label}</Badge>
        <div className="min-w-0"><Link href={href} className={linkStyle}>{title}</Link><p className="text-body-sm text-neutral-600">{body}</p></div>
      </li>
    );
    const label = x.t(`alerts.${alert.key}`);
    switch (alert.key) {
      case "late": return line("danger", label, `${alert.job.plan.label} · ${alert.asset.name}`, x.status(alert.job.status, alert.asset), assetHref(alert.asset.id));
      case "fuel": return line("warning", label, alert.asset.name, x.t("alerts.fuelBody", { last: x.number(alert.last, 2), usual: x.number(alert.usual, 2), more: alert.more }), assetHref(alert.asset.id));
      case "oil": return line("warning", label, alert.asset.name, x.t("alerts.oilBody", { date: x.day(alert.reading.on_date) }), assetHref(alert.asset.id));
      case "unchecked": return line("warning", label, alert.asset.name, x.t("alerts.uncheckedBody", { date: x.day(alert.reading.on_date) }), assetHref(alert.asset.id));
      case "noReading": return line("neutral", label, alert.asset.name, x.t("alerts.noReadingBody", { count: alert.days }), assetHref(alert.asset.id));
      case "part": return line("warning", label, alert.part.name, x.t("alerts.partBody", { left: x.number(alert.part.quantity, 2), minimum: x.number(alert.part.minimum ?? 0, 2) }), "/app/assets?tab=parts");
      case "warranty": return line("info", label, alert.asset.name, x.t("alerts.warrantyBody", { date: x.day(alert.asset.warranty_until!) }), assetHref(alert.asset.id));
    }
  };
  const warnings = alerts(register, today);
  return (
    <>
      {needs > 0 && <Notice tone="pending" title={x.t("needsWaiting", { count: needs })}><Link href="/app/assets?tab=funds" className="font-semibold text-link">{x.t("openNeeds")}</Link></Notice>}
      {warnings.length > 0 && <Panel title={x.t("alertsTitle")}><ul className="flex flex-col divide-y divide-neutral-200">{warnings.map(alertLine)}</ul></Panel>}
      <div className="grid gap-6 xl:grid-cols-[3fr_2fr] xl:items-start [&>*]:min-w-0">
        <Panel title={x.t("next30")}>
          {jobs.length === 0 ? <p className="text-body-sm text-neutral-600">{x.t("next30None")}</p> : <ul className="flex flex-col divide-y divide-neutral-200">{jobs.map((job) => <JobLine key={job.plan.id} job={job} view={view} />)}</ul>}
        </Panel>
        <div className="flex flex-col gap-6">
          <Panel title={x.t("openRepairs")}>
            {repairs.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{x.t("openRepairsNone")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {repairs.map((work) => (
                  <li key={work.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0"><Link href={view.canEdit ? workHref(work.asset_id, { id: work.id }) : assetHref(work.asset_id)} className={linkStyle}>{byId.get(work.asset_id)?.name ?? "—"}</Link><p className="text-body-sm text-neutral-600">{work.description} · {x.t("since", { date: x.day(work.on_date) })}</p></div>
                    <Badge tone={WORK_TONES[work.status]}>{x.t(`statuses.${work.status}`)}</Badge>
                  </li>
                ))}
              </ul>
            )}
            <details>
              <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{x.t("report.title")}</summary>
              <ActionForm action={reportBreakdown} labels={formLabels} submitLabel={x.t("report.send")} connected resetOnSuccess className="pt-2">
                <Select id="b_asset" name="asset_id" label={x.t("report.asset")} defaultValue="">
                  <option value="">{x.t("form.choose")}</option>
                  {live.map((asset) => <option key={asset.id} value={asset.id}>{asset.reference} · {asset.name}</option>)}
                </Select>
                <Textarea id="b_text" name="description" label={x.t("report.what")} maxLength={2000} rows={3} required />
              </ActionForm>
            </details>
          </Panel>
          <Panel title={x.t("byKind")}><HBars rows={count(live, (asset) => asset.kind).map(([kind, value]) => ({ label: x.t(`kinds.${kind}`), value }))} format={(value) => x.number(value)} /></Panel>
          {view.branches.length > 1 && <Panel title={x.t("byBranch")}><HBars rows={count(live, (asset) => asset.branch_id).map(([id, value]) => ({ label: view.branches.find((branch) => branch.id === id)?.name ?? "—", value }))} format={(value) => x.number(value)} /></Panel>}
        </div>
      </div>
    </>
  );
}

export interface RegisterFilter { q: string; kind: string; state: string; branch: string; department: string }
export function filterAssets(assets: Asset[], filter: RegisterFilter): Asset[] {
  const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const words = plain(filter.q.trim());
  return assets.filter(
    (asset) =>
      (!filter.kind || asset.kind === filter.kind) && (!filter.state || (filter.state === "active" ? !isAway(asset.state) : asset.state === filter.state)) && (!filter.branch || asset.branch_id === filter.branch) && (!filter.department || asset.ministry_id === filter.department) &&
      (!words || plain([asset.reference, asset.name, asset.brand, asset.model, asset.serial, asset.location, asset.lead, asset.supplier].filter(Boolean).join(" ")).includes(words)),
  );
}

export function RegisterTab({ view, filter, departments, church }: { view: AssetView; filter: RegisterFilter; departments: { id: string; name: string }[]; church: string }) {
  const { register, x, today } = view;
  const rows = filterAssets(register.assets, filter);
  const jobs = dueJobs(register, today);
  const active = Object.values(filter).some(Boolean);
  const pick = (name: "kind" | "state" | "branch" | "department", all: string, choices: { id: string; name: string }[]) => (
    <Select id={`f_${name}`} name={name} label={all} defaultValue={filter[name]}><option value="">{x.t("filter.all")}</option>{choices.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</Select>
  );
  return (
    <Panel>
      <form method="get" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5 print:hidden">
        <input type="hidden" name="tab" value="register" />
        <Input id="f_q" name="q" type="search" label={x.t("filter.search")} defaultValue={filter.q} autoComplete="off" />
        {pick("kind", x.t("form.kind"), KINDS.map((id) => ({ id, name: x.t(`kinds.${id}`) })))}
        {pick("state", x.t("form.state"), [{ id: "active", name: x.t("filter.active") }, ...STATES.map((id) => ({ id, name: x.t(`states.${id}`) }))])}
        {view.branches.length > 1 && pick("branch", x.t("form.branch"), view.branches)}
        {departments.length > 0 && pick("department", x.t("form.department"), departments)}
        <div className="flex items-end gap-3">
          <button type="submit" className={buttonClasses("primary")}>{x.t("filter.show")}</button>
          {active && <Link href="/app/assets?tab=register" className="py-2 text-body-sm font-semibold text-link">{x.t("filter.clear")}</Link>}
        </div>
      </form>
      <p className="hidden text-body font-semibold print:block">{church} · {x.t("inventory", { date: x.day(today) })}</p>
      <p className="text-body-sm text-neutral-700">{x.t("filter.found", { count: rows.length, amount: x.total(sumMoney(rows, bought)) })}</p>
      {rows.length === 0 ? (
        <p className="text-body-sm text-neutral-600">{register.assets.length > 0 ? x.t("filter.none") : x.t("empty")}</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-neutral-200 lg:hidden print:hidden">
            {rows.map((asset) => {
              const job = jobs.find((row) => row.asset.id === asset.id);
              return (
                <li key={asset.id}>
                  <Link href={assetHref(asset.id)} className="flex items-start justify-between gap-3 py-3">
                    <span className="min-w-0">
                      <span className="block text-body font-semibold text-neutral-900">{asset.name}</span>
                      <span className="block text-body-sm text-neutral-600">{[asset.reference, x.t(`kinds.${asset.kind}`), asset.location, asset.value ? x.money(bought(asset), asset.currency) : null].filter(Boolean).join(" · ")}</span>
                      {job && <span className="mt-1 inline-block"><Badge tone={PLAN_TONES[job.status.tone]}>{x.status(job.status, asset)}</Badge></span>}
                    </span>
                    <Badge tone={STATE_TONES[asset.state]}>{x.t(`states.${asset.state}`)}</Badge>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto lg:block print:block">
            <table className="w-full text-body-sm">
              <thead>
                <tr className="border-b border-neutral-200 text-left text-caption text-neutral-600">
                  {["code", "name", "kind", "place", "quantity", "value", "state", "next"].map((key) => <th key={key} className={`py-2 pr-3 font-medium ${key === "quantity" || key === "value" ? "text-right" : ""}`}>{x.t(`columns.${key as "code"}`)}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((asset) => {
                  const job = jobs.find((row) => row.asset.id === asset.id);
                  return (
                    <tr key={asset.id} className="border-b border-neutral-200 align-top last:border-0">
                      <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums">{asset.reference}</td>
                      <td className="py-2.5 pr-3"><Link href={assetHref(asset.id)} className={linkStyle}>{asset.name}</Link>{(asset.brand || asset.serial) && <span className="block text-caption text-neutral-600">{[asset.brand, asset.serial].filter(Boolean).join(" · ")}</span>}</td>
                      <td className="py-2.5 pr-3">{x.t(`kinds.${asset.kind}`)}</td>
                      <td className="py-2.5 pr-3">{asset.location ?? "—"}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{asset.quantity}</td>
                      <td className="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums">{asset.value ? x.money(bought(asset), asset.currency) : "—"}</td>
                      <td className="py-2.5 pr-3"><Badge tone={STATE_TONES[asset.state]}>{x.t(`states.${asset.state}`)}</Badge></td>
                      <td className="py-2.5">{job ? <Badge tone={PLAN_TONES[job.status.tone]}>{x.status(job.status, asset)}</Badge> : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Panel>
  );
}

export function UpkeepTab({ view, kind }: { view: AssetView; kind: Kind | null }) {
  const { register, x, today } = view;
  const jobs = dueJobs(register, today);
  const kinds = KINDS.filter((key) => jobs.some((job) => job.asset.kind === key));
  const shown = kinds.filter((key) => !kind || key === kind);
  const chip = (current: boolean) => buttonClasses(current ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm");
  return (
    <Panel title={x.t("tabs.upkeep")} description={x.t("upkeepBody")}>
      {jobs.length === 0 ? (
        <p className="text-body-sm text-neutral-600">{x.t("upkeepNone")}</p>
      ) : (
        <>
          <div role="group" aria-label={x.t("form.kind")} className="flex flex-wrap gap-2 print:hidden">
            <Link href="/app/assets?tab=upkeep" className={chip(!kind)}>{x.t("filter.all")} ({jobs.length})</Link>
            {kinds.map((key) => <Link key={key} href={`/app/assets?tab=upkeep&kind=${key}`} className={chip(key === kind)}>{x.t(`kinds.${key}`)} ({jobs.filter((job) => job.asset.kind === key).length})</Link>)}
          </div>
          {shown.map((key) => (
            <section key={key} className="flex flex-col gap-1">
              <h3 className="text-body font-semibold text-neutral-900">{x.t(`kinds.${key}`)}</h3>
              {[...new Set(jobs.filter((job) => job.asset.kind === key).map((job) => job.asset.id))].map((id) => {
                const own = jobs.filter((job) => job.asset.id === id);
                return (
                  <div key={id} className="border-l-2 border-neutral-200 pl-4">
                    <Link href={assetHref(id)} className="inline-block pt-3 text-body-sm font-semibold text-link">{own[0].asset.reference} · {own[0].asset.name}</Link>
                    <ul className="flex flex-col divide-y divide-neutral-200">{own.map((job) => <JobLine key={job.plan.id} job={job} view={view} showAsset={false} />)}</ul>
                  </div>
                );
              })}
            </section>
          ))}
        </>
      )}
    </Panel>
  );
}

export function WorkList({ view, assetId }: { view: AssetView; assetId?: string }) {
  const { register, x, canEdit } = view;
  const byId = new Map(register.assets.map((asset) => [asset.id, asset]));
  const rows = register.works.filter((work) => !assetId || work.asset_id === assetId);
  const needs = new Map(register.needs.map((need) => [need.need_key, need]));
  if (rows.length === 0) return <p className="text-body-sm text-neutral-600">{x.t("workNone")}</p>;
  return (
    <ul className="flex flex-col divide-y divide-neutral-200">
      {rows.map((work) => {
        const asked = needs.get(`intervention:${work.id}`)?.status === "sent";
        return (
          <li key={work.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5 py-3">
            <div className="min-w-0">
              <p className="text-body text-neutral-900"><strong className="font-semibold">{x.day(work.on_date)}</strong> · {x.t(`workKinds.${work.kind}`)}</p>
              <p className="text-body-sm text-neutral-700">{!assetId && <><Link href={assetHref(work.asset_id)} className="font-medium text-link">{byId.get(work.asset_id)?.name ?? "—"}</Link> · </>}{work.description}</p>
              <p className="text-body-sm text-neutral-600">{[work.provider, work.cost ? x.money(work.cost, work.currency) : null, work.already_paid ? x.t("paidAlready") : asked ? x.t("askedFinance") : null, work.stop_days ? x.t("stopped", { count: work.stop_days }) : null].filter(Boolean).join(" · ")}</p>
            </div>
            <span className="flex items-center gap-3"><Badge tone={WORK_TONES[work.status]}>{x.t(`statuses.${work.status}`)}</Badge>{canEdit && <Link href={workHref(work.asset_id, { id: work.id })} className="py-1 text-body-sm font-semibold text-link print:hidden">{x.t("open")}</Link>}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** What the meter says: rhythm, consumption, need of the month. */
export function MeterSummary({ view, asset }: { view: AssetView; asset: Asset }) {
  const { register, x, today } = view;
  const rate = meterRate(asset, register, today);
  const fuel = fuelOf(asset, register, today);
  const last = readingsOf(register, asset.id).at(-1);
  const need = fuelNeed(asset, register, today);
  const facts: [string, string, string?][] = [
    [x.t("meters.now"), x.meter(meterNow(asset, register), asset), last ? x.t("meters.readOn", { date: x.day(last.on_date) }) : x.t("meters.noReading")],
    [x.t("meters.use"), rate ? x.t("meters.perWeek", { meter: x.meter(rate * 7, asset) }) : "—", rate ? undefined : x.t("meters.useNote")],
    ...(asset.meter_unit === "h" ? ([[x.t("meters.consumption"), fuel.perHour ? `${x.number(fuel.perHour, 2)}\u00a0L/h` : "—", fuel.perHour ? undefined : x.t("meters.consumptionNote")]] as [string, string, string?][]) : []),
    [x.t("meters.fuel30"), `${x.number(fuel.litres30)}\u00a0L`, fuel.cost30.USD || fuel.cost30.CDF ? x.total(fuel.cost30) : undefined],
    ...(need ? ([[x.t("meters.need"), `${x.number(need)}\u00a0L`, fuel.price ? x.money(need * fuel.price.amount, fuel.price.currency) : undefined]] as [string, string, string?][]) : []),
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
      {facts.map(([label, value, note]) => (
        <div key={label}><dt className="text-body-sm text-neutral-600">{label}</dt><dd className="text-body font-semibold text-neutral-900 tabular-nums">{value}{note && <span className="block text-caption font-normal text-neutral-600">{note}</span>}</dd></div>
      ))}
    </dl>
  );
}

export function ReadingList({ view, asset, max }: { view: AssetView; asset: Asset; max: number }) {
  const { register, x, today, formLabels, canEdit } = view;
  const rows = readingsOf(register, asset.id).reverse();
  if (rows.length === 0) return <p className="text-body-sm text-neutral-600">{x.t("meters.none")}</p>;
  return (
    <ul className="flex flex-col divide-y divide-neutral-200">
      {rows.slice(0, max).map((row) => (
        <li key={row.id} className="py-2.5">
          <p className="text-body text-neutral-900 tabular-nums"><strong className="font-semibold">{x.meter(row.meter, asset)}</strong> · {x.day(row.on_date)}{row.started_at && row.stopped_at ? ` · ${row.started_at} → ${row.stopped_at}` : ""}</p>
          <p className="text-body-sm text-neutral-600">{[x.t(`usages.${row.usage as "other"}`), row.litres ? `${x.number(row.litres)}\u00a0L` : null, row.oil && row.oil !== "normal" ? x.t(`oil.${row.oil as "low"}`) : null, row.checks_done === false ? x.t("alerts.unchecked") : null, row.operator, row.notes].filter(Boolean).join(" · ")}</p>
          {canEdit && (
            <details className="print:hidden">
              <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{x.t("edit")}</summary>
              <div className="flex flex-col gap-3 py-2">
                <ReadingForm asset={asset} reading={row} last={null} today={today} formLabels={formLabels} />
                <ActionForm action={removeReading.bind(null, row.id)} labels={formLabels} submitLabel={x.t("remove")} variant="ghost" connected quiet confirm={x.t("meters.removeConfirm")} />
              </div>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

export function MetersTab({ view }: { view: AssetView }) {
  const { register, x, today, locale, canEdit, formLabels } = view;
  const assets = metered(register);
  if (assets.length === 0) return <Panel><p className="text-body-sm text-neutral-600">{x.t("meters.noAsset")}</p></Panel>;
  return (
    <>
      {assets.map((asset) => {
        const months = meterByMonth(asset, register, today);
        return (
          <Panel key={asset.id} title={`${asset.reference} · ${asset.name}`}>
            <MeterSummary view={view} asset={asset} />
            <div className="flex flex-wrap gap-3 print:hidden"><Link href={`${assetHref(asset.id)}/sheet`} className={buttonClasses("secondary")}>{x.t("sheet.open")}</Link></div>
            {canEdit && (
              <details className="print:hidden">
                <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{x.t("meters.add")}</summary>
                <div className="pt-2"><ReadingForm asset={asset} reading={null} last={readingsOf(register, asset.id).at(-1) ?? null} today={today} formLabels={formLabels} /></div>
              </details>
            )}
            <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
              <div className="flex flex-col gap-3"><h3 className="text-body font-semibold text-neutral-900">{x.t("meters.byMonth")}</h3><HBars rows={months.map((row) => ({ label: formatMonthYear(row.month, locale), value: row.value }))} format={(value) => x.meter(value, asset)} /></div>
              <div className="flex flex-col gap-1"><h3 className="text-body font-semibold text-neutral-900">{x.t("meters.last")}</h3><ReadingList view={view} asset={asset} max={12} /></div>
            </div>
          </Panel>
        );
      })}
    </>
  );
}

export function PartsTab({ view }: { view: AssetView }) {
  const { register, x, canEdit, formLabels, branches } = view;
  const assets = register.assets.filter((asset) => !isAway(asset.state));
  const low = new Set(lowParts(register.parts).map((part) => part.id));
  const byId = new Map(register.assets.map((asset) => [asset.id, asset]));
  return (
    <Panel title={x.t("tabs.parts")} description={x.t("part.body")}>
      {register.parts.length === 0 ? (
        <p className="text-body-sm text-neutral-600">{x.t("part.none")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-neutral-200">
          {register.parts.map((part) => (
            <li key={part.id} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0">
                  <p className="text-body font-medium text-neutral-900">{part.name}{part.part_number && <span className="font-normal text-neutral-600"> · {part.part_number}</span>}</p>
                  <p className="text-body-sm text-neutral-600">{[part.asset_id ? byId.get(part.asset_id)?.name : x.t("part.forAll"), part.minimum ? x.t("part.alertAt", { minimum: x.number(part.minimum, 2) }) : null, part.price ? x.money(part.price, part.currency) : null, part.supplier].filter(Boolean).join(" · ")}</p>
                </div>
                <span className="flex items-center gap-2 text-body font-semibold tabular-nums">{x.number(part.quantity, 2)} {x.t(`units.${part.unit as "piece"}`)}{low.has(part.id) && <Badge tone="danger">{x.t("part.toOrder")}</Badge>}</span>
              </div>
              {canEdit && (
                <details className="print:hidden">
                  <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{x.t("edit")}</summary>
                  <div className="flex flex-col gap-3 py-2">
                    <PartForm part={part} assets={assets} branches={branches} formLabels={formLabels} />
                    <ActionForm action={removePart.bind(null, part.id)} labels={formLabels} submitLabel={x.t("remove")} variant="ghost" connected quiet confirm={x.t("part.removeConfirm", { name: part.name })} />
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <details className="print:hidden" open={register.parts.length === 0}>
          <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{x.t("part.new")}</summary>
          <div className="pt-2"><PartForm part={null} assets={assets} branches={branches} formLabels={formLabels} /></div>
        </details>
      )}
    </Panel>
  );
}

export async function FundsTab({ view, states, accounts, payments, thresholds }: {
  view: AssetView; states: { id: string; reference: string; status: string; step_code: number | null }[]; accounts: { id: string; name: string }[]; payments: SupplierPayment[]; thresholds: Thresholds;
}) {
  const finance = await getTranslations("finance");
  const { register, x, today, canEdit, canSend, formLabels, branches } = view;
  const byId = new Map(register.assets.map((asset) => [asset.id, asset]));
  const stateOf = new Map(states.map((row) => [row.id, row]));
  interface Row { ref: NeedRef; subject: string; justification: string; info: string; amount: number | null; currency: string; beneficiary: string | null; dueOn: string | null }
  const waiting: Row[] = [
    ...register.needs.filter((need) => need.status === "proposed").map((need) => ({ ref: { key: need.need_key, source: need.source, assetId: need.asset_id, branchId: need.branch_id }, subject: need.subject, justification: need.justification ?? "", info: x.t("need.corrected"), amount: need.amount, currency: need.currency, beneficiary: need.beneficiary, dueOn: need.due_on })),
    ...findNeeds(register, today).filter((need) => need.branchId).map((need) => ({ ref: { key: need.key, source: need.source, assetId: need.asset?.id ?? null, branchId: need.branchId! }, ...x.need(need), amount: need.amount, currency: need.currency, beneficiary: need.beneficiary, dueOn: need.dueOn })),
  ].sort((a, b) => (a.dueOn ?? "9").localeCompare(b.dueOn ?? "9"));
  const due = payments.filter((payment) => supplierState(payment, today) === "toValidate");
  const sent = register.needs.filter((need) => need.status === "sent");
  const aside = register.needs.filter((need) => need.status === "set_aside");
  const form = (row: Row, id: string) => (
    <ActionForm action={saveNeed.bind(null, row.ref)} labels={formLabels} submitLabel={x.t("save")} connected>
      <Input id={`n_subject_${id}`} name="subject" label={finance("requests.subject")} defaultValue={row.subject} maxLength={200} required autoComplete="off" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input id={`n_amount_${id}`} name="amount" inputMode="decimal" label={finance("record.amount")} defaultValue={row.amount === null ? "" : String(row.amount)} autoComplete="off" />
        <Select id={`n_currency_${id}`} name="currency" label={finance("record.currency")} defaultValue={row.currency}>{CURRENCIES.map((currency) => <option key={currency}>{currency}</option>)}</Select>
        <Input id={`n_beneficiary_${id}`} name="beneficiary" label={x.t("need.beneficiary")} defaultValue={row.beneficiary ?? ""} maxLength={160} autoComplete="off" />
        <Input id={`n_due_${id}`} name="due_on" type="date" label={x.t("need.dueOn")} defaultValue={row.dueOn ?? ""} />
      </div>
      <Textarea id={`n_why_${id}`} name="justification" label={finance("requests.justification")} defaultValue={row.justification} maxLength={540} rows={3} />
      {canSend && accounts.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Select id={`n_what_${id}`} name="what" label={x.t("need.what")} defaultValue="send"><option value="send">{x.t("need.send")}</option><option value="keep">{x.t("need.keep")}</option></Select>
          <Select id={`n_account_${id}`} name="account_id" label={x.t("need.account")} defaultValue={accounts[0].id}>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</Select>
        </div>
      ) : (
        <input type="hidden" name="what" value="keep" />
      )}
      {row.amount !== null && row.amount > 0 && <p className="text-body-sm text-neutral-600">{x.t("need.circuit", { steps: circuitFor(row.amount, row.currency, thresholds).map((step) => finance(`steps.${STEP_KEYS[step]}`)).join(" → ") })}</p>}
    </ActionForm>
  );
  const first = branches[0]?.id;
  return (
    <>
      <Panel title={x.t("need.box", { count: waiting.length + due.length })} description={x.t("need.boxBody")}>
        {!canSend && <Notice tone="info">{x.t("need.whoSends")}</Notice>}
        {waiting.length + due.length === 0 && <p className="text-body-sm text-neutral-600">{x.t("need.none")}</p>}
        <ul className="flex flex-col divide-y divide-neutral-200">
          {due.map((payment) => (
            <li key={payment.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5 py-3">
              <div className="min-w-0"><p className="text-body font-medium text-neutral-900">{payment.label} · {payment.purchase}</p><p className="text-body-sm text-neutral-600">{x.t("need.schedule", { supplier: payment.supplier, date: x.day(payment.due_on) })}</p><Link href="/app/finance/suppliers" className="inline-block py-1 text-body-sm font-semibold text-link">{x.t("need.openSchedule")}</Link></div>
              <strong className="text-body tabular-nums">{x.money(payment.amount, payment.currency)}</strong>
            </li>
          ))}
          {waiting.map((row, index) => (
            <li key={row.ref.key} className="flex flex-col gap-1 py-3">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0"><p className="text-body font-medium text-neutral-900">{row.subject}</p><p className="text-body-sm text-neutral-600">{[x.t(`need.sources.${row.ref.source as "plan"}`), row.info, row.dueOn ? x.t("need.for", { date: x.day(row.dueOn) }) : null].filter(Boolean).join(" · ")}</p></div>
                {row.amount ? <strong className="text-body tabular-nums">{x.money(row.amount, row.currency)}</strong> : <Badge tone="warning">{x.t("need.toEstimate")}</Badge>}
              </div>
              {canEdit && (
                <div className="flex flex-wrap gap-x-6 print:hidden">
                  <details className="open:w-full"><summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{canSend ? x.t("need.check") : x.t("edit")}</summary><div className="py-2">{form(row, String(index))}</div></details>
                  {canSend && (
                    <details className="open:w-full">
                      <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{x.t("need.setAside")}</summary>
                      <ActionForm action={setNeedAside.bind(null, row.ref, row.subject)} labels={formLabels} submitLabel={x.t("need.setAside")} variant="secondary" connected quiet className="py-2"><Input id={`n_reason_${index}`} name="reason" label={x.t("need.reason")} maxLength={300} required autoComplete="off" /></ActionForm>
                    </details>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        {canEdit && first && (
          <details className="print:hidden">
            <summary className="w-max cursor-pointer py-1 text-body-sm font-semibold text-link">{x.t("need.other")}</summary>
            <div className="pt-2">{form({ ref: { key: "", source: "manual", assetId: null, branchId: first }, subject: "", justification: "", info: "", amount: null, currency: "USD", beneficiary: null, dueOn: null }, "new")}</div>
          </details>
        )}
      </Panel>
      <Panel title={x.t("need.sentTitle", { count: sent.length })} description={x.t("need.sentBody")}>
        {sent.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{x.t("need.sentNone")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {sent.map((need) => {
              const request = stateOf.get(need.id);
              const step = request?.step_code;
              return (
                <li key={need.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3">
                  <div className="min-w-0"><p className="text-body text-neutral-900"><strong className="font-semibold">{request?.reference}</strong> · {need.subject}</p><p className="text-body-sm text-neutral-600">{x.t("need.sentBy", { date: x.day(need.decided_on!), name: need.decided_by_name ?? "—" })}{need.asset_id ? ` · ${byId.get(need.asset_id)?.reference ?? ""}` : ""}</p></div>
                  <span className="flex flex-col items-end gap-1"><strong className="text-body tabular-nums">{need.amount === null ? "—" : x.money(need.amount, need.currency)}</strong><Badge tone={request?.status === "paid" ? "success" : request?.status === "rejected" ? "danger" : "info"}>{step !== null && step !== undefined ? finance(`steps.${STEP_KEYS[step]}`) : finance(`requests.status.${(request?.status ?? "in_progress") as "paid"}`)}</Badge></span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      {supplierPurchases(payments).map((row) => (
        <Panel key={`${row.purchase}${row.currency}`} title={x.t("need.scheduleTitle", { purchase: row.purchase })} description={finance("suppliersPage.summary", { supplier: row.supplier, total: x.money(row.total, row.currency), paid: x.money(row.paid, row.currency), left: x.money(row.left, row.currency) })}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {row.payments.map((payment) => <li key={payment.id} className="flex flex-wrap justify-between gap-3 py-2"><span>{payment.label} · {x.day(payment.due_on)}</span><span className="flex items-center gap-2 tabular-nums">{x.money(payment.amount, payment.currency)}<Badge tone="neutral">{finance(`suppliersPage.states.${supplierState(payment, today)}`)}</Badge></span></li>)}
          </ul>
        </Panel>
      ))}
      {aside.length > 0 && (
        <details className="print:hidden">
          <summary className="cursor-pointer py-2 text-body-sm font-semibold text-link">{x.t("need.asideTitle", { count: aside.length })}</summary>
          <Panel className="mt-2"><ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">{aside.map((need) => <li key={need.id} className="py-2"><strong className="font-semibold">{need.subject}</strong> · {need.reason}<span className="block text-caption text-neutral-600">{need.decided_on ? x.day(need.decided_on) : ""} · {need.decided_by_name}</span></li>)}</ul></Panel>
        </details>
      )}
    </>
  );
}
