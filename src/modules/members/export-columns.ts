import { first, FIELD_GROUPS, groupOfField, WORK_KEYS } from "./model";

/** Columns of the Excel export. "street" and "age" are worked out from what the database gives. */
export const CORE_COLUMNS = {
  identity: ["member_number", "last_name", "other_names", "first_name", "gender", "date_of_birth", "age", "household", "married_on"],
  contact: ["phone", "email"],
  address: ["street", "address"],
  church: ["branch", "status", "joined_on"],
} as const;
export type CoreColumn = (typeof CORE_COLUMNS)[keyof typeof CORE_COLUMNS][number];
export const EXPORT_GROUPS = ["identity", "contact", "address", "work", "family", "church", "other"] as const;
export type ExportGroup = (typeof EXPORT_GROUPS)[number];

export interface ExportColumn {
  key: string;
  group: ExportGroup;
}

/** Every column the church can export, in the order of the file. Extra fields are written "f_<key>". */
export function exportColumns(fieldKeys: readonly string[]): ExportColumn[] {
  const extras = [...new Set([...WORK_KEYS, ...fieldKeys])].map((key) => ({ key: `f_${key}`, group: groupOfField(key) as ExportGroup }));
  const order = Object.values(FIELD_GROUPS).flat() as string[];
  const rank = (key: string) => (order.indexOf(key.slice(2)) + 1 || order.length + 1);
  extras.sort((a, b) => rank(a.key) - rank(b.key));
  return EXPORT_GROUPS.flatMap((group) => {
    const core = ((CORE_COLUMNS as Partial<Record<ExportGroup, readonly string[]>>)[group] ?? []).map((key) => ({ key, group }));
    return [...core, ...extras.filter((column) => column.group === group)];
  });
}

/** Ready-made choices. Columns a church does not have are simply left out. */
export const EXPORT_PRESETS = {
  visits: ["last_name", "other_names", "first_name", "phone", "street", "f_quartier", "f_commune", "f_ville", "joined_on"],
  contacts: ["last_name", "first_name", "phone", "email", "branch"],
  work: ["last_name", "first_name", "phone", "f_situation_pro", "f_profession", "f_activite", "f_qualification", "f_niveau_etudes"],
} as const;
export type ExportPreset = keyof typeof EXPORT_PRESETS;

/** The columns asked for in the address, kept to those that exist and in the order of the file. */
export function chosenColumns(params: Record<string, string | string[] | undefined>, available: readonly ExportColumn[]): string[] {
  const raw = params.col;
  const wanted = new Set((Array.isArray(raw) ? raw : first(raw).split(",")).map((key) => key.trim()));
  return available.map((column) => column.key).filter((key) => wanted.has(key));
}

/** What to ask the database for so that every chosen column can be written. */
export function databaseColumns(chosen: readonly string[], fieldKeys: readonly string[]): string[] {
  const needed = new Set(chosen.filter((key) => key !== "street" && key !== "age"));
  if (chosen.includes("age")) needed.add("date_of_birth");
  if (chosen.includes("street")) {
    needed.add("address");
    for (const key of ["quartier", "commune", "ville"]) if (fieldKeys.includes(key)) needed.add(`f_${key}`);
  }
  return [...needed];
}

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** « Nkisu 12, Latin, Kolwezi » with quartier Latin and ville Kolwezi → « Nkisu 12 ». */
export function streetOf(address: unknown, parts: unknown[]): string {
  if (typeof address !== "string") return "";
  const known = new Set(parts.filter((part): part is string => typeof part === "string" && part.trim() !== "").map(fold));
  return address
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "" && !known.has(fold(part)))
    .join(", ");
}
