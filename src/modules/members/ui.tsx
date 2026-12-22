import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import { ACTIVITY_SITUATIONS, GENDERS, MEMBER_STATUS_STYLE, MEMBER_STATUSES, WORK_SITUATIONS, type BranchOption, type MemberStatus, type WorkSituation } from "./model";
import { WorkFields, type WorkFieldLabels } from "./work-fields";

/** Wording of the work fields (situation, trade, activity or business). */
export async function getWorkLabels(): Promise<WorkFieldLabels> {
  const t = await getTranslations("members");
  return {
    optional: t("fields.optional"),
    situation: t("work.situation"),
    situationHelper: t("work.situationHelper"),
    situationNone: t("work.situationNone"),
    situations: Object.fromEntries(WORK_SITUATIONS.map((value) => [value, t(`work.situations.${value}`)])) as Record<WorkSituation, string>,
    profession: t("work.profession"),
    professionHelper: t("work.professionHelper"),
    activity: Object.fromEntries(
      ACTIVITY_SITUATIONS.map((value) => [value, { label: t(`work.activity.${value}.label`), helper: t(`work.activity.${value}.helper`) }]),
    ) as WorkFieldLabels["activity"],
  };
}

export async function getMemberStatusLabels(): Promise<Record<MemberStatus, string>> {
  const t = await getTranslations("members.status");
  return Object.fromEntries(MEMBER_STATUSES.map((status) => [status, t(status)])) as Record<MemberStatus, string>;
}

export function MemberStatusChip({ status, label }: { status: MemberStatus; label: string }) {
  return (
    <Badge tone={MEMBER_STATUS_STYLE[status].tone} icon={MEMBER_STATUS_STYLE[status].icon}>
      {label}
    </Badge>
  );
}

export interface PersonValues {
  first_name?: string | null;
  last_name?: string | null;
  other_names?: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
  married_on?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  preferred_locale?: string | null;
  joined_on?: string | null;
  first_visit_on?: string | null;
  situation_pro?: string | null;
  profession?: string | null;
  activite?: string | null;
}

const GROUP = "grid gap-5 md:grid-cols-2";
const LEGEND = "mb-4 text-h3 font-semibold text-neutral-900";

/**
 * The fields shared by registration and editing. Field names are the column
 * names the server action expects. `membership` adds the branch and status,
 * which only registration sets directly.
 */
export async function MemberFields({
  values = {},
  membership,
}: {
  values?: PersonValues;
  membership?: { branches: BranchOption[]; statusLabels: Record<MemberStatus, string> };
}) {
  const [t, workLabels] = await Promise.all([getTranslations("members"), getWorkLabels()]);
  const optional = t("fields.optional");
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <fieldset>
        <legend className={LEGEND}>{t("new.identity")}</legend>
        <div className={GROUP}>
          <Input id="last_name" name="last_name" label={t("fields.lastName")} defaultValue={values.last_name ?? ""} required maxLength={80} autoComplete="off" />
          <Input id="first_name" name="first_name" label={t("fields.firstName")} defaultValue={values.first_name ?? ""} required maxLength={80} autoComplete="off" />
          <Input id="other_names" name="other_names" label={t("fields.otherNames")} helper={t("fields.otherNamesHelper")} optionalLabel={optional} defaultValue={values.other_names ?? ""} maxLength={80} autoComplete="off" />
          <Select id="gender" name="gender" label={t("fields.gender")} optionalLabel={optional} defaultValue={values.gender ?? ""}>
            <option value="">{t("fields.genderNone")}</option>
            {GENDERS.map((gender) => (
              <option key={gender} value={gender}>
                {t(`fields.${gender}`)}
              </option>
            ))}
          </Select>
          <Input id="date_of_birth" name="date_of_birth" type="date" max={today} label={t("fields.dateOfBirth")} optionalLabel={optional} defaultValue={values.date_of_birth ?? ""} />
          <Input id="married_on" name="married_on" type="date" max={today} label={t("fields.marriedOn")} helper={t("fields.marriedOnHelper")} optionalLabel={optional} defaultValue={values.married_on ?? ""} />
        </div>
      </fieldset>

      <fieldset>
        <legend className={LEGEND}>{t("new.contact")}</legend>
        <div className={GROUP}>
          <Input id="phone" name="phone" type="tel" inputMode="tel" label={t("fields.phone")} helper={t("fields.phoneHelper")} optionalLabel={optional} defaultValue={values.phone ?? ""} maxLength={32} autoComplete="off" />
          <Input id="email" name="email" type="email" label={t("fields.email")} optionalLabel={optional} defaultValue={values.email ?? ""} maxLength={254} autoComplete="off" />
          <div className="md:col-span-2">
            <Textarea id="address" name="address" rows={2} label={t("fields.address")} optionalLabel={optional} defaultValue={values.address ?? ""} maxLength={300} />
          </div>
          <Select id="preferred_locale" name="preferred_locale" label={t("fields.language")} optionalLabel={optional} defaultValue={values.preferred_locale ?? ""}>
            <option value="">{t("fields.languageNone")}</option>
            <option value="fr">{t("fields.fr")}</option>
            <option value="en">{t("fields.en")}</option>
          </Select>
        </div>
      </fieldset>

      <fieldset>
        <legend className={LEGEND}>{t("work.legend")}</legend>
        <div className={GROUP}>
          <WorkFields labels={workLabels} values={values} />
        </div>
      </fieldset>

      <fieldset>
        <legend className={LEGEND}>{t("new.membership")}</legend>
        <div className={GROUP}>
          {membership && (
            <>
              <Select id="branch_id" name="branch_id" label={t("fields.branch")} required defaultValue={membership.branches[0]?.id ?? ""}>
                {membership.branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </Select>
              <Select id="status" name="status" label={t("fields.status")} required defaultValue="active">
                {MEMBER_STATUSES.filter((status) => status === "active" || status === "candidate").map((status) => (
                  <option key={status} value={status}>
                    {membership.statusLabels[status]}
                  </option>
                ))}
              </Select>
            </>
          )}
          <Input id="joined_on" name="joined_on" type="date" max={today} label={t("fields.joinedOn")} optionalLabel={optional} defaultValue={values.joined_on ?? ""} />
          <Input id="first_visit_on" name="first_visit_on" type="date" max={today} label={t("fields.firstVisitOn")} optionalLabel={optional} defaultValue={values.first_visit_on ?? ""} />
        </div>
      </fieldset>
    </>
  );
}
