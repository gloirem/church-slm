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

export const interviewName = (row: { person: { first_name: string; last_name: string; other_names: string | null } | null; external_name: string | null }) =>
  row.person ? [row.person.last_name, row.person.other_names, row.person.first_name].filter(Boolean).join(" ") : (row.external_name ?? "");

export interface CommentRow {
  id: string;
  branch_id: string;
  person_id: string | null;
  external_name: string | null;
  comment_on: string;
  label: string;
  body: string;
  interview_id: string | null;
  author_name: string | null;
  author_profile_id: string | null;
  created_at: string;
  person: { first_name: string; last_name: string; other_names: string | null; phone: string | null } | null;
  /** What the note said before each correction. */
  versions: { id: string; label: string; body: string; replaced_at: string }[];
}

/** The pastors' comments this reader may see (pastors of the church, senior pastor), the last written first. */
export async function loadComments(access: MembersAccess): Promise<CommentRow[]> {
  if (!access.supabase || !access.organizationId) return [];
  const [notes, versions] = await Promise.all([
    access.supabase
      .from("pastoral_comments")
      .select("id, branch_id, person_id, external_name, comment_on, label, body, interview_id, author_name, author_profile_id, created_at, person:persons(first_name, last_name, other_names, phone)")
      .eq("organization_id", access.organizationId)
      .order("comment_on", { ascending: false })
      // Two notes of the same day: the last one written comes first.
      .order("created_at", { ascending: false })
      .limit(2000),
    access.supabase.from("pastoral_comment_versions").select("id, comment_id, label, body, replaced_at").eq("organization_id", access.organizationId).order("replaced_at", { ascending: false }).limit(2000),
  ]);
  // An empty list would read as "no note": better the error page than a wrong answer about somebody.
  if (notes.error) throw new Error(`pastoral notes: ${notes.error.code}`);
  if (versions.error) console.error("[note versions]", versions.error.code, versions.error.message);
  return ((notes.data ?? []) as unknown as Omit<CommentRow, "versions">[]).map((note) => ({ ...note, versions: (versions.data ?? []).filter((version) => version.comment_id === note.id) }));
}

/** The pastors the form offers, as in 7.5. */
export async function loadCounselors(access: MembersAccess): Promise<string[]> {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.rpc("interview_counselors", { p_organization_id: access.organizationId });
  return (data ?? []).map((row) => row.name);
}

export interface PersonFile {
  person: Record<string, unknown> & { id: string; first_name: string; last_name: string; primary_branch_id: string; custom_fields: Record<string, string> | null };
  member: { status: string; member_number: string; joined_on: string | null; branch_id: string } | null;
  household: string | null;
  ministries: { name: string; role: string; skills: string | null }[];
  baptism: { baptized_on: string; note: string | null } | null;
}

/** Everything the church knows of a person, for the pastor's view (row-level security applies). */
export async function loadPersonFile(access: MembersAccess, personId: string): Promise<PersonFile | null> {
  if (!access.supabase || !access.organizationId) return null;
  const supabase = access.supabase;
  const { data: person } = await supabase.from("persons").select("*").eq("id", personId).eq("organization_id", access.organizationId).maybeSingle();
  if (!person) return null;
  const [member, household, ministries, baptism] = await Promise.all([
    supabase.from("members").select("status, member_number, joined_on, branch_id").eq("person_id", personId).is("archived_at", null).maybeSingle(),
    person.household_id ? supabase.from("households").select("name").eq("id", person.household_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("ministry_members").select("role, skills, ministry:ministries(name)").eq("person_id", personId).is("left_on", null),
    supabase.from("baptisms").select("baptized_on, note").eq("person_id", personId).is("archived_at", null).maybeSingle(),
  ]);
  return {
    person: person as PersonFile["person"],
    member: member.data ?? null,
    household: household.data?.name ?? null,
    ministries: (ministries.data ?? []).map((row) => ({ name: (row.ministry as unknown as { name: string } | null)?.name ?? "", role: row.role, skills: row.skills })),
    baptism: baptism.data ?? null,
  };
}
