import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import { ACTIVITY_SITUATIONS, MEMBER_STATUS_STYLE, MEMBER_STATUSES, WORK_SITUATIONS, type BranchOption, type MemberStatus, type WorkSituation } from "./model";
import { CityField, CountryField, PhoneField, PlaceProvider, ProvinceField } from "./place-fields";
import { getPlaceWords } from "./place-words";
import { FORM_SECTIONS, isPlaced, type FormField } from "./record-fields";
import type { RecordForm } from "./record-details";
import { ChurchField, DepartmentsSection, FamilySection, type FormWords } from "./record-sections";
import { DateField, PickField } from "./form-parts";
import { type Street, streetParts } from "./street";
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

const GROUP = "grid grid-cols-1 items-start gap-x-5 gap-y-4 md:grid-cols-2";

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
  churchName = "",
}: {
  /** Named in the consent asked of a visitor. */
  churchName?: string;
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
  const today = new Date().toISOString().slice(0, 10);
  const words = Object.fromEntries(
    (["choose", "spouse", "spouseHelper", "spouseLast", "spouseOther", "spouseFirst", "spouseOnFile", "marriedOn", "marriedOnHelper", "childrenCountHelper", "children", "childrenHelper", "childrenOnFile", "childLast", "childOther", "childFirst", "childGender", "childBorn", "girl", "boy", "child", "household", "householdNone", "householdHelper", "baptizedOn", "departmentDuty"] as const).map((key) => [key, t.raw(`form.${key}`) as string]),
  ) as FormWords;
  words.optional = "";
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

  const star = (label: string, on = true) => (on ? `${label} *` : label);
  const dates = { day: t("form.day"), month: t("form.month"), year: t("form.year") };
  const months = Array.from({ length: 12 }, (_, index) => { const name = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(Date.UTC(2026, index, 1)); return name.charAt(0).toUpperCase() + name.slice(1); });
  const street = field("avenue") ? streetParts(values.address, extra) : null;
  const part = (key: keyof Street) => {
    const found = field(key);
    return found && street && <ChurchField key={key} field={found} value={street[key]} words={words} helper={helper(key)} />;
  };
  const work = { ...workLabels, optional: "" };
  const faithful = field("affermissement");
  const notes = field("notes_75");
  const more = !visitor;

  // The order and the questions of the church's own form (slm-eglise, « Fiche membre »).
  return (
    <PlaceProvider country={countryCode} province={extra.province ?? ""} names={place.names} words={{ ...place.words, optional: "" }}>
      <div className={GROUP}>
        <Input id="last_name" name="last_name" label={star(t("fields.lastName"))} defaultValue={values.last_name ?? ""} required maxLength={80} autoComplete="off" />
        <Input id="other_names" name="other_names" label={star(t("fields.otherNames"), full)} required={full} defaultValue={values.other_names ?? ""} maxLength={80} autoComplete="off" />
        <Input id="first_name" name="first_name" label={star(t("fields.firstName"))} defaultValue={values.first_name ?? ""} required maxLength={80} autoComplete="off" />
        <PickField id="gender" label={star(t("fields.gender"), full)} value={values.gender ?? ""} options={[{ value: "male", text: t("fields.male") }, { value: "female", text: t("fields.female") }]} />
        <DateField id="date_of_birth" label={t("fields.dateOfBirth")} value={values.date_of_birth ?? ""} today={today} words={dates} months={months} />
        {country && <CountryField id="cf_pays" label={star(country.label)} helper={t("form.helpers.pays")} />}
        {province && <ProvinceField id="cf_province" label={province.label} value={extra.province ?? ""} />}
        {city && <CityField id="cf_ville" label={city.label} value={extra.ville ?? ""} country={countryCode} province={extra.province ?? ""} helper={t("form.helpers.ville")} />}
        <PhoneField id="phone" label={star(t("fields.phone"), visitor)} value={values.phone ?? ""} required={visitor} />
        <Input id="email" name="email" type="email" label={t("fields.email")} defaultValue={values.email ?? ""} maxLength={254} autoComplete="off" />
        <FamilySection fields={familyFields} values={extra} words={words} marriedOn={values.married_on ?? ""} today={today} spouse={record.spouse} childrenOnFile={record.children} dates={dates} months={months} />
        {street ? (
          <>
            {part("avenue")}
            {part("numero")}
            {show("quartier")}
            {part("reference")}
          </>
        ) : (
          <>
            <Input id="address" name="address" label={t("fields.address")} helper={t("form.addressHelper")} defaultValue={values.address ?? ""} maxLength={300} autoComplete="off" />
            {show("quartier")}
          </>
        )}
        <WorkFields labels={work} values={values} />
        {FORM_SECTIONS.studies.map((key) => show(key))}
        {membership && (
          <Select id="branch_id" name="branch_id" label={star(t("fields.branch"))} required defaultValue={membership.branches[0]?.id ?? ""}>
            {membership.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </Select>
        )}
        {show("forme_bapteme")}
        {faithful && <PickField id="cf_affermissement" label={faithful.label} value={extra.affermissement ?? ""} options={[{ value: "Oui", text: t("form.yes") }, { value: "Non", text: t("form.no") }]} />}
        {show("eglise_provenance")}
      </div>

      {record.departments && record.departments.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-body-sm font-semibold text-neutral-900">{t("form.departments")}</legend>
          <DepartmentsSection departments={record.departments} words={words} />
          <p className="mt-1.5 text-body-sm text-neutral-600">{t("form.departmentsHelper")}</p>
        </fieldset>
      )}

      {notes && <Textarea id="cf_notes_75" name="cf_notes_75" rows={3} label={notes.label} defaultValue={extra.notes_75 ?? ""} maxLength={300} />}

      {more && (
        <details className="rounded-md border border-neutral-300 p-4">
          <summary className="min-h-6 cursor-pointer text-body font-semibold text-neutral-900">{t("form.office")}</summary>
          <div className={`mt-4 ${GROUP}`}>
            {membership && (
              <Select id="status" name="status" label={t("fields.status")} required defaultValue="active">
                {MEMBER_STATUSES.filter((status) => status === "active" || status === "candidate").map((status) => <option key={status} value={status}>{membership.statusLabels[status]}</option>)}
              </Select>
            )}
            <DateField id="joined_on" label={t("fields.joinedOn")} value={values.joined_on ?? ""} today={today} words={dates} months={months} />
            <DateField id="first_visit_on" label={t("fields.firstVisitOn")} value={values.first_visit_on ?? ""} today={today} words={dates} months={months} />
            <DateField id="baptized_on" label={words.baptizedOn} value={record.baptizedOn ?? ""} today={today} words={dates} months={months} />
            {show("fonction")}
            {show("commune")}
            <Select id="preferred_locale" name="preferred_locale" label={t("fields.language")} defaultValue={values.preferred_locale ?? ""}>
              <option value="">{t("fields.languageNone")}</option>
              <option value="fr">{t("fields.fr")}</option>
              <option value="en">{t("fields.en")}</option>
            </Select>
            {record.households.length > 0 && (
              <Select id="household_id" name="household_id" label={words.household} helper={words.householdHelper} defaultValue={record.householdId ?? ""}>
                <option value="">{words.householdNone}</option>
                {record.households.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </Select>
            )}
            {others.map((row) => <ChurchField key={row.key} field={row} value={extra[row.key] ?? ""} words={words} />)}
          </div>
        </details>
      )}

      {visitor && (
        <label htmlFor="consent" data-label={t("form.consentShort")} className="flex items-start gap-3 text-body text-neutral-900">
          <input id="consent" name="consent" type="checkbox" required className="mt-0.5 size-5 shrink-0 accent-(--brand-primary)" />
          <span>{t("form.consent", { church: churchName })} *</span>
        </label>
      )}
    </PlaceProvider>
  );
}
