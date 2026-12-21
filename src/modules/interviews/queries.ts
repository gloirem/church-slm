import "server-only";
import type { MembersAccess } from "@/modules/members/access";

export interface InterviewRow {
  id: string;
  branch_id: string;
  person_id: string | null;
  external_name: string | null;
  interview_on: string;
  interview_time: string | null;
  counselor_name: string | null;
  counselor_profile_id: string | null;
  next_followup_on: string | null;
  notes: string | null;
  sheet: unknown;
  topic: string | null;
  status: string | null;
  source: string;
  created_at: string;
  person: { first_name: string; last_name: string; other_names: string | null; phone: string | null; date_of_birth: string | null; custom_fields: unknown } | null;
}

const COLUMNS =
  "id, branch_id, person_id, external_name, interview_on, interview_time, counselor_name, counselor_profile_id, next_followup_on, notes, sheet, topic, status, source, created_at, person:persons(first_name, last_name, other_names, phone, date_of_birth, custom_fields)";

/** The interviews this reader may see (the database decides: counsellor, author or senior pastor). */
export async function loadInterviews(access: MembersAccess): Promise<InterviewRow[] | null> {
  if (!access.supabase || !access.organizationId) return [];
  const { data, error } = await access.supabase
    .from("pastoral_interviews")
    .select(COLUMNS)
    .eq("organization_id", access.organizationId)
    .is("archived_at", null)
    .order("interview_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) {
    console.error("[interviews]", error.code, error.message);
    return null;
  }
  return (data ?? []) as unknown as InterviewRow[];
}

export const interviewName = (row: Pick<InterviewRow, "person" | "external_name">) =>
  row.person ? [row.person.last_name, row.person.other_names, row.person.first_name].filter(Boolean).join(" ") : (row.external_name ?? "");
