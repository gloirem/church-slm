import "server-only";
import type { MembersAccess } from "./access";

export interface DuplicateSide {
  id: string;
  title: string;
  lines: string[];
}
export interface DuplicatePair {
  kind: "person" | "household";
  reason: string;
  first: DuplicateSide;
  second: DuplicateSide;
}

/**
 * Pairs the database suggests as possible duplicates, with what the office
 * needs to decide: names, numbers, phone, birth date, family, people in the family.
 */
export async function loadDuplicates(access: MembersAccess, labels: { member: string; visitor: string; contact: string; born: string; people: string; family: string }): Promise<DuplicatePair[]> {
  if (!access.supabase || !access.organizationId) return [];
  const { data: pairs } = await access.supabase.rpc("duplicate_candidates", { p_organization_id: access.organizationId });
  if (!pairs || pairs.length === 0) return [];
  const personIds = [...new Set(pairs.filter((p) => p.kind === "person").flatMap((p) => [p.first_id, p.second_id]))];
  const householdIds = [...new Set(pairs.filter((p) => p.kind === "household").flatMap((p) => [p.first_id, p.second_id]))];
  const supabase = access.supabase;
  const persons = personIds.length
    ? await supabase.from("persons").select("id, first_name, last_name, other_names, phone, date_of_birth, person_type, household_id").in("id", personIds)
    : { data: [] };
  const familyIds = [...new Set([...householdIds, ...(persons.data ?? []).map((p) => p.household_id).filter((id): id is string => Boolean(id))])];
  const [households, people, members] = await Promise.all([
    familyIds.length ? supabase.from("households").select("id, name, address").in("id", familyIds) : Promise.resolve({ data: [] }),
    householdIds.length
      ? supabase.from("persons").select("household_id, first_name, last_name").in("household_id", householdIds).is("archived_at", null)
      : Promise.resolve({ data: [] }),
    personIds.length ? supabase.from("members").select("person_id, member_number").in("person_id", personIds) : Promise.resolve({ data: [] }),
  ]);
  const familyName = new Map((households.data ?? []).map((h) => [h.id, h.name] as const));
  const number = new Map((members.data ?? []).map((m) => [m.person_id, m.member_number] as const));
  const date = (value: string | null) => (value ? new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", dateStyle: "long" }).format(new Date(`${value}T12:00:00Z`)) : null);
  const sides = new Map<string, DuplicateSide>();
  for (const p of persons.data ?? []) {
    const family = p.household_id ? familyName.get(p.household_id) : undefined;
    const kind = number.get(p.id) ? `${labels.member} ${number.get(p.id)}` : p.person_type === "visitor" ? labels.visitor : labels.contact;
    sides.set(p.id, {
      id: p.id,
      title: [p.last_name.toLocaleUpperCase("fr"), p.first_name, p.other_names].filter(Boolean).join(" "),
      lines: [kind, p.phone, p.date_of_birth ? `${labels.born} ${date(p.date_of_birth)}` : null, family ? `${labels.family}\u00a0: ${family}` : null].filter(Boolean) as string[],
    });
  }
  for (const h of (households.data ?? []).filter((row) => householdIds.includes(row.id))) {
    const names = (people.data ?? []).filter((p) => p.household_id === h.id).map((p) => `${p.last_name.toLocaleUpperCase("fr")} ${p.first_name}`);
    sides.set(h.id, { id: h.id, title: h.name, lines: [h.address, `${labels.people}\u00a0: ${names.join(", ") || "—"}`].filter(Boolean) as string[] });
  }
  return pairs
    .filter((p) => sides.has(p.first_id) && sides.has(p.second_id))
    .map((p) => ({ kind: p.kind as "person" | "household", reason: p.reason, first: sides.get(p.first_id)!, second: sides.get(p.second_id)! }))
    .sort((a, b) => (a.kind === b.kind ? a.first.title.localeCompare(b.first.title, "fr") : a.kind === "household" ? -1 : 1));
}
