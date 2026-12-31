import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { registerMember } from "@/modules/members/actions";
import { loadRecordForm } from "@/modules/members/record-details";
import { RegisterForm } from "@/modules/members/register-form";
import { getMemberStatusLabels, MemberFields } from "@/modules/members/ui";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members.new");
  return { title: t("title") };
}

export default async function NewMemberPage() {
  const [church, locale, t, formLabels, statusLabels] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("members"),
    getFormLabels(),
    getMemberStatusLabels(),
  ]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.create")) return <NoAccess />;
  // Only the branches where this user may register: the database would refuse the others.
  const branches = access.branchesFor("persons.create");
  await connection();
  const record = await loadRecordForm(access, locale);

  return (
    <>
      <PageHeader
        title={t("new.title")}
        description={t("new.description")}
        actions={
          <Link href="/app/members" className={buttonClasses("secondary")}>
            {t("new.back")}
          </Link>
        }
      />
      {access.connected && branches.length === 0 && <Notice tone="info">{t("new.noBranch")}</Notice>}
      <Panel>
        <RegisterForm
          action={registerMember}
          connected={access.connected}
          allowed={branches.length > 0}
          labels={{
            ...formLabels,
            submit: t("new.submit"),
            duplicatesTitle: t("new.duplicatesTitle"),
            duplicatesBody: t("new.duplicatesBody"),
            alreadyMember: t("new.alreadyMember"),
            notMember: t("new.notMember"),
            matched: { phone: t("new.matched.phone"), email: t("new.matched.email"), name: t("new.matched.name") },
            confirmNew: t("new.confirmNew"),
          }}
        >
          <MemberFields membership={{ branches, statusLabels }} record={record} locale={locale} extra={{ ...church.usualPlace }} />
        </RegisterForm>
      </Panel>
    </>
  );
}
