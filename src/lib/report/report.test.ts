import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { gradients } from "./gradients";
import { fewSteps, pageRows, runSteps, sizeFor, wrapped, type Report } from "./model";

vi.mock("server-only", () => ({}));
const { niceStep, pdfFile, plainSigns, veilPicture } = await import("./pdf");
const { pptxFile } = await import("./pptx");

const report: Report = {
  title: "Rapport & essai",
  subtitle: "Du 01/01 au 31/01",
  lines: ["Préparé"],
  church: "Église",
  footer: "Église · Rapport",
  cover: true,
  slides: [
    { title: "Tableau", rows: [{ parts: [{ type: "table", head: ["Poste", "Montant"], widths: [3, 1], align: ["left", "right"], rows: Array.from({ length: 60 }, (_, index) => ({ cells: [`Ligne ${index + 1}`, "1\u202f000,00\u00a0USD"] })) }] }] },
    { title: "Colonnes", rows: [{ parts: [{ type: "bars", labels: ["janv.", "févr."], series: [{ name: "Recettes", values: [10, 20], tone: "in" }, { name: "Dépenses", values: [5, 0], tone: "out" }] }] }] },
    { title: "Réservé au PDF", pdfOnly: true, rows: [{ parts: [{ type: "text", text: "Texte" }] }] },
  ],
};
const brand = { main: "#1D3A5F", accent: "#C9A24A", logo: null };
const money = (value: number) => `${value} USD`;

describe("report files", () => {
  it("turns marked colours into real gradients, and leaves the others alone", () => {
    const shade = gradients();
    const mark = shade.add([[0, "#ffffff", 0], [100, "#C92745"]], 90);
    const xml = shade.fill(`<a:solidFill><a:srgbClr val="${mark}"/></a:solidFill><a:solidFill><a:srgbClr val="1D3A5F"/></a:solidFill>`);
    expect(xml).toContain('<a:gs pos="0"><a:srgbClr val="FFFFFF"><a:alpha val="0"/></a:srgbClr></a:gs>');
    expect(xml).toContain('<a:lin ang="5400000"');
    expect(xml).not.toContain(mark);
    expect(xml).toContain('<a:solidFill><a:srgbClr val="1D3A5F"/></a:solidFill>');
  });
  it("keeps the ends and the eleven first bars, and adds up the others", () => {
    const steps = [{ label: "a", value: 0, kind: "total" as const }, ...Array.from({ length: 15 }, () => ({ label: "x", value: 2, kind: "up" as const })), { label: "z", value: 30, kind: "total" as const }];
    const few = fewSteps(steps, "Autres");
    expect(few).toHaveLength(14);
    expect(few[12]).toEqual({ label: "Autres", value: 8, kind: "up" });
    expect(runSteps(few)[12].to).toBe(30);
  });
  it("cuts a long table into pages without losing a row", () => {
    const rows = Array.from({ length: 50 }, (_, index) => ({ cells: [String(index)] }));
    const pages = pageRows(rows, () => 0.25, 5);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flat()).toEqual(rows);
  });
  it("sees when an amount would be cut in two", () => {
    expect(wrapped("304 511,26\u00a0USD".replace(" ", "\u202f"), 0.6, 14).broken).toBe(true);
    expect(wrapped("304\u202f511,26\u00a0USD", 1.5, 14)).toEqual({ lines: 1, broken: false });
  });
  it("makes letters smaller when a text is long", () => {
    expect(sizeFor(["court"], 6, 3, 15, 8)).toBe(15);
    expect(sizeFor(["long ".repeat(400)], 6, 3, 15, 8)).toBeLessThan(12);
  });
  it("writes signs the PDF letters do not hold with their nearest equivalent", () => {
    expect(plainSigns("−5\u202f000 ≈ 3 → « œuvre » ▲")).toBe("–5\u00a0000 ~3 - « œuvre » ");
    expect([niceStep(8864), niceStep(1100), niceStep(3)]).toEqual([10000, 2000, 5]);
  });
  it("makes a PDF with its pages", () => {
    const text = new TextDecoder("latin1").decode(pdfFile(report, brand, money));
    expect(text.startsWith("%PDF")).toBe(true);
    expect(text.match(/\/Type \/Page\b(?!s)/g)!.length).toBeGreaterThan(1);
  });
  it("makes a PowerPoint file: cover, the table on several slides, a real chart, nothing kept for the PDF", async () => {
    const zip = await JSZip.loadAsync(await pptxFile(report, brand, money));
    const slides = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name));
    const text = (await Promise.all(slides.map((name) => zip.file(name)!.async("string")))).join("");
    expect(text).toContain("Ligne 60");
    expect(text).toMatch(/\(1\/\d\)/);
    expect(text).not.toContain("Réservé au PDF");
    // No marked colour is left behind.
    const every = (await Promise.all(Object.keys(zip.files).filter((name) => name.endsWith(".xml")).map((name) => zip.file(name)!.async("string")))).join("");
    expect(every).not.toMatch(/FE01[0-9A-F]{2}/);
    expect(every).toContain("<a:gradFill");
    expect(Object.keys(zip.files).some((name) => /charts\/chart\d+\.xml$/.test(name))).toBe(true);
  });
  it("draws the brochure pages, with a contents page and a last page", () => {
    const brochure: Report = {
      ...report,
      mark: "2026",
      contents: "Sommaire",
      end: "Merci",
      slides: [
        { title: "Résumé", page: "strip", rows: [{ parts: [{ type: "kpis", items: [{ label: "Reçu", value: "10 USD", note: "", tone: "in", icon: "in" }] }, { type: "bullets", lines: ["Une ligne"] }, { type: "area", name: "Caisse", labels: ["a", "b", "c"], values: [0, 20, -5] }] }] },
        { title: "Partage", page: "split", rows: [{ parts: [{ type: "donut", items: [{ label: "Un seul", value: 5 }], centre: { value: "5", label: "" }, other: "Autres" }, { type: "donut", items: Array.from({ length: 30 }, (_, index) => ({ label: `Poste ${index}`, value: index })), centre: { value: "435", label: "" }, other: "Autres" }] }] },
        { title: "Suivi", page: "band", rows: [{ parts: [{ type: "ring", percent: 74, label: "justifié", note: "", good: false }] }] },
        ...report.slides,
      ],
    };
    const text = Buffer.from(pdfFile(brochure, { ...brand, contact: { lines: ["Kolwezi"], site: "https://example.org/" } }, money)).toString("latin1");
    expect(text).toContain("/URI (https://example.org/)");
    // First page, contents, three drawn pages, the table on two or three, the last page.
    expect(text.match(/\/Type \/Page\b/g)?.length).toBeGreaterThanOrEqual(8);
  });
  it("fills a page that ends early with a photo and a verse, once for each", () => {
    const shot = veilPicture("1D3A5F", 1, 0, true);
    const photos = { cover: shot, contents: shot, column: shot, panels: [shot], last: shot };
    const short = { ...report, cover: true, contents: "Sommaire", slides: [1, 2].map((number) => ({ title: `Partie ${number}`, page: undefined, rows: [{ parts: [{ type: "table" as const, head: ["Poste", "Part"], widths: [3, 2], align: ["left" as const, "right" as const], rows: Array.from({ length: 14 }, () => ({ cells: ["Dîme", "50 %"], part: 0.5 })) }] }] })) };
    const size = (verses: Report["verses"]) => Buffer.from(pdfFile({ ...short, verses }, { ...brand, photos }, money)).toString("latin1");
    expect(size([{ text: "Un verset", from: "Livre 1.1" }]).startsWith("%PDF-")).toBe(true);
    expect(size([{ text: "Un verset", from: "Livre 1.1" }]).length).toBeGreaterThan(size([]).length);
  });
});
