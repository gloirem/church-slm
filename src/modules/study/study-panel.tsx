"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { bookName, BOOKS_FR, type BibleVersion, type Catalogue, chapterIn, chapterName, CHAPTERS, citation, findArticles, fold, type IndexRow, pairVerses, parsePlace, pieces, type Place, readChapter, rowOf, searchBook, shiftOf, type Verse } from "./model";

export interface StudyLabels {
  open: string; close: string; bible: string; dictionaries: string; look: string; lookHelp: string; go: string; version: string; compare: string; alone: string; french: string; english: string;
  previous: string; next: string; insert: string; copy: string; inserted: string; copied: string; hint: string; absent: string; searching: string; found: string; none: string; more: string;
  article: string; articleHelp: string; noArticle: string; back: string; offline: string; retry: string; psalms: string; source: string; loading: string;
}
type Asked = Place & { own?: boolean };
type Hit = Place & { text: string; exact: boolean };
type Article = { id: string; name: string; head: string; text: string };

const kept = new Map<string, Promise<unknown>>();
const KEY = "study-versions";
const FIELD = "block min-h-11 w-full min-w-0 rounded-md border border-neutral-500 bg-neutral-0 px-3 py-2.5 text-body text-neutral-900";
const say = (text: string, values: Record<string, string | number>) => Object.entries(values).reduce((out, [name, value]) => out.replace(`{${name}}`, String(value)), text);

/** The free Bibles and dictionaries, read from the church's public library, opened only when the pastor asks for them. */
export function StudyPanel({ library, labels: l, insertInto, opened, locale }: { opened: boolean; library: string; labels: StudyLabels; insertInto?: string; locale: string }) {
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [shown, setShown] = useState(false);
  const [part, setPart] = useState<"bible" | "dictionaries">("bible");
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [said, setSaid] = useState("");
  const [first, setFirst] = useState("lsg");
  const [second, setSecond] = useState("");
  const [words, setWords] = useState("");
  const [place, setPlace] = useState<Asked>({ book: 42, chapter: 3, verse: 0 });
  const [texts, setTexts] = useState<{ a: Verse[]; b: Verse[] }>({ a: [], b: [] });
  const [chosen, setChosen] = useState<{ side: "a" | "b"; verses: number[] }>({ side: "a", verses: [] });
  const [hits, setHits] = useState<{ words: string; list: Hit[]; max: number } | null>(null);
  const [term, setTerm] = useState("");
  const [heads, setHeads] = useState<{ words: string; groups: { id: string; name: string; rows: IndexRow[] }[] } | null>(null);
  const [article, setArticle] = useState<Article | null>(null);
  const turn = useRef(0);
  const again = useRef<() => void>(() => {});
  const box = useRef<HTMLDivElement>(null);

  function file<T>(path: string): Promise<T> {
    const known = kept.get(path);
    if (known) return known as Promise<T>;
    const asked = fetch(`${library}/${path}`).then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.json() as Promise<T>;
    });
    kept.set(path, asked);
    asked.catch(() => kept.delete(path));
    return asked;
  }

  /** Runs one request at a time: an older answer never replaces a newer one. */
  async function run(message: string, work: (current: () => boolean) => Promise<void>) {
    const mine = ++turn.current;
    again.current = () => void run(message, work);
    setProblem("");
    setSaid("");
    setBusy(message);
    try {
      await work(() => turn.current === mine);
    } catch {
      if (turn.current === mine) setProblem(l.offline);
    } finally {
      if (turn.current === mine) setBusy("");
    }
  }

  const versionIn = (list: Catalogue, id: string) => list.bibles.find((one) => one.id === id);
  const has = (version: BibleVersion, book: number) => !version.books || version.books.includes(book);
  async function chapterOf(version: BibleVersion | undefined, at: Place): Promise<Verse[]> {
    if (!version || !has(version, at.book)) return [];
    const book = await file<string[][]>(`bibles/${version.id}/${at.book}.json`);
    return readChapter(book[chapterIn(version, at.book, at.chapter) - 1]);
  }

  const rowFor = (list: Catalogue, at: Asked, a: string, b: string) => {
    const version = versionIn(list, a);
    return version ? rowOf(at.verse, Boolean(at.own), shiftOf(version, at.book, at.chapter, list.psalmShift), Boolean(versionIn(list, b))) : 0;
  };

  function show(list: Catalogue, at: Asked, a = first, b = second) {
    setPart("bible");
    setHits(null);
    void run(l.loading, async (current) => {
      const [left, right] = await Promise.all([chapterOf(versionIn(list, a), at), chapterOf(versionIn(list, b), at)]);
      if (!current()) return;
      setTexts({ a: left, b: right });
      setPlace(at);
      setChosen({ side: "a", verses: [] });
      requestAnimationFrame(() => {
        const target = at.verse ? box.current?.querySelector<HTMLElement>(`[data-row="${rowFor(list, at, a, b)}"]`) : null;
        if (box.current) box.current.scrollTop = target ? target.offsetTop - 12 : 0;
      });
    });
  }

  function open() {
    setShown(true);
    if (catalogue) return;
    void run(l.loading, async (current) => {
      const list = await file<Catalogue>("catalogue.json");
      let [a, b] = [locale === "en" ? "kjv" : "lsg", ""];
      try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[];
        if (versionIn(list, saved[0])) a = saved[0];
        if (versionIn(list, saved[1])) b = saved[1];
      } catch {}
      const passage = insertInto ? parsePlace((document.getElementById("passage") as HTMLInputElement | null)?.value.split(/[;,]/)[0] ?? "") : null;
      if (!current()) return;
      setCatalogue(list);
      setFirst(a);
      setSecond(b);
      show(list, passage ? { ...passage, own: true } : place, a, b);
    });
  }

  // On its own tab the library opens by itself.
  const start = useRef(open);
  useEffect(() => {
    if (!opened) return;
    const soon = requestAnimationFrame(() => start.current());
    return () => cancelAnimationFrame(soon);
  }, [opened]);

  function choose(a: string, b: string) {
    if (!catalogue) return;
    const other = b === a ? "" : b;
    setFirst(a);
    setSecond(other);
    try {
      localStorage.setItem(KEY, JSON.stringify([a, other]));
    } catch {}
    show(catalogue, a === first ? place : { ...place, verse: 0 }, a, other);
  }

  function look() {
    if (!catalogue || !words.trim()) return;
    const at = parsePlace(words);
    if (at) return show(catalogue, { ...at, own: true });
    const version = versionIn(catalogue, first);
    const wanted = fold(words).split(" ");
    if (!version || !wanted[0]) return;
    const typed = words.trim();
    void run(l.searching, async (current) => {
      const books = BOOKS_FR.map((_, book) => book).filter((book) => has(version, book));
      const list: Hit[] = [];
      for (let i = 0; i < books.length; i += 8) {
        const part = await Promise.all(books.slice(i, i + 8).map((book) => file<string[][]>(`bibles/${version.id}/${book}.json`)));
        if (!current()) return;
        part.forEach((chapters, k) => searchBook(chapters, wanted).forEach((hit) => list.push({ book: books[i + k], chapter: hit.chapter, verse: hit.verse.n, text: hit.verse.text, exact: hit.exact })));
      }
      setHits({ words: typed, list: [...list.filter((hit) => hit.exact), ...list.filter((hit) => !hit.exact)], max: 30 });
      if (box.current) box.current.scrollTop = 0;
    });
  }

  function lookUp() {
    if (!catalogue || fold(term).length < 2) return;
    const typed = term.trim();
    setArticle(null);
    void run(l.searching, async (current) => {
      const groups = await Promise.all(catalogue.dictionaries.map(async (one) => ({ id: one.id, name: `${one.name}, ${one.year}`, rows: findArticles(await file<IndexRow[]>(`dictionnaires/${one.id}/index.json`), typed) })));
      if (current()) setHeads({ words: typed, groups: groups.filter((group) => group.rows.length > 0) });
    });
  }

  function read(group: { id: string; name: string }, row: IndexRow) {
    void run(l.loading, async (current) => {
      const list = await file<string[]>(`dictionnaires/${group.id}/${row[1]}.json`);
      if (!current()) return;
      setArticle({ ...group, head: row[0], text: list[row[2]] });
      if (box.current) box.current.scrollTop = 0;
    });
  }

  if (!shown) return <div><Button onClick={open}>{l.open}</Button></div>;

  const a = catalogue ? versionIn(catalogue, first) : undefined;
  const b = catalogue ? versionIn(catalogue, second) : undefined;
  const titleIn = (version: BibleVersion) => chapterName(place.book, chapterIn(version, place.book, place.chapter), version.lang);
  const rows = catalogue && a && b ? pairVerses(texts.a, texts.b, shiftOf(a, place.book, place.chapter, catalogue.psalmShift), shiftOf(b, place.book, place.chapter, catalogue.psalmShift)) : texts.a.map((verse) => ({ key: verse.n, a: [verse], b: [] as Verse[] }));
  const asked = catalogue ? rowFor(catalogue, place, first, second) : 0;
  const from = chosen.side === "a" ? a : b;
  const quote = () => {
    if (!from) return "";
    const list = texts[chosen.side].filter((verse) => chosen.verses.includes(verse.n));
    return `« ${list.map((verse) => verse.text).join(" ").replace(/[[\]]/g, "")} » (${citation(place.book, chapterIn(from, place.book, place.chapter), chosen.verses, from.lang)}, ${from.name})`;
  };
  const pick = (side: "a" | "b", n: number) => {
    setSaid("");
    setChosen((now) => (now.side !== side ? { side, verses: [n] } : { side, verses: now.verses.includes(n) ? now.verses.filter((one) => one !== n) : [...now.verses, n] }));
  };
  async function copy() {
    try {
      await navigator.clipboard.writeText(quote());
      setSaid(l.copied);
    } catch {
      setProblem(quote());
    }
  }
  function insert() {
    const field = insertInto ? (document.getElementById(insertInto) as HTMLTextAreaElement | null) : null;
    if (!field) return;
    const at = field.selectionEnd || field.value.length;
    const text = `${at > 0 && field.value[at - 1] !== "\n" ? "\n\n" : ""}${quote()}\n\n`;
    field.setRangeText(text, at, at, "end");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    setChosen({ side: chosen.side, verses: [] });
    setSaid(l.inserted);
  }
  const step = (by: number) => {
    if (!catalogue) return;
    const chapter = place.chapter + by;
    if (chapter >= 1 && chapter <= CHAPTERS[place.book]) return show(catalogue, { book: place.book, chapter, verse: 0 });
    const book = place.book + by;
    if (book >= 0 && book < 66) show(catalogue, { book, chapter: by > 0 ? 1 : CHAPTERS[book], verse: 0 });
  };
  const options = (["fr", "en"] as const).map((lang) => (
    <optgroup key={lang} label={lang === "fr" ? l.french : l.english}>
      {catalogue?.bibles.filter((one) => one.lang === lang).map((one) => <option key={one.id} value={one.id}>{`${one.name} (${one.year})${one.note ? `, ${one.note}` : ""}`}</option>)}
    </optgroup>
  ));
  const side = (key: "a" | "b", version: BibleVersion | undefined, verses: Verse[]) => version && (
    <div lang={version.lang} className="min-w-0">
      {verses.map((verse) => (
        <button key={verse.n} type="button" aria-pressed={chosen.side === key && chosen.verses.includes(verse.n)} onClick={() => pick(key, verse.n)} className={cn("block w-full rounded-md px-2 py-1.5 text-left text-body leading-relaxed text-neutral-900 hover:bg-neutral-100", chosen.side === key && chosen.verses.includes(verse.n) && "bg-info-soft hover:bg-info-soft", key === "b" && "max-md:text-neutral-700")}>
          <sup className="mr-1 font-bold text-link">{verse.n}</sup>{verse.text}
        </button>
      ))}
    </div>
  );
  const dictionary = article && catalogue?.dictionaries.find((one) => one.id === article.id);
  const line = (text: string, index: number): ReactNode => {
    const title = text.startsWith("# ");
    const body = pieces(title ? text.slice(2) : text).map((piece, at) => (piece.place && catalogue ? <button key={at} type="button" onClick={() => show(catalogue, piece.place!)} className="font-medium text-link underline underline-offset-4">{piece.text}</button> : piece.text));
    return title ? <h4 key={index} className="mt-3 text-body font-bold text-neutral-900">{body}</h4> : <p key={index} className={cn("text-body leading-relaxed text-neutral-900", text.startsWith("• ") && "pl-4")}>{body}</p>;
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {(["bible", "dictionaries"] as const).map((key) => <button key={key} type="button" aria-pressed={part === key} onClick={() => setPart(key)} className={cn("min-h-11 rounded-full border-[1.5px] px-4 text-body-sm font-bold", part === key ? "border-transparent text-white" : "border-neutral-300 bg-neutral-0 text-neutral-800")} style={part === key ? { background: "var(--button-fill)" } : undefined}>{l[key]}</button>)}
        {!opened && <button type="button" onClick={() => setShown(false)} className={buttonClasses("ghost", "ml-auto")}>{l.close}</button>}
      </div>

      {part === "bible" ? (
        <>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="study-words" className="text-body-sm font-semibold text-neutral-900">{l.look}</label>
            <div className="flex gap-2">
              <input id="study-words" type="search" value={words} onChange={(event) => setWords(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); look(); } }} placeholder={l.lookHelp} maxLength={120} autoComplete="off" className={FIELD} />
              <button type="button" onClick={look} className={buttonClasses("secondary", "shrink-0")}>{l.go}</button>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-body-sm font-semibold text-neutral-900">{l.version}<select value={first} onChange={(event) => choose(event.target.value, second)} className={cn(FIELD, "font-normal")}>{options}</select></label>
            <label className="flex flex-col gap-1.5 text-body-sm font-semibold text-neutral-900">{l.compare}<select value={second} onChange={(event) => choose(first, event.target.value)} className={cn(FIELD, "font-normal")}><option value="">{l.alone}</option>{options}</select></label>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="study-term" className="text-body-sm font-semibold text-neutral-900">{l.article}</label>
          <div className="flex gap-2">
            <input id="study-term" type="search" value={term} onChange={(event) => setTerm(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); lookUp(); } }} maxLength={60} autoComplete="off" className={FIELD} />
            <button type="button" onClick={lookUp} className={buttonClasses("secondary", "shrink-0")}>{l.go}</button>
          </div>
          <p className="text-body-sm text-neutral-600">{l.articleHelp}</p>
        </div>
      )}

      <div role="status" className="text-body-sm text-neutral-700 empty:hidden">{busy || said}</div>
      {problem && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-danger/30 bg-danger-soft px-4 py-3 text-body-sm text-danger-ink">{problem}<button type="button" onClick={() => again.current()} className="min-h-11 font-bold underline">{l.retry}</button></div>}

      <div ref={box} aria-busy={busy ? true : undefined} className="relative flex max-h-[65vh] flex-col gap-2 overflow-y-auto rounded-md border border-neutral-200 bg-neutral-0 p-3">
        {part === "bible" && catalogue && a && (hits ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-body-sm font-semibold text-neutral-900">{hits.list.length ? say(l.found, { count: hits.list.length, words: hits.words }) : say(l.none, { words: hits.words })}</p><button type="button" onClick={() => setHits(null)} className="min-h-11 text-body-sm font-bold text-link underline">{l.back}</button></div>
            {hits.list.slice(0, hits.max).map((hit) => (
              <button key={`${hit.book}.${hit.chapter}.${hit.verse}`} type="button" onClick={() => show(catalogue, { book: hit.book, chapter: hit.chapter, verse: hit.verse, own: true })} className="rounded-md border border-neutral-200 p-3 text-left hover:bg-neutral-50">
                <span className="block text-body-sm font-bold text-link">{citation(hit.book, hit.chapter, [hit.verse], a.lang)}</span>
                <span className="block text-body text-neutral-900" lang={a.lang}>{hit.text}</span>
              </button>
            ))}
            {hits.list.length > hits.max && <button type="button" onClick={() => setHits({ ...hits, max: hits.max + 60 })} className={buttonClasses("secondary")}>{l.more}</button>}
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={() => step(-1)} aria-label={l.previous} className={buttonClasses("ghost")}>‹</button>
              <h3 className="text-center text-h3 font-bold text-neutral-900">{titleIn(a)}</h3>
              <button type="button" onClick={() => step(1)} aria-label={l.next} className={buttonClasses("ghost")}>›</button>
            </div>
            <div className={cn("grid gap-x-4 text-body-sm font-semibold text-neutral-600", b && "md:grid-cols-2")}><p className="px-2">{a.name}</p>{b && <p className="px-2 max-md:font-normal">{b.name}{titleIn(b) !== titleIn(a) && `, ${titleIn(b)}`}</p>}</div>
            {b && place.book === 18 && <p className="px-2 text-body-sm text-neutral-600">{l.psalms}</p>}
            {!busy && [a, b].map((version, index) => version && texts[index ? "b" : "a"].length === 0 && <p key={version.id} className="px-2 text-body-sm text-neutral-600">{say(l.absent, { version: version.name, place: bookName(place.book, version.lang) })}</p>)}
            {rows.map((row) => <div key={row.key} data-row={row.key} className={cn("grid gap-x-4", b && "border-t border-neutral-200 py-1 md:grid-cols-2", asked === row.key && "rounded-md bg-warning-soft")}>{side("a", a, row.a)}{b && side("b", b, row.b)}</div>)}
          </>
        ))}

        {part === "dictionaries" && (article ? (
          <article lang={dictionary?.lang} className="flex flex-col gap-2 px-2">
            <button type="button" onClick={() => setArticle(null)} className="min-h-11 self-start text-body-sm font-bold text-link underline">{l.back}</button>
            <h3 className="text-h3 font-bold text-neutral-900">{article.head}</h3>
            <p className="text-body-sm text-neutral-600">{article.name}{dictionary?.id === "bost" && dictionary.note ? `. ${dictionary.note}` : ""}</p>
            {article.text.split("\n").map(line)}
          </article>
        ) : heads ? (
          heads.groups.length === 0 ? <p className="px-2 text-body-sm text-neutral-600">{say(l.noArticle, { words: heads.words })}</p> : heads.groups.map((group) => (
            <section key={group.id} className="flex flex-col gap-1 px-2 pb-2">
              <h3 className="text-body-sm font-bold text-neutral-600">{group.name}</h3>
              <div className="flex flex-wrap gap-2">{group.rows.map((row) => <button key={`${row[1]}.${row[2]}`} type="button" onClick={() => read(group, row)} className="min-h-11 rounded-md border border-neutral-300 px-3 text-left text-body-sm font-semibold text-link hover:bg-neutral-50">{row[0]}</button>)}</div>
            </section>
          ))
        ) : <ul className="flex flex-col gap-1 px-2 text-body-sm text-neutral-700">{catalogue?.dictionaries.map((one) => <li key={one.id} lang={one.lang}>{`${one.name}, ${one.year}`}</li>)}</ul>)}
      </div>

      {part === "bible" && !hits && (chosen.verses.length > 0 && from ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-neutral-100 p-3">
          <p className="mr-auto text-body-sm font-bold text-neutral-900">{citation(place.book, chapterIn(from, place.book, place.chapter), chosen.verses, from.lang)}, {from.short}</p>
          {insertInto && <Button onClick={insert}>{l.insert}</Button>}
          <button type="button" onClick={copy} className={buttonClasses("secondary")}>{l.copy}</button>
        </div>
      ) : <p className="text-body-sm text-neutral-600">{l.hint}</p>)}
      <p className="text-caption text-neutral-600">{l.source}</p>
    </div>
  );
}
