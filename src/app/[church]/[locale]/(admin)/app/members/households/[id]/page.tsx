import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ageOn } from "@/modules/members/age";
import { todayIn } from "@/modules/members/celebrations";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { removeHouseholdMember, setHouseholdMember, updateHousehold } from "@/modules/members/family-actions";
import { loadHousehold } from "@/modules/members/family-queries";
import { HOUSEHOLD_ROLES } from "@/modules/members/model";
import { DeleteRecord } from "@/modules/recycle/delete-record";

type Props = PageProps<"/[church]/[locale]/app/members/households/[id]">;

/** A household is never prerendered: it is rendered in full on request, under the reader's own session. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("households");
  return { title: t("title") };
}

/** One household: its details, the people in it and their roles, adding a person. */
export default async function HouseholdPage({ params, searchParams }: Props) {
  const [{ id }, query, church, locale, t, formLabels] = await Promise.all([
    params,
    searchParams,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("households"),
    getFormLabels(),
  ]);
  if (!UUID_SCHEMA.safeParse(id).success) notFound();
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("list.preview")}</Notice>;
  const raw = Array.isArray(query.q) ? query.q[0] : query.q;
  const search = (raw ?? "").trim().slice(0, 80);
  const record = await loadHousehold(access, id, search);
  if (!record) notFound();
  const { household, people, candidates } = record;
  const canEdit = access.branchesFor("persons.edit").some((branch) => branch.id === household.branch_id);
  const today = todayIn(church.timeZone);
  const couple = people.filter((person) => person.household_role === "head" || person.household_role === "spouse");
  const married = couple.find((person) => person.married_on)?.married_on ?? null;
  const said = couple.map((person) => (person.custom_fields as Record<string, unknown> | null)?.nb_enfants).find((value) => typeof value === "string" && value !== "") as string | undefined;
  const children = people.filter((person) => person.household_role === "child");
  const roleOptions = HOUSEHOLD_ROLES.map((role) => (
    <option key={role} value={role}>
      {t(`roles.${role}`)}
    </option>
  ));

  return (
    <>
      <PageHeader
        eyebrow={t("title")}
        title={household.name}
        description={household.address ?? undefined}
        actions={
          <Link href="/app/members/households" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        }
      />

      <Panel title={t("detail.summary")}>
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-3">
          {(
            [
              [t("detail.married"), married ? formatLongDate(married, locale, "UTC") : null],
              [t("detail.childrenSaid"), said ?? null],
              [t("detail.childrenOnFile"), String(children.length)],
            ] as [string, string | null][]
          ).map(([term, value]) => (
            <div key={term} className="flex flex-col gap-0.5">
              <dt className="text-body-sm text-neutral-600">{term}</dt>
              <dd className="text-body font-medium text-neutral-900">{value ?? "—"}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel title={t("detail.people")}>
        {people.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("detail.peopleEmpty")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {people.map((person) => (
              <li key={person.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-body font-semibold text-neutral-900">{person.name}</p>
                  <div className="flex flex-wrap items-center gap-2 text-body-sm text-neutral-600">
                    {person.household_role && <Badge icon="users">{t(`roles.${person.household_role as "other"}`)}</Badge>}
                    {person.member && (
                      <Link href={`/app/members/${person.member.id}`} className="text-link underline underline-offset-4">
                        {t("detail.member", { number: person.member.member_number })}
                      </Link>
                    )}
                    {person.date_of_birth && <span>{t("detail.age", { count: ageOn(person.date_of_birth, today) })}</span>}
                    {person.phone && <span>{person.phone}</span>}
                  </div>
                </div>
                {canEdit && (
                  <div className="flex flex-wrap items-end gap-3">
                    <ActionForm action={setHouseholdMember.bind(null, household.id)} labels={formLabels} submitLabel={t("detail.saveRole")} variant="secondary" connected className="flex-row flex-wrap items-end gap-3">
                      <input type="hidden" name="person_id" value={person.id} />
                      <Select id={`role-${person.id}`} name="household_role" label={t("detail.role")} defaultValue={person.household_role ?? "other"}>
                        {roleOptions}
                      </Select>
                    </ActionForm>
                    <ActionForm action={removeHouseholdMember.bind(null, person.id)} labels={formLabels} submitLabel={t("detail.remove")} variant="ghost" confirm={t("detail.removeConfirm")} connected />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {canEdit && (
        <Panel title={t("detail.add")} description={t("detail.addBody")}>
          <form method="get" role="search" aria-label={t("detail.add")} className="grid items-end gap-4 md:grid-cols-[1fr_auto]">
            <Input id="q" name="q" type="search" label={t("detail.find")} defaultValue={search} minLength={2} maxLength={80} />
            <button type="submit" className={buttonClasses("secondary")}>
              <Icon name="search" className="size-4" />
              {t("detail.findSubmit")}
            </button>
          </form>
          {search.length >= 2 && candidates.length === 0 && <p className="mt-4 text-body-sm text-neutral-600">{t("detail.noResult")}</p>}
          {candidates.length > 0 && (
            <ul className="mt-4 flex flex-col divide-y divide-neutral-200">
              {candidates.map((person) => (
                <li key={person.id} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-end lg:justify-between">
                  <div className="flex flex-col gap-1">
                    <p className="text-body font-semibold text-neutral-900">{person.name}</p>
                    <p className="text-body-sm text-neutral-600">{[person.phone, person.elsewhere ? t("detail.elsewhere") : null].filter(Boolean).join(" · ")}</p>
                  </div>
                  <ActionForm action={setHouseholdMember.bind(null, household.id)} labels={formLabels} submitLabel={t("detail.addSubmit")} connected className="flex-row flex-wrap items-end gap-3">
                    <input type="hidden" name="person_id" value={person.id} />
                    <Select id={`add-${person.id}`} name="household_role" label={t("detail.role")} defaultValue="other">
                      {roleOptions}
                    </Select>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {canEdit && (
        <Panel title={t("detail.details")}>
          <ActionForm action={updateHousehold.bind(null, household.id)} labels={formLabels} submitLabel={t("detail.save")} variant="secondary" connected>
            <Input id="name" name="name" label={t("fields.name")} defaultValue={household.name} required maxLength={120} autoComplete="off" />
            <Textarea id="address" name="address" rows={2} label={t("fields.address")} optionalLabel={t("fields.optional")} defaultValue={household.address ?? ""} maxLength={300} />
          </ActionForm>
        </Panel>
      )}
      <DeleteRecord kind="household" id={household.id} allowed={access.can("persons.archive")} redirectTo="/app/members/households" />
    </>
  );
}
