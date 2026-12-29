import "server-only";
import JSZip from "jszip";
import PptxGenJS from "pptxgenjs";
import { fewSteps, hex, pageRows, PALETTE, runSteps, sizeFor, toneColor, widthOf, wrapped, type Block, type Brand, type Part, type Report, type Slide, type TableRow } from "./model";

const W = 13.333;
const H = 7.5;
const LEFT = 0.6;
const WIDTH = W - 2 * LEFT;
const TOP = 1.7;
const BOTTOM = 6.8;
const GAP = 0.45;
/** Titles and large figures, then everything else. Both come with every PowerPoint. */
const SERIF = "Cambria";
const FONT = "Calibri";
const NUMBER = "#,##0";
type Sheet = PptxGenJS.Slide;
type Box = { x: number; y: number; w: number; h: number };
type Table = Extract<Block, { type: "table" }>;

/** The report as a PowerPoint file: real tables and charts, that can be changed in PowerPoint. */
export async function pptxFile(report: Report, brand: Brand, money: (value: number) => string): Promise<Uint8Array<ArrayBuffer>> {
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_WIDE";
  deck.title = report.title;
  // The library writes this one as it is, without protecting the sign.
  deck.company = report.church.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  deck.author = report.church;
  deck.theme = { headFontFace: SERIF, bodyFontFace: FONT };
  const main = hex(brand.main);
  const accent = hex(brand.accent);
  /** On the dark card and the first page. */
  const pale = "D5DFEB";

  const box = (sheet: Sheet, area: Box, color: string) => sheet.addShape("rect", { ...area, fill: { color }, line: { color, width: 0 } });
  const tile = (sheet: Sheet, area: Box, color: string) => sheet.addShape("roundRect", { ...area, rectRadius: 0.09, fill: { color }, line: { color, width: 0 } });
  const say = (sheet: Sheet, text: string | PptxGenJS.TextProps[], area: Box, options: PptxGenJS.TextPropsOptions = {}) =>
    sheet.addText(text as string, { ...area, isTextBox: true, fontFace: FONT, fontSize: 14, color: PALETTE.ink, valign: "top", margin: 0, ...options });

  // Logo, foot and page number belong to the model of the slides: stored once, and changed in one place.
  deck.defineSlideMaster({
    title: "PAGE",
    background: { color: "FFFFFF" },
    slideNumber: { x: W - LEFT - 0.6, y: 7.02, w: 0.6, h: 0.25, fontFace: FONT, fontSize: 10, color: PALETTE.muted, align: "right" },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: LEFT, y: 0.42, w: 10.9, h: 0.6, fontFace: SERIF, fontSize: 27, bold: true, color: main, align: "left", valign: "middle", margin: 0 }, text: "" } },
      { text: { text: report.footer, options: { x: LEFT, y: 7.02, w: 10, h: 0.25, fontFace: FONT, fontSize: 10, color: PALETTE.muted, margin: 0 } } },
      ...(brand.logo ? [{ image: { data: brand.logo, x: W - LEFT - 0.72, y: 0.4, w: 0.72, h: 0.72, rounding: true } }] : []),
    ],
  });
  const open = (slide: Slide, part = "") => {
    const sheet = deck.addSlide({ masterName: "PAGE" });
    // Cambria is a little wider than Calibri.
    const holds = (text: string) => widthOf(text, 27, true) * 1.12 <= 10.9;
    const headline = slide.headline && holds(slide.headline + part) ? slide.headline : null;
    const title = (headline ?? slide.title) + part;
    if (holds(title)) sheet.addText(title, { placeholder: "title" });
    else say(sheet, title, { x: LEFT, y: 0.42, w: 10.9, h: 0.6 }, { fontFace: SERIF, fontSize: sizeFor([title], 10.9, 0.6, 27, 0), bold: true, color: main, valign: "middle" });
    const under = [headline ? slide.title : null, slide.subtitle, headline ? null : slide.headline].filter(Boolean).join("  ·  ");
    if (under) say(sheet, under, { x: LEFT, y: 1.06, w: 10.9, h: 0.32 }, { fontSize: 14, color: PALETTE.muted, valign: "middle" });
    return sheet;
  };

  // Tables: hairlines only, large letters when there is room, never cut badly. -------------------------
  const widthsOf = (table: Table, width: number) => {
    const share = table.widths.reduce((sum, value) => sum + value, 0);
    return table.widths.map((value) => (value / share) * width);
  };
  const smaller = (table: Table, index: number, size: number) => (table.small?.includes(index) ? size - 1 : size);
  const heads = (table: Table, width: number, size: number) => (Math.max(...table.head.map((text, index) => wrapped(text, widthsOf(table, width)[index] - 0.22, size - 1, true).lines)) * size * 1.2) / 72 + 0.13;
  const rowHeight = (table: Table, row: TableRow, widths: number[], size: number) => (Math.max(...row.cells.map((cell, index) => wrapped(cell, widths[index] - 0.22, smaller(table, index, size), Boolean(row.style)).lines)) * size * 1.2) / 72 + 0.12;
  const layTable = (table: Table, width: number, space: number): { size: number; pages: TableRow[][] } => {
    const widths = widthsOf(table, width);
    const cut = (size: number, room: number) => pageRows(table.rows, (row) => rowHeight(table, row, widths, size), room - heads(table, width, size));
    const breaks = (size: number) => table.rows.some((row) => row.cells.some((cell, index) => wrapped(cell, widths[index] - 0.22, smaller(table, index, size), Boolean(row.style)).broken)) || table.head.some((text, index) => wrapped(text, widths[index] - 0.22, size - 1, true).broken);
    const whole = [14, 13, 12, 11, 10].filter((size, index, all) => !breaks(size) || index === all.length - 1);
    for (const size of whole) {
      if (size < 11 && size !== whole[0]) break;
      const pages = cut(size, space);
      if (pages.length === 1) return { size, pages };
    }
    // Several slides. Best cut after a total: money in on one slide, money out on the next.
    const groups: TableRow[][] = [[]];
    table.rows.forEach((row, index) => {
      groups[groups.length - 1].push(row);
      if (row.style === "total" && index < table.rows.length - 1 && !table.rows[index + 1].style) groups.push([]);
    });
    if (groups.length > 1) {
      const deep = (rows: TableRow[], size: number) => rows.reduce((sum, row) => sum + rowHeight(table, row, widths, size), heads(table, width, size));
      const size = whole.find((value) => groups.every((rows) => deep(rows, value) <= space));
      if (size) return { size, pages: groups };
    }
    // Otherwise about as many rows on each, in the largest letters that need no more slides.
    const least = cut(Math.min(12, whole[0]), space).length;
    const size = whole.find((value) => cut(value, space).length <= least) ?? Math.min(12, whole[0]);
    let pages = cut(size, space);
    for (let room = space - 0.15; room > 1.5; room -= 0.15) {
      const tighter = cut(size, room);
      if (tighter.length > pages.length) break;
      pages = tighter;
    }
    return { size, pages };
  };
  const addTable = (sheet: Sheet, table: Table, rows: TableRow[], size: number, area: Box) => {
    const none = { type: "none" as const };
    const line = (color: string, pt: number) => ({ type: "solid" as const, color, pt });
    const edge: [number, number, number, number] = [0.05, 0.1, 0.05, 0.1];
    sheet.addTable(
      [
        table.head.map((text, index) => ({ text, options: { bold: true, color: main, align: table.align[index], valign: "bottom" as const, fontSize: size - 1, margin: edge, border: [none, none, line(main, 1.25), none] as [PptxGenJS.BorderProps, PptxGenJS.BorderProps, PptxGenJS.BorderProps, PptxGenJS.BorderProps] } })),
        ...rows.map((row): PptxGenJS.TableRow => {
          const band = row.style === "total" ? PALETTE.band : row.style === "result" ? main : null;
          return row.cells.map((text, index) => {
            const late = row.style === "late" && index === 0;
            const color = row.style === "result" ? "FFFFFF" : row.red?.includes(index) || late ? PALETTE.out : PALETTE.ink;
            return { text, options: { align: table.align[index], bold: Boolean(band) || late, color, fontSize: smaller(table, index, size), margin: edge, border: [none, none, line(PALETTE.line, 0.5), none] as [PptxGenJS.BorderProps, PptxGenJS.BorderProps, PptxGenJS.BorderProps, PptxGenJS.BorderProps], ...(band ? { fill: { color: band } } : {}) } };
          });
        }),
      ],
      { x: area.x, y: area.y, w: area.w, colW: widthsOf(table, area.w), fontFace: FONT, fontSize: size, color: PALETTE.ink, valign: "middle" },
    );
  };
  const tableHeight = (table: Table, rows: TableRow[], size: number, width: number) => heads(table, width, size) + rows.reduce((sum, row) => sum + rowHeight(table, row, widthsOf(table, width), size), 0);

  const draw = (sheet: Sheet, block: Block, area: Box) => {
    if (block.type === "kpis") {
      const share = block.items.reduce((sum, item) => sum + (item.hero ? 1.35 : 1), 0);
      const unit = (area.w - 0.25 * (block.items.length - 1)) / share;
      let x = area.x;
      for (const item of block.items) {
        const w = unit * (item.hero ? 1.35 : 1);
        tile(sheet, { x, y: area.y, w, h: area.h }, item.hero ? main : PALETTE.soft);
        const room = w - 0.5;
        const size = sizeFor([item.value], room * 0.93, 0.62, item.hero ? 34 : 26, 0);
        say(sheet, item.label, { x: x + 0.25, y: area.y + 0.18, w: room, h: 0.3 }, { fontSize: 14, color: item.hero ? pale : PALETTE.muted });
        say(sheet, item.value, { x: x + 0.25, y: area.y + 0.5, w: room, h: 0.62 }, { fontFace: SERIF, fontSize: size, bold: true, color: item.hero ? "FFFFFF" : toneColor(item.tone === "accent" ? "main" : item.tone, brand), valign: "middle" });
        say(sheet, item.note, { x: x + 0.25, y: area.y + 1.16, w: room, h: area.h - 1.26 }, { fontSize: 12, color: item.hero ? accent : PALETTE.muted });
        x += w + 0.25;
      }
    } else if (block.type === "bullets") {
      const size = sizeFor(block.lines, area.w * 0.95, area.h, 16, 11);
      say(sheet, block.lines.map((text, index) => ({ text, options: { breakLine: index < block.lines.length - 1 } })), area, { fontSize: size, paraSpaceAfter: 11 });
    } else if (block.type === "pairs") {
      const items = block.items.filter((item) => !item.card);
      const size = sizeFor(items.flatMap((item) => [item.label, item.value]), area.w * 0.95, area.h - 0.08 * items.length, 15, 4);
      say(
        sheet,
        items.flatMap(({ label, value, alert }, index) => [
          { text: label, options: { bold: true, fontSize: Math.max(10, size - 2), color: alert ? PALETTE.out : main, breakLine: true } },
          { text: value, options: { fontSize: size, breakLine: index < items.length - 1, paraSpaceAfter: 9, ...(alert ? { color: PALETTE.out } : {}) } },
        ]),
        area,
      );
    } else if (block.type === "text") {
      say(sheet, block.text, area, { fontSize: sizeFor([block.text], area.w, area.h, 14, 0), color: block.tone === "quiet" ? PALETTE.muted : block.tone === "alert" ? PALETTE.out : PALETTE.ink });
    } else if (block.type === "alert") {
      tile(sheet, area, PALETTE.alert);
      say(sheet, [{ text: block.title, options: { bold: true, color: PALETTE.out, breakLine: Boolean(block.text) } }, ...(block.text ? [{ text: block.text }] : [])], { x: area.x + 0.3, y: area.y, w: area.w - 0.6, h: area.h }, { fontSize: 15, valign: "middle" });
    } else if (block.type === "waterfall") {
      const steps = runSteps(fewSteps(block.steps, block.other));
      const low = Math.min(0, ...steps.flatMap((step) => [step.from, step.to]));
      const high = Math.max(1, ...steps.flatMap((step) => [step.from, step.to]));
      const names = 3.1;
      const values = 1.75;
      const room = area.w - names - values;
      const height = Math.min(0.46, area.h / steps.length);
      const at = (value: number) => area.x + names + ((value - low) / (high - low)) * room;
      steps.forEach((step, index) => {
        const y = area.y + index * height;
        const total = step.kind === "total";
        const color = total ? main : step.kind === "up" ? PALETTE.in : PALETTE.out;
        if (total) tile(sheet, { x: area.x - 0.1, y: y + 0.01, w: area.w + 0.2, h: height - 0.02 }, PALETTE.band);
        // The thin line carries the running balance down to the next bar.
        if (index < steps.length - 1) sheet.addShape("line", { x: at(step.to), y: y + height * 0.82, w: 0, h: height * 0.36, line: { color: "9AA7B8", width: 0.75 } });
        box(sheet, { x: at(Math.min(step.from, step.to)), y: y + height * 0.18, w: Math.max(0.03, at(Math.max(step.from, step.to)) - at(Math.min(step.from, step.to))), h: height * 0.64 }, color);
        say(sheet, step.label, { x: area.x, y, w: names - 0.15, h: height }, { fontSize: 13, bold: total, valign: "middle", ...(total ? { color: main } : {}) });
        say(sheet, total ? money(step.value) : `${step.value >= 0 ? "+" : "−"}${money(Math.abs(step.value))}`, { x: area.x + area.w - values, y, w: values, h: height }, { fontSize: 13, bold: true, color, align: "right", valign: "middle" });
      });
    } else if (block.type === "timeline") {
      const names = 3.3;
      const dates = 1.95;
      const room = area.w - names - dates;
      const head = 0.34;
      const foot = 0.5;
      const height = Math.min(0.42, (area.h - head - foot) / block.rows.length);
      const deep = height * block.rows.length;
      block.months.forEach((month, index) => {
        const x = area.x + names + (index * room) / 12;
        if (index % 2 === 0) box(sheet, { x, y: area.y + head, w: room / 12, h: deep }, PALETTE.soft);
        say(sheet, month, { x, y: area.y, w: room / 12, h: head }, { fontSize: 12, color: PALETTE.muted, align: "center", valign: "middle" });
      });
      block.rows.forEach((row, index) => {
        const y = area.y + head + index * height;
        const size = Math.min(14, height * 36);
        say(sheet, row.label, { x: area.x, y, w: names - 0.15, h: height }, { fontSize: widthOf(row.label, size, true) > names - 0.2 ? size * ((names - 0.2) / widthOf(row.label, size, true)) : size, bold: true, valign: "middle" });
        sheet.addShape("roundRect", { x: area.x + names + (row.left / 100) * room, y: y + height * 0.22, w: Math.max(0.12, (row.width / 100) * room), h: height * 0.56, rectRadius: 0.05, fill: { color: hex(row.color) }, line: { color: hex(row.color), width: 0 } });
        say(sheet, row.note, { x: area.x + area.w - dates, y, w: dates, h: height }, { fontSize: 12, color: PALETTE.muted, align: "right", valign: "middle" });
      });
      let x = area.x;
      const letters = Math.min(12, (12 * (area.w - 0.45 * block.key.length)) / block.key.reduce((sum, item) => sum + widthOf(item.label, 12) * 1.06, 0.01));
      for (const item of block.key) {
        const w = widthOf(item.label, letters) * 1.06 + 0.45;
        sheet.addShape("ellipse", { x, y: area.y + area.h - 0.2, w: 0.14, h: 0.14, fill: { color: hex(item.color) }, line: { color: hex(item.color), width: 0 } });
        say(sheet, item.label, { x: x + 0.21, y: area.y + area.h - 0.27, w: w - 0.2, h: 0.28 }, { fontSize: letters, color: PALETTE.muted, valign: "middle" });
        x += w;
      }
    } else if (block.type === "bars") {
      if (block.labels.length === 0) return;
      const several = block.series.length > 1;
      // Amounts at the end of the bars, or a scale beside them: never both.
      const written = Boolean(block.horizontal && !block.stacked);
      sheet.addChart(deck.ChartType.bar, block.series.map((series) => ({ name: series.name, labels: block.labels, values: series.values.map((value) => Math.round(value)) })), {
        ...area,
        barDir: block.horizontal ? "bar" : "col",
        barGrouping: block.stacked ? "stacked" : "clustered",
        barGapWidthPct: block.horizontal ? 45 : 55,
        chartColors: block.series.map((series) => toneColor(series.tone, brand)),
        showLegend: several,
        legendPos: "t",
        legendFontSize: 12,
        legendFontFace: FONT,
        legendColor: PALETTE.ink,
        catAxisLabelFontSize: 12,
        catAxisLabelFontFace: FONT,
        catAxisLabelColor: PALETTE.ink,
        catAxisLineShow: false,
        catGridLine: { style: "none" },
        valAxisHidden: written,
        valAxisLabelFontSize: 11,
        valAxisLabelFontFace: FONT,
        valAxisLabelColor: PALETTE.muted,
        valAxisLabelFormatCode: NUMBER,
        valAxisLineShow: false,
        valGridLine: written ? { style: "none" } : { color: "E3E8EF", size: 0.75 },
        showValue: written,
        ...(written ? { dataLabelPosition: "outEnd" as const, dataLabelFormatCode: `${NUMBER};-${NUMBER};` } : {}),
        dataLabelFontSize: several ? 10 : 12,
        dataLabelFontFace: FONT,
        dataLabelColor: PALETTE.ink,
        ...(block.horizontal ? ({ catAxisOrientation: "maxMin" } as object) : {}),
      });
    }
  };

  if (report.cover) {
    const sheet = deck.addSlide();
    sheet.background = { color: main };
    const room = brand.photo ? 6.7 : 11.7;
    if (brand.photo) sheet.addImage({ data: brand.photo, x: W - 5.3, y: 0, w: 5.31, h: H, altText: report.church });
    if (brand.logo) sheet.addImage({ data: brand.logo, x: 0.8, y: 0.75, w: 1, h: 1, rounding: true, altText: report.church });
    say(sheet, report.church, { x: brand.logo ? 2.05 : 0.8, y: 0.75, w: 5, h: 1 }, { fontSize: 18, color: "FFFFFF", valign: "middle" });
    say(sheet, report.title, { x: 0.8, y: 2.15, w: room, h: 1.55 }, { fontFace: SERIF, fontSize: sizeFor([report.title], room * 0.92, 1.5, 50, 0), bold: true, color: "FFFFFF", valign: "bottom" });
    say(sheet, report.subtitle, { x: 0.8, y: 3.85, w: room, h: 0.75 }, { fontSize: sizeFor([report.subtitle], room, 0.45, 22, 0), color: accent });
    if (report.facts) {
      const w = room / report.facts.length;
      report.facts.forEach((fact, index) => {
        say(sheet, fact.value, { x: 0.8 + index * w, y: 4.8, w: w - 0.15, h: 0.45 }, { fontFace: SERIF, fontSize: 18, bold: true, color: "FFFFFF", valign: "middle" });
        say(sheet, fact.label, { x: 0.8 + index * w, y: 5.25, w: w - 0.15, h: 0.5 }, { fontSize: 12, color: pale });
      });
    }
    say(sheet, report.lines.map((text, index) => ({ text, options: { breakLine: index < report.lines.length - 1 } })), { x: 0.8, y: 5.9, w: room, h: 0.95 }, { fontSize: 13, color: pale, valign: "bottom", paraSpaceAfter: 3 });
  }

  for (const slide of report.slides.filter((row) => !row.pdfOnly)) {
    const only = slide.rows.length === 1 && slide.rows[0].parts.length === 1 && !slide.card ? slide.rows[0].parts[0] : null;
    if (only?.type === "table") {
      const { size, pages } = layTable(only, WIDTH, BOTTOM - TOP);
      pages.forEach((rows, index) => addTable(open(slide, pages.length > 1 ? ` (${index + 1}/${pages.length})` : ""), only, rows, size, { x: LEFT, y: TOP, w: WIDTH, h: 0 }));
      continue;
    }
    const sheet = open(slide);
    let from = LEFT;
    if (slide.card) {
      const card = { x: LEFT, y: TOP, w: 3.5, h: BOTTOM - TOP };
      tile(sheet, card, main);
      say(sheet, slide.card.big, { x: card.x + 0.3, y: card.y + 0.25, w: card.w - 0.6, h: 0.75 }, { fontFace: SERIF, fontSize: sizeFor([slide.card.big], card.w - 0.75, 0.75, 40, 0), bold: true, color: "FFFFFF", valign: "middle" });
      say(sheet, slide.card.small, { x: card.x + 0.3, y: card.y + 1.02, w: card.w - 0.6, h: 0.35 }, { fontSize: 16, color: accent, valign: "middle" });
      sheet.addShape("ellipse", { x: card.x + 0.3, y: card.y + 1.63, w: 0.16, h: 0.16, fill: { color: hex(slide.card.color) }, line: { color: "FFFFFF", width: 0.75 } });
      say(sheet, slide.card.category, { x: card.x + 0.55, y: card.y + 1.5, w: card.w - 0.8, h: 0.42 }, { fontSize: 14, color: "FFFFFF", valign: "middle" });
      const facts = slide.rows.flatMap((row) => row.parts).flatMap((part) => (part.type === "pairs" ? part.items.filter((item) => item.card) : []));
      if (facts.length > 0) {
        const size = sizeFor(facts.flatMap((item) => [item.label, item.value]), card.w - 0.7, 2.8 - 0.08 * facts.length, 15, 4);
        say(sheet, facts.flatMap((item, index) => [{ text: item.label, options: { fontSize: Math.max(10, size - 3), color: pale, breakLine: true } }, { text: item.value, options: { fontSize: size, color: "FFFFFF", breakLine: index < facts.length - 1, paraSpaceAfter: 8 } }]), { x: card.x + 0.3, y: card.y + 2.1, w: card.w - 0.6, h: 2.85 });
      }
      from = card.x + card.w + GAP;
    }
    const wide = W - LEFT - from;
    const fixed = slide.rows.reduce((sum, row) => sum + (row.height ?? 0), 0);
    const free = slide.rows.filter((row) => row.height === undefined).length;
    const rest = (BOTTOM - TOP - fixed - 0.3 * (slide.rows.length - 1)) / Math.max(1, free);
    const spill: { part: Extract<Part, { type: "table" }>; rows: TableRow[] }[] = [];
    let y = TOP;
    for (const row of slide.rows) {
      const height = row.height ?? rest;
      const share = row.parts.reduce((sum, part) => sum + (part.width ?? 1), 0);
      const room = wide - GAP * (row.parts.length - 1);
      let x = from;
      for (const part of row.parts) {
        const w = ((part.width ?? 1) / share) * room;
        const head = part.heading ? 0.45 : 0;
        if (part.heading) say(sheet, part.heading, { x, y, w, h: 0.36 }, { fontSize: 16, bold: true, color: main, valign: "middle" });
        const area = { x, y: y + head, w, h: height - head };
        if (part.type === "table") {
          const { size, pages } = layTable(part, w, area.h - (part.note ? 0.45 : 0));
          const [first, ...others] = pages;
          addTable(sheet, part, first, size, area);
          if (part.note) say(sheet, part.note, { x, y: area.y + tableHeight(part, first, size, w) + 0.15, w, h: 0.5 }, { fontSize: 12, color: PALETTE.muted });
          if (others.length > 0) spill.push({ part, rows: others.flat() });
        } else draw(sheet, part, area);
        x += w + GAP;
      }
      y += height + 0.3;
    }
    // What did not fit beside the rest goes on, on slides of its own.
    for (const { part, rows } of spill) {
      const { size, pages } = layTable({ ...part, rows }, WIDTH, BOTTOM - TOP);
      for (const more of pages) addTable(open({ title: `${slide.title} · ${part.heading ?? "…"}`, rows: [] }), part, more, size, { x: LEFT, y: TOP, w: WIDTH, h: 0 });
    }
  }
  // Written without compression by the library: packed again, about ten times lighter to send.
  const packed = await JSZip.loadAsync((await deck.write({ outputType: "nodebuffer" })) as Uint8Array);
  // Empty folders are not part of the format, and some services refuse them.
  for (const name of Object.keys(packed.files)) if (packed.files[name].dir) delete packed.files[name];
  return new Uint8Array(await packed.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }));
}
