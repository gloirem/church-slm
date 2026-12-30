import { describe, expect, it } from "vitest";
import { chapterIn, citation, findArticles, findBook, type IndexRow, pairVerses, parsePlace, pieces, readChapter, rowOf, searchBook, shiftOf } from "./model";

describe("bible study", () => {
  it("reads passages in French and in English", () => {
    expect(parsePlace("Jean 3 16")).toEqual({ book: 42, chapter: 3, verse: 16 });
    expect(parsePlace("john 3:16-18")).toEqual({ book: 42, chapter: 3, verse: 16 });
    expect(parsePlace("1cor 13")).toEqual({ book: 45, chapter: 13, verse: 0 });
    expect(parsePlace("Ésaïe 53.5")).toEqual({ book: 22, chapter: 53, verse: 5 });
    expect(parsePlace("Jude 3")).toEqual({ book: 64, chapter: 1, verse: 3 });
    expect(parsePlace("jean 40")).toBeNull();
    expect(parsePlace("pardon")).toBeNull();
    expect(findBook("Judges")).toBe(6);
    expect(findBook("Philippiens")).toBe(49);
    expect(findBook("Philemon")).toBe(56);
  });

  it("cites chosen verses", () => {
    expect(citation(42, 3, [18, 16, 17, 20], "fr")).toBe("Jean 3:16-18, 20");
    expect(citation(18, 23, [1], "en")).toBe("Psalm 23:1");
  });

  it("puts the same verse of a psalm on one row", () => {
    const shift = Array.from({ length: 150 }, (_, i) => (i === 50 ? 2 : 0));
    expect(shiftOf({ num: "h" }, 18, 51, shift)).toBe(2);
    expect(shiftOf({ num: "k" }, 18, 51, shift)).toBe(0);
    expect(shiftOf({ num: "h" }, 42, 3, shift)).toBe(0);
    const verse = (n: number) => ({ n, text: String(n) });
    const rows = pairVerses([1, 2, 3, 4].map(verse), [1, 2].map(verse), 2, 0);
    expect(rows.map((row) => [row.a.map((v) => v.n), row.b.map((v) => v.n)])).toEqual([[[1, 2, 3], [1]], [[4], [2]]]);
    expect([8, 23, 115, 116, 119, 147, 150].map((n) => chapterIn({ num: "v" }, 18, n))).toEqual([8, 22, 113, 114, 118, 146, 150]);
  });

  it("finds the row of an asked verse", () => {
    expect([rowOf(12, true, 2, true), rowOf(12, true, 2, false), rowOf(10, false, 2, true), rowOf(10, false, 2, false), rowOf(1, true, 2, true), rowOf(0, false, 2, false)]).toEqual([10, 12, 10, 12, 1, 0]);
  });

  it("searches words without accents", () => {
    const book = [["#\tTitre", "1\tAu commencement, Dieu créa", "2\tLa lumière"]];
    expect(readChapter(book[0])).toHaveLength(2);
    expect(searchBook(book, ["dieu", "crea"])).toEqual([{ chapter: 1, verse: { n: 1, text: "Au commencement, Dieu créa" }, exact: true }]);
  });

  it("finds articles and their passages", () => {
    const index: IndexRow[] = [["CÈNE", 0, 0], ["BAPTÊME DE JEAN", 0, 1], ["LE BAPTÊME", 0, 2], ["BAPTÊME", 0, 3]];
    expect(findArticles(index, "bapteme").map((row) => row[0])).toEqual(["BAPTÊME", "BAPTÊME DE JEAN", "LE BAPTÊME"]);
    expect(pieces("voir [[42.3.16|Joh 3:16]] et Luc 8, 3.")).toEqual([{ text: "voir " }, { text: "Joh 3:16", place: { book: 42, chapter: 3, verse: 16 } }, { text: " et " }, { text: "Luc 8, 3", place: { book: 41, chapter: 8, verse: 3 } }, { text: "." }]);
    expect(pieces("En 1865, 12 livres")).toEqual([{ text: "En 1865, 12 livres" }]);
  });
});
