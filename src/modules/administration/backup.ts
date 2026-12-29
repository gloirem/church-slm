import "server-only";
import type { Locale } from "@/i18n/config";
import type { Cell, Sheet } from "@/lib/xlsx";
import type { MembersAccess } from "@/modules/members/access";
import { databaseColumns, exportColumns } from "@/modules/members/export-columns";

/** `money` numbers, `day` dates, `names:<register>` the name behind a reference, any other word a place in the wording. */
type Column = [column: string, title: string, kind?: string];
interface Register {
  sheet: string;
  table: string;
  order: string;
  columns: Column[];
}
const RUBRICS = "finance.rubrics";
const STATUS = "finance.status";
const HEADINGS = "social.headings";
const WAY = "administration.backup.ways";
/** The registers of the copy, sheet by sheet. The database decides which rows each person may read; an empty sheet is left out. */
const REGISTERS: Register[] = [
  { sheet: "journal", table: "fin_entries", order: "entry_date", columns: [["entry_date", "date", "day"], ["account_id", "account", "names:fin_accounts"], ["direction", "way", WAY], ["category", "category"], ["rubric", "rubric", RUBRICS], ["item_label", "label"], ["note", "note"], ["service_label", "service"], ["amount", "amount", "money"], ["currency", "currency"], ["project_id", "project", "names:fin_projects"], ["status", "status", STATUS], ["payment_method", "method", "finance.payment.methods"], ["payment_reference", "paymentReference"], ["receipt_number", "receipt"], ["entered_by_name", "by"], ["validated_by_name", "validatedBy"], ["validated_at", "validatedOn", "day"], ["explanation", "explanation"]] },
  { sheet: "requests", table: "fin_requests", order: "created_at", columns: [["reference", "reference"], ["created_at", "date", "day"], ["subject", "subject"], ["kind", "kind", "finance.kinds"], ["rubric", "rubric", RUBRICS], ["beneficiary", "beneficiary"], ["amount", "amount", "money"], ["currency", "currency"], ["account_id", "account", "names:fin_accounts"], ["due_on", "due", "day"], ["status", "status", "finance.requests.status"], ["paid_on", "paidOn", "day"], ["requested_by_name", "by"], ["justification", "explanation"], ["reject_reason", "reason"]] },
  { sheet: "costs", table: "fin_recurring_items", order: "label", columns: [["label", "label"], ["rubric", "rubric", RUBRICS], ["expense_kind", "kind", "finance.kinds"], ["amount", "amount", "money"], ["currency", "currency"], ["frequency", "frequency", "finance.frequencies"], ["starts_on", "from", "day"], ["account_id", "account", "names:fin_accounts"], ["active", "active", "yes"]] },
  { sheet: "suppliers", table: "fin_supplier_payments", order: "due_on", columns: [["due_on", "due", "day"], ["supplier", "supplier"], ["label", "label"], ["amount", "amount", "money"], ["currency", "currency"], ["rubric", "rubric", RUBRICS], ["sent_at", "sentOn", "day"], ["set_aside_reason", "reason"]] },
  { sheet: "budget", table: "fin_budget_lines", order: "year", columns: [["year", "year"], ["direction", "way", WAY], ["line_key", "rubric", RUBRICS], ["amount", "amountUsd", "money"], ["months", "months"]] },
  { sheet: "accounts", table: "fin_accounts", order: "name", columns: [["name", "name"], ["kind", "kind", "finance.accounts.kinds"], ["description", "description"], ["archived_at", "closedOn", "day"]] },
  { sheet: "rates", table: "fin_exchange_rates", order: "effective_on", columns: [["effective_on", "date", "day"], ["cdf_per_usd", "rate", "money"]] },
  { sheet: "collections", table: "fin_collections", order: "received_on", columns: [["received_on", "date", "day"], ["occasion", "service"], ["attendance", "attendance"], ["account_id", "account", "names:fin_accounts"], ["handed_by", "handedBy"], ["witness", "witness"], ["recorded_by_name", "by"], ["remark", "note"], ["cancelled_on", "cancelledOn", "day"], ["cancelled_detail", "reason"]] },
  { sheet: "counts", table: "fin_counts", order: "counted_on", columns: [["counted_on", "date", "day"], ["account_id", "account", "names:fin_accounts"], ["currency", "currency"], ["expected", "expected", "money"], ["counted", "counted", "money"], ["status", "status", "finance.counts.status"], ["witness", "witness"], ["counted_by_name", "by"], ["note", "note"]] },
  { sheet: "projects", table: "fin_projects", order: "name", columns: [["name", "name"], ["category", "category"], ["description", "description"], ["target_amount", "amount", "money"], ["currency", "currency"], ["starts_on", "from", "day"], ["ends_on", "to", "day"], ["lead_name", "lead"], ["progress", "progress"], ["status", "status", "finance.projects.status"], ["closing_note", "note"]] },
  { sheet: "pledges", table: "fin_pledges", order: "pledged_on", columns: [["pledged_on", "date", "day"], ["project_id", "project", "names:fin_projects"], ["pledger_name", "name"], ["phone", "phone"], ["amount", "amount", "money"], ["anonymous", "anonymous", "yes"]] },
  { sheet: "beneficiaries", table: "social_beneficiaries", order: "number", columns: [["number", "reference"], ["full_name", "name"], ["category", "category", "social.categories"], ["sex", "sex"], ["birth_year", "birthYear"], ["phone", "phone"], ["place", "place"], ["household_size", "household"], ["guardian", "guardian"], ["family", "family"], ["school", "school"], ["sponsor", "sponsor"], ["facility", "facility"], ["notes", "note"], ["archived_at", "closedOn", "day"]] },
  { sheet: "cases", table: "social_cases", order: "number", columns: [["number", "reference"], ["opened_on", "date", "day"], ["beneficiary_id", "beneficiary", "names:social_beneficiaries"], ["type", "kind", "social.types"], ["priority", "priority", "social.priorities"], ["status", "status", "social.statuses"], ["summary", "description"], ["respond_by", "due", "day"], ["follow_up_on", "followUp", "day"], ["closed_on", "closedOn", "day"], ["recorded_by_name", "by"]] },
  { sheet: "aids", table: "social_aids", order: "number", columns: [["number", "reference"], ["created_at", "date", "day"], ["beneficiary_id", "beneficiary", "names:social_beneficiaries"], ["kind", "kind", "social.modes"], ["heading", "rubric", HEADINGS], ["description", "description"], ["requested_amount", "requested", "money"], ["amount", "amount", "money"], ["currency", "currency"], ["mode", "method", "social.modes"], ["status", "status", "social.aidStatus"], ["decided_by_name", "validatedBy"], ["paid_on", "paidOn", "day"], ["paid_by_name", "paidBy"], ["paid_to", "paidTo"], ["receipt", "receipt"], ["cosigned_by_name", "cosignedBy"], ["comment", "note"]] },
  { sheet: "income", table: "social_income", order: "received_on", columns: [["number", "reference"], ["received_on", "date", "day"], ["source", "kind", "social.tools.income.sources"], ["donor", "donor"], ["heading", "rubric", HEADINGS], ["amount", "amount", "money"], ["currency", "currency"], ["status", "status", STATUS], ["recorded_by_name", "by"], ["note", "note"]] },
  { sheet: "registers", table: "social_register_entries", order: "started_on", columns: [["register", "register", "social.registers.names"], ["beneficiary_id", "beneficiary", "names:social_beneficiaries"], ["started_on", "from", "day"], ["review_on", "followUp", "day"], ["ended_on", "to", "day"], ["exit_reason", "reason", "social.exitReasons"], ["notes", "note"]] },
  { sheet: "visits", table: "social_visits", order: "visited_on", columns: [["visited_on", "date", "day"], ["place", "place", "social.tools.visit.places"], ["visitors", "visitors"], ["observations", "description"], ["needs", "needs"], ["recommended_priority", "priority", "social.priorities"], ["recorded_by_name", "by"]] },
  { sheet: "stock", table: "social_stock_moves", order: "moved_on", columns: [["moved_on", "date", "day"], ["item_id", "item", "names:social_stock_items"], ["direction", "way", WAY], ["quantity", "quantity", "money"], ["donor", "donor"], ["beneficiary_id", "beneficiary", "names:social_beneficiaries"], ["value_amount", "value", "money"], ["value_currency", "currency"], ["expires_on", "expires", "day"], ["recorded_by_name", "by"], ["note", "note"]] },
  { sheet: "partners", table: "social_partners", order: "name", columns: [["name", "name"], ["kind", "kind", "social.partnerKinds"], ["contact", "contact"], ["phone", "phone"], ["services", "description"], ["terms", "note"], ["active", "active", "yes"]] },
  { sheet: "activities", table: "church_activities", order: "starts_on", columns: [["title", "name"], ["category", "category", "activities.categories"], ["starts_on", "from", "day"], ["ends_on", "to", "day"], ["status", "status", "administration.backup.activityStatus"], ["proposed", "proposed", "yes"], ["dates_to_confirm", "toConfirm", "yes"], ["goal", "goal"], ["theme", "theme"], ["place", "place"], ["audience", "audience"], ["lead", "lead"], ["expected", "expected"], ["description", "description"], ["notes", "note"], ["result_participants", "attendance"], ["result_new", "newPeople"], ["result_cost", "cost", "money"], ["result_good", "good"], ["result_improve", "improve"]] },
  { sheet: "activityBudget", table: "activity_lines", order: "activity_id", columns: [["activity_id", "activity", "names:church_activities"], ["direction", "way", WAY], ["label", "label"], ["amount", "amountUsd", "money"]] },
  { sheet: "activityTasks", table: "activity_tasks", order: "due_on", columns: [["activity_id", "activity", "names:church_activities"], ["label", "label"], ["owner", "lead"], ["due_on", "due", "day"], ["done_on", "doneOn", "day"], ["done_by_name", "by"]] },
  { sheet: "speakers", table: "activity_speakers", order: "activity_id", columns: [["activity_id", "activity", "names:church_activities"], ["name", "name"], ["from_on", "from", "day"], ["to_on", "to", "day"], ["topic", "theme"], ["contact", "phone"]] },
  { sheet: "assets", table: "gov_assets", order: "reference", columns: [["reference", "reference"], ["name", "name"], ["kind", "kind", "assets.kinds"], ["state", "status", "assets.states"], ["location", "place"], ["lead", "lead"], ["brand", "brand"], ["model", "model"], ["serial", "serial"], ["quantity", "quantity"], ["acquired_on", "date", "day"], ["value", "value", "money"], ["currency", "currency"], ["supplier", "supplier"], ["warranty_until", "expires", "day"], ["description", "description"]] },
  { sheet: "plans", table: "asset_plans", order: "asset_id", columns: [["asset_id", "asset", "names:gov_assets"], ["label", "label"], ["every", "every"], ["unit", "unit", "assets.plan.units"], ["last_on", "lastOn", "day"], ["lead", "lead"], ["cost", "cost", "money"], ["currency", "currency"], ["active", "active", "yes"]] },
  { sheet: "work", table: "asset_interventions", order: "on_date", columns: [["on_date", "date", "day"], ["asset_id", "asset", "names:gov_assets"], ["kind", "kind", "assets.workKinds"], ["status", "status", "assets.statuses"], ["description", "description"], ["provider", "supplier"], ["cost", "cost", "money"], ["currency", "currency"], ["stop_days", "stopDays"]] },
  { sheet: "readings", table: "asset_readings", order: "on_date", columns: [["on_date", "date", "day"], ["asset_id", "asset", "names:gov_assets"], ["meter", "meter", "money"], ["litres", "litres", "money"], ["litre_price", "price", "money"], ["currency", "currency"], ["operator", "by"], ["notes", "note"]] },
  { sheet: "parts", table: "asset_parts", order: "name", columns: [["name", "name"], ["asset_id", "asset", "names:gov_assets"], ["part_number", "reference"], ["quantity", "quantity", "money"], ["minimum", "minimum", "money"], ["price", "price", "money"], ["currency", "currency"], ["supplier", "supplier"]] },
  { sheet: "campaigns", table: "evangelism_campaigns", order: "starts_on", columns: [["title", "name"], ["category", "category", "evangelism.categories"], ["starts_on", "from", "day"], ["ends_on", "to", "day"], ["location", "place"], ["status", "status", "evangelism.statuses"], ["budget_usd", "amountUsd", "money"], ["evaluation", "note"]] },
  { sheet: "outings", table: "outreach_activities", order: "activity_on", columns: [["activity_on", "date", "day"], ["campaign_id", "campaign", "names:evangelism_campaigns"], ["people_reached", "reached"], ["decisions", "decisions"], ["reconciliations", "reconciliations"], ["tracts", "tracts"], ["bibles", "bibles"], ["prayers", "prayers"], ["cost", "cost", "money"], ["cost_currency", "currency"], ["testimony", "note"], ["reported_by_name", "by"]] },
  { sheet: "evangelists", table: "evangelism_team", order: "name", columns: [["name", "name"], ["role", "kind", "evangelism.tools.team.roles"], ["phone", "phone"], ["active", "active", "yes"]] },
];
const NAME_OF: Record<string, string> = { social_beneficiaries: "full_name", church_activities: "title", evangelism_campaigns: "title" };
const PAGE = 1000;

/** Only what this file uses of the translator, over the whole wording. */
export interface Words {
  (key: string): string;
  has(key: string): boolean;
}
type Row = Record<string, unknown>;
interface Reader {
  from(table: string): { select(columns: string): { eq(column: string, value: string): { order(column: string): { order(column: string): { range(from: number, to: number): PromiseLike<{ data: Row[] | null; error: { message: string } | null }> } } } } };
}

/** Every register the person may read, one sheet each. Throws when a register cannot be read: a copy with a hole must not look whole. */
export async function loadBackup(access: MembersAccess, t: Words, locale: Locale): Promise<Sheet[]> {
  if (!access.supabase || !access.organizationId) return [];
  const org = access.organizationId;
  // The list of tables is data here, so the typed client cannot follow it.
  const db = access.supabase as unknown as Reader;
  const read = async (table: string, columns: string, order: string) => {
    const rows: Row[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db.from(table).select(columns).eq("organization_id", org).order(order).order("id").range(from, from + PAGE - 1);
      if (error) throw new Error(`${table}: ${error.message}`);
      rows.push(...(data ?? []));
      if ((data ?? []).length < PAGE) return rows;
    }
  };
  const wanted = [...new Set(REGISTERS.flatMap((register) => register.columns.flatMap(([, , kind]) => (kind?.startsWith("names:") ? [kind.slice(6)] : []))))];
  const [names, tables, members] = await Promise.all([
    Promise.all(wanted.map(async (table) => [table, new Map((await read(table, `id, ${NAME_OF[table] ?? "name"}`, "id")).map((row) => [String(row.id), String(row[NAME_OF[table] ?? "name"])]))] as const)).then((all) => new Map(all)),
    Promise.all(REGISTERS.map((register) => read(register.table, ["id", ...register.columns.map(([column]) => column)].join(", "), register.order))),
    loadMembers(access, t, locale),
  ]);
  const cell = (value: unknown, kind: string | undefined): Cell => {
    if (value === null || value === undefined || value === "") return null;
    if (kind === "day") return { date: String(value).slice(0, 10) };
    if (kind === "money") return Number(value);
    if (kind === "yes") return t(value ? "administration.backup.yes" : "administration.backup.no");
    if (kind?.startsWith("names:")) return names.get(kind.slice(6))?.get(String(value)) ?? null;
    if (kind && t.has(`${kind}.${String(value)}`)) return t(`${kind}.${String(value)}`);
    return typeof value === "number" ? value : Array.isArray(value) ? value.join(" ; ") : String(value);
  };
  return [
    ...(members ? [members] : []),
    ...REGISTERS.flatMap((register, index) =>
      tables[index].length === 0
        ? []
        : [{ name: t(`administration.backup.sheets.${register.sheet}`), header: register.columns.map(([, title]) => t(`administration.backup.columns.${title}`)), rows: tables[index].map((row) => register.columns.map(([column, , kind]) => cell(row[column], kind))) }],
    ),
  ];
}

/** The register of members with every column, for those who may export it. */
async function loadMembers(access: MembersAccess, t: Words, locale: Locale): Promise<Sheet | null> {
  if (!access.supabase || !access.organizationId) return null;
  const { data: definitions } = await access.supabase.from("person_field_definitions").select("key, label").eq("organization_id", access.organizationId).is("archived_at", null);
  const labels = new Map((definitions ?? []).map((row) => [row.key, row.label as Record<string, string> | null]));
  const columns = exportColumns([...labels.keys()]).map((column) => column.key).filter((key) => key !== "street" && key !== "age");
  const { data, error } = await access.supabase.rpc("export_people", { p_organization_id: access.organizationId, p_columns: databaseColumns(columns, [...labels.keys()]) });
  // The database refuses those who may not export the register: the copy goes on without it.
  if (error?.code === "42501") return null;
  if (error) throw new Error(`members: ${error.message}`);
  const title = (key: string) => {
    if (!key.startsWith("f_")) return t(`members.excel.columns.${key}`);
    const label = labels.get(key.slice(2));
    return label?.[locale] ?? label?.fr ?? t(`members.filters.fields.${key.slice(2)}`);
  };
  const rows = ((Array.isArray(data) ? data : []) as Row[]).map((row) =>
    columns.map((key): Cell => {
      const value = row[key];
      if (value === null || value === undefined || value === "") return null;
      if (key === "date_of_birth" || key === "joined_on" || key === "married_on") return { date: String(value).slice(0, 10) };
      const words = key === "gender" ? `members.excel.${String(value)}` : key === "status" ? `members.status.${String(value)}` : key === "f_situation_pro" ? `members.work.situations.${String(value)}` : null;
      if (words && t.has(words)) return t(words);
      return typeof value === "number" ? value : Array.isArray(value) ? value.join(", ") : typeof value === "object" ? Object.values(value).filter(Boolean).join(", ") : String(value);
    }),
  );
  return rows.length > 0 ? { name: t("members.title"), header: columns.map(title), rows } : null;
}

export async function loadLastBackup(access: MembersAccess): Promise<string | null> {
  if (!access.supabase || !access.organizationId) return null;
  const { data } = await access.supabase.rpc("last_backup", { p_organization_id: access.organizationId });
  return data ?? null;
}
