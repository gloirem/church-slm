import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { GENDERS } from "@/modules/members/model";
import { RegisterForm } from "@/modules/members/register-form";
import { registerVisitor } from "@/modules/visitors/actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("visitors.new");
  return { title: t("title") };
}

const GROUP = "grid gap-5 md:grid-cols-2";
const LEGEND = "mb-4 text-h3 font-semibold text-neutral-900";

export default async function NewVisitorPage() {
  const [church, t, f, m, formLabels] = await Promise.all([
    getCurrentChurch(),
    getTranslations("visitors"),
    getTranslations("members.fields"),
    getTranslations("members.new"),
    getFormLabels(),
  ]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.create")) return <NoAccess />;
  const branches = access.branchesFor("persons.create");
  // Leaders are offered for the first branch; with several branches the leader is chosen on the journey itself.
  const { data: leaders } =
    access.supabase && access.organizationId && branches.length === 1
      ? await access.supabase.rpc("followup_leaders", { p_organization_id: access.organizationId, p_branch_id: branches[0].id })
      : { data: null };
  const optional = f("optional");
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <PageHeader
        title={t("new.title")}
        description={t("new.description")}
        actions={
          <Link href="/app/visitors" className={buttonClasses("secondary")}>
            {t("new.back")}
          </Link>
        }
      />
      {access.connected && branches.length === 0 && <Notice tone="info">{t("new.noBranch")}</Notice>}
      <Panel>
        <RegisterForm
          action={registerVisitor}
          connected={access.connected}
          allowed={branches.length > 0}
          redirectBase="/app/visitors"
          labels={{
            ...formLabels,
            submit: t("new.submit"),
            duplicatesTitle: m("duplicatesTitle"),
            duplicatesBody: m("duplicatesBody"),
            alreadyMember: m("alreadyMember"),
            notMember: m("notMember"),
            matched: { phone: m("matched.phone"), email: m("matched.email"), name: m("matched.name") },
            confirmNew: m("confirmNew"),
          }}
        >
          <fieldset>
            <legend className={LEGEND}>{t("new.person")}</legend>
            <div className={GROUP}>
              <Input id="last_name" name="last_name" label={f("lastName")} required maxLength={80} autoComplete="off" />
              <Input id="first_name" name="first_name" label={f("firstName")} required maxLength={80} autoComplete="off" />
              <Input id="phone" name="phone" type="tel" inputMode="tel" label={f("phone")} helper={f("phoneHelper")} optionalLabel={optional} maxLength={32} autoComplete="off" />
              <Input id="email" name="email" type="email" label={f("email")} optionalLabel={optional} maxLength={254} autoComplete="off" />
              <Select id="gender" name="gender" label={f("gender")} optionalLabel={optional} defaultValue="">
                <option value="">{f("genderNone")}</option>
                {GENDERS.map((gender) => (
                  <option key={gender} value={gender}>
                    {f(gender)}
                  </option>
                ))}
              </Select>
              <Select id="preferred_locale" name="preferred_locale" label={f("language")} optionalLabel={optional} defaultValue="">
                <option value="">{f("languageNone")}</option>
                <option value="fr">{f("fr")}</option>
                <option value="en">{f("en")}</option>
              </Select>
              <div className="md:col-span-2">
                <Textarea id="address" name="address" rows={2} label={f("address")} optionalLabel={optional} maxLength={300} />
              </div>
            </div>
          </fieldset>

          <fieldset>
            <legend className={LEGEND}>{t("new.visit")}</legend>
            <div className={GROUP}>
              <Select id="branch_id" name="branch_id" label={f("branch")} required defaultValue={branches[0]?.id ?? ""}>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </Select>
              <Input id="first_visit_on" name="first_visit_on" type="date" max={today} label={t("new.firstVisitOn")} helper={t("new.firstVisitHelper")} optionalLabel={optional} />
              <Input id="source" name="source" label={t("new.source")} helper={t("new.sourceHelper")} optionalLabel={optional} maxLength={120} />
              {leaders && leaders.length > 0 && (
                <Select id="assigned_profile_id" name="assigned_profile_id" label={t("new.leader")} optionalLabel={optional} defaultValue="">
                  <option value="">{t("new.noLeader")}</option>
                  {leaders.map((leader) => (
                    <option key={leader.profile_id} value={leader.profile_id}>
                      {leader.display_name}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          </fieldset>
        </RegisterForm>
      </Panel>
    </>
  );
}
