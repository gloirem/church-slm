import "server-only";
import JSZip from "jszip";
import PptxGenJS from "pptxgenjs";
import { fewSteps, hex, pageRows, PALETTE, runSteps, sizeFor, toneColor, type Block, type Brand, type Part, type Report, type Slide, type TableRow } from "./model";

const W = 13.333;
const LEFT = 0.5;
const WIDTH = W - 2 * LEFT;
const TOP = 1.2;
const BOTTOM = 6.95;
const GAP = 0.3;
const FONT = "Calibri";
type Sheet = PptxGenJS.Slide;
type Box = { x: number; y: number; w: number; h: number };
const NUMBER = "#,##0";
/** About how many letters of this size fit in a width. */
const fits = (width: number, size: number) => Math.floor(((width - 0.14) * 72) / (size * 0.5));

/** The report as a PowerPoint file: real tables and charts, that can be changed in PowerPoint. */
export async function pptxFile(report: Report, brand: Brand, money: (value: number) => string): Promise<Uint8Array<ArrayBuffer>> {
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_WIDE";
  deck.title = report.title;
  deck.company = report.church;
  deck.author = report.church;
  const main = hex(brand.main);
  const accent = hex(brand.accent);
  let page = 0;

  const bar = (sheet: Sheet, box: Box, color: string) => sheet.addShape("rect", { ...box, fill: { color }, line: { color, width: 0 } });
  // The band and the logo belong to the model of the slides: stored once, and changed in one place.
  deck.defineSlideMaster({
    title: "PAGE",
    background: { color: "FFFFFF" },
    objects: [
      { rect: { x: 0, y: 0, w: W, h: 0.95, fill: { color: main } } },
      { rect: { x: 0, y: 0.95, w: W, h: 0.05, fill: { color: accent } } },
      ...(brand.logo ? [{ image: { data: brand.logo, x: W - 1.08, y: 0.13, w: 0.7, h: 0.7, rounding: true } }] : []),
    ],
  });
  const open = (slide: Slide, title: string) => {
    const sheet = deck.addSlide({ masterName: "PAGE" });
    page += 1;
    if (slide.color) bar(sheet, { x: 0, y: 1, w: 0.18, h: 6.5 }, hex(slide.color));
    sheet.addText(title, { x: LEFT, y: slide.subtitle ? 0.1 : 0.15, w: 11.3, h: slide.subtitle ? 0.48 : 0.65, fontFace: FONT, fontSize: 24, bold: true, color: "FFFFFF", valign: "middle", margin: 0, fit: "shrink" });
    if (slide.subtitle) sheet.addText(slide.subtitle, { x: LEFT, y: 0.56, w: 11.3, h: 0.32, fontFace: FONT, fontSize: 12, color: "C9D5E4", valign: "middle", margin: 0, fit: "shrink" });
    sheet.addText(`${report.footer}  ·  ${page}`, { x: LEFT, y: 7.08, w: WIDTH, h: 0.28, fontFace: FONT, fontSize: 9, color: PALETTE.muted, margin: 0 });
    return sheet;
  };

  const cells = (row: TableRow, table: Extract<Block, { type: "table" }>): PptxGenJS.TableRow =>
    row.cells.map((text, index) => {
      const band = row.style === "total" ? PALETTE.band : row.style === "result" ? PALETTE.result : null;
      const red = row.red?.includes(index) || (row.style === "late" && index === 0);
      return { text, options: { align: table.align[index], bold: Boolean(band) || (row.style === "late" && index === 0), color: red ? PALETTE.red : PALETTE.ink, fontSize: table.small?.includes(index) ? 9.5 : 10.5, ...(band ? { fill: { color: band } } : {}) } };
    });
  const addTable = (sheet: Sheet, table: Extract<Block, { type: "table" }>, rows: TableRow[], box: Box) => {
    const share = table.widths.reduce((sum, width) => sum + width, 0);
    sheet.addTable(
      [table.head.map((text, index) => ({ text, options: { bold: true, color: "FFFFFF", fill: { color: main }, align: table.align[index] } })), ...rows.map((row) => cells(row, table))],
      { x: box.x, y: box.y, w: box.w, colW: table.widths.map((width) => (width / share) * box.w), fontFace: FONT, fontSize: 10.5, color: PALETTE.ink, valign: "middle", margin: [0.03, 0.07, 0.03, 0.07], border: { type: "solid", pt: 0.5, color: PALETTE.line } },
    );
  };
  const tablePages = (table: Extract<Block, { type: "table" }>, width: number, space: number) => {
    const share = table.widths.reduce((sum, value) => sum + value, 0);
    return pageRows(table.rows, table.widths.map((value, index) => fits((value / share) * width, table.small?.includes(index) ? 9.5 : 10.5)), space - 0.3, { line: 0.175, row: 0.065 });
  };

  const draw = (sheet: Sheet, block: Block, box: Box) => {
    if (block.type === "kpis") {
      const w = (box.w - 0.2 * (block.items.length - 1)) / block.items.length;
      block.items.forEach((item, index) => {
        const x = box.x + index * (w + 0.2);
        const color = toneColor(item.tone, brand);
        sheet.addShape("rect", { x, y: box.y, w, h: 1.55, fill: { color: PALETTE.soft }, line: { color: PALETTE.line, width: 0.5 } });
        bar(sheet, { x, y: box.y, w: 0.08, h: 1.55 }, color);
        sheet.addText(item.label, { x: x + 0.25, y: box.y + 0.1, w: w - 0.35, h: 0.35, fontFace: FONT, fontSize: 12, color: PALETTE.muted, margin: 0 });
        sheet.addText(item.value, { x: x + 0.25, y: box.y + 0.47, w: w - 0.35, h: 0.55, fontFace: FONT, fontSize: 21, bold: true, color: PALETTE.ink, margin: 0, fit: "shrink" });
        sheet.addText(item.note, { x: x + 0.25, y: box.y + 1.05, w: w - 0.35, h: 0.4, fontFace: FONT, fontSize: 10.5, color: PALETTE.muted, margin: 0, fit: "shrink" });
      });
    } else if (block.type === "bullets") {
      sheet.addText(block.lines.map((text) => ({ text, options: { bullet: true, breakLine: true } })), { ...box, fontFace: FONT, fontSize: sizeFor(block.lines, box.w - 0.3, box.h, 15, 8), color: PALETTE.ink, valign: "top", paraSpaceAfter: 8, margin: 0 });
    } else if (block.type === "pairs") {
      sheet.addText(block.items.flatMap(({ label, value, alert }) => [{ text: `${label} : `, options: { bold: true, color: alert ? PALETTE.red : main } }, { text: value, options: { breakLine: true, ...(alert ? { color: PALETTE.red } : {}) } }]), { ...box, fontFace: FONT, fontSize: sizeFor(block.items.map((item) => `${item.label} : ${item.value}`), box.w, box.h, 11.5, 4), color: PALETTE.ink, valign: "top", paraSpaceAfter: 4, margin: 0 });
    } else if (block.type === "text") {
      const color = block.tone === "quiet" ? PALETTE.muted : block.tone === "alert" ? PALETTE.red : block.tone === "strong" ? main : PALETTE.ink;
      sheet.addText(block.text, { ...box, fontFace: FONT, fontSize: block.tone === "quiet" ? 10 : 11.5, bold: block.tone === "strong" || block.tone === "alert", color, valign: "top", margin: 0, fit: "shrink" });
    } else if (block.type === "alert") {
      sheet.addShape("rect", { ...box, fill: { color: PALETTE.alert }, line: { color: PALETTE.red, width: 0.75 } });
      sheet.addText([{ text: block.title, options: { bold: true, color: PALETTE.red, breakLine: true } }, { text: block.text }], { x: box.x + 0.25, y: box.y, w: box.w - 0.5, h: box.h, fontFace: FONT, fontSize: 13, color: PALETTE.ink, valign: "middle", margin: 0 });
    } else if (block.type === "waterfall") {
      const steps = runSteps(fewSteps(block.steps, block.other));
      const low = Math.min(0, ...steps.flatMap((step) => [step.from, step.to]));
      const high = Math.max(1, ...steps.flatMap((step) => [step.from, step.to]));
      const names = Math.min(3.6, box.w * 0.32);
      const values = 1.6;
      const room = box.w - names - values - 0.3;
      const height = Math.min(0.42, box.h / steps.length);
      steps.forEach((step, index) => {
        const y = box.y + index * height;
        const x = box.x + names + 0.1;
        const color = step.kind === "total" ? main : step.kind === "up" ? PALETTE.in : PALETTE.out;
        sheet.addText(step.label, { x: box.x, y, w: names, h: height, fontFace: FONT, fontSize: 10.5, bold: step.kind === "total", color: PALETTE.ink, valign: "middle", margin: 0, fit: "shrink" });
        bar(sheet, { x, y: y + height / 2 - 0.005, w: room, h: 0.01 }, PALETTE.band);
        bar(sheet, { x: x + ((Math.min(step.from, step.to) - low) / (high - low)) * room, y: y + height * 0.18, w: Math.max(0.02, (Math.abs(step.to - step.from) / (high - low)) * room), h: height * 0.64 }, color);
        sheet.addText(step.kind === "total" ? money(step.value) : `${step.value >= 0 ? "+" : "−"}${money(Math.abs(step.value))}`, { x: x + room + 0.1, y, w: values, h: height, fontFace: FONT, fontSize: 10.5, bold: step.kind === "total", color: PALETTE.ink, align: "right", valign: "middle", margin: 0 });
      });
    } else if (block.type === "bars") {
      if (block.labels.length === 0) return;
      sheet.addChart(deck.ChartType.bar, block.series.map((series) => ({ name: series.name, labels: block.labels, values: series.values.map((value) => Math.round(value)) })), {
        ...box, barDir: block.horizontal ? "bar" : "col", barGrouping: block.stacked ? "stacked" : "clustered", barGapWidthPct: 60, chartColors: block.series.map((series) => toneColor(series.tone, brand)),
        showLegend: block.series.length > 1, legendPos: "b", legendFontSize: 11, legendFontFace: FONT, catAxisLabelFontSize: block.horizontal ? 9.5 : 11, valAxisLabelFontSize: 9.5, catAxisLabelFontFace: FONT, valAxisLabelFontFace: FONT, valAxisLabelFormatCode: NUMBER,
        ...(block.horizontal ? ({ catAxisOrientation: "maxMin" } as object) : {}), valGridLine: { color: "E5E7EB", size: 0.5 }, showValue: block.series.length === 1, dataLabelFormatCode: NUMBER, dataLabelFontSize: 9,
      });
    }
  };

  if (report.cover) {
    const sheet = deck.addSlide();
    page += 1;
    sheet.background = { color: main };
    if (brand.logo) sheet.addImage({ data: brand.logo, x: 0.8, y: 0.8, w: 1.6, h: 1.6, rounding: true, altText: report.church });
    sheet.addText(report.title, { x: 0.8, y: 2.7, w: 11.7, h: 1, fontFace: FONT, fontSize: 42, bold: true, color: "FFFFFF", margin: 0, fit: "shrink" });
    sheet.addText(report.subtitle, { x: 0.8, y: 3.7, w: 11.7, h: 0.6, fontFace: FONT, fontSize: sizeFor([report.subtitle], 11.7, 0.45, 24, 0), color: accent, margin: 0 });
    bar(sheet, { x: 0, y: 4.6, w: W, h: 0.06 }, accent);
    sheet.addText(report.lines.map((text) => ({ text, options: { breakLine: true } })), { x: 0.8, y: 4.9, w: 11.7, h: 1.4, fontFace: FONT, fontSize: 14, color: "D6DEEA", valign: "top", margin: 0, paraSpaceAfter: 6 });
  }

  for (const slide of report.slides.filter((row) => !row.pdfOnly)) {
    const only = slide.rows.length === 1 && slide.rows[0].parts.length === 1 ? slide.rows[0].parts[0] : null;
    if (only?.type === "table") {
      const pages = tablePages(only, WIDTH, BOTTOM - TOP);
      pages.forEach((rows, index) => addTable(open(slide, pages.length > 1 ? `${slide.title} (${index + 1}/${pages.length})` : slide.title), only, rows, { x: LEFT, y: TOP, w: WIDTH, h: 0 }));
      continue;
    }
    const sheet = open(slide, slide.title);
    const fixed = slide.rows.reduce((sum, row) => sum + (row.height ?? 0), 0);
    const free = slide.rows.filter((row) => row.height === undefined).length;
    const rest = (BOTTOM - TOP - fixed - 0.2 * (slide.rows.length - 1)) / Math.max(1, free);
    const spill: { part: Extract<Part, { type: "table" }>; rows: TableRow[] }[] = [];
    let y = TOP;
    for (const row of slide.rows) {
      const height = row.height ?? rest;
      const share = row.parts.reduce((sum, part) => sum + (part.width ?? 1), 0);
      const room = WIDTH - GAP * (row.parts.length - 1);
      let x = LEFT;
      for (const part of row.parts) {
        const w = ((part.width ?? 1) / share) * room;
        const head = part.heading ? 0.42 : 0;
        if (part.heading) sheet.addText(part.heading, { x, y, w, h: 0.36, fontFace: FONT, fontSize: 14, bold: true, color: PALETTE.ink, margin: 0, fit: "shrink" });
        const box = { x, y: y + head, w, h: height - head };
        if (part.type === "table") {
          const [first, ...others] = tablePages(part, w, box.h - (part.note ? 0.35 : 0));
          if (part.note) sheet.addText(part.note, { x, y: box.y + 0.4 + first.length * 0.26, w, h: 0.35, fontFace: FONT, fontSize: 10, color: PALETTE.muted, margin: 0 });
          addTable(sheet, part, first, box);
          if (others.length > 0) spill.push({ part, rows: others.flat() });
        } else draw(sheet, part, box);
        x += w + GAP;
      }
      y += height + 0.2;
    }
    // What did not fit beside the rest goes on, on slides of its own.
    for (const { part, rows } of spill)
      for (const more of tablePages({ ...part, rows }, WIDTH, BOTTOM - TOP)) addTable(open(slide, `${slide.title} · ${part.heading ?? "…"}`), part, more, { x: LEFT, y: TOP, w: WIDTH, h: 0 });
  }
  // Written without compression by the library: packed again, about ten times lighter to send.
  const packed = await JSZip.loadAsync((await deck.write({ outputType: "nodebuffer" })) as Uint8Array);
  return new Uint8Array(await packed.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }));
}
