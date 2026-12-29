import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { columnName, excelDate, workbookFile, xlsxFile } from "./xlsx";

/** Reads one file of the archive back. */
function read(file: Uint8Array, name: string): string {
  const buffer = Buffer.from(file);
  const at = buffer.indexOf(name) - 30;
  const size = buffer.readUInt32LE(at + 18);
  return inflateRawSync(buffer.subarray(at + 30 + name.length, at + 30 + name.length + size)).toString("utf8");
}

describe("Excel file", () => {
  it("names columns and counts days as Excel does", () => {
    expect([columnName(0), columnName(25), columnName(26), columnName(701)]).toEqual(["A", "Z", "AA", "ZZ"]);
    expect(excelDate("2026-12-28")).toBe(46384);
    expect(excelDate("soon")).toBeNull();
  });

  it("keeps phone numbers and formulas as plain text, and dates as dates", () => {
    const sheet = read(xlsxFile("Membres", ["Téléphone", "Note", "Adhésion"], [["0900 000 000", '=HYPERLINK("x") <b>&', { date: "2026-12-28" }], ["", null, null]]), "xl/worksheets/sheet1.xml");
    expect(sheet).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">0900 000 000</t>');
    expect(sheet).toContain("=HYPERLINK(&quot;x&quot;) &lt;b&gt;&amp;");
    expect(sheet).not.toContain("<f>");
    expect(sheet).toContain('<c r="C2" s="2"><v>46384</v></c>');
    expect(sheet).toContain('<autoFilter ref="A1:C3"/>');
  });
});

describe("workbookFile", () => {
  it("writes one sheet per list and never the same name twice", () => {
    const text = new TextDecoder().decode(workbookFile([{ name: "Aides", header: ["Nom"], rows: [["A"]] }, { name: "aides", header: ["Nom"], rows: [] }]));
    expect(text).toContain("xl/worksheets/sheet2.xml");
  });
});
