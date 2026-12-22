import "server-only";
import { connection } from "next/server";
import type { MembersAccess } from "@/modules/members/access";
import { displayName } from "@/modules/members/model";
import { createSupabaseServerClient } from "@/services/supabase/server";
import { completionPercent, dateStreak, dayNumberOn, daysSince, milestonesReached, nextUnread, QUIET_DAYS, streak, todayIn, TRIGGER_CODES, type Milestone } from "./model";
import { lookupOrganization } from "@/services/supabase/lookups";

export async function loadPlans(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase
    .from("reading_plans")
    .select("id, title, starts_on, status, kind, branch_id, translation, reader_app")
    .eq("organization_id", access.organizationId)
    .order("starts_on", { ascending: false })
    .limit(50);
  return data ?? [];
}

export interface ReaderSuggestion {
  id: string;
  name: string;
  number: string | null;
  phone: string | null;
  same_phone: boolean;
}

/** Readers of the church's Bible app the members database did not recognise, with the records they could be. */
export async function loadWaitingReaders(access: MembersAccess) {
  if (!access.supabase || !access.organizationId || !access.can("persons.edit")) return [];
  const { data } = await access.supabase.rpc("bible_readers_waiting", { p_organization_id: access.organizationId });
  return (data ?? []).map((row) => ({ ...row, name: [row.first_name, row.last_name, row.other_names].filter(Boolean).join(" "), suggestions: row.suggestions as unknown as ReaderSuggestion[] }));
}

/** One plan for leaders: its days, totals, and the readers who share their progress (alphabetical). */
export async function loadPlan(access: MembersAccess, planId: string, today: string, filter: { branchId?: string; groupId?: string } = {}) {
  if (!access.supabase || !access.organizationId) return null;
  const { data: plan } = await access.supabase.from("reading_plans").select("*").eq("id", planId).eq("organization_id", access.organizationId).maybeSingle();
  if (!plan) return null;
  const [{ data: days }, { data: overview }, { data: progress }, { data: followups }, { data: groups }, { data: log }] = await Promise.all([
    access.supabase.from("reading_plan_days").select("id, day_number, reference, note, reflection_question, prayer_point, devotional").eq("plan_id", planId).order("day_number"),
    access.supabase.rpc("reading_overview", { p_plan_id: planId }),
    access.supabase.rpc("reading_monitor", { p_plan_id: planId, p_branch_id: filter.branchId, p_group_id: filter.groupId }),
    access.supabase
      .from("reading_followups")
      .select("id, person_id, due_on, note, status, done_at")
      .eq("plan_id", planId)
      .order("status", { ascending: false })
      .order("due_on")
      .limit(100),
    access.supabase.from("small_groups").select("id, name").eq("organization_id", access.organizationId).is("archived_at", null).order("name").limit(200),
    access.supabase
      .from("reading_encouragements")
      .select("id, person_id, kind, milestone, body, sender_profile_id, read_at, created_at")
      .eq("plan_id", planId)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  const total = days?.length ?? 0;
  const sent = new Set((log ?? []).filter((word) => word.milestone).map((word) => `${word.person_id}:${word.milestone}`));
  const readers = (progress ?? []).map((row) => {
    const name = displayName({ firstName: row.first_name, lastName: row.last_name });
    const pending = milestonesReached(Number(row.completed), total).filter((milestone) => !sent.has(`${row.person_id}:${milestone}`));
    const quiet = daysSince(row.last_read_on ?? row.enrolled_on, today);
    return {
      personId: row.person_id,
      name,
      completed: Number(row.completed),
      done7: Number(row.done_7d),
      done30: Number(row.done_30d),
      percent: completionPercent(Number(row.completed), total),
      lastReadOn: row.last_read_on,
      /** The highest milestone not yet congratulated. */
      milestone: (pending.at(-1) ?? null) as Milestone | null,
      quietDays: quiet !== null && quiet >= QUIET_DAYS ? quiet : null,
    };
  });
  const names = new Map(readers.map((reader) => [reader.personId, reader.name]));
  return {
    plan,
    days: days ?? [],
    overview: overview?.[0] ?? null,
    readers,
    groups: groups ?? [],
    followups: (followups ?? []).map((row) => ({ ...row, name: names.get(row.person_id) ?? null })),
    log: (log ?? []).slice(0, 20).map((word) => ({ ...word, name: names.get(word.person_id) ?? null })),
  };
}

/** The signed-in reader's own journey. Everything is read through their own session. */
export async function loadMyReading(churchSlug: string, today: string, timeZone: string) {
  await connection();
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { state: "preview" } as const;
  const [{ data: claims }, { data: organizations }] = await Promise.all([
    supabase.auth.getClaims(),
    lookupOrganization(churchSlug),
  ]);
  const userId = claims?.claims.sub;
  const organizationId = organizations?.[0]?.id;
  if (!userId || !organizationId) return { state: "signedOut" } as const;
  const { data: person } = await supabase
    .from("persons")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("profile_id", userId)
    .is("archived_at", null)
    .maybeSingle();
  if (!person) return { state: "noRecord" } as const;

  const [{ data: plans }, { data: enrollments }, { data: words }] = await Promise.all([
    supabase.from("reading_plans").select("id, title, description, starts_on, kind, translation, branch_id, reader_app").eq("organization_id", organizationId).eq("status", "published").order("starts_on", { ascending: false }),
    supabase.from("reading_enrollments").select("id, plan_id, share_progress").eq("person_id", person.id).is("left_at", null),
    supabase.from("reading_encouragements").select("id, body, body_en, kind, created_at").eq("person_id", person.id).order("created_at", { ascending: false }).limit(5),
  ]);
  const enrollment = (enrollments ?? []).find((row) => (plans ?? []).some((plan) => plan.id === row.plan_id)) ?? null;
  const plan = (plans ?? []).find((row) => row.id === enrollment?.plan_id) ?? null;
  if (!plan || !enrollment) return { state: "choose", plans: plans ?? [], words: words ?? [] } as const;

  const [{ data: preferences }, { data: days }, { data: completions }, { data: reflections }] = await Promise.all([
    supabase.from("reading_preferences").select("auto_messages, reminder_time, channel_email, channel_whatsapp, channel_push").eq("person_id", person.id).maybeSingle(),
    supabase.from("reading_plan_days").select("day_number, reference, note, reflection_question, prayer_point, devotional").eq("plan_id", plan.id).order("day_number"),
    supabase.from("reading_completions").select("day_number, completed_at").eq("enrollment_id", enrollment.id).order("completed_at", { ascending: false }),
    supabase.from("reading_reflections").select("day_number, body").eq("enrollment_id", enrollment.id),
  ]);
  const done = (completions ?? []).map((row) => row.day_number);
  // The Bible app's plan is read at one's own pace: "today" is the next unread day.
  const ownPace = plan.reader_app !== null;
  const todayDay = ownPace ? nextUnread((days ?? []).map((day) => day.day_number), done) : dayNumberOn(plan.starts_on, today);
  return {
    state: "reading",
    plan,
    enrollment,
    days: days ?? [],
    done,
    todayDay,
    history: (completions ?? []).slice(0, 10),
    preferences: preferences ?? null,
    ownPace,
    streak: ownPace ? dateStreak((completions ?? []).map((row) => todayIn(timeZone, new Date(row.completed_at))), today) : streak(done, todayDay),
    reflections: new Map((reflections ?? []).map((row) => [row.day_number, row.body])),
    words: words ?? [],
  } as const;
}

/** The church's automatic messages: its own wording where it wrote one. */
export async function loadTriggers(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.from("reading_triggers").select("code, enabled, message_fr, message_en").eq("organization_id", access.organizationId);
  const own = new Map((data ?? []).map((row) => [row.code, row]));
  return TRIGGER_CODES.map((code) => ({ code, own: own.get(code) ?? null }));
}

export interface ReadingDashboard {
  enrolled: number;
  sharing: number;
  active_7d: number;
  completed_plans: number;
  readings_30d: number;
  messages_personal_30d: number;
  messages_automatic_30d: number;
  followups_open: number;
  formation_participants: number;
  plans: { plan_id: string; title: string; enrolled: number; active_7d: number }[];
  branches: { branch_id: string; enrolled: number; active_7d: number }[];
  trend: { week: string; readings: number; readers: number }[];
}

export async function loadReadingDashboard(access: MembersAccess): Promise<ReadingDashboard | null> {
  if (!access.supabase || !access.organizationId) return null;
  const { data } = await access.supabase.rpc("reading_dashboard", { p_organization_id: access.organizationId });
  return (data as unknown as ReadingDashboard | null) ?? null;
}

export async function loadDevotionals(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase
    .from("devotionals")
    .select("id, kind, language, title, scripture_ref, publish_on, status, audio_url, video_url")
    .eq("organization_id", access.organizationId)
    .order("publish_on", { ascending: false })
    .limit(100);
  return data ?? [];
}

/** Formation programmes with their steps and, for those who manage them, participation counts (no names). */
export async function loadProgrammes(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const supabase = access.supabase;
  const { data: programmes } = await supabase
    .from("formation_programmes")
    .select("id, kind, title, description, starts_on, ends_on, status")
    .eq("organization_id", access.organizationId)
    .order("created_at", { ascending: false })
    .limit(50);
  return Promise.all(
    (programmes ?? []).map(async (programme) => {
      const [{ data: steps }, { data: counts }] = await Promise.all([
        supabase.from("formation_steps").select("id, title, instructions, sort_order").eq("programme_id", programme.id).order("sort_order"),
        supabase.rpc("formation_overview", { p_programme_id: programme.id }),
      ]);
      const done = new Map((counts ?? []).map((row) => [row.step_id, Number(row.done)]));
      return { ...programme, participants: counts?.[0] ? Number(counts[0].participants) : null, steps: (steps ?? []).map((step) => ({ ...step, done: done.get(step.id) ?? 0 })) };
    }),
  );
}

/** The member's formation: published devotionals, open programmes, their own steps. Read through their own session. */
export async function loadMyFormation(churchSlug: string, locale: string) {
  await connection();
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { state: "preview" } as const;
  const [{ data: claims }, { data: organizations }] = await Promise.all([supabase.auth.getClaims(), lookupOrganization(churchSlug)]);
  const userId = claims?.claims.sub;
  const organizationId = organizations?.[0]?.id;
  if (!userId || !organizationId) return { state: "signedOut" } as const;
  const { data: person } = await supabase.from("persons").select("id").eq("organization_id", organizationId).eq("profile_id", userId).is("archived_at", null).maybeSingle();
  if (!person) return { state: "noRecord" } as const;
  const [{ data: devotionals }, { data: programmes }, { data: mine }] = await Promise.all([
    supabase
      .from("devotionals")
      .select("id, kind, language, title, scripture_ref, body, reflection_questions, audio_url, video_url, publish_on")
      .eq("organization_id", organizationId)
      .eq("status", "published")
      .order("publish_on", { ascending: false })
      .limit(30),
    supabase.from("formation_programmes").select("id, kind, title, description, starts_on, ends_on").eq("organization_id", organizationId).eq("status", "published").order("created_at", { ascending: false }).limit(30),
    supabase.from("formation_participants").select("id, programme_id").eq("person_id", person.id).is("left_at", null),
  ]);
  const programmeIds = (programmes ?? []).map((programme) => programme.id);
  const participantIds = (mine ?? []).map((row) => row.id);
  const [{ data: steps }, { data: checkins }] = await Promise.all([
    programmeIds.length ? supabase.from("formation_steps").select("id, programme_id, title, instructions, sort_order").in("programme_id", programmeIds).order("sort_order") : { data: [] },
    participantIds.length ? supabase.from("formation_checkins").select("participant_id, step_id, note, done_at").in("participant_id", participantIds) : { data: [] },
  ]);
  // The reader's language first, then the others.
  const sorted = [...(devotionals ?? [])].sort((a, b) => Number(b.language === locale) - Number(a.language === locale) || b.publish_on.localeCompare(a.publish_on));
  return {
    state: "ready",
    devotionals: sorted,
    programmes: (programmes ?? []).map((programme) => {
      const participant = (mine ?? []).find((row) => row.programme_id === programme.id) ?? null;
      return {
        ...programme,
        participantId: participant?.id ?? null,
        steps: (steps ?? [])
          .filter((step) => step.programme_id === programme.id)
          .map((step) => ({ ...step, checkin: (checkins ?? []).find((row) => row.participant_id === participant?.id && row.step_id === step.id) ?? null })),
      };
    }),
  } as const;
}
