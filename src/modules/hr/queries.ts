import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import type { HrDashboard, HrTab } from "./model";

type Supabase = NonNullable<MembersAccess["supabase"]>;
const name = (row: { first_name: string; last_name: string }) => `${row.first_name} ${row.last_name}`;

/** What every tab needs: the structure and the staff the reader may see. */
async function base(supabase: Supabase, organizationId: string) {
  const [departments, positions, staff, settings] = await Promise.all([
    supabase.from("hr_departments").select("id, name, branch_id, parent_id, ministry_id, description, active").eq("organization_id", organizationId).order("name"),
    supabase.from("hr_positions").select("id, title, department_id, reports_to_position_id, job_description, is_leadership, headcount, active").eq("organization_id", organizationId).order("title"),
    supabase
      .from("hr_employees")
      .select("id, employee_number, first_name, last_name, branch_id, department_id, position_id, supervisor_employee_id, category, status, start_date, end_date, profile_id, person_id")
      .eq("organization_id", organizationId)
      .order("last_name")
      .limit(1000),
    supabase.from("hr_settings").select("contract_alert_days, work_saturday, payroll_enabled, payroll_checked_by, payroll_checked_on, payroll_check_note").eq("organization_id", organizationId).maybeSingle(),
  ]);
  const staffRows = staff.data ?? [];
  return {
    departments: departments.data ?? [],
    positions: positions.data ?? [],
    staff: staffRows,
    staffName: new Map(staffRows.map((row) => [row.id, name(row)])),
    settings: settings.data ?? null,
  };
}

/** The HR workspace, one tab at a time. */
export async function loadHr(access: MembersAccess, tab: HrTab, options: { vacancyId: string | null; date: string; cycleId: string | null; runId: string | null; year: number }) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const shared = await base(supabase, organizationId);
  const want = (...tabs: HrTab[]) => tabs.includes(tab);
  const [dashboard, vacancies, candidates, interviews, appointments, leaveTypes, holidays, requests, balances, attendance, cycles, reviews, requirements, training, programmes, courses, components, runs, payslips] =
    await Promise.all([
      want("overview") ? supabase.rpc("hr_dashboard", { p_organization_id: organizationId }) : Promise.resolve({ data: null }),
      want("recruitment") ? supabase.from("hr_vacancies").select("id, title, position_id, branch_id, description, requirements, openings, closes_on, status, created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
      want("recruitment") && options.vacancyId
        ? supabase.from("hr_candidates").select("id, full_name, phone, email, source, applied_on, status, notes").eq("vacancy_id", options.vacancyId).order("applied_on")
        : Promise.resolve({ data: [] }),
      want("recruitment") && options.vacancyId
        ? supabase.from("hr_interviews").select("id, candidate_id, scheduled_at, place, panel, status, score, recommendation, notes, evaluated_by").order("scheduled_at")
        : Promise.resolve({ data: [] }),
      want("recruitment", "overview")
        ? supabase.from("hr_appointments").select("id, kind, candidate_id, employee_id, position_id, branch_id, starts_on, justification, status, proposed_by, proposed_by_name, decided_by_name, decision_note, created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(100)
        : Promise.resolve({ data: [] }),
      want("leave", "settings") ? supabase.from("hr_leave_types").select("id, code, name, paid, annual_days, max_carry_over, requires_document, active").eq("organization_id", organizationId).order("code") : Promise.resolve({ data: [] }),
      want("leave", "settings", "attendance") ? supabase.from("hr_holidays").select("id, on_date, name").eq("organization_id", organizationId).gte("on_date", `${options.year}-01-01`).lte("on_date", `${options.year}-12-31`).order("on_date") : Promise.resolve({ data: [] }),
      want("leave")
        ? supabase.from("hr_leave_requests").select("id, employee_id, leave_type_id, starts_on, ends_on, days, reason, status, supervisor_name, hr_name, decision_note, created_at").eq("organization_id", organizationId).gte("ends_on", `${options.year}-01-01`).order("starts_on", { ascending: false }).limit(300)
        : Promise.resolve({ data: [] }),
      want("leave") ? supabase.from("hr_leave_balances").select("id, employee_id, leave_type_id, year, entitled_days, carried_days, adjustment_days, note").eq("organization_id", organizationId).eq("year", options.year) : Promise.resolve({ data: [] }),
      want("attendance") ? supabase.from("hr_attendance").select("id, employee_id, work_date, status, check_in, check_out, note, recorded_by_name").eq("organization_id", organizationId).eq("work_date", options.date) : Promise.resolve({ data: [] }),
      want("performance", "overview") ? supabase.from("hr_review_cycles").select("id, name, starts_on, ends_on, status").eq("organization_id", organizationId).order("starts_on", { ascending: false }) : Promise.resolve({ data: [] }),
      want("performance") && options.cycleId
        ? supabase.from("hr_reviews").select("id, employee_id, reviewer_employee_id, status, rating, promotion_recommended, reviewed_by_name").eq("cycle_id", options.cycleId)
        : Promise.resolve({ data: [] }),
      want("training") ? supabase.from("hr_training_requirements").select("id, title, kind, applies_to, category, position_id, programme_id, course_id, renew_months, active").eq("organization_id", organizationId).order("title") : Promise.resolve({ data: [] }),
      want("training") ? supabase.from("hr_training").select("id, employee_id, requirement_id, title, kind, status, completed_on, expires_on").eq("organization_id", organizationId) : Promise.resolve({ data: [] }),
      want("training") ? supabase.from("formation_programmes").select("id, title").eq("organization_id", organizationId).order("title").limit(200) : Promise.resolve({ data: [] }),
      want("training") ? supabase.from("academy_courses").select("id, code, title").eq("organization_id", organizationId).neq("status", "archived").order("code").limit(300) : Promise.resolve({ data: [] }),
      want("payroll") ? supabase.from("hr_pay_components").select("id, code, name, kind, calculation, default_value, applies_to_all, note, active").eq("organization_id", organizationId).order("kind").order("code") : Promise.resolve({ data: [] }),
      want("payroll") ? supabase.from("hr_payroll_runs").select("id, period, status, totals, prepared_by, prepared_by_name, approved_by_name, approved_at, note").eq("organization_id", organizationId).order("period", { ascending: false }).limit(36) : Promise.resolve({ data: [] }),
      want("payroll") && options.runId
        ? supabase.from("hr_payslips").select("id, employee_id, currency, base_amount, allowances, gross, deductions, net, employer_cost, lines").eq("run_id", options.runId)
        : Promise.resolve({ data: [] }),
    ]);
  const candidateRows = candidates.data ?? [];
  const candidateIds = new Set(candidateRows.map((row) => row.id));
  return {
    ...shared,
    dashboard: (dashboard.data ?? null) as unknown as HrDashboard | null,
    vacancies: vacancies.data ?? [],
    candidates: candidateRows,
    interviews: (interviews.data ?? []).filter((row) => candidateIds.has(row.candidate_id)),
    appointments: appointments.data ?? [],
    leaveTypes: leaveTypes.data ?? [],
    holidays: holidays.data ?? [],
    requests: requests.data ?? [],
    balances: balances.data ?? [],
    attendance: attendance.data ?? [],
    cycles: cycles.data ?? [],
    reviews: reviews.data ?? [],
    requirements: requirements.data ?? [],
    training: training.data ?? [],
    programmes: (programmes.data ?? []) as { id: string; title: string }[],
    courses: (courses.data ?? []) as { id: string; code: string; title: string }[],
    components: components.data ?? [],
    runs: runs.data ?? [],
    payslips: payslips.data ?? [],
  };
}

/** One staff file with everything the reader may see of it. */
export async function loadEmployee(access: MembersAccess, employeeId: string, personQuery: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const shared = await base(supabase, organizationId);
  const employee = shared.staff.find((row) => row.id === employeeId);
  if (!employee) return null;
  const year = new Date().getUTCFullYear();
  const [details, contacts, history, contracts, documents, leaveTypes, balances, requests, attendance, objectives, reviews, cycles, training, requirements, programmes, salaries, components, overrides, payslips, people] =
    await Promise.all([
      supabase.from("hr_employees").select("*").eq("id", employeeId).maybeSingle(),
      supabase.from("hr_emergency_contacts").select("id, name, relationship, phone, priority").eq("employee_id", employeeId).order("priority"),
      supabase.from("hr_position_history").select("id, position_id, department_id, branch_id, supervisor_employee_id, from_date, reason, note, by_name, appointment_id").eq("employee_id", employeeId).order("from_date", { ascending: false }).order("created_at", { ascending: false }),
      supabase.from("hr_contracts").select("id, reference, kind, starts_on, ends_on, probation_ends_on, hours_per_week, notice_days, signed_on, status, renewed_from_id, notes").eq("employee_id", employeeId).order("starts_on", { ascending: false }),
      supabase.from("hr_documents").select("id, category, title, file_name, mime_type, size_bytes, confidentiality, visible_to_employee, expires_on, uploaded_by_name, created_at, contract_id").eq("employee_id", employeeId).order("created_at", { ascending: false }),
      supabase.from("hr_leave_types").select("id, code, name, annual_days, active").eq("organization_id", organizationId).order("code"),
      supabase.from("hr_leave_balances").select("id, leave_type_id, year, entitled_days, carried_days, adjustment_days, note").eq("employee_id", employeeId).eq("year", year),
      supabase.from("hr_leave_requests").select("id, leave_type_id, starts_on, ends_on, days, reason, status, supervisor_name, hr_name, decision_note").eq("employee_id", employeeId).order("starts_on", { ascending: false }).limit(50),
      supabase.from("hr_attendance").select("id, work_date, status, check_in, check_out, note, recorded_by_name").eq("employee_id", employeeId).order("work_date", { ascending: false }).limit(31),
      supabase.from("hr_objectives").select("id, cycle_id, title, measure, weight, due_on, status, set_by_name").eq("employee_id", employeeId).order("created_at", { ascending: false }),
      supabase.from("hr_reviews").select("*").eq("employee_id", employeeId).order("created_at", { ascending: false }),
      supabase.from("hr_review_cycles").select("id, name, status, starts_on, ends_on").eq("organization_id", organizationId).order("starts_on", { ascending: false }),
      supabase.from("hr_training").select("id, requirement_id, programme_id, course_id, title, kind, provider, starts_on, completed_on, expires_on, status, note").eq("employee_id", employeeId).order("created_at", { ascending: false }),
      supabase.from("hr_training_requirements").select("id, title, kind").eq("organization_id", organizationId).eq("active", true).order("title"),
      supabase.from("formation_programmes").select("id, title").eq("organization_id", organizationId).order("title").limit(200),
      access.can("hr.payroll") ? supabase.from("hr_salaries").select("id, grade, base_amount, currency, effective_from, reason, set_by_name").eq("employee_id", employeeId).order("effective_from", { ascending: false }) : Promise.resolve({ data: [] }),
      access.can("hr.payroll") ? supabase.from("hr_pay_components").select("id, code, name, kind, calculation, default_value, active").eq("organization_id", organizationId).eq("active", true).order("code") : Promise.resolve({ data: [] }),
      access.can("hr.payroll") ? supabase.from("hr_employee_components").select("id, component_id, value, from_date, to_date").eq("employee_id", employeeId).order("from_date", { ascending: false }) : Promise.resolve({ data: [] }),
      supabase.from("hr_payslips").select("id, run_id, period, currency, gross, deductions, net").eq("employee_id", employeeId).order("period", { ascending: false }).limit(24),
      personQuery.trim().length >= 2 ? supabase.rpc("hr_find_people", { p_organization_id: organizationId, p_query: personQuery.trim().slice(0, 60) }) : Promise.resolve({ data: [] as { id: string; name: string; branch_id: string; has_login: boolean; profile_id: string | null }[] }),
    ]);
  const available = await Promise.all(
    (leaveTypes.data ?? []).map(async (type) => [type.id, (await supabase.rpc("hr_leave_available", { p_employee: employeeId, p_type: type.id, p_year: year })).data ?? null] as const),
  );
  return {
    ...shared,
    employee: details.data ?? null,
    contacts: contacts.data ?? [],
    history: history.data ?? [],
    contracts: contracts.data ?? [],
    documents: documents.data ?? [],
    leaveTypes: leaveTypes.data ?? [],
    balances: balances.data ?? [],
    available: new Map(available),
    requests: requests.data ?? [],
    attendance: attendance.data ?? [],
    objectives: objectives.data ?? [],
    reviews: reviews.data ?? [],
    cycles: cycles.data ?? [],
    training: training.data ?? [],
    requirements: requirements.data ?? [],
    programmes: (programmes.data ?? []) as { id: string; title: string }[],
    salaries: salaries.data ?? [],
    components: components.data ?? [],
    overrides: overrides.data ?? [],
    payslips: payslips.data ?? [],
    people: people.data ?? [],
    year,
  };
}

/** "My HR": the signed-in person's own file, and what they must do for the people who report to them. */
export async function loadMyHr(access: MembersAccess) {
  if (!access.supabase || !access.organizationId || !access.userId) return null;
  const { supabase, organizationId, userId } = access;
  const { data: me } = await supabase
    .from("hr_employees")
    .select("id, employee_number, first_name, last_name, branch_id, department_id, position_id, supervisor_employee_id, category, status, start_date")
    .eq("organization_id", organizationId)
    .eq("profile_id", userId)
    .neq("status", "left")
    .maybeSingle();
  if (!me) return { me: null } as const;
  const year = new Date().getUTCFullYear();
  const [staff, positions, leaveTypes, requests, attendance, contracts, documents, objectives, reviews, training, payslips, runs, contacts, holidays] = await Promise.all([
    supabase.from("hr_employees").select("id, first_name, last_name, supervisor_employee_id, position_id, status").eq("organization_id", organizationId).neq("status", "left"),
    supabase.from("hr_positions").select("id, title").eq("organization_id", organizationId),
    supabase.from("hr_leave_types").select("id, code, name, annual_days, requires_document, active").eq("organization_id", organizationId).eq("active", true).order("code"),
    supabase.from("hr_leave_requests").select("id, employee_id, leave_type_id, starts_on, ends_on, days, reason, status, supervisor_name, hr_name, decision_note").eq("organization_id", organizationId).gte("ends_on", `${year - 1}-01-01`).order("starts_on", { ascending: false }).limit(200),
    supabase.from("hr_attendance").select("id, employee_id, work_date, status, check_in, check_out").eq("organization_id", organizationId).gte("work_date", new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10)).order("work_date", { ascending: false }),
    supabase.from("hr_contracts").select("id, reference, kind, starts_on, ends_on, status").eq("employee_id", me.id).order("starts_on", { ascending: false }),
    supabase.from("hr_documents").select("id, category, title, created_at").eq("employee_id", me.id).order("created_at", { ascending: false }),
    supabase.from("hr_objectives").select("id, employee_id, title, measure, weight, due_on, status, set_by_name").eq("organization_id", organizationId).order("created_at", { ascending: false }),
    supabase.from("hr_reviews").select("*").eq("organization_id", organizationId).in("status", ["open", "self_done", "reviewed", "acknowledged"]).order("created_at", { ascending: false }),
    supabase.from("hr_training").select("id, employee_id, title, kind, status, completed_on, expires_on").eq("employee_id", me.id).order("created_at", { ascending: false }),
    supabase.from("hr_payslips").select("id, run_id, period, currency, base_amount, allowances, gross, deductions, net, lines").eq("employee_id", me.id).order("period", { ascending: false }).limit(24),
    supabase.from("hr_review_cycles").select("id, name, status").eq("organization_id", organizationId),
    supabase.from("hr_emergency_contacts").select("id, name, relationship, phone, priority").eq("employee_id", me.id).order("priority"),
    supabase.from("hr_holidays").select("on_date").eq("organization_id", organizationId).gte("on_date", `${year}-01-01`),
  ]);
  const staffRows = staff.data ?? [];
  const teamIds = new Set(staffRows.filter((row) => row.id !== me.id).map((row) => row.id));
  const available = await Promise.all(
    (leaveTypes.data ?? []).map(async (type) => [type.id, (await supabase.rpc("hr_leave_available", { p_employee: me.id, p_type: type.id, p_year: year })).data ?? null] as const),
  );
  return {
    me,
    year,
    staffName: new Map(staffRows.map((row) => [row.id, name(row)])),
    team: staffRows.filter((row) => teamIds.has(row.id)),
    direct: staffRows.filter((row) => row.supervisor_employee_id === me.id),
    positionTitle: new Map((positions.data ?? []).map((row) => [row.id, row.title])),
    leaveTypes: leaveTypes.data ?? [],
    available: new Map(available),
    myRequests: (requests.data ?? []).filter((row) => row.employee_id === me.id),
    teamRequests: (requests.data ?? []).filter((row) => teamIds.has(row.employee_id)),
    attendance: attendance.data ?? [],
    contracts: contracts.data ?? [],
    documents: documents.data ?? [],
    myObjectives: (objectives.data ?? []).filter((row) => row.employee_id === me.id),
    teamObjectives: (objectives.data ?? []).filter((row) => teamIds.has(row.employee_id)),
    myReviews: (reviews.data ?? []).filter((row) => row.employee_id === me.id),
    teamReviews: (reviews.data ?? []).filter((row) => teamIds.has(row.employee_id)),
    cycleName: new Map((runs.data ?? []).map((row) => [row.id, row.name])),
    cycleOpen: new Set((runs.data ?? []).filter((row) => row.status === "open").map((row) => row.id)),
    training: training.data ?? [],
    payslips: payslips.data ?? [],
    contacts: contacts.data ?? [],
    holidays: (holidays.data ?? []).map((row) => row.on_date),
  };
}
