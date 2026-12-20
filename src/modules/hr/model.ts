/** Division 10, human resources: the values the database accepts, and small pure helpers. */

export const HR_TABS = ["overview", "staff", "structure", "recruitment", "leave", "attendance", "performance", "training", "payroll", "settings"] as const;
export type HrTab = (typeof HR_TABS)[number];
export const isHrTab = (value: unknown): value is HrTab => typeof value === "string" && (HR_TABS as readonly string[]).includes(value);

export const CATEGORIES = ["full_time", "part_time", "ministry_worker", "contractor", "intern", "volunteer_stipend"] as const;
export const EMPLOYEE_STATUSES = ["active", "probation", "suspended", "left"] as const;
export const END_REASONS = ["resigned", "contract_ended", "dismissed", "retired", "deceased", "other"] as const;
export const POST_REASONS = ["transfer", "acting", "correction"] as const;
export const HISTORY_REASONS = ["initial", "appointment", "promotion", "transfer", "leadership", "acting", "correction", "departure"] as const;
export const APPOINTMENT_KINDS = ["hire", "promotion", "transfer", "leadership"] as const;
export const VACANCY_STATUSES = ["draft", "open", "closed", "filled", "cancelled"] as const;
export const CANDIDATE_STATUSES = ["applied", "shortlisted", "interview", "selected", "appointed", "rejected", "withdrawn"] as const;
export const RECOMMENDATIONS = ["appoint", "hold", "reject"] as const;
export const CONTRACT_KINDS = ["permanent", "fixed_term", "part_time", "consultancy", "internship", "ministry_covenant"] as const;
export const CONTRACT_STATUSES = ["draft", "active", "renewed", "ended", "terminated"] as const;
export const DOCUMENT_CATEGORIES = ["contract", "identity", "certificate", "cv", "photo", "medical", "appraisal", "payslip", "other"] as const;
export const DOCUMENT_TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const LEAVE_STATUSES = ["requested", "supervisor_approved", "approved", "rejected", "cancelled"] as const;
export const ATTENDANCE_STATUSES = ["present", "late", "remote", "absent", "on_leave", "holiday", "mission"] as const;
export const OBJECTIVE_STATUSES = ["planned", "in_progress", "achieved", "partly", "not_achieved"] as const;
export const REVIEW_STATUSES = ["open", "self_done", "reviewed", "acknowledged"] as const;
export const TRAINING_KINDS = ["mandatory", "leadership", "professional", "certification", "other"] as const;
export const TRAINING_STATUSES = ["planned", "in_progress", "completed", "cancelled"] as const;
export const REQUIREMENT_SCOPES = ["all", "leadership", "category", "position"] as const;
export const COMPONENT_KINDS = ["allowance", "deduction", "employer"] as const;
export const CALCULATIONS = ["fixed", "percent_of_base", "percent_of_gross"] as const;
export const RUN_STATUSES = ["draft", "submitted", "approved", "sent", "cancelled"] as const;
export const CURRENCIES = ["USD", "CDF"] as const;

/** A safe stored file name: letters, digits, dot, dash and underscore, keeping the extension of the declared type. */
export function storedFileName(original: string, mimeType: string): string {
  const extension = DOCUMENT_TYPES[mimeType] ?? "bin";
  const base = original.replace(/\.[^.]*$/, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[^A-Za-z0-9]+/, "").slice(0, 80);
  return `${base || "document"}.${extension}`;
}

/** Working days between two dates, as the database counts them (holidays excluded, Saturday by setting). */
export function workingDays(from: string, to: string, holidays: readonly string[] = [], saturday = false): number {
  const start = new Date(`${from}T12:00:00Z`);
  const end = new Date(`${to}T12:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;
  const off = new Set(holidays);
  let days = 0;
  for (let day = start; day <= end; day = new Date(day.getTime() + 86_400_000)) {
    const weekday = day.getUTCDay();
    if (weekday === 0 || (weekday === 6 && !saturday)) continue;
    if (off.has(day.toISOString().slice(0, 10))) continue;
    days += 1;
  }
  return days;
}

export interface HrDashboard {
  total: number;
  probation: number;
  suspended: number;
  by_category: Record<string, number>;
  by_branch: { branch_id: string; count: number }[];
  by_department: { department_id: string | null; count: number }[];
  on_leave_today: number;
  leave_waiting: number;
  annual_left: number;
  contracts_ending: { contract_id: string; employee_id: string; name: string | null; ends_on: string }[];
  no_contract: number;
  training_required: number;
  training_done: number;
  reviews: { cycle: string | null; by_status: Record<string, number> };
  vacancies_open: number;
  appointments_waiting: number;
}

export interface PayslipLine {
  code: string;
  name: string;
  kind: "allowance" | "deduction" | "employer";
  calculation: string;
  value: number;
  amount: number;
}

/** Days until a date (negative when past). */
export function daysUntil(date: string, today: string): number {
  return Math.round((new Date(`${date}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86_400_000);
}
