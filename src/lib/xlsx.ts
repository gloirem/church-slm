import { crc32, deflateRawSync } from "node:zlib";

/**
 * A small Excel file (.xlsx), one sheet or several: bold header kept in view, filter
 * arrows, column widths, real dates. Text is written as text, so a phone
 * number keeps its zeros and nothing typed by a member can act as a formula.
 */
export type Cell = string | number | { date: string } | null | undefined;

const escape = (text: string) =>
  text
    // Characters XML does not accept.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** 0 → A, 25 → Z, 26 → AA. */
export function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/** Days since 30 December 1899, Excel's calendar. Null when the text is not a date it can show. */
export function excelDate(iso: string): number | null {
  const time = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  const days = Math.round(time / 86_400_000) + 25_569;
  return Number.isNaN(time) || days < 61 ? null : days;
}

function cellXml(cell: Cell, ref: string, style: number): string {
  if (cell === null || cell === undefined || cell === "") return "";
  if (typeof cell === "number") return `<c r="${ref}"><v>${cell}</v></c>`;
  if (typeof cell === "object") {
    const days = excelDate(cell.date);
    return days === null ? cellXml(cell.date, ref, style) : `<c r="${ref}" s="2"><v>${days}</v></c>`;
  }
  return `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ""}><is><t xml:space="preserve">${escape(cell.slice(0, 32_000))}</t></is></c>`;
}

const widthOf = (cell: Cell) => (cell === null || cell === undefined ? 0 : typeof cell === "object" ? 11 : String(cell).length);

function zip(files: [string, string][]): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const title = Buffer.from(name, "utf8");
    const raw = Buffer.from(text, "utf8");
    const packed = deflateRawSync(raw);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x0800, 2);
    common.writeUInt16LE(8, 4);
    common.writeUInt16LE(0x0021, 8); // 1 January 1980: the file carries no clock.
    common.writeUInt32LE(crc32(raw), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(raw.length, 18);
    common.writeUInt16LE(title.length, 22);
    parts.push(Buffer.from([0x50, 0x4b, 3, 4]), common, title, packed);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    directory.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), common, tail, title);
    offset += 30 + title.length + packed.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, index, end]));
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

/** One sheet of a workbook. */
export interface Sheet {
  name: string;
  header: string[];
  rows: Cell[][];
}
export const xlsxFile = (sheetName: string, header: string[], rows: Cell[][]): Uint8Array<ArrayBuffer> => workbookFile([{ name: sheetName, header, rows }]);

/** Several sheets in one file; each keeps its own header, filter and widths. */
export function workbookFile(sheets: Sheet[]): Uint8Array<ArrayBuffer> {
  const names: string[] = [];
  for (const sheet of sheets) {
    const base = sheet.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "1";
    let name = base;
    for (let copy = 2; names.some((other) => other.toLowerCase() === name.toLowerCase()); copy += 1) name = `${base.slice(0, 28)} ${copy}`;
    names.push(name);
  }
  const line = (cells: Cell[], number: number, style: number) =>
    `<row r="${number}">${cells.map((cell, i) => cellXml(cell, `${columnName(i)}${number}`, style)).join("")}</row>`;
  const drawn = sheets.map(({ header, rows }, position) => {
    const last = `${columnName(Math.max(header.length, 1) - 1)}${rows.length + 1}`;
    const columns = header
      .map((title, i) => {
        const width = Math.min(48, Math.max(title.length + 4, ...rows.slice(0, 500).map((row) => widthOf(row[i]) + 2), 8));
        return `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`;
      })
      .join("");
    const xml =
      `${XML}<worksheet xmlns="${MAIN}"><dimension ref="A1:${last}"/>` +
      `<sheetViews><sheetView${position === 0 ? ' tabSelected="1"' : ""} workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
      `<cols>${columns}</cols><sheetData>${line(header, 1, 1)}${rows.map((row, i) => line(row, i + 2, 0)).join("")}</sheetData>` +
      `<autoFilter ref="A1:${last}"/>` +
      '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>';
    return { xml, last };
  });
  const styles =
    `${XML}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>` +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EDF4"/></patternFill></fill></fills>' +
    "<borders count=\"1\"><border/></borders><cellStyleXfs count=\"1\"><xf/></cellStyleXfs>" +
    '<cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const each = (draw: (number: number, index: number) => string) => sheets.map((_, index) => draw(index + 1, index)).join("");
  return zip([
    [
      "[Content_Types].xml",
      `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/>${each((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${TYPE}.worksheet+xml"/>`)}<Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/></Types>`,
    ],
    ["_rels/.rels", `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    [
      "xl/workbook.xml",
      `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${each((n, i) => `<sheet name="${escape(names[i])}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets>` +
        `<definedNames>${each((_, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${escape(names[i].replace(/'/g, "''"))}'!$A$1:$${drawn[i].last.replace(/(\d+)$/, "$$$1")}</definedName>`)}</definedNames></workbook>`,
    ],
    ["xl/_rels/workbook.xml.rels", `${XML}<Relationships xmlns="${PACKAGE}/relationships">${each((n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ...drawn.map(({ xml }, index): [string, string] => [`xl/worksheets/sheet${index + 1}.xml`, xml]),
    ["xl/styles.xml", styles],
  ]);
}
