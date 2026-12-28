import { MONTH_NAMES } from "./month-names";
import { takesNoValue, kindOf, type Condition, type CriterionKey, type PeopleQuery } from "./people";

type Translate = { (key: string, values?: Record<string, string | number>): string; has(key: string): boolean };

/** The words of the extractions. `t` reads "members", so the page and the Excel file say the same thing. */
export function peopleLabels(t: Translate, locale: string) {
  const criterion = (key: CriterionKey) => t(`extractions.criteria.${key}`);
  const countries = new Intl.DisplayNames([locale], { type: "region" });
  /** An answer as people read it: "active" → "Actif", "3" → "Mars", "CD" → the country. */
  const answer = (key: CriterionKey, value: string): string => {
    if (value === "") return t("extractions.notSaid");
    if (key === "birthMonth" || key === "joinMonth") return MONTH_NAMES[locale === "fr" ? "fr" : "en"][Number(value) - 1] ?? value;
    if (key === "pays") return /^[A-Z]{2}$/.test(value) ? (countries.of(value) ?? value) : value;
    if (key === "situation_pro") return t.has(`work.situations.${value}`) ? t(`work.situations.${value}`) : value;
    if (["gender", "band", "state", "complete", "card"].includes(key)) return t.has(`extractions.answers.${key}.${value}`) ? t(`extractions.answers.${key}.${value}`) : value;
    return value;
  };
  const condition = (row: Condition): string => {
    const said = `${criterion(row.f)} ${t(`extractions.operators.${kindOf(row.f)}_${row.op}`)}`;
    if (takesNoValue(row.op)) return said;
    return `${said} ${row.op === "between" ? t("extractions.range", { from: row.v ?? "", to: row.w ?? "" }) : answer(row.f, row.v ?? "")}`;
  };
  /** The whole request in one sentence. */
  const sentence = (query: PeopleQuery): string => {
    const and = t("extractions.joinAnd");
    const base = query.base.map(condition).join(and);
    const cases = query.groups.map((group) => group.map(condition).join(and));
    return `${base || t("extractions.everybody")}${cases.length ? t("extractions.cases", { cases: cases.join(t("extractions.joinOr")) }) : ""}`;
  };
  return { criterion, answer, sentence };
}
