import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import { ACTIVITY_SITUATIONS, GENDERS, MEMBER_STATUS_STYLE, MEMBER_STATUSES, WORK_SITUATIONS, type BranchOption, type MemberStatus, type WorkSituation } from "./model";
import { CityField, CountryField, PhoneField, PlaceProvider, ProvinceField } from "./place-fields";
import { getPlaceWords } from "./place-words";
import { FORM_SECTIONS, isPlaced, type FormField } from "./record-fields";
import type { RecordForm } from "./record-details";
import { ChurchField, DepartmentsSection, FamilySection, type FormWords } from "./record-sections";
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

const GROUP = "grid grid-cols-1 gap-5 md:grid-cols-2";
const LEGEND = "mb-4 text-h3 font-semibold text-neutral-900";

/**
 * The fields shared by registration and editing. Field names are the column
 * names the server action expects. `membership` adds the branch and status,
 * which only registration sets directly.
 */
export async function MemberFields({
  values = {},
  membership,
  visitor = false,
  record,
  extra = {},
  locale,
}: {
  values?: PersonValues;
  /** The church's own fields, families and departments, and what is on file. */
  record: RecordForm;
  /** The person's answers to the church's own fields. */
  extra?: Record<string, string>;
  locale: string;
  membership?: { branches: Pick<BranchOption, "id" | "name">[]; statusLabels: Record<MemberStatus, string> };
  /** The same form on the church's website: the office decides the status, and a telephone number is needed to call back. */
  visitor?: boolean;
}) {
  const [t, workLabels] = await Promise.all([getTranslations("members"), getWorkLabels()]);
  const optional = t("fields.optional");
  const today = new Date().toISOString().slice(0, 10);
  const words = Object.fromEntries(
    (["choose", "spouse", "spouseHelper", "spouseLast", "spouseOther", "spouseFirst", "spouseOnFile", "marriedOn", "marriedOnHelper", "childrenCountHelper", "children", "childrenHelper", "childrenOnFile", "childLast", "childOther", "childFirst", "childGender", "childBorn", "girl", "boy", "addChild", "removeChild", "household", "householdNone", "householdHelper", "baptizedOn", "departmentDuty"] as const).map((key) => [key, t.raw(`form.${key}`) as string]),
  ) as FormWords;
  words.optional = optional;
  // The labels of the earlier form; a field this church added itself keeps its own label.
  const field = (key: string): FormField | undefined => {
    const found = record.fields.find((row) => row.key === key);
    return found && { ...found, label: t.has(`form.labels.${key}`) ? t(`form.labels.${key}`) : found.label };
  };
  const helper = (key: string) => (t.has(`form.helpers.${key}`) ? t(`form.helpers.${key}`) : undefined);
  const show = (key: string) => {
    const found = field(key);
    return found && <ChurchField key={key} field={found} value={extra[key] ?? ""} words={words} helper={helper(key)} />;
  };
  const familyFields = FORM_SECTIONS.family.map(field).filter((row): row is FormField => Boolean(row));
  const others = record.fields.filter((row) => !isPlaced(row.key));
  const country = field("pays");
  const countryCode = extra.pays ?? "CD";
  const place = await getPlaceWords(locale);
  const province = field("province");
  const city = field("ville");
  // A church that keeps the marital status uses the whole form: the post-nom and the sex are then asked for.
  const full = Boolean(field("etat_civil"));

  return (
    <PlaceProvider country={countryCode} province={extra.province ?? ""} names={place.names} words={place.words}>
      <fieldset className="min-w-0">
        <legend className={LEGEND}>{t("new.identity")}</legend>
        <div className={GROUP}>
          <Input id="last_name" name="last_name" label={t("fields.lastName")} defaultValue={values.last_name ?? ""} required maxLength={80} autoComplete="off" />
          <Input id="other_names" name="other_names" label={t("fields.otherNames")} helper={t("fields.otherNamesHelper")} optionalLabel={full ? undefined : optional} required={full} defaultValue={values.other_names ?? ""} maxLength={80} autoComplete="off" />
          <Input id="first_name" name="first_name" label={t("fields.firstName")} defaultValue={values.first_name ?? ""} required maxLength={80} autoComplete="off" />
          <Select id="gender" name="gender" label={t("fields.gender")} optionalLabel={full ? undefined : optional} required={full} defaultValue={values.gender ?? ""}>
            <option value="">{t("fields.genderNone")}</option>
            {GENDERS.map((gender) => (
              <option key={gender} value={gender}>
                {t(`fields.${gender}`)}
              </option>
            ))}
          </Select>
          <Input id="date_of_birth" name="date_of_birth" type="date" max={today} label={t("fields.dateOfBirth")} optionalLabel={optional} defaultValue={values.date_of_birth ?? ""} />
        </div>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className={LEGEND}>{t("new.contact")}</legend>
        <div className={GROUP}>
          <PhoneField id="phone" label={t("fields.phone")} value={values.phone ?? ""} required={visitor} />
          <Input id="email" name="email" type="email" label={t("fields.email")} optionalLabel={optional} defaultValue={values.email ?? ""} maxLength={254} autoComplete="off" />
          <div className="md:col-span-2">
            <Textarea id="address" name="address" rows={2} label={t("fields.address")} helper={t("form.addressHelper")} optionalLabel={optional} defaultValue={values.address ?? ""} maxLength={300} />
          </div>
          {country && <CountryField id="cf_pays" label={country.label} />}
          {province && <ProvinceField id="cf_province" label={province.label} value={extra.province ?? ""} />}
          {city && <CityField id="cf_ville" label={city.label} value={extra.ville ?? ""} country={countryCode} province={extra.province ?? ""} />}
          {show("commune")}
          {show("quartier")}
          <Select id="preferred_locale" name="preferred_locale" label={t("fields.language")} optionalLabel={optional} defaultValue={values.preferred_locale ?? ""}>
            <option value="">{t("fields.languageNone")}</option>
            <option value="fr">{t("fields.fr")}</option>
            <option value="en">{t("fields.en")}</option>
          </Select>
        </div>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className={LEGEND}>{t("form.family")}</legend>
        <FamilySection
          fields={familyFields}
          values={extra}
          words={words}
          marriedOn={values.married_on ?? ""}
          today={today}
          spouse={record.spouse}
          childrenOnFile={record.children}
          households={record.households}
          householdId={record.householdId}
        />
      </fieldset>

      <fieldset className="min-w-0">
        <legend className={LEGEND}>{t("form.work")}</legend>
        <div className={GROUP}>
          <WorkFields labels={workLabels} values={values} />
          {FORM_SECTIONS.studies.map((key) => show(key))}
        </div>
      </fieldset>

      <fieldset className="min-w-0">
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
              {!visitor && <Select id="status" name="status" label={t("fields.status")} required defaultValue="active">
                {MEMBER_STATUSES.filter((status) => status === "active" || status === "candidate").map((status) => (
                  <option key={status} value={status}>
                    {membership.statusLabels[status]}
                  </option>
                ))}
              </Select>}
            </>
          )}
          <Input id="joined_on" name="joined_on" type="date" max={today} label={t("fields.joinedOn")} optionalLabel={optional} defaultValue={values.joined_on ?? ""} />
          <Input id="first_visit_on" name="first_visit_on" type="date" max={today} label={t("fields.firstVisitOn")} optionalLabel={optional} defaultValue={values.first_visit_on ?? ""} />
        </div>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className={LEGEND}>{t("form.faith")}</legend>
        <div className={GROUP}>
          {show("forme_bapteme")}
          <Input id="baptized_on" name="baptized_on" type="date" max={today} label={words.baptizedOn} optionalLabel={optional} defaultValue={record.baptizedOn ?? ""} />
          {show("affermissement")}
          {show("eglise_provenance")}
          {show("fonction")}
        </div>
      </fieldset>

      {record.departments && record.departments.length > 0 && (
        <fieldset className="min-w-0">
          <legend className={LEGEND}>{t("form.departments")}</legend>
          <p className="mb-3 text-body-sm text-neutral-600">{t("form.departmentsHelper")}</p>
          <DepartmentsSection departments={record.departments} words={words} />
        </fieldset>
      )}

      {(others.length > 0 || field("notes_75")) && (
        <fieldset className="min-w-0">
          <legend className={LEGEND}>{t("form.more")}</legend>
          <div className={GROUP}>
            {others.map((row) => (
              <ChurchField key={row.key} field={row} value={extra[row.key] ?? ""} words={words} />
            ))}
            {field("notes_75") && (
              <div className="md:col-span-2">
                <Textarea id="cf_notes_75" name="cf_notes_75" rows={3} label={field("notes_75")!.label} optionalLabel={optional} defaultValue={extra.notes_75 ?? ""} maxLength={300} />
              </div>
            )}
          </div>
        </fieldset>
      )}
    </PlaceProvider>
  );
}
