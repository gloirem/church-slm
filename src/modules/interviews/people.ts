/**
 * SLM App v7.5's interview page is built around people: every person received
 * (a member, or a name), their interviews and the pastors' comments, each
 * comment carrying a short "need" label. Same grouping and labels here.
 */

export interface InterviewLike {
  id: string;
  person_id: string | null;
  external_name: string | null;
  interview_on: string;
  interview_time: string | null;
  created_at: string;
}

export interface CommentLike {
  id: string;
  person_id: string | null;
  external_name: string | null;
  comment_on: string;
  label: string;
  body: string;
  created_at: string;
}

export interface PersonEntry<I, C> {
  key: string;
  personId: string | null;
  externalName: string;
  interviews: I[];
  comments: C[];
  last: string;
  labels: string[];
}

export const fold = (text: string | null | undefined) =>
  String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** The groups chosen in a form: no blanks, no repeats, whatever the capitals or accents. */
export function chosenNeeds(values: string[]): string[] {
  const seen = new Map<string, string>();
  for (const value of values) {
    const name = normaliseLabel(value, []);
    if (name && !seen.has(fold(name))) seen.set(fold(name), name);
  }
  return [...seen.values()];
}

/** "m:<person id>" for a member, "x:<folded name>" for someone outside the register. */
export const personKey = (row: { person_id: string | null; external_name: string | null }) =>
  row.person_id ? `m:${row.person_id}` : row.external_name ? `x:${fold(row.external_name)}` : "";

export function groupPeople<I extends InterviewLike, C extends CommentLike>(interviews: I[], comments: C[]): PersonEntry<I, C>[] {
  const map = new Map<string, PersonEntry<I, C>>();
  const get = (row: { person_id: string | null; external_name: string | null }) => {
    const key = personKey(row);
    if (!key) return null;
    let entry = map.get(key);
    if (!entry) {
      entry = { key, personId: row.person_id, externalName: row.external_name ?? "", interviews: [], comments: [], last: "", labels: [] };
      map.set(key, entry);
    }
    if (!entry.externalName && row.external_name) entry.externalName = row.external_name;
    return entry;
  };
  for (const row of interviews) get(row)?.interviews.push(row);
  for (const row of comments) get(row)?.comments.push(row);
  for (const entry of map.values()) {
    entry.interviews.sort((a, b) => b.interview_on.localeCompare(a.interview_on) || (b.interview_time ?? "").localeCompare(a.interview_time ?? ""));
    entry.comments.sort((a, b) => b.comment_on.localeCompare(a.comment_on) || b.created_at.localeCompare(a.created_at));
    entry.last = [entry.interviews[0]?.interview_on, entry.comments[0]?.comment_on].filter(Boolean).sort().pop() ?? "";
    entry.labels = [...new Set(entry.comments.map((comment) => fold(comment.label)).filter(Boolean))];
  }
  return [...map.values()];
}

/** Need labels: the spelling used most for each, and how many people carry it. */
export function labelIndex(comments: CommentLike[], people: { labels: string[] }[]) {
  const spellings = new Map<string, Map<string, number>>();
  for (const comment of comments) {
    const key = fold(comment.label);
    if (!key) continue;
    const text = comment.label.trim().replace(/\s+/g, " ");
    const counts = spellings.get(key) ?? new Map<string, number>();
    counts.set(text, (counts.get(text) ?? 0) + 1);
    spellings.set(key, counts);
  }
  const text = (key: string) => [...(spellings.get(key) ?? new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? key;
  const people_ = new Map<string, number>();
  for (const person of people) for (const key of person.labels) people_.set(key, (people_.get(key) ?? 0) + 1);
  const list = [...people_.entries()].map(([key, count]) => ({ key, text: text(key), count })).sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
  return { text, list };
}

/** A typed need, written as the most used spelling when it is already known, else with a capital. */
export function normaliseLabel(typed: string, known: { key: string; text: string }[]): string {
  const label = typed.trim().replace(/\s+/g, " ");
  const match = known.find((entry) => entry.key === fold(label));
  if (match) return match.text;
  return label ? label.charAt(0).toUpperCase() + label.slice(1) : label;
}
