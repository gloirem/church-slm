import { describe, expect, it } from "vitest";
import { addPeriod, alerts, dueJobs, findNeeds, fuelNeed, fuelOf, hoursDisagree, meterByMonth, meterRate, nextDate, partsToOrder, planStatus, valueToday, type Asset, type Part, type Plan, type Reading, type Register, type Work } from "./model";

const generator: Asset = {
  id: "g", branch_id: "b", reference: "PAT-0001", name: "Groupe", kind: "energy", state: "new", location: null, ministry_id: null, lead: null, brand: null, model: null, serial: null, quantity: 1, acquired_on: "2026-12-24", value: 7000, currency: "USD",
  supplier: null, warranty_until: null, life_years: 12, power: null, tank_litres: 40, meter_unit: "h", meter_start: 0, meter_since: "2026-12-24", description: null,
};
const plan = (values: Partial<Plan>): Plan => ({ id: "p", asset_id: "g", label: "Vidange", every: null, unit: "month", every_meter: null, once: false, last_on: null, last_meter: null, starts_on: null, done_on: null, lead: null, active: true, checklist: [], cost: null, currency: "USD", created_on: "2026-12-28", ...values });
const reading = (id: string, on_date: string, meter: number, values: Partial<Reading> = {}): Reading => ({ id, asset_id: "g", on_date, started_at: null, stopped_at: null, meter, usage: "service", litres: null, litre_price: null, currency: "USD", oil: null, operator: null, checks_done: true, notes: null, ...values });
const work = (values: Partial<Work>): Work => ({ id: "w", asset_id: "g", plan_id: null, kind: "repair", status: "done", on_date: "2027-01-20", description: "x", provider: null, cost: null, currency: "USD", stop_days: null, meter: null, checks: [], already_paid: false, ...values });
const register = (values: Partial<Register> = {}): Register => ({ assets: [generator], plans: [], works: [], readings: [], parts: [], needs: [], ...values });

describe("dates and values", () => {
  it("adds months without jumping over the short ones", () => {
    expect(addPeriod("2027-01-31", 1, "month")).toBe("2027-02-28");
    expect(addPeriod("2026-12-28", 3, "month")).toBe("2027-03-28");
    expect(addPeriod("2028-02-29", 1, "year")).toBe("2029-02-28");
    expect(addPeriod("2027-01-01", 2, "week")).toBe("2027-01-15");
  });
  it("lowers the value evenly over the asset's life", () => {
    expect(valueToday(generator, "2026-12-24")).toBe(7000);
    expect(Math.round(valueToday(generator, "2032-12-23"))).toBe(3501);
    expect(valueToday(generator, "2050-01-01")).toBe(0);
    expect(valueToday({ ...generator, acquired_on: null }, "2050-01-01")).toBe(7000);
  });
});

describe("maintenance", () => {
  it("counts a job never done from the purchase, the start or the day it was planned", () => {
    expect(nextDate(plan({ every: 6 }), generator)).toBe("2027-06-24");
    expect(nextDate(plan({ every: 3, starts_on: "2026-12-28" }), { acquired_on: null })).toBe("2027-03-28");
    expect(nextDate(plan({ every: 3 }), { acquired_on: null })).toBe("2026-12-28");
    expect(nextDate(plan({ every: 1 }), { acquired_on: "2020-01-01" })).toBe("2026-12-28");
    expect(nextDate(plan({ every: 1, last_on: "2027-01-10" }), generator)).toBe("2027-02-10");
  });
  it("says late, soon and later by the calendar", () => {
    expect(planStatus(plan({ every: 1, last_on: "2026-11-20" }), generator, register(), "2026-12-28")).toMatchObject({ tone: "late", say: "lateDays", days: -8 });
    expect(planStatus(plan({ every: 1, last_on: "2026-12-05" }), generator, register(), "2026-12-28")).toMatchObject({ tone: "soon", say: "soonDays", days: 8 });
    expect(planStatus(plan({ every: 6 }), generator, register(), "2026-12-28")).toMatchObject({ tone: "ok", say: "on", date: "2027-06-24" });
  });
  it("lets the meter decide when it comes first", () => {
    const readings = [reading("1", "2027-01-23", 30), reading("2", "2027-02-02", 40)];
    expect(meterRate(generator, { readings }, "2027-02-02")).toBe(1);
    expect(planStatus(plan({ every: 6, every_meter: 250 }), generator, register({ readings }), "2027-02-02")).toMatchObject({ tone: "ok", say: "atMeter", meterDue: 250, meterLeft: 210, days: 142 });
    expect(planStatus(plan({ every_meter: 50, once: true }), generator, register({ readings }), "2027-02-02")).toMatchObject({ tone: "soon", say: "soonMeter", meterLeft: 10, forecast: "2027-02-12" });
    expect(planStatus(plan({ every_meter: 50, once: true }), generator, register({ readings: [...readings, reading("3", "2027-02-20", 55)] }), "2027-02-20")).toMatchObject({ tone: "late", say: "overMeter", meterLeft: -5, days: -1 });
  });
  it("leaves out what is stopped, finished or not in the church's hands", () => {
    const plans = [plan({ every: 1 }), plan({ id: "q", every: 1, active: false }), plan({ id: "r", every_meter: 50, once: true, done_on: "2027-01-01" })];
    expect(dueJobs(register({ plans }), "2026-12-28")).toHaveLength(1);
    expect(dueJobs(register({ plans, assets: [{ ...generator, state: "out_of_service" }] }), "2026-12-28")).toHaveLength(0);
    expect(dueJobs(register({ plans, assets: [{ ...generator, state: "ordered" }] }), "2026-12-28")).toHaveLength(0);
  });
});

describe("meter and fuel", () => {
  const readings = [reading("1", "2027-01-03", 10, { litres: 30, litre_price: 1.5 }), reading("2", "2027-01-13", 20, { litres: 25, litre_price: 1.5 }), reading("3", "2027-01-23", 30, { litres: 40, litre_price: 1.6 })];
  it("measures consumption from one refill to the next", () => {
    const fuel = fuelOf(generator, { readings }, "2027-01-23");
    expect(fuel).toMatchObject({ perHour: 3.25, last: 4, fills: 3, litres30: 95, price: { amount: 1.6, currency: "USD" } });
    expect(fuel.cost30.USD).toBe(146.5);
    expect(fuelNeed(generator, { readings }, "2027-01-23")).toBe(98);
    expect(fuelNeed({ ...generator, meter_unit: "km" }, { readings }, "2027-01-23")).toBe(0);
  });
  it("adds the hours of each month since the meter started", () => {
    expect(meterByMonth(generator, { readings }, "2027-02-02")).toEqual([{ month: "2026-12", value: 0 }, { month: "2027-01", value: 30 }, { month: "2027-02", value: 0 }]);
  });
  it("notices hours that do not agree with the meter", () => {
    expect(hoursDisagree("08:00", "12:00", 4.2)).toBe(false);
    expect(hoursDisagree("08:00", "12:00", 7)).toBe(true);
    expect(hoursDisagree("22:00", "02:00", 4)).toBe(false);
  });
  it("warns about abnormal consumption, low oil and silence", () => {
    const thirsty = [...readings.slice(0, 2), reading("3", "2027-01-23", 30, { litres: 80, oil: "low", checks_done: false })];
    expect(alerts(register({ readings: thirsty }), "2027-01-23").map((alert) => alert.key)).toEqual(["fuel", "oil", "unchecked"]);
    expect(alerts(register({ readings }), "2027-03-01").map((alert) => alert.key)).toEqual(["noReading"]);
    expect(alerts(register({ assets: [{ ...generator, meter_unit: null, warranty_until: "2027-03-01" }] }), "2027-01-10").map((alert) => alert.key)).toEqual(["warranty"]);
  });
});

describe("money needed", () => {
  const part: Part = { id: "f", branch_id: "b", asset_id: "g", name: "Filtre", part_number: "", unit: "piece", quantity: 1, minimum: 2, price: 8, currency: "USD", supplier: null };
  it("orders back to twice the alert level", () => {
    expect(partsToOrder(part)).toBe(3);
    expect(partsToOrder({ minimum: null, quantity: 5 })).toBe(1);
  });
  it("proposes jobs, priced repairs, low parts and fuel, once each", () => {
    const base = register({
      plans: [plan({ every: 1, last_on: "2026-12-25" }), plan({ id: "far", every: 12 })],
      works: [work({ id: "old", cost: 90, on_date: "2026-11-01" }), work({ id: "paid", cost: 90, already_paid: true }), work({ id: "new", cost: 120 }), work({ id: "last", kind: "preventive", plan_id: "p", cost: 45, on_date: "2026-12-25" })],
      parts: [part, { ...part, id: "free", price: null }],
    });
    const needs = findNeeds(base, "2027-01-24");
    expect(needs.map((need) => [need.key, need.amount])).toEqual([["plan:p:2026-12-25:", 45], ["intervention:new", 120], ["intervention:last", 45], ["part:f:2027-01", 24]]);
    const seen = { ...base, needs: [{ need_key: "intervention:new" }, { need_key: "part:f:2027-01" }] as Register["needs"] };
    expect(findNeeds(seen, "2027-01-24").map((need) => need.source)).toEqual(["plan", "intervention"]);
  });
});
