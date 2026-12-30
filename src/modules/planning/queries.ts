import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import { displayName } from "@/modules/members/model";

export type SharedCalendar = Awaited<ReturnType<typeof loadCalendars>>["calendars"][number];
export type AgendaShare = Awaited<ReturnType<typeof loadCalendars>>["shares"][number];

/** Calendars this reader may open, each with its agenda for the coming weeks; and whom the reader's own is shared with. */
export async function loadCalendars(access: MembersAccess, from: string, to: string) {
  if (!access.supabase || !access.organizationId) return { calendars: [], shares: [], accounts: [], staff: [] };
  const { supabase, organizationId, userId } = access;
  const [{ data: calendars }, { data: shares }, { data: staff }, { data: accounts }] = await Promise.all([
    supabase.rpc("my_calendars", { p_organization_id: organizationId }),
    supabase.from("pastor_calendar_delegates").select("id, delegate_profile_id, detail, can_book, until_on").eq("organization_id", organizationId).eq("owner_profile_id", userId ?? "").is("revoked_at", null).order("created_at"),
    supabase.rpc("staff_directory", { p_organization_id: organizationId }),
    supabase.rpc("church_accounts", { p_organization_id: organizationId }),
  ]);
  const withAgenda = await Promise.all(
    (calendars ?? []).slice(0, 8).map(async (calendar) => {
      const { data } = await supabase.rpc("pastor_agenda", { p_organization_id: organizationId, p_owner: calendar.owner_profile_id, p_from: from, p_to: to });
      return { ownerId: calendar.owner_profile_id, name: calendar.display_name, mine: calendar.mine, canBook: calendar.can_book, detail: calendar.detail, until: calendar.until_on, entries: data ?? [] };
    }),
  );
  const names = new Map((accounts ?? []).map((row) => [row.profile_id, row.display_name]));
  return {
    calendars: withAgenda,
    shares: (shares ?? []).map((row) => ({ id: row.id, profileId: row.delegate_profile_id, name: names.get(row.delegate_profile_id) ?? "—", detail: row.detail, canBook: row.can_book, until: row.until_on })),
    accounts: (accounts ?? []).map((row) => ({ id: row.profile_id, name: row.display_name, staff: row.is_staff })),
    staff: (staff ?? []).map((row) => ({ id: row.profile_id, name: row.display_name })),
  };
}

/** Year plans, preaching schedule, guests and invitations, as far as this reader may see them. */
export async function loadPlanning(access: MembersAccess, today: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [plans, items, slots, guests, invitations] = await Promise.all([
    supabase.from("ministry_year_plans").select("id, year, theme, objectives, status, approved_at").eq("organization_id", organizationId).order("year", { ascending: false }).limit(3),
    supabase.from("ministry_year_plan_items").select("plan_id, month, series, focus").eq("organization_id", organizationId).order("month"),
    supabase.from("preaching_schedule").select("id, branch_id, service_date, service_label, preacher_person_id, guest_speaker_id, passage, series, title, status").eq("organization_id", organizationId).gte("service_date", today).order("service_date").limit(60),
    supabase.from("guest_speakers").select("id, name, church").eq("organization_id", organizationId).is("archived_at", null).order("name"),
    supabase.from("preaching_invitations").select("id, direction, counterpart, pastor_profile_id, event_date, end_date, place, theme, status, note").eq("organization_id", organizationId).order("event_date", { ascending: false }).limit(40),
  ]);
  const personIds = [...new Set((slots.data ?? []).map((row) => row.preacher_person_id).filter((id): id is string => Boolean(id)))];
  const { data: persons } = personIds.length ? await supabase.from("persons").select("id, first_name, last_name, other_names").in("id", personIds) : { data: [] as { id: string; first_name: string; last_name: string; other_names: string | null }[] };
  const names = new Map((persons ?? []).map((person) => [person.id, displayName({ firstName: person.first_name, lastName: person.last_name, otherNames: person.other_names })]));
  const guestName = new Map((guests.data ?? []).map((guest) => [guest.id, guest.name]));
  const open = (invitations.data ?? []).filter((row) => row.direction === "incoming" && !["declined", "completed", "cancelled"].includes(row.status)).slice(0, 8);
  const clashes = new Map<string, { service_date: string; service_label: string }[]>();
  await Promise.all(
    open.map(async (row) => {
      const { data } = await supabase.rpc("invitation_clashes", { p_invitation_id: row.id });
      if (data?.length) clashes.set(row.id, data);
    }),
  );
  return {
    plans: (plans.data ?? []).map((plan) => ({ ...plan, items: (items.data ?? []).filter((item) => item.plan_id === plan.id) })),
    slots: (slots.data ?? []).map((row) => ({ ...row, preacher: row.preacher_person_id ? (names.get(row.preacher_person_id) ?? "—") : row.guest_speaker_id ? (guestName.get(row.guest_speaker_id) ?? "—") : null, guest: Boolean(row.guest_speaker_id) })),
    guests: guests.data ?? [],
    invitations: (invitations.data ?? []).map((row) => ({ ...row, clashes: clashes.get(row.id) ?? [] })),
  };
}

export async function loadSermonDrafts(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.from("sermon_drafts").select("id, title, passage, status, preach_on, updated_at").eq("organization_id", access.organizationId).is("archived_at", null).order("updated_at", { ascending: false }).limit(60);
  return data ?? [];
}

export async function loadSermonDraft(access: MembersAccess, draftId: string) {
  if (!access.supabase) return null;
  const [{ data: draft }, { data: versions }] = await Promise.all([
    access.supabase.from("sermon_drafts").select("id, title, passage, theme, series, language, body, status, preach_on, updated_at, archived_at").eq("id", draftId).maybeSingle(),
    access.supabase.from("sermon_draft_versions").select("id, title, body, saved_at").eq("draft_id", draftId).order("saved_at", { ascending: false }).limit(10),
  ]);
  return draft ? { ...draft, versions: versions ?? [] } : null;
}

/** The pastor's own list of people to call back; the calls made are kept a month on the page. */
export async function loadCalls(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await access.supabase
    .from("pastor_call_reminders")
    .select("id, person_id, name, phone, reason, call_on, call_at, done_at")
    .eq("organization_id", access.organizationId)
    .or(`done_at.is.null,done_at.gte.${since}`)
    .order("call_on")
    .limit(500);
  // An empty list would say "nobody to call": better the error page.
  if (error) throw new Error(`calls: ${error.code}`);
  return data ?? [];
}

/** Names proposed while the pastor types, with the number to call. */
export async function loadContacts(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.from("persons").select("id, first_name, last_name, other_names, phone").eq("organization_id", access.organizationId).is("archived_at", null).order("last_name").order("first_name").limit(1000);
  return (data ?? []).map((row) => ({ id: row.id, name: displayName({ firstName: row.first_name, lastName: row.last_name, otherNames: row.other_names }), phone: row.phone ?? "" }));
}

/** What a phone needs to accept the church's notifications; null while sending is not set up. */
export async function loadPublicKey(access: MembersAccess): Promise<string | null> {
  if (!access.supabase) return null;
  const { data } = await access.supabase.rpc("push_public_key");
  return data ?? null;
}
