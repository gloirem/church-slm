import type { DirectoryQuery, MemberStatus } from "./model";

interface Words {
  status: Record<MemberStatus, string>;
  branches: { id: string; name: string }[];
  fields: { key: string; label: string; answers: { value: string; label: string }[] }[];
  text: Record<"search" | "male" | "female" | "ageMin" | "ageMax" | "from" | "to" | "archived" | "incomplete" | "complete" | "noDepartment", string>;
  departments: { id: string; name: string }[];
  date(value: string): string;
}

/** The filters in use, in words: "Profession : ingénieur". `name` is the box that holds it. */
export function activeFilters(query: DirectoryQuery, words: Words): { name: string; label: string }[] {
  const { text } = words;
  const list: { name: string; label: string }[] = [];
  if (query.search) list.push({ name: "q", label: `${text.search} : ${query.search}` });
  if (query.status) list.push({ name: "status", label: words.status[query.status] });
  if (query.branchId) list.push({ name: "branch", label: words.branches.find((branch) => branch.id === query.branchId)?.name ?? "—" });
  if (query.gender) list.push({ name: "gender", label: text[query.gender] });
  if (query.ageMin !== null) list.push({ name: "agemin", label: `${text.ageMin} ${query.ageMin}` });
  if (query.ageMax !== null) list.push({ name: "agemax", label: `${text.ageMax} ${query.ageMax}` });
  for (const [key, value] of Object.entries(query.fields)) {
    const field = words.fields.find((item) => item.key === key);
    const plain = value.replace(/^=/, "");
    list.push({ name: `f_${key}`, label: `${field?.label ?? key} : ${field?.answers.find((answer) => answer.value === plain)?.label ?? plain}` });
  }
  if (query.joinedFrom) list.push({ name: "from", label: `${text.from} ${words.date(query.joinedFrom)}` });
  if (query.joinedTo) list.push({ name: "to", label: `${text.to} ${words.date(query.joinedTo)}` });
  if (query.records) list.push({ name: "records", label: text[query.records] });
  if (query.department) list.push({ name: "department", label: query.department === "none" ? text.noDepartment : (words.departments.find((row) => row.id === query.department)?.name ?? "—") });
  if (query.archived) list.push({ name: "archived", label: text.archived });
  return list;
}
