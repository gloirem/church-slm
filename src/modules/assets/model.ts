/** The church's assets and their upkeep: value, next maintenance, meters, fuel, parts, money needed. */

export const KINDS = ["sound", "instrument", "it", "energy", "cooling", "furniture", "vehicle", "building", "kitchen", "other"] as const;
export type Kind = (typeof KINDS)[number];
export const isKind = (value: unknown): value is Kind => typeof value === "string" && (KINDS as readonly string[]).includes(value);
export const UNITS = ["day", "week", "month", "year"] as const;
export type Unit = (typeof UNITS)[number];
export const isUnit = (value: unknown): value is Unit => typeof value === "string" && (UNITS as readonly string[]).includes(value);

/** Expected life in years, and the jobs proposed for a new asset of this kind (texts under `assets.usual`). */
export const KIND_DEFAULTS: Record<Kind, { life: number; jobs: { key: UsualJob; every: number; unit: Unit }[] }> = {
  sound: { life: 5, jobs: [{ key: "cables", every: 3, unit: "month" }] },
  instrument: { life: 8, jobs: [{ key: "tuning", every: 3, unit: "month" }] },
  it: { life: 4, jobs: [{ key: "updates", every: 6, unit: "month" }] },
  energy: { life: 8, jobs: [{ key: "oilFilters", every: 3, unit: "month" }, { key: "batteries", every: 1, unit: "month" }] },
  cooling: { life: 8, jobs: [{ key: "airFilters", every: 3, unit: "month" }] },
  furniture: { life: 10, jobs: [{ key: "light", every: 12, unit: "month" }] },
  vehicle: { life: 6, jobs: [{ key: "engineOil", every: 3, unit: "month" }, { key: "insurance", every: 12, unit: "month" }] },
  building: { life: 30, jobs: [{ key: "roof", every: 6, unit: "month" }] },
  kitchen: { life: 5, jobs: [] },
  other: { life: 5, jobs: [] },
};
export const USUAL_JOBS = ["cables", "tuning", "updates", "oilFilters", "batteries", "airFilters", "light", "engineOil", "insurance", "roof"] as const;
export type UsualJob = (typeof USUAL_JOBS)[number];

export const STATES = ["new", "ordered", "good", "worn", "broken", "out_of_service", "lost", "sold"] as const;
export type State = (typeof STATES)[number];
export const isState = (value: unknown): value is State => typeof value === "string" && (STATES as readonly string[]).includes(value);
/** Not in the church's hands: left out of the counts and of the upkeep. */
export const isAway = (state: string) => state === "lost" || state === "sold" || state === "ordered";
export const WORK_KINDS = ["preventive", "repair", "inspection"] as const;
export type WorkKind = (typeof WORK_KINDS)[number];
export const isWorkKind = (value: unknown): value is WorkKind => typeof value === "string" && (WORK_KINDS as readonly string[]).includes(value);
export const WORK_STATUSES = ["reported", "planned", "ongoing", "done", "cancelled"] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];
export const isWorkStatus = (value: unknown): value is WorkStatus => typeof value === "string" && (WORK_STATUSES as readonly string[]).includes(value);
export const USAGES = ["service", "power_cut", "event", "test", "works", "other"] as const;
export const OIL_LEVELS = ["normal", "topped", "low"] as const;
export const PART_UNITS = ["piece", "litre", "kg", "metre", "box", "set"] as const;
export const TABS = ["dashboard", "register", "upkeep", "work", "meters", "parts", "funds"] as const;
export type Tab = (typeof TABS)[number];
export const isTab = (value: unknown): value is Tab => typeof value === "string" && (TABS as readonly string[]).includes(value);

export interface Asset {
  id: string; branch_id: string | null; reference: string; name: string; kind: Kind; state: State; location: string | null; ministry_id: string | null; lead: string | null; brand: string | null; model: string | null; serial: string | null;
  quantity: number; acquired_on: string | null; value: number | null; currency: string | null; supplier: string | null; warranty_until: string | null; life_years: number | null; power: string | null; tank_litres: number | null;
  meter_unit: "h" | "km" | null; meter_start: number | null; meter_since: string | null; description: string | null;
}
export interface Plan {
  id: string; asset_id: string; label: string; every: number | null; unit: Unit; every_meter: number | null; once: boolean; last_on: string | null; last_meter: number | null; starts_on: string | null; done_on: string | null;
  lead: string | null; active: boolean; checklist: string[]; cost: number | null; currency: string; created_on: string;
}
export interface Work {
  id: string; asset_id: string; plan_id: string | null; kind: WorkKind; status: WorkStatus; on_date: string; description: string; provider: string | null; cost: number | null; currency: string; stop_days: number | null; meter: number | null;
  checks: number[]; already_paid: boolean;
}
export interface Reading {
  id: string; asset_id: string; on_date: string; started_at: string | null; stopped_at: string | null; meter: number; usage: string; litres: number | null; litre_price: number | null; currency: string; oil: string | null; operator: string | null;
  checks_done: boolean | null; notes: string | null;
}
export interface Part { id: string; branch_id: string; asset_id: string | null; name: string; part_number: string; unit: string; quantity: number; minimum: number | null; price: number | null; currency: string; supplier: string | null }
export interface StoredNeed {
  id: string; branch_id: string; need_key: string; source: NeedSource; asset_id: string | null; subject: string; amount: number | null; currency: string; beneficiary: string | null; due_on: string | null; justification: string | null;
  status: "proposed" | "sent" | "set_aside"; reason: string | null; decided_on: string | null; decided_by_name: string | null;
}
export interface Register { assets: Asset[]; plans: Plan[]; works: Work[]; readings: Reading[]; parts: Part[]; needs: StoredNeed[] }

const DAY = 86400000;
const stamp = (date: string) => Date.parse(`${date}T00:00:00Z`);
export const addDays = (date: string, days: number) => new Date(stamp(date) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((stamp(to) - stamp(from)) / DAY);
/** The 31st plus one month is the last day of the next month, not the 3rd of the one after. */
export function addPeriod(date: string, count: number, unit: Unit): string {
  if (unit === "day" || unit === "week") return addDays(date, count * (unit === "week" ? 7 : 1));
  const [year, month, day] = date.split("-").map(Number);
  const months = month - 1 + count * (unit === "year" ? 12 : 1);
  const last = new Date(Date.UTC(year, months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, months, Math.min(day, last))).toISOString().slice(0, 10);
}
const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

export type Money = { USD: number; CDF: number };
export function sumMoney<T extends { currency: string | null }>(rows: T[], value: (row: T) => number): Money {
  const total: Money = { USD: 0, CDF: 0 };
  for (const row of rows) total[row.currency === "CDF" ? "CDF" : "USD"] += value(row);
  return { USD: round(total.USD), CDF: round(total.CDF) };
}
export const bought = (asset: Pick<Asset, "value" | "quantity">) => (asset.value ?? 0) * asset.quantity;
/** Value today: it falls evenly over the asset's expected life. */
export function valueToday(asset: Pick<Asset, "value" | "quantity" | "acquired_on" | "life_years" | "kind">, today: string): number {
  const value = bought(asset);
  if (!asset.acquired_on || !value) return value;
  const age = daysBetween(asset.acquired_on, today) / 365.25;
  return round(Math.max(0, value * (1 - age / (asset.life_years ?? KIND_DEFAULTS[asset.kind].life))));
}

const readingKey = (reading: Reading) => `${reading.on_date}${reading.stopped_at ?? reading.started_at ?? ""}`;
export const readingsOf = (register: Pick<Register, "readings">, assetId: string) =>
  register.readings.filter((reading) => reading.asset_id === assetId).sort((a, b) => readingKey(a).localeCompare(readingKey(b)) || a.meter - b.meter);
export function meterNow(asset: Asset, register: Pick<Register, "readings" | "works">): number {
  return Math.max(asset.meter_start ?? 0, ...register.readings.filter((row) => row.asset_id === asset.id).map((row) => row.meter), ...register.works.filter((row) => row.asset_id === asset.id && row.meter !== null).map((row) => row.meter!));
}
/** Hours (or kilometres) a day, over the last four months when there are two readings in them. Zero under a week of history. */
export function meterRate(asset: Asset, register: Pick<Register, "readings">, today: string): number {
  if (!asset.meter_unit || !asset.meter_since) return 0;
  const all = [{ date: asset.meter_since, meter: asset.meter_start ?? 0 }, ...readingsOf(register, asset.id).map((row) => ({ date: row.on_date, meter: row.meter }))];
  const recent = all.filter((point) => point.date >= addDays(today, -120));
  const points = recent.length >= 2 ? recent : all;
  if (points.length < 2) return 0;
  const days = daysBetween(points[0].date, points[points.length - 1].date);
  return days < 7 ? 0 : Math.max(0, (points[points.length - 1].meter - points[0].meter) / days);
}

/** Next date on the calendar. A job never done counts from the purchase, or from the day it was planned. */
export function nextDate(plan: Plan, asset: Pick<Asset, "acquired_on">): string {
  const every = plan.every ?? 1;
  if (plan.last_on) return addPeriod(plan.last_on, every, plan.unit);
  if (plan.starts_on && !asset.acquired_on) return addPeriod(plan.starts_on, every, plan.unit);
  if (!asset.acquired_on) return plan.created_on;
  const next = addPeriod(asset.acquired_on, every, plan.unit);
  return next < plan.created_on ? plan.created_on : next;
}

export type PlanTone = "past" | "late" | "soon" | "ok";
export interface PlanStatus {
  tone: PlanTone;
  /** What to say: over the meter, late by days, due within so much on the meter, due in days, later. */
  say: "done" | "overMeter" | "lateDays" | "soonMeter" | "soonDays" | "atMeter" | "on";
  /** Days left, the nearest of calendar and meter; negative when late. */
  days: number;
  meterLeft: number | null;
  meterDue: number | null;
  date: string | null;
  /** Day the meter should reach the figure at the present rhythm. */
  forecast: string | null;
}
const FAR = 1e6;
export function planStatus(plan: Plan, asset: Asset, register: Pick<Register, "readings" | "works">, today: string): PlanStatus {
  if (plan.done_on) return { tone: "past", say: "done", days: FAR, meterLeft: null, meterDue: null, date: plan.done_on, forecast: null };
  const date = plan.every && !plan.once ? nextDate(plan, asset) : null;
  const byDate = date ? daysBetween(today, date) : null;
  let meterDue: number | null = null;
  let meterLeft: number | null = null;
  let byMeter: number | null = null;
  if (plan.every_meter && asset.meter_unit) {
    meterDue = plan.once ? plan.every_meter : (plan.last_meter ?? asset.meter_start ?? 0) + plan.every_meter;
    meterLeft = round(meterDue - meterNow(asset, register), 1);
    const rate = meterRate(asset, register, today);
    if (meterLeft <= 0) byMeter = 0;
    else if (rate > 0) byMeter = Math.ceil(meterLeft / rate);
  }
  const days = Math.min(byDate ?? FAR, byMeter ?? FAR);
  const forecast = byMeter !== null && byMeter > 0 ? addDays(today, byMeter) : null;
  const rest = { meterLeft, meterDue, date, forecast };
  if (meterLeft !== null && meterLeft <= 0) return { tone: "late", say: "overMeter", ...rest, days: Math.min(days, -1) };
  if (byDate !== null && byDate < 0) return { tone: "late", say: "lateDays", ...rest, days: byDate };
  if (meterLeft !== null && (meterLeft <= Math.max(10, plan.every_meter! * 0.1) || (byMeter !== null && byMeter <= 14))) return { tone: "soon", say: "soonMeter", ...rest, days };
  if (byDate !== null && byDate <= 14 && (meterLeft === null || byDate <= (byMeter ?? FAR))) return { tone: "soon", say: "soonDays", ...rest, days };
  return meterLeft !== null ? { tone: "ok", say: "atMeter", ...rest, days } : { tone: "ok", say: "on", ...rest, days };
}

export interface DueJob { plan: Plan; asset: Asset; status: PlanStatus }
/** Every running job of the assets in service, the most urgent first. */
export function dueJobs(register: Register, today: string): DueJob[] {
  const assets = new Map(register.assets.map((asset) => [asset.id, asset]));
  return register.plans
    .flatMap((plan) => {
      const asset = assets.get(plan.asset_id);
      if (!asset || !plan.active || plan.done_on || isAway(asset.state) || asset.state === "out_of_service") return [];
      return [{ plan, asset, status: planStatus(plan, asset, register, today) }];
    })
    .sort((a, b) => a.status.days - b.status.days || (a.status.meterLeft ?? 1e9) - (b.status.meterLeft ?? 1e9) || a.plan.label.localeCompare(b.plan.label));
}
export const metered = (register: Pick<Register, "assets">) => register.assets.filter((asset) => asset.meter_unit && !isAway(asset.state));
export const openRepairs = (register: Pick<Register, "works">) => register.works.filter((work) => work.kind === "repair" && work.status !== "done" && work.status !== "cancelled");
export const lowParts = (parts: Part[]) => parts.filter((part) => (part.minimum ?? 0) > 0 && part.quantity <= part.minimum!);
/** Enough to come back to twice the alert level. */
export const partsToOrder = (part: Pick<Part, "minimum" | "quantity">) => Math.max(1, Math.ceil((part.minimum || 1) * 2 - part.quantity));

/** Fuel used per hour, measured from one refill to the next, and what was poured. */
export function fuelOf(asset: Asset, register: Pick<Register, "readings">, today: string) {
  const all = readingsOf(register, asset.id);
  const fills = all.filter((row) => (row.litres ?? 0) > 0);
  let perHour = 0;
  let last = 0;
  if (fills.length >= 2) {
    const litres = fills.slice(1).reduce((sum, row) => sum + row.litres!, 0);
    const hours = fills[fills.length - 1].meter - fills[0].meter;
    if (hours >= 3) perHour = litres / hours;
    const lastHours = fills[fills.length - 1].meter - fills[fills.length - 2].meter;
    if (fills.length >= 3 && lastHours >= 8) last = fills[fills.length - 1].litres! / lastHours;
  }
  const recent = all.filter((row) => row.on_date >= addDays(today, -30));
  const priced = all.filter((row) => (row.litre_price ?? 0) > 0);
  const price = priced.length > 0 ? { amount: priced[priced.length - 1].litre_price!, currency: priced[priced.length - 1].currency } : null;
  return { perHour, last, fills: fills.length, litres30: round(recent.reduce((sum, row) => sum + (row.litres ?? 0), 0), 1), cost30: sumMoney(recent, (row) => (row.litres ?? 0) * (row.litre_price ?? 0)), price };
}
/** Litres for thirty days at the present rhythm; zero when it cannot be known. */
export function fuelNeed(asset: Asset, register: Pick<Register, "readings">, today: string): number {
  if (asset.meter_unit !== "h") return 0;
  return Math.ceil(round(meterRate(asset, register, today) * 30 * fuelOf(asset, register, today).perHour, 6));
}
/** Hours or kilometres of each of the last twelve months, from the month the meter started. */
export function meterByMonth(asset: Asset, register: Pick<Register, "readings">, today: string): { month: string; value: number }[] {
  if (!asset.meter_since) return [];
  const points = [{ date: asset.meter_since, meter: asset.meter_start ?? 0 }, ...readingsOf(register, asset.id).map((row) => ({ date: row.on_date, meter: row.meter }))];
  const totals = new Map<string, number>();
  for (let index = 1; index < points.length; index++) {
    const month = points[index].date.slice(0, 7);
    totals.set(month, (totals.get(month) ?? 0) + Math.max(0, points[index].meter - points[index - 1].meter));
  }
  return Array.from({ length: 12 }, (_, index) => addPeriod(`${today.slice(0, 7)}-01`, index - 11, "month").slice(0, 7))
    .filter((month) => month >= asset.meter_since!.slice(0, 7))
    .map((month) => ({ month, value: round(totals.get(month) ?? 0, 1) }));
}

export type Alert =
  | { key: "late"; asset: Asset; job: DueJob }
  | { key: "fuel"; asset: Asset; last: number; usual: number; more: number }
  | { key: "oil" | "unchecked"; asset: Asset; reading: Reading }
  | { key: "noReading"; asset: Asset; days: number }
  | { key: "part"; part: Part }
  | { key: "warranty"; asset: Asset };
export function alerts(register: Register, today: string): Alert[] {
  const list: Alert[] = dueJobs(register, today).filter((job) => job.status.tone === "late").map((job) => ({ key: "late", asset: job.asset, job }));
  for (const asset of metered(register)) {
    const fuel = fuelOf(asset, register, today);
    const last = readingsOf(register, asset.id).at(-1);
    if (fuel.perHour && fuel.last > fuel.perHour * 1.3) list.push({ key: "fuel", asset, last: fuel.last, usual: fuel.perHour, more: Math.round((fuel.last / fuel.perHour - 1) * 100) });
    if (last?.oil === "low") list.push({ key: "oil", asset, reading: last });
    if (last?.checks_done === false) list.push({ key: "unchecked", asset, reading: last });
    const silent = daysBetween(last?.on_date ?? asset.meter_since!, today);
    if (silent > 30) list.push({ key: "noReading", asset, days: silent });
  }
  for (const part of lowParts(register.parts)) list.push({ key: "part", part });
  for (const asset of register.assets) {
    if (!asset.warranty_until || isAway(asset.state)) continue;
    const left = daysBetween(today, asset.warranty_until);
    if (left >= 0 && left <= 60) list.push({ key: "warranty", asset });
  }
  return list;
}

export const NEED_SOURCES = ["plan", "intervention", "part", "fuel", "manual"] as const;
export type NeedSource = (typeof NEED_SOURCES)[number];
export const isNeedSource = (value: unknown): value is NeedSource => typeof value === "string" && (NEED_SOURCES as readonly string[]).includes(value);
/** Days before a job when its cost is offered to the logistics manager. */
export const NEED_NOTICE_DAYS = 14;
export type Need = { key: string; branchId: string | null; asset: Asset | null; amount: number | null; currency: string; beneficiary: string | null; dueOn: string | null } & (
  | { source: "plan"; job: DueJob }
  | { source: "intervention"; work: Work }
  | { source: "part"; part: Part; quantity: number }
  | { source: "fuel"; litres: number; perWeek: number; perHour: number; price: number }
);
/** What the job costs: the estimate written on it, otherwise what was paid the last time. */
export function planCost(plan: Plan, works: Work[]): { amount: number; currency: string } | null {
  if ((plan.cost ?? 0) > 0) return { amount: plan.cost!, currency: plan.currency };
  const last = works.filter((work) => work.plan_id === plan.id && (work.cost ?? 0) > 0 && work.status !== "cancelled").sort((a, b) => a.on_date.localeCompare(b.on_date)).at(-1);
  return last ? { amount: last.cost!, currency: last.currency } : null;
}
export const workNeedKey = (id: string) => `intervention:${id}`;
/** Money needed now, worked out from the register. A need already corrected, sent or set aside is not proposed again. */
export function findNeeds(register: Register, today: string): Need[] {
  const known = new Set(register.needs.map((need) => need.need_key));
  const assets = new Map(register.assets.map((asset) => [asset.id, asset]));
  const month = today.slice(0, 7);
  const needs: Need[] = [];
  for (const job of dueJobs(register, today)) {
    if (job.status.days > NEED_NOTICE_DAYS) continue;
    const cost = planCost(job.plan, register.works);
    needs.push({ source: "plan", key: `plan:${job.plan.id}:${job.plan.last_on ?? ""}:${job.plan.last_meter ?? ""}`, branchId: job.asset.branch_id, asset: job.asset, job, amount: cost?.amount ?? null, currency: cost?.currency ?? "USD",
      beneficiary: job.plan.lead, dueOn: job.status.days > 0 ? addDays(today, job.status.days) : today });
  }
  for (const work of register.works) {
    const asset = assets.get(work.asset_id);
    if (!asset || !((work.cost ?? 0) > 0) || work.status === "cancelled" || work.already_paid) continue;
    if (work.status === "done" && daysBetween(work.on_date, today) > 30) continue;
    needs.push({ source: "intervention", key: workNeedKey(work.id), branchId: asset.branch_id, asset, work, amount: work.cost, currency: work.currency, beneficiary: work.provider, dueOn: work.on_date > today ? work.on_date : null });
  }
  for (const part of lowParts(register.parts)) {
    if (!((part.price ?? 0) > 0)) continue;
    const quantity = partsToOrder(part);
    needs.push({ source: "part", key: `part:${part.id}:${month}`, branchId: part.branch_id, asset: part.asset_id ? (assets.get(part.asset_id) ?? null) : null, part, quantity, amount: round(quantity * part.price!), currency: part.currency, beneficiary: part.supplier, dueOn: null });
  }
  for (const asset of metered(register)) {
    const litres = fuelNeed(asset, register, today);
    const fuel = fuelOf(asset, register, today);
    if (litres < 1 || !fuel.price) continue;
    needs.push({ source: "fuel", key: `fuel:${asset.id}:${month}`, branchId: asset.branch_id, asset, litres, perWeek: meterRate(asset, register, today) * 7, perHour: fuel.perHour, price: fuel.price.amount, amount: round(litres * fuel.price.amount),
      currency: fuel.price.currency, beneficiary: null, dueOn: null });
  }
  return needs.filter((need) => !known.has(need.key));
}

/** Minutes between two times; past midnight counts as the next day. */
export function minutesBetween(from: string, to: string): number {
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  return (minutes(to) - minutes(from) + 1440) % 1440;
}
/** The hours written do not agree with the meter: more than a quarter (and half an hour) apart. */
export function hoursDisagree(from: string, to: string, meterGain: number): boolean {
  const hours = minutesBetween(from, to) / 60;
  return Math.abs(hours - meterGain) > Math.max(0.5, hours * 0.25);
}
