import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import type { Asset, Plan, Reading, Register, StoredNeed, Work } from "./model";

export const editsAssets = (access: MembersAccess) => access.can("facilities.manage") || access.can("logistics.manage");
export const seesAssets = (access: MembersAccess) => editsAssets(access) || access.can("facilities.view") || access.can("finance.view");
/** The logistics manager's box: those who prepare needs, and finance. */
export const seesNeeds = (access: MembersAccess) => editsAssets(access) || access.can("finance.view");

const number = (value: unknown) => (value === null || value === undefined ? null : Number(value));
const time = (value: string | null) => (value ? value.slice(0, 5) : null);
const PAGE = 1000;

/** The whole register: assets, jobs, interventions, meter readings, parts and needs already handled. */
export async function loadRegister(access: MembersAccess): Promise<Register> {
  const empty: Register = { assets: [], plans: [], works: [], readings: [], parts: [], needs: [] };
  if (!access.supabase || !access.organizationId) return empty;
  const db = access.supabase;
  const org = access.organizationId;
  const [assets, plans, works, readings, parts, needs] = await Promise.all([
    db.from("gov_assets").select("id, branch_id, reference, name, kind, state, location, ministry_id, lead, brand, model, serial, quantity, acquired_on, value, currency, supplier, warranty_until, life_years, power, tank_litres, meter_unit, meter_start, meter_since, description").eq("organization_id", org).order("reference").limit(PAGE),
    db.from("asset_plans").select("id, asset_id, label, every, unit, every_meter, once, last_on, last_meter, starts_on, done_on, lead, active, checklist, cost, currency, created_at").eq("organization_id", org).order("created_at").limit(PAGE),
    db.from("asset_interventions").select("id, asset_id, plan_id, kind, status, on_date, description, provider, cost, currency, stop_days, meter, checks, already_paid").eq("organization_id", org).order("on_date", { ascending: false }).order("created_at", { ascending: false }).limit(PAGE),
    db.from("asset_readings").select("id, asset_id, on_date, started_at, stopped_at, meter, usage, litres, litre_price, currency, oil, operator, checks_done, notes").eq("organization_id", org).order("on_date", { ascending: false }).limit(PAGE),
    db.from("asset_parts").select("id, branch_id, asset_id, name, part_number, unit, quantity, minimum, price, currency, supplier").eq("organization_id", org).order("name").limit(PAGE),
    seesNeeds(access)
      ? db.from("asset_fund_requests").select("id, branch_id, need_key, source, asset_id, subject, amount, currency, beneficiary, due_on, justification, status, reason, decided_on, decided_by_name").eq("organization_id", org).order("created_at", { ascending: false }).limit(PAGE)
      : null,
  ]);
  return {
    assets: (assets.data ?? []).map((row) => ({ ...row, value: number(row.value), tank_litres: number(row.tank_litres), meter_start: number(row.meter_start) }) as Asset),
    plans: (plans.data ?? []).map((row) => ({ ...row, last_meter: number(row.last_meter), cost: number(row.cost), created_on: row.created_at.slice(0, 10) }) as Plan),
    works: (works.data ?? []).map((row) => ({ ...row, cost: number(row.cost), meter: number(row.meter) }) as Work),
    readings: (readings.data ?? []).map((row) => ({ ...row, meter: Number(row.meter), litres: number(row.litres), litre_price: number(row.litre_price), started_at: time(row.started_at), stopped_at: time(row.stopped_at) }) as Reading),
    parts: (parts.data ?? []).map((row) => ({ ...row, quantity: Number(row.quantity), minimum: number(row.minimum), price: number(row.price) })),
    needs: (needs?.data ?? []).map((row) => ({ ...row, amount: number(row.amount) }) as StoredNeed),
  };
}

export async function loadAssetPhoto(access: MembersAccess, assetId: string): Promise<string | null> {
  if (!access.supabase) return null;
  const { data } = await access.supabase.from("asset_photos").select("data").eq("asset_id", assetId).maybeSingle();
  return data?.data ?? null;
}

export async function loadPartsUsed(access: MembersAccess, workId: string) {
  if (!access.supabase) return [];
  const { data } = await access.supabase.from("asset_parts_used").select("part_id, quantity").eq("intervention_id", workId);
  return (data ?? []).map((row) => ({ ...row, quantity: Number(row.quantity) }));
}

/** Where each request sent to finance stands. */
export async function loadNeedStates(access: MembersAccess) {
  if (!access.supabase || !access.organizationId || !seesNeeds(access)) return [];
  const { data } = await access.supabase.rpc("asset_needs_state", { p_organization_id: access.organizationId });
  return data ?? [];
}

export async function loadDepartments(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.from("ministries").select("id, name").eq("organization_id", access.organizationId).order("name");
  return data ?? [];
}
