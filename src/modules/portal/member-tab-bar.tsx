import "server-only";
import { getTranslations } from "next-intl/server";
import { getCurrentChurch } from "@/lib/tenant/current";
import { isModuleEnabled } from "@/lib/tenant/modules";
import { unreadCount } from "@/modules/comms/queries";
import { getMembersAccess } from "@/modules/members/access";
import { myPermissions } from "@/services/supabase/lookups";
import { MemberTabs, type TabLabels } from "./member-nav";
import { MEMBER_TABS } from "./model";

export async function getTabLabels(): Promise<TabLabels> {
  const t = await getTranslations("portal.app");
  return Object.fromEntries(MEMBER_TABS.map((tab) => [tab.key, t(`tabs.${tab.key}`)])) as TabLabels;
}

/**
 * The bar with the number of unread messages. `membersOnly`: in the student
 * space, somebody who only follows a course (no record, no role) has no use
 * for the member tabs and does not see them.
 */
export async function MemberTabBar({ membersOnly = false }: { membersOnly?: boolean }) {
  const [church, t, labels] = await Promise.all([getCurrentChurch(), getTranslations("portal.app"), getTabLabels()]);
  const access = await getMembersAccess(church.slug);
  if (membersOnly && access.connected) {
    if (!access.supabase || !access.organizationId || !access.userId) return null;
    const [{ data: person }, { data: grants }] = await Promise.all([
      access.supabase.from("persons").select("id").eq("organization_id", access.organizationId).eq("profile_id", access.userId).is("archived_at", null).maybeSingle(),
      myPermissions(access.organizationId),
    ]);
    if (!person && !grants?.length) return null;
  }
  const unread = await unreadCount(access);
  return <MemberTabs labels={labels} title={t("menu")} unread={unread} unreadLabel={t("unread", { count: unread })} hidden={isModuleEnabled(church, "events") ? [] : ["events"]} />;
}
