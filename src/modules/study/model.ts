/** Bible study beside a sermon: references, verse numbering and dictionary text. The texts themselves are public domain files. */

export interface BibleVersion { id: string; lang: "fr" | "en"; short: string; name: string; year: string; note: string; books: number[] | null; num: "h" | "k" | "v" }
export interface Dictionary { id: string; lang: "fr" | "en"; name: string; year: string; note: string; entries: number }
export interface Catalogue { bibles: BibleVersion[]; dictionaries: Dictionary[]; psalmShift: number[] }
export interface Verse { n: number; text: string }
export interface Place { book: number; chapter: number; verse: number }

export const BOOKS_FR = ["Genèse", "Exode", "Lévitique", "Nombres", "Deutéronome", "Josué", "Juges", "Ruth", "1 Samuel", "2 Samuel", "1 Rois", "2 Rois", "1 Chroniques", "2 Chroniques", "Esdras", "Néhémie", "Esther", "Job", "Psaumes", "Proverbes", "Ecclésiaste", "Cantique des cantiques", "Ésaïe", "Jérémie", "Lamentations", "Ézéchiel", "Daniel", "Osée", "Joël", "Amos", "Abdias", "Jonas", "Michée", "Nahum", "Habacuc", "Sophonie", "Aggée", "Zacharie", "Malachie", "Matthieu", "Marc", "Luc", "Jean", "Actes", "Romains", "1 Corinthiens", "2 Corinthiens", "Galates", "Éphésiens", "Philippiens", "Colossiens", "1 Thessaloniciens", "2 Thessaloniciens", "1 Timothée", "2 Timothée", "Tite", "Philémon", "Hébreux", "Jacques", "1 Pierre", "2 Pierre", "1 Jean", "2 Jean", "3 Jean", "Jude", "Apocalypse"];
export const BOOKS_EN = ["Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges", "Ruth", "1 Samuel", "2 Samuel", "1 Kings", "2 Kings", "1 Chronicles", "2 Chronicles", "Ezra", "Nehemiah", "Esther", "Job", "Psalms", "Proverbs", "Ecclesiastes", "Song of Songs", "Isaiah", "Jeremiah", "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel", "Amos", "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah", "Malachi", "Matthew", "Mark", "Luke", "John", "Acts", "Romans", "1 Corinthians", "2 Corinthians", "Galatians", "Ephesians", "Philippians", "Colossians", "1 Thessalonians", "2 Thessalonians", "1 Timothy", "2 Timothy", "Titus", "Philemon", "Hebrews", "James", "1 Peter", "2 Peter", "1 John", "2 John", "3 John", "Jude", "Revelation"];
export const CHAPTERS = [50, 40, 27, 36, 34, 24, 21, 4, 31, 24, 22, 25, 29, 36, 10, 13, 10, 42, 150, 31, 12, 8, 66, 52, 5, 48, 12, 14, 3, 9, 1, 4, 7, 3, 3, 3, 2, 14, 4, 28, 16, 24, 21, 28, 16, 16, 13, 6, 6, 4, 4, 5, 3, 6, 4, 3, 1, 13, 5, 5, 3, 5, 1, 1, 1, 22];
const PSALMS = 18;

export const fold = (text: string) => text.replace(/œ/g, "oe").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const NAMES = new Map<string, number>();
const SHORT: Record<string, number> = { ge: 0, gn: 0, ex: 1, le: 2, lv: 2, nb: 3, nu: 3, no: 3, de: 4, dt: 4, deut: 4, jos: 5, jg: 6, jug: 6, ru: 7, "1 s": 8, "1 sa": 8, "2 s": 9, "2 sa": 9, "1 r": 10, "2 r": 11, "1 ki": 10, "2 ki": 11, "1 ch": 12, "2 ch": 13, esd: 14, ezr: 14, ne: 15, est: 16, ps: 18, psaume: 18, psalm: 18, psa: 18, pr: 19, prov: 19, ec: 20, eccl: 20, ca: 21, ct: 21, cant: 21, cantique: 21, song: 21, "song of solomon": 21, es: 22, esaie: 22, isaie: 22, isa: 22, jer: 23, jr: 23, lam: 24, la: 24, ez: 25, eze: 25, da: 26, dan: 26, dn: 26, os: 27, ho: 27, joel: 28, am: 29, ab: 30, ob: 30, jon: 31, mi: 32, na: 33, ha: 34, hab: 34, so: 35, zep: 35, ag: 36, hag: 36, za: 37, zec: 37, mal: 38, mt: 39, mat: 39, matt: 39, matth: 39, mc: 40, mr: 40, mk: 40, lc: 41, lu: 41, lk: 41, jn: 42, joh: 42, ac: 43, act: 43, ro: 44, rm: 44, rom: 44, "1 co": 45, "1 cor": 45, "2 co": 46, "2 cor": 46, ga: 47, gal: 47, eph: 48, ep: 48, ph: 49, phil: 49, php: 49, col: 50, "1 th": 51, "1 thess": 51, "2 th": 52, "2 thess": 52, "1 ti": 53, "1 tim": 53, "2 ti": 54, "2 tim": 54, tit: 55, phm: 56, he: 57, heb: 57, hebr: 57, ja: 58, jas: 58, jacq: 58, "1 pi": 59, "1 pe": 59, "1 pierre": 59, "2 pi": 60, "2 pe": 60, "1 jn": 61, "1 jo": 61, "2 jn": 62, "2 jo": 62, "3 jn": 63, "3 jo": 63, ap: 65, apoc: 65, re: 65, rev: 65 };
for (const list of [BOOKS_FR, BOOKS_EN]) list.forEach((name, book) => [fold(name), fold(name).replace(/s$/, "")].forEach((key) => { if (!NAMES.has(key)) NAMES.set(key, book); }));
Object.entries(SHORT).forEach(([key, book]) => { if (!NAMES.has(key)) NAMES.set(key, book); });

export function findBook(words: string): number | null {
  const key = fold(words).replace(/^([123])([a-z])/, "$1 $2");
  const exact = NAMES.get(key);
  if (exact !== undefined) return exact;
  if (key.replace(/^[123] /, "").length < 3) return null;
  const near = [...new Set([...NAMES].filter(([name]) => name.startsWith(key)).map(([, book]) => book))];
  return near.length === 1 ? near[0] : null;
}

/** « Jean 3 16 », « 1 cor 13:4 », « Psalm 23 ». Null when the words are not a passage. */
export function parsePlace(text: string): Place | null {
  const match = fold(text).match(/^((?:[123] ?)?[a-z][a-z ]*?) ?(\d+)(?: (\d+))?(?: \d+)*$/);
  if (!match) return null;
  const book = findBook(match[1]);
  if (book === null) return null;
  const [first, second] = [Number(match[2]), Number(match[3] ?? 0)];
  if (CHAPTERS[book] === 1 && first > 1 && !second) return { book, chapter: 1, verse: first };
  return first >= 1 && first <= CHAPTERS[book] ? { book, chapter: first, verse: second } : null;
}

export const bookName = (book: number, lang: "fr" | "en") => (lang === "en" ? BOOKS_EN : BOOKS_FR)[book];
export const chapterName = (book: number, chapter: number, lang: "fr" | "en") => `${book === PSALMS ? (lang === "en" ? "Psalm" : "Psaume") : bookName(book, lang)} ${chapter}`;

/** « Jean 3:16-18, 20 » */
export function citation(book: number, chapter: number, verses: number[], lang: "fr" | "en"): string {
  const runs: [number, number][] = [];
  [...new Set(verses)].sort((a, b) => a - b).forEach((n) => {
    const last = runs.at(-1);
    if (last && last[1] === n - 1) last[1] = n;
    else runs.push([n, n]);
  });
  return `${chapterName(book, chapter, lang)}:${runs.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(", ")}`;
}

/** Chapter number of a psalm in the versions that follow the Latin Bible (Glaire, Douay-Rheims, Brenton). */
export function chapterIn(version: Pick<BibleVersion, "num">, book: number, chapter: number): number {
  if (version.num !== "v" || book !== PSALMS || chapter <= 9 || chapter >= 148) return chapter;
  if (chapter === 115) return 113;
  if (chapter === 116) return 114;
  if (chapter === 147) return 146;
  return chapter - 1;
}

/** In some versions the title of a psalm counts as a verse: how many to take off to compare two versions. */
export const shiftOf = (version: Pick<BibleVersion, "num">, book: number, chapter: number, psalmShift: number[]) => (book === PSALMS && version.num !== "k" ? (psalmShift[chapter - 1] ?? 0) : 0);

/** The row of an asked verse. Typed numbers follow the version on screen (`own`); those of the dictionaries never count a psalm title. */
export function rowOf(verse: number, own: boolean, shift: number, paired: boolean): number {
  if (!verse) return 0;
  if (paired) return own ? Math.max(1, verse - shift) : verse;
  return own ? verse : verse + shift;
}

/** The same verse of two versions on one row. A psalm title kept as verse 1 joins the verse it introduces. */
export function pairVerses(a: Verse[], b: Verse[], shiftA: number, shiftB: number): { key: number; a: Verse[]; b: Verse[] }[] {
  const rows = new Map<number, { key: number; a: Verse[]; b: Verse[] }>();
  const add = (list: Verse[], shift: number, side: "a" | "b") => list.forEach((verse) => {
    const key = Math.max(1, verse.n - shift);
    if (!rows.has(key)) rows.set(key, { key, a: [], b: [] });
    rows.get(key)![side].push(verse);
  });
  add(a, shiftA, "a");
  add(b, shiftB, "b");
  return [...rows.values()].sort((x, y) => x.key - y.key);
}

/** Library lines are « 16⇥text ». Words of Jesus and added words lose their marks. */
export function readChapter(lines: string[] | undefined): Verse[] {
  return (lines ?? []).filter((line) => line[0] !== "#").map((line) => {
    const cut = line.indexOf("\t");
    return { n: Number.parseInt(line.slice(0, cut), 10), text: line.slice(cut + 1).replace(/[\u27e6\u27e7]/g, "") };
  });
}

/** Verses that hold every word, whatever the accents; `exact` when the words follow each other. */
export function searchBook(chapters: string[][], words: string[]): { chapter: number; verse: Verse; exact: boolean }[] {
  return chapters.flatMap((lines, index) => readChapter(lines).filter((verse) => {
    const text = ` ${fold(verse.text)}`;
    return words.every((word) => text.includes(` ${word}`));
  }).map((verse) => ({ chapter: index + 1, verse, exact: ` ${fold(verse.text)} `.includes(` ${words.join(" ")} `) })));
}

export type IndexRow = [head: string, file: number, at: number];
/** Articles for a word: the exact title first, then titles that begin with it, then titles that hold it. */
export function findArticles(index: IndexRow[], words: string, max = 12): IndexRow[] {
  const key = fold(words);
  if (key.length < 2) return [];
  const rank = (head: string) => { const name = fold(head); return name === key || name === `${key}s` ? 0 : name.startsWith(key) ? 1 : ` ${name}`.includes(` ${key}`) ? 2 : 3; };
  return index.map((row) => ({ row, rank: rank(row[0]) })).filter((item) => item.rank < 3).sort((x, y) => x.rank - y.rank).slice(0, max).map((item) => item.row);
}

export type Piece = { text: string; place?: Place };
/** An article line cut into plain text and passages to open. */
export function pieces(line: string): Piece[] {
  const out: Piece[] = [];
  let from = 0;
  const push = (text: string, place?: Place) => { if (text) out.push(place ? { text, place } : { text }); };
  const pattern = /\[\[(\d+)\.(\d+)\.(\d+)\|([^\]]*)\]\]|((?:[123] ?)?[A-ZÉÈ][a-zéèëïô]{1,14})\.? (\d{1,3})(?::|, )(\d{1,3})/g;
  for (const match of line.matchAll(pattern)) {
    const place = match[1] !== undefined ? { book: Number(match[1]), chapter: Number(match[2]), verse: Number(match[3]) } : parsePlace(`${match[5]} ${match[6]} ${match[7]}`);
    if (!place || place.chapter < 1 || place.chapter > (CHAPTERS[place.book] ?? 0)) continue;
    push(line.slice(from, match.index));
    push(match[4] ?? match[0], place);
    from = match.index + match[0].length;
  }
  push(line.slice(from));
  return out;
}
