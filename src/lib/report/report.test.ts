import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { fewSteps, pageRows, runSteps, sizeFor, wrapped, type Report } from "./model";

vi.mock("server-only", () => ({}));
const { niceStep, pdfFile, plainSigns } = await import("./pdf");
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
    expect(Object.keys(zip.files).some((name) => /charts\/chart\d+\.xml$/.test(name))).toBe(true);
  });
});
