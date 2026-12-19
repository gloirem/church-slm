import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { createHousehold } from "@/modules/members/family-actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("households.create");
  return { title: t("title") };
}

export default async function NewHouseholdPage() {
  const [church, t, formLabels] = await Promise.all([getCurrentChurch(), getTranslations("households"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.create")) return <NoAccess />;
  const branches = access.branchesFor("persons.create");

  return (
    <>
      <PageHeader
        title={t("create.title")}
        actions={
          <Link href="/app/members/households" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        }
      />
      <Panel>
        <ActionForm
          action={createHousehold}
          labels={formLabels}
          submitLabel={t("create.submit")}
          connected={access.connected && branches.length > 0}
          redirectTo="/app/members/households/{id}"
        >
          <Input id="name" name="name" label={t("fields.name")} helper={t("fields.nameHelper")} required maxLength={120} autoComplete="off" />
          <Select id="branch_id" name="branch_id" label={t("fields.branch")} required defaultValue={branches[0]?.id ?? ""}>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </Select>
          <Textarea id="address" name="address" rows={2} label={t("fields.address")} optionalLabel={t("fields.optional")} maxLength={300} />
        </ActionForm>
      </Panel>
    </>
  );
}
