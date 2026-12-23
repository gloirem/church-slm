import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { NoAccess } from "@/modules/cms/ui";
import { CouplesTool } from "@/modules/couples/couples-tool";
import { isCouplesDepartment } from "@/modules/couples/model";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("couples");
  return { title: t("title") };
}

/** Couples: the path to marriage, follow-up files and lessons, for the department's counsellors only. */
export default async function CouplesPage() {
  const [church, t, m] = await Promise.all([getCurrentChurch(), getTranslations("couples"), getTranslations("ministries")]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected || !access.supabase || !access.organizationId) return <Notice tone="info">{m("preview")}</Notice>;
  await connection();
  const { supabase, organizationId } = access;
  const { data: departments } = await supabase.from("ministries").select("id, name, code").eq("organization_id", organizationId).eq("status", "active").order("name");
  for (const department of (departments ?? []).filter((row) => isCouplesDepartment(row.code))) {
    const { data } = await supabase.rpc("couples_open", { p_ministry: department.id });
    if (!data) continue;
    return (
      <>
        <PageHeader
          title={t("title")}
          description={t("description")}
          actions={<Link href={`/app/ministries/${department.id}`} className={buttonClasses("secondary")}>{t("back")}</Link>}
        />
        <CouplesTool
          ministryId={department.id}
          init={{ ...(data as Record<string, unknown>), today: todayIn(church.timeZone), logo: church.staff?.logo ?? null }}
          labels={{ loading: t("loading"), saving: t("saving"), failed: t("failed") }}
        />
      </>
    );
  }
  return <NoAccess />;
}
