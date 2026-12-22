/** Bible reading: date arithmetic, streaks and milestones. No I/O here. */

export const PLAN_STATUSES = ["draft", "published", "archived"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];
export const isPlanStatus = (value: unknown): value is PlanStatus =>
  typeof value === "string" && (PLAN_STATUSES as readonly string[]).includes(value);

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** Day of the plan that falls on `date` (1 = the start date). Before the start: 0 or less. */
export function dayNumberOn(startsOn: string, date: string): number {
  return Math.round((utc(date) - utc(startsOn)) / DAY) + 1;
}

/** Calendar date of day `n` of the plan. */
export function dayDate(startsOn: string, dayNumber: number): string {
  return new Date(utc(startsOn) + (dayNumber - 1) * DAY).toISOString().slice(0, 10);
}

/** Today in the church's time zone, as YYYY-MM-DD. */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * Days read in a row, ending today or yesterday (today's reading may not be
 * done yet). Counted on the plan's days, not on when the button was pressed,
 * so catching up a past day repairs the row.
 */
export function streak(completedDays: readonly number[], todayDay: number): number {
  const done = new Set(completedDays);
  let day = done.has(todayDay) ? todayDay : todayDay - 1;
  let count = 0;
  while (day >= 1 && done.has(day)) {
    count += 1;
    day -= 1;
  }
  return count;
}

/**
 * For a plan read at one's own pace: days in a row on which something was read,
 * ending today or yesterday, whatever the day of the plan.
 */
export function dateStreak(dates: readonly string[], today: string): number {
  const read = new Set(dates);
  let at = utc(today);
  const iso = () => new Date(at).toISOString().slice(0, 10);
  if (!read.has(iso())) at -= DAY;
  let count = 0;
  while (read.has(iso())) {
    count += 1;
    at -= DAY;
  }
  return count;
}

/** The first day not read yet; one past the end when everything is read. */
export function nextUnread(days: readonly number[], done: readonly number[]): number {
  const read = new Set(done);
  return days.find((day) => !read.has(day)) ?? (days.at(-1) ?? 0) + 1;
}

export const MILESTONES = ["p25", "p50", "p75", "p100", "d30"] as const;
export type Milestone = (typeof MILESTONES)[number];

/** Milestones reached with `completed` readings in a plan of `totalDays`. */
export function milestonesReached(completed: number, totalDays: number): Milestone[] {
  if (totalDays <= 0) return [];
  const share = completed / totalDays;
  return MILESTONES.filter((milestone) =>
    milestone === "d30" ? completed >= 30 : share >= Number(milestone.slice(1)) / 100,
  );
}

/** Readers who "would appreciate encouragement": nothing read for this many days (design: 7, then 14). */
export const QUIET_DAYS = 7;

export function daysSince(date: string | null, today: string): number | null {
  return date ? Math.round((utc(today) - utc(date)) / DAY) : null;
}

/**
 * Days typed in bulk, one per line: `Jean 3:1-21` or `Jean 3:1-21 | a short word`.
 * Empty lines are skipped; at most 400 lines.
 */
export function parseReadingLines(text: string): { reference: string; note: string | null }[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 400)
    .map((line) => {
      const [reference, ...rest] = line.split("|");
      const note = rest.join("|").trim();
      return { reference: reference.trim().slice(0, 160), note: note ? note.slice(0, 600) : null };
    })
    .filter((day) => day.reference !== "");
}

// ---------------------------------------------------------------------------
// Division 04, second part: programme builder, day status, encouragement.
// ---------------------------------------------------------------------------

export const PLAN_KINDS = ["custom", "full_bible", "new_testament", "old_testament", "psalms_proverbs", "days_90"] as const;
export type PlanKind = (typeof PLAN_KINDS)[number];
export const isPlanKind = (value: unknown): value is PlanKind => typeof value === "string" && (PLAN_KINDS as readonly string[]).includes(value);

/**
 * The 66 books of the Protestant canon: French name, English name, chapters.
 * Structure only: the platform stores references, never the Bible text.
 */
export const BIBLE_BOOKS: readonly (readonly [fr: string, en: string, chapters: number])[] = [
  ["Genèse", "Genesis", 50], ["Exode", "Exodus", 40], ["Lévitique", "Leviticus", 27], ["Nombres", "Numbers", 36], ["Deutéronome", "Deuteronomy", 34],
  ["Josué", "Joshua", 24], ["Juges", "Judges", 21], ["Ruth", "Ruth", 4], ["1 Samuel", "1 Samuel", 31], ["2 Samuel", "2 Samuel", 24],
  ["1 Rois", "1 Kings", 22], ["2 Rois", "2 Kings", 25], ["1 Chroniques", "1 Chronicles", 29], ["2 Chroniques", "2 Chronicles", 36], ["Esdras", "Ezra", 10],
  ["Néhémie", "Nehemiah", 13], ["Esther", "Esther", 10], ["Job", "Job", 42], ["Psaumes", "Psalms", 150], ["Proverbes", "Proverbs", 31],
  ["Ecclésiaste", "Ecclesiastes", 12], ["Cantique des cantiques", "Song of Songs", 8], ["Ésaïe", "Isaiah", 66], ["Jérémie", "Jeremiah", 52], ["Lamentations", "Lamentations", 5],
  ["Ézéchiel", "Ezekiel", 48], ["Daniel", "Daniel", 12], ["Osée", "Hosea", 14], ["Joël", "Joel", 3], ["Amos", "Amos", 9],
  ["Abdias", "Obadiah", 1], ["Jonas", "Jonah", 4], ["Michée", "Micah", 7], ["Nahum", "Nahum", 3], ["Habacuc", "Habakkuk", 3],
  ["Sophonie", "Zephaniah", 3], ["Aggée", "Haggai", 2], ["Zacharie", "Zechariah", 14], ["Malachie", "Malachi", 4],
  ["Matthieu", "Matthew", 28], ["Marc", "Mark", 16], ["Luc", "Luke", 24], ["Jean", "John", 21], ["Actes", "Acts", 28],
  ["Romains", "Romans", 16], ["1 Corinthiens", "1 Corinthians", 16], ["2 Corinthiens", "2 Corinthians", 13], ["Galates", "Galatians", 6], ["Éphésiens", "Ephesians", 6],
  ["Philippiens", "Philippians", 4], ["Colossiens", "Colossians", 4], ["1 Thessaloniciens", "1 Thessalonians", 5], ["2 Thessaloniciens", "2 Thessalonians", 3], ["1 Timothée", "1 Timothy", 6],
  ["2 Timothée", "2 Timothy", 4], ["Tite", "Titus", 3], ["Philémon", "Philemon", 1], ["Hébreux", "Hebrews", 13], ["Jacques", "James", 5],
  ["1 Pierre", "1 Peter", 5], ["2 Pierre", "2 Peter", 3], ["1 Jean", "1 John", 5], ["2 Jean", "2 John", 1], ["3 Jean", "3 John", 1],
  ["Jude", "Jude", 1], ["Apocalypse", "Revelation", 22],
];
const OLD_TESTAMENT_BOOKS = 39;

/** Which books, over how many days, for each ready-made programme. */
const PROGRAMMES: Record<Exclude<PlanKind, "custom">, { from: number; to: number; days: number }> = {
  full_bible: { from: 0, to: 66, days: 365 },
  old_testament: { from: 0, to: OLD_TESTAMENT_BOOKS, days: 365 },
  new_testament: { from: OLD_TESTAMENT_BOOKS, to: 66, days: 260 },
  psalms_proverbs: { from: 18, to: 20, days: 181 },
  days_90: { from: OLD_TESTAMENT_BOOKS, to: 66, days: 90 },
};

/**
 * The daily references of a ready-made programme, chapters spread evenly and
 * in canonical order: "Genèse 1-3", or "Genèse 50 ; Exode 1-2" across books.
 */
export function buildProgramme(kind: PlanKind, language: "fr" | "en"): string[] {
  if (kind === "custom") return [];
  const { from, to, days } = PROGRAMMES[kind];
  const chapters: [book: number, chapter: number][] = [];
  for (let book = from; book < to; book += 1) for (let chapter = 1; chapter <= BIBLE_BOOKS[book][2]; chapter += 1) chapters.push([book, chapter]);
  const total = chapters.length;
  const name = (book: number) => BIBLE_BOOKS[book][language === "fr" ? 0 : 1];
  return Array.from({ length: days }, (_, day) => {
    const slice = chapters.slice(Math.floor((day * total) / days), Math.floor(((day + 1) * total) / days));
    const parts: string[] = [];
    for (let index = 0; index < slice.length; ) {
      const [book, first] = slice[index];
      let end = index;
      while (end + 1 < slice.length && slice[end + 1][0] === book) end += 1;
      const last = slice[end][1];
      parts.push(BIBLE_BOOKS[book][2] === 1 ? name(book) : `${name(book)} ${first}${last > first ? `-${last}` : ""}`);
      index = end + 1;
    }
    return parts.join(language === "fr" ? " ; " : "; ");
  });
}

export const DAY_STATUSES = ["completed", "inProgress", "missed", "notStarted"] as const;
export type DayStatus = (typeof DAY_STATUSES)[number];

/**
 * Where a reader stands on one day. Completed only when they confirmed it;
 * in progress when they wrote a note but did not confirm; missed when the day
 * is past and still open; otherwise not started. Opening a passage changes nothing.
 */
export function dayStatus(dayNumber: number, todayDay: number, done: ReadonlySet<number>, noted: ReadonlySet<number>): DayStatus {
  if (done.has(dayNumber)) return "completed";
  if (noted.has(dayNumber)) return "inProgress";
  return dayNumber < todayDay ? "missed" : "notStarted";
}

/** Share of the plan completed, 0–100, rounded down so 100 means every day. */
export function completionPercent(completed: number, totalDays: number): number {
  return totalDays > 0 ? Math.min(100, Math.floor((completed * 100) / totalDays)) : 0;
}

export const TRIGGER_CODES = ["first", "d7", "d30", "p25", "p50", "p75", "p100", "i3", "i7", "i14"] as const;
export type TriggerCode = (typeof TRIGGER_CODES)[number];
export const isTriggerCode = (value: unknown): value is TriggerCode => typeof value === "string" && (TRIGGER_CODES as readonly string[]).includes(value);
/** The three "no reading for N days" messages are off until the church switches them on. */
export const isInactivityTrigger = (code: TriggerCode) => code.startsWith("i");

export const DEVOTIONAL_KINDS = ["daily", "weekly", "monthly_theme", "study"] as const;
export const FORMATION_KINDS = ["prayer", "fasting", "bible_study", "discipleship", "reflection", "memorization", "leadership"] as const;
export const oneOfKind = <T extends string>(list: readonly T[], value: unknown, fallback: T): T =>
  typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T) : fallback;

/** A message in the reader's language: the English text when there is one and the page is in English. */
export const messageFor = (word: { body: string; body_en?: string | null }, locale: string) => (locale === "en" && word.body_en ? word.body_en : word.body);

/** Built-in wording of the automatic messages; the same text is in the database function `app.reading_trigger`. */
export const DEFAULT_TRIGGER_MESSAGES: Record<TriggerCode, { fr: string; en: string }> = {
  first: { fr: "Première lecture terminée. Bon départ : un jour après l’autre.", en: "First reading completed. A good start: one day at a time." },
  d7: { fr: "Sept jours de suite. La régularité porte du fruit.", en: "Seven days in a row. Consistency bears fruit." },
  d30: { fr: "Trente lectures. Merci pour votre fidélité.", en: "Thirty readings. Thank you for your faithfulness." },
  p25: { fr: "Un quart du programme est derrière vous. Continuez.", en: "A quarter of the programme is behind you. Keep going." },
  p50: { fr: "Vous êtes à la moitié du programme.", en: "You are halfway through the programme." },
  p75: { fr: "Les trois quarts du programme sont lus. La fin approche.", en: "Three quarters of the programme are read. The end is near." },
  p100: { fr: "Programme terminé. Que cette Parole demeure en vous.", en: "Programme completed. May this Word remain in you." },
  i3: { fr: "Votre lecture vous attend. Reprenez simplement à la lecture du jour.", en: "Your reading is waiting. Simply pick up at today’s reading." },
  i7: { fr: "Une semaine sans lecture : rien n’est perdu. Reprenez aujourd’hui, sans rattraper.", en: "A week without reading: nothing is lost. Start again today, no need to catch up." },
  i14: { fr: "Nous pensons à vous. Reprenez quand vous voulez ; votre pasteur est disponible.", en: "We are thinking of you. Start again whenever you wish; your pastor is available." },
};
