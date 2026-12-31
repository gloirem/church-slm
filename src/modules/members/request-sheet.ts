import "server-only";
import { getTranslations } from "next-intl/server";
import { formatShortDate } from "@/lib/format";
import type { MembersAccess } from "./access";
import type { WebsiteRequest } from "./lifecycle-queries";
import { loadDepartmentNames, loadExtraFields } from "./queries";
import { getPlaceWords } from "./place-words";
import { requestDepartments } from "./request-form";
import { WORK_SITUATIONS } from "./model";

/** Reads a form sent from the website as lines, in the order of the form. */
export async function getRequestSheet(access: MembersAccess, locale: "fr" | "en", rows: WebsiteRequest[]): Promise<(row: WebsiteRequest) => { label: string; value: string }[]> {
  if (!rows.some((row) => Object.keys(row.details ?? {}).length > 0)) return () => [];
  const [t, extra, departments, places] = await Promise.all([getTranslations("members"), loadExtraFields(access, locale, false), loadDepartmentNames(access), getPlaceWords(locale)]);
  const day = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? formatShortDate(value, locale, "UTC") : value);
  return ({ details = {} }) => {
    const lines: { label: string; value: string }[] = [];
    const add = (label: string, value: string | undefined) => value && lines.push({ label, value });
    const cf = (...keys: string[]) => {
      for (const key of keys) {
        const value = details[`cf_${key}`];
        add(t.has(`form.labels.${key}`) ? t(`form.labels.${key}` as "form.labels.pays") : (extra.find((field) => field.key === key)?.label ?? key), key === "pays" && value ? (places.names[value] ?? value) : value && day(value));
      }
    };
    add(t("fields.otherNames"), details.other_names);
    add(t("fields.gender"), details.gender === "male" || details.gender === "female" ? t(`fields.${details.gender}`) : undefined);
    add(t("fields.dateOfBirth"), details.date_of_birth && day(details.date_of_birth));
    if (!["avenue", "numero", "reference"].some((key) => details[`cf_${key}`])) add(t("fields.address"), details.address);
    const first = ["avenue", "numero", "quartier", "reference", "commune", "ville", "province", "pays", "etat_civil", "type_mariage"];
    cf(...first);
    add(t("form.marriedOn"), details.married_on && day(details.married_on));
    add(t("form.spouse"), [details.spouse_last, details.spouse_other, details.spouse_first].filter(Boolean).join(" "));
    cf("tel_conjoint", "nb_enfants");
    for (const row of Object.keys(details).flatMap((name) => /^child_(\d+)_first$/.exec(name)?.[1] ?? [])) {
      const part = (key: string) => details[`child_${row}_${key}`];
      add(t("applications.child"), [[part("last"), part("other"), part("first")].filter(Boolean).join(" "), part("gender") === "female" ? t("form.girl") : part("gender") === "male" ? t("form.boy") : "", part("born") ? day(part("born")!) : ""].filter(Boolean).join(" · "));
    }
    const situation = WORK_SITUATIONS.find((value) => value === details.situation_pro);
    add(t("work.situation"), situation && t(`work.situations.${situation}`));
    add(t("work.profession"), [details.profession, details.activite].filter(Boolean).join(" · "));
    cf("qualification", "niveau_etudes");
    add(t("fields.joinedOn"), details.joined_on && day(details.joined_on));
    add(t("fields.firstVisitOn"), details.first_visit_on && day(details.first_visit_on));
    cf("forme_bapteme");
    add(t("form.baptizedOn"), details.baptized_on && day(details.baptized_on));
    cf("affermissement", "eglise_provenance", "fonction");
    for (const { id, duty } of requestDepartments(details)) add(t("applications.department"), [departments.find((row) => row.id === id)?.name ?? "—", duty].filter(Boolean).join(" · "));
    const shown = new Set([...first, "tel_conjoint", "nb_enfants", "qualification", "niveau_etudes", "forme_bapteme", "affermissement", "eglise_provenance", "fonction"]);
    cf(...Object.keys(details).filter((name) => name.startsWith("cf_") && !shown.has(name.slice(3))).map((name) => name.slice(3)));
    return lines;
  };
}
