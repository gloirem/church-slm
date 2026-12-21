import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import { tally, type CommsDashboard, type CommsTab } from "./model";

/** What a writer may address: the database checks again on every save. */
async function audienceOptions(access: MembersAccess) {
  const { supabase, organizationId } = access;
  if (!supabase || !organizationId) return { ministries: [], groups: [], classes: [] };
  const [ministries, groups, classes] = await Promise.all([
    supabase.from("ministries").select("id, name").eq("organization_id", organizationId).eq("status", "active").order("name").limit(200),
    supabase.from("small_groups").select("id, name").eq("organization_id", organizationId).is("archived_at", null).order("name").limit(200),
    supabase.from("academy_classes").select("id, title").eq("organization_id", organizationId).in("status", ["planned", "open", "running"]).order("title").limit(200),
  ]);
  return {
    ministries: (ministries.data ?? []).map((row) => ({ id: row.id, name: row.name })),
    groups: (groups.data ?? []).map((row) => ({ id: row.id, name: row.name })),
    classes: (classes.data ?? []).map((row) => ({ id: row.id, name: row.title })),
  };
}

const MESSAGE_COLUMNS =
  "id, audience, branch_id, ministry_id, group_id, class_id, person_types, topic, subject, body, channels, status, needs_approval, scheduled_for, author_name, submitted_at, decided_by_name, decided_at, return_reason, sent_at, recipients, created_by, created_at";

/** The communications workspace, one tab at a time. */
export async function loadComms(access: MembersAccess, tab: CommsTab, options: { personQuery: string }) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const want = (...tabs: CommsTab[]) => tabs.includes(tab);
  const empty = Promise.resolve({ data: [] as never[] });
  const query = options.personQuery.trim();
  const [dashboard, messages, templates, settings, people, audiences] = await Promise.all([
    want("overview") ? supabase.rpc("comm_dashboard", { p_organization_id: organizationId }) : Promise.resolve({ data: null }),
    want("overview", "messages", "approvals")
      ? supabase.from("comm_messages").select(MESSAGE_COLUMNS).eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(150)
      : empty,
    want("messages", "templates") ? supabase.from("comm_templates").select("id, name, topic, subject, body, active").eq("organization_id", organizationId).order("name") : empty,
    want("settings", "overview") ? supabase.from("comm_settings").select("sender_name, from_email, reply_to, site_url, email_enabled, daily_email_cap, policy_version").eq("organization_id", organizationId).maybeSingle() : Promise.resolve({ data: null }),
    want("consents", "messages") && query.length >= 2
      ? supabase.from("persons").select("id, first_name, last_name, email, primary_branch_id").eq("organization_id", organizationId).is("archived_at", null)
          .or(`first_name.ilike.%${query.replace(/[%,()]/g, "")}%,last_name.ilike.%${query.replace(/[%,()]/g, "")}%`).order("last_name").limit(30)
      : empty,
    want("messages") ? audienceOptions(access) : Promise.resolve({ ministries: [], groups: [], classes: [] }),
  ]);
  const personIds = (people.data ?? []).map((row) => row.id);
  const consents = want("consents") && personIds.length
    ? await supabase.from("comm_consents").select("person_id, topic, channel, status, captured_via, recorded_at, recorded_by_name").in("person_id", personIds).order("recorded_at", { ascending: false })
    : { data: [] as never[] };
  return {
    dashboard: (dashboard.data ?? null) as CommsDashboard | null,
    messages: messages.data ?? [],
    templates: templates.data ?? [],
    settings: settings.data ?? null,
    people: people.data ?? [],
    consents: consents.data ?? [],
    audiences,
  };
}

/** One message with its delivery results. */
export async function loadMessage(access: MembersAccess, messageId: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase } = access;
  const { data: message } = await supabase.from("comm_messages").select(MESSAGE_COLUMNS).eq("id", messageId).maybeSingle();
  if (!message) return null;
  const [deliveries, failures, people, names] = await Promise.all([
    supabase.from("comm_deliveries").select("channel, status, skip_reason").eq("message_id", messageId).limit(20000),
    supabase.from("comm_deliveries").select("id, channel, recipient_name, last_error, attempts").eq("message_id", messageId).eq("status", "failed").limit(50),
    message.audience === "people" ? supabase.from("comm_message_people").select("person_id").eq("message_id", messageId) : Promise.resolve({ data: [] as { person_id: string }[] }),
    Promise.all([
      message.ministry_id ? supabase.from("ministries").select("name").eq("id", message.ministry_id).maybeSingle() : null,
      message.group_id ? supabase.from("small_groups").select("name").eq("id", message.group_id).maybeSingle() : null,
      message.class_id ? supabase.from("academy_classes").select("title").eq("id", message.class_id).maybeSingle() : null,
    ]),
  ]);
  const chosen = (people.data ?? []).map((row) => row.person_id);
  const persons = chosen.length ? (await supabase.from("persons").select("id, first_name, last_name").in("id", chosen)).data ?? [] : [];
  const [ministry, group, klass] = names;
  return {
    message,
    tally: tally(deliveries.data ?? []),
    failures: failures.data ?? [],
    people: persons.map((row) => ({ id: row.id, name: `${row.first_name} ${row.last_name}` })),
    audienceName: ministry?.data?.name ?? group?.data?.name ?? klass?.data?.title ?? null,
    audiences: message.status === "draft" || message.status === "returned" ? await audienceOptions(access) : { ministries: [], groups: [], classes: [] },
  };
}

/** The signed-in person's inbox and e-mail choices. */
export async function loadInbox(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [notifications, preferences] = await Promise.all([
    supabase.from("notifications").select("id, topic, title, body, link, source_kind, read_at, created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(100),
    supabase.rpc("comm_my_preferences", { p_organization_id: organizationId }),
  ]);
  return {
    notifications: notifications.data ?? [],
    preferences: preferences.data ?? [],
    canChoose: (preferences.data ?? []).length > 0,
  };
}

/** Unread count for the member home. */
export async function unreadCount(access: MembersAccess): Promise<number> {
  if (!access.supabase || !access.organizationId) return 0;
  const { count } = await access.supabase.from("notifications").select("id", { count: "exact", head: true }).eq("organization_id", access.organizationId).is("read_at", null);
  return count ?? 0;
}
