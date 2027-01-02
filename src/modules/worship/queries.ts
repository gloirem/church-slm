import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import { addDays, isWorshipDepartment, type WorshipAccess } from "./model";

export interface WorshipDepartment { id: string; name: string; rights: WorshipAccess; member: boolean }

/** The worship departments the reader belongs to or manages, with what they may do there. */
export async function loadWorshipDepartments(access: MembersAccess): Promise<WorshipDepartment[]> {
  if (!access.supabase || !access.organizationId || !access.userId) return [];
  const { supabase, organizationId } = access;
  const [{ data }, { data: mine }] = await Promise.all([
    supabase.from("ministries").select("id, name, code").eq("organization_id", organizationId).eq("status", "active").order("name"),
    supabase.rpc("ministries_mine", { p_organization_id: organizationId }),
  ]);
  const own = new Set((mine ?? []).map((row) => row.id));
  const found = await Promise.all(
    (data ?? []).filter((row) => isWorshipDepartment(row.code)).map(async (row) => {
      const { data: rights, error } = await supabase.rpc("worship_access", { p_ministry: row.id });
      if (error) console.error("[worship]", error.code, error.message);
      return rights ? { id: row.id, name: row.name, rights: rights as unknown as WorshipAccess, member: own.has(row.id) } : null;
    }),
  );
  return found.filter((row): row is WorshipDepartment => row !== null);
}

/** Reads past the thousand rows one answer may hold. */
async function everyRow<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < 10_000; from += 1000) {
    const { data } = await page(from, from + 999);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  return rows;
}

/** Everything the department's pages show. The database leaves out what the reader may not see. */
export async function loadWorship(access: MembersAccess, ministryId: string, today: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const since = addDays(today, -92);
  const [slots, rehearsals, songs, files, practice, programmes, picks, team, roster, services] = await Promise.all([
    supabase.from("worship_slots").select("id, weekday, starts_at, ends_at, location, label, from_on, until_on").eq("ministry_id", ministryId).order("weekday").order("starts_at"),
    supabase.from("worship_rehearsals").select("id, slot_id, held_on, starts_at, ends_at, location, label, note, cancelled").eq("ministry_id", ministryId).gte("held_on", since).order("held_on"),
    supabase.from("worship_songs").select("id, title, author, language, song_key, tempo, link, lyrics, chords, note, archived_at").eq("ministry_id", ministryId).order("title").limit(1000),
    supabase.from("worship_song_files").select("id, song_id, part, title, mime").eq("ministry_id", ministryId).order("created_at").limit(1000),
    supabase.from("worship_practice").select("song_id, note").eq("ministry_id", ministryId),
    supabase.from("worship_programmes").select("id, kind, title, held_on, starts_at, note, status, submitted_at, decided_by_name, decided_at, decision_note").eq("ministry_id", ministryId).order("held_on", { ascending: false }).limit(200),
    everyRow((from, to) => supabase.from("worship_programme_songs").select("id, programme_id, song_id, sort_order, moment, song_key, lead_person_id, note").eq("ministry_id", ministryId).order("sort_order").order("id").range(from, to)),
    everyRow((from, to) => supabase.from("worship_programme_team").select("id, programme_id, person_id, part").eq("ministry_id", ministryId).order("created_at").order("id").range(from, to)),
    supabase.rpc("ministry_roster", { p_ministry: ministryId, p_history: true }),
    supabase.from("service_schedules").select("id, weekday, start_time, label").eq("organization_id", organizationId).eq("is_active", true).order("weekday").order("start_time"),
  ]);
  const ids = (rehearsals.data ?? []).map((row) => row.id);
  const marks = ids.length ? await everyRow((from, to) => supabase.from("worship_attendance").select("rehearsal_id, person_id, state").in("rehearsal_id", ids).order("id").range(from, to)) : [];
  const people = roster.data ?? [];
  return {
    slots: slots.data ?? [],
    rehearsals: rehearsals.data ?? [],
    marks,
    songs: songs.data ?? [],
    files: files.data ?? [],
    practice: practice.data ?? [],
    programmes: (programmes.data ?? []).map((row) => ({ ...row, songs: picks.filter((pick) => pick.programme_id === row.id), team: team.filter((member) => member.programme_id === row.id) })),
    people: people.filter((row) => !row.left_on),
    names: new Map(people.map((row) => [row.person_id, row.name])),
    services: services.data ?? [],
  };
}
export type WorshipData = NonNullable<Awaited<ReturnType<typeof loadWorship>>>;
export type Programme = WorshipData["programmes"][number];
export type Song = WorshipData["songs"][number];
