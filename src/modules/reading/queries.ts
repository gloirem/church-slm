import "server-only";
import { connection } from "next/server";
import type { MembersAccess } from "@/modules/members/access";
import { displayName } from "@/modules/members/model";
import { createSupabaseServerClient } from "@/services/supabase/server";
import { dayNumberOn, daysSince, milestonesReached, QUIET_DAYS, streak, type Milestone } from "./model";

export async function loadPlans(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase
    .from("reading_plans")
    .select("id, title, starts_on, status")
    .eq("organization_id", access.organizationId)
    .order("starts_on", { ascending: false })
    .limit(50);
  return data ?? [];
}

/** One plan for leaders: its days, totals, and the readers who share their progress (alphabetical). */
export async function loadPlan(access: MembersAccess, planId: string, today: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { data: plan } = await access.supabase.from("reading_plans").select("*").eq("id", planId).eq("organization_id", access.organizationId).maybeSingle();
  if (!plan) return null;
  const [{ data: days }, { data: overview }, { data: progress }, { data: log }] = await Promise.all([
    access.supabase.from("reading_plan_days").select("id, day_number, reference, note").eq("plan_id", planId).order("day_number"),
    access.supabase.rpc("reading_overview", { p_plan_id: planId }),
    access.supabase.rpc("reading_progress", { p_plan_id: planId }),
    access.supabase
      .from("reading_encouragements")
      .select("id, person_id, kind, milestone, body, created_at")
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
    log: (log ?? []).slice(0, 20).map((word) => ({ ...word, name: names.get(word.person_id) ?? null })),
  };
}

/** The signed-in reader's own journey. Everything is read through their own session. */
export async function loadMyReading(churchSlug: string, today: string) {
  await connection();
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { state: "preview" } as const;
  const [{ data: claims }, { data: organizations }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.rpc("resolve_organization", { p_slug: churchSlug }),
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
    supabase.from("reading_plans").select("id, title, description, starts_on").eq("organization_id", organizationId).eq("status", "published").order("starts_on", { ascending: false }),
    supabase.from("reading_enrollments").select("id, plan_id, share_progress").eq("person_id", person.id).is("left_at", null),
    supabase.from("reading_encouragements").select("id, body, kind, created_at").eq("person_id", person.id).order("created_at", { ascending: false }).limit(5),
  ]);
  const enrollment = (enrollments ?? []).find((row) => (plans ?? []).some((plan) => plan.id === row.plan_id)) ?? null;
  const plan = (plans ?? []).find((row) => row.id === enrollment?.plan_id) ?? null;
  if (!plan || !enrollment) return { state: "choose", plans: plans ?? [], words: words ?? [] } as const;

  const [{ data: days }, { data: completions }, { data: reflections }] = await Promise.all([
    supabase.from("reading_plan_days").select("day_number, reference, note").eq("plan_id", plan.id).order("day_number"),
    supabase.from("reading_completions").select("day_number").eq("enrollment_id", enrollment.id),
    supabase.from("reading_reflections").select("day_number, body").eq("enrollment_id", enrollment.id),
  ]);
  const done = (completions ?? []).map((row) => row.day_number);
  const todayDay = dayNumberOn(plan.starts_on, today);
  return {
    state: "reading",
    plan,
    enrollment,
    days: days ?? [],
    done,
    todayDay,
    streak: streak(done, todayDay),
    reflections: new Map((reflections ?? []).map((row) => [row.day_number, row.body])),
    words: words ?? [],
  } as const;
}
