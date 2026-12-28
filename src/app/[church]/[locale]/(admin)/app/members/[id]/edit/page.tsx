import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { updateMember } from "@/modules/members/actions";
import { displayName } from "@/modules/members/model";
import { loadMember } from "@/modules/members/queries";
import { loadRecordForm } from "@/modules/members/record-details";
import { MemberFields } from "@/modules/members/ui";

type Props = PageProps<"/[church]/[locale]/app/members/[id]/edit">;

/** A member page is never prerendered: it is rendered in full on request, under the reader's own session. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members.edit");
  return { title: t("title") };
}

export default async function EditMemberPage({ params, searchParams }: Props) {
  const [{ id }, query, church, locale, t, formLabels] = await Promise.all([
    params,
    searchParams,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("members"),
    getFormLabels(),
  ]);
  if (!UUID_SCHEMA.safeParse(id).success) notFound();
  const access = await getMembersAccess(church.slug);
  if (!access.connected || !access.can("persons.edit")) return <NoAccess />;
  const record = await loadMember(access, id);
  if (!record) notFound();
  const { member, person } = record;
  const extra = (person.custom_fields && typeof person.custom_fields === "object" && !Array.isArray(person.custom_fields) ? person.custom_fields : {}) as Record<string, unknown>;
  const text = (key: string) => (typeof extra[key] === "string" ? (extra[key] as string) : null);
  if (!access.branchesFor("persons.edit").some((branch) => branch.id === member.branch_id)) return <NoAccess />;
  await connection();
  const form = await loadRecordForm(access, locale, person.id);
  const answers = Object.fromEntries(Object.entries(extra).filter((entry): entry is [string, string] => typeof entry[1] === "string"));

  return (
    <>
      <PageHeader
        eyebrow={displayName({ firstName: person.first_name, lastName: person.last_name, otherNames: person.other_names })}
        title={t("edit.title")}
        description={t("edit.description")}
        actions={
          <Link href={`/app/members/${member.id}`} className={buttonClasses("secondary")}>
            {t("profile.back")}
          </Link>
        }
      />
      {query.incomplete === "1" && <Notice tone="error" title={t("form.incompleteTitle")}>{t("form.incomplete")}</Notice>}
      <Panel>
        <ActionForm
          action={updateMember.bind(null, member.id)}
          labels={formLabels}
          submitLabel={t("edit.submit")}
          connected
          warnOnLeave
          redirectTo="/app/members/{id}"
          className="gap-8"
        >
          <MemberFields
            values={{
              ...person,
              joined_on: member.joined_on,
              first_visit_on: member.first_visit_on,
              situation_pro: text("situation_pro"),
              profession: text("profession"),
              activite: text("activite"),
            }}
            record={form}
            extra={answers}
            locale={locale}
          />
        </ActionForm>
      </Panel>
    </>
  );
}
