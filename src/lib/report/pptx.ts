import "server-only";
import JSZip from "jszip";
import PptxGenJS from "pptxgenjs";
import { gradients } from "./gradients";
import { fewSteps, hex, pageRows, PALETTE, runSteps, sizeFor, widthOf, wrapped, type Block, type Brand, type Part, type Report, type Slide, type TableRow } from "./model";

const W = 13.333;
const H = 7.5;
const LEFT = 0.6;
const WIDTH = W - 2 * LEFT;
const TOP = 1.7;
const BOTTOM = 6.8;
const GAP = 0.45;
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
  deck.theme = { headFontFace: FONT, bodyFontFace: FONT };
  const main = hex(brand.main);
  const look = brand.gradient ?? { from: brand.main, to: "#3F6FB3", deep: brand.main, accent: brand.accent };
  // The library knows plain colours only: a marked colour stands for each gradient, and is replaced in the finished file.
  const shade = gradients();
  const lead = shade.add([[0, look.from], [100, look.to]], 45);
  const night = shade.add([[0, look.deep], [55, look.from], [100, look.to]], 60);
  const money1 = shade.add([[0, "#3F6FB3"], [100, brand.main]], 90);
  const money2 = shade.add([[0, look.from], [100, look.to]], 90);
  const across1 = shade.add([[0, brand.main], [100, "#3F6FB3"]], 0);
  const across2 = shade.add([[0, look.to], [100, look.from]], 0);
  const gold = shade.add([[0, look.accent], [100, "#D9922B"]], 0);
  const paper = shade.add([[0, "#FFFFFF"], [100, "#EFF1F8"]], 90);
  const fade = shade.add([[0, "#FFFFFF", 100], [38, "#FFFFFF", 94], [62, "#FFFFFF", 45], [100, "#FFFFFF", 0]], 0);
  const mist = shade.add([[0, "#FFFFFF", 0], [100, "#FFFFFF", 88]], 90);
  const glow = shade.add([[0, look.from, 42], [100, look.to, 3]], 90);
  /** Slices of a ring: the app's crimson and violet first, then the church's navy and gold. */
  const slices = [[look.from, "#E4576F"], [look.to, "#A35BC4"], [brand.main, "#3F6FB3"], [look.accent, "#E09A2E"], ["#E88A9A", "#F2B1BC"], ["#A98BD0", "#C9B5E4"], ["#7F9CC4", "#A9BEDC"], ["#B5BDCA", "#CFD5DF"]].map(([one, two]) => ({ fill: shade.add([[0, one], [100, two]], 45), plain: hex(one) }));
  /** On the gradient cards. */
  const pale = "F6E3EC";
  const soft = () => ({ type: "outer" as const, color: "5B6B86", opacity: 0.16, blur: 14, offset: 4, angle: 90 });

  const box = (sheet: Sheet, area: Box, color: string) => sheet.addShape("rect", { ...area, fill: { color } });
  const tile = (sheet: Sheet, area: Box, color: string) => sheet.addShape("roundRect", { ...area, rectRadius: 0.12, fill: { color } });
  const card = (sheet: Sheet, area: Box) => sheet.addShape("roundRect", { ...area, rectRadius: 0.12, fill: { color: "FFFFFF" }, shadow: soft() });
  const say = (sheet: Sheet, text: string | PptxGenJS.TextProps[], area: Box, options: PptxGenJS.TextPropsOptions = {}) =>
    sheet.addText(text as string, { ...area, isTextBox: true, fontFace: FONT, fontSize: 14, color: PALETTE.ink, valign: "top", margin: 0, ...options });

  // Logo, foot and page number belong to the model of the slides: stored once, and changed in one place.
  deck.defineSlideMaster({
    title: "PAGE",
    background: { color: "FFFFFF" },
    slideNumber: { x: W - LEFT - 0.6, y: 7.02, w: 0.6, h: 0.25, fontFace: FONT, fontSize: 10, color: PALETTE.muted, align: "right" },
    objects: [
      { rect: { x: 0, y: 0, w: W, h: H, fill: { color: paper } } },
      { rect: { x: LEFT, y: 0.47, w: 0.1, h: 0.5, fill: { color: money2 } } },
      { placeholder: { options: { name: "title", type: "title", x: LEFT + 0.3, y: 0.42, w: 10.6, h: 0.6, fontSize: 28, bold: true, color: main, align: "left", valign: "middle", margin: 0 }, text: "" } },
      { text: { text: report.footer, options: { x: LEFT, y: 7.02, w: 10, h: 0.25, fontFace: FONT, fontSize: 10, color: PALETTE.muted, margin: 0 } } },
      ...(brand.logo ? [{ image: { data: brand.logo, x: W - LEFT - 0.72, y: 0.4, w: 0.72, h: 0.72, rounding: true } }] : []),
    ],
  });
  const open = (slide: Slide, part = "") => {
    const sheet = deck.addSlide({ masterName: "PAGE" });
    if (slide.picture && brand.photo) {
      sheet.addImage({ data: brand.photo, x: 0, y: 0, w: W, h: H, altText: report.church });
      box(sheet, { x: 0, y: 0, w: W, h: H }, fade);
      box(sheet, { x: 0, y: H - 4.6, w: W, h: 4.6 }, mist);
    }
    const holds = (text: string) => widthOf(text, 28, true) <= 10.5;
    const headline = slide.headline && holds(slide.headline + part) ? slide.headline : null;
    const title = (headline ?? slide.title) + part;
    if (holds(title)) sheet.addText(title, { placeholder: "title" });
    else say(sheet, title, { x: LEFT + 0.3, y: 0.42, w: 10.6, h: 0.6 }, { fontSize: sizeFor([title], 10.6, 0.6, 28, 0), bold: true, color: main, valign: "middle" });
    const under = [headline ? slide.title : null, slide.subtitle, headline ? null : slide.headline].filter(Boolean).join("  ·  ");
    if (under) say(sheet, under, { x: LEFT + 0.3, y: 1.04, w: 10.6, h: 0.32 }, { fontSize: 14, color: PALETTE.muted, valign: "middle" });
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
          const band = row.style === "total" ? "E6EAF3" : row.style === "result" ? main : null;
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
        if (item.hero) sheet.addShape("roundRect", { x, y: area.y, w, h: area.h, rectRadius: 0.12, fill: { color: night }, shadow: soft() });
        else card(sheet, { x, y: area.y, w, h: area.h });
        const room = w - 0.5;
        const size = sizeFor([item.value], room * 0.95, 0.6, item.hero ? 34 : 26, 0);
        const mark = item.icon ? 0.55 : 0;
        if (item.icon) {
          sheet.addShape("ellipse", { x: x + 0.25, y: area.y + 0.18, w: 0.42, h: 0.42, fill: { color: item.hero ? "FFFFFF" : item.tone === "in" ? money1 : item.tone === "out" ? money2 : gold } });
          const inside = item.hero ? look.from.replace("#", "") : "FFFFFF";
          const shape = item.icon === "in" ? "downArrow" : item.icon === "out" ? "upArrow" : item.icon === "cash" ? "can" : "mathEqual";
          sheet.addShape(shape, { x: x + 0.36, y: area.y + 0.29, w: 0.2, h: 0.2, fill: { color: inside } });
        }
        say(sheet, item.label, { x: x + 0.25 + mark, y: area.y + 0.18, w: room - mark, h: 0.42 }, { fontSize: 14, color: item.hero ? "FFFFFF" : PALETTE.muted, valign: "middle" });
        say(sheet, item.value, { x: x + 0.25, y: area.y + 0.68, w: room, h: 0.6 }, { fontSize: size, bold: true, color: item.hero ? "FFFFFF" : main, valign: "middle" });
        say(sheet, item.note, { x: x + 0.25, y: area.y + 1.28, w: room, h: area.h - 1.34 }, { fontSize: 12, color: item.hero ? pale : PALETTE.muted });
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
        const color = total ? main : step.kind === "up" ? "2F5E9E" : hex(look.from);
        const fill = total ? main : step.kind === "up" ? across1 : across2;
        if (total) tile(sheet, { x: area.x - 0.1, y: y + 0.01, w: area.w + 0.2, h: height - 0.02 }, "E6EAF3");
        // The thin line carries the running balance down to the next bar.
        if (index < steps.length - 1) sheet.addShape("line", { x: at(step.to), y: y + height * 0.82, w: 0, h: height * 0.36, line: { color: "9AA7B8", width: 0.75 } });
        box(sheet, { x: at(Math.min(step.from, step.to)), y: y + height * 0.18, w: Math.max(0.03, at(Math.max(step.from, step.to)) - at(Math.min(step.from, step.to))), h: height * 0.64 }, fill);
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
        if (index % 2 === 0) box(sheet, { x, y: area.y + head, w: room / 12, h: deep }, "E6EAF3");
        say(sheet, month, { x, y: area.y, w: room / 12, h: head }, { fontSize: 12, color: PALETTE.muted, align: "center", valign: "middle" });
      });
      block.rows.forEach((row, index) => {
        const y = area.y + head + index * height;
        const size = Math.min(14, height * 36);
        say(sheet, row.label, { x: area.x, y, w: names - 0.15, h: height }, { fontSize: widthOf(row.label, size, true) > names - 0.2 ? size * ((names - 0.2) / widthOf(row.label, size, true)) : size, bold: true, valign: "middle" });
        sheet.addShape("roundRect", { x: area.x + names + (row.left / 100) * room, y: y + height * 0.22, w: Math.max(0.12, (row.width / 100) * room), h: height * 0.56, rectRadius: 0.05, fill: { color: hex(row.color) } });
        say(sheet, row.note, { x: area.x + area.w - dates, y, w: dates, h: height }, { fontSize: 12, color: PALETTE.muted, align: "right", valign: "middle" });
      });
      let x = area.x;
      const letters = Math.min(12, (12 * (area.w - 0.45 * block.key.length)) / block.key.reduce((sum, item) => sum + widthOf(item.label, 12) * 1.06, 0.01));
      for (const item of block.key) {
        const w = widthOf(item.label, letters) * 1.06 + 0.45;
        sheet.addShape("ellipse", { x, y: area.y + area.h - 0.2, w: 0.14, h: 0.14, fill: { color: hex(item.color) } });
        say(sheet, item.label, { x: x + 0.21, y: area.y + area.h - 0.27, w: w - 0.2, h: 0.28 }, { fontSize: letters, color: PALETTE.muted, valign: "middle" });
        x += w;
      }
    } else if (block.type === "contents") {
      const w = (area.w - 0.35 * (block.items.length - 1)) / block.items.length;
      block.items.forEach((item, index) => {
        const x = area.x + index * (w + 0.35);
        const dark = index % 2 === 0;
        sheet.addShape("roundRect", { x, y: area.y, w, h: area.h, rectRadius: 0.14, fill: { color: dark ? night : "FFFFFF" }, shadow: soft() });
        say(sheet, String(index + 1).padStart(2, "0"), { x: x + 0.3, y: area.y + 0.2, w: w - 0.6, h: 0.85 }, { fontSize: 48, bold: true, color: dark ? "FFFFFF" : lead, valign: "middle" });
        say(sheet, item.title, { x: x + 0.3, y: area.y + 1.12, w: w - 0.6, h: 0.62 }, { fontSize: sizeFor([item.title], w - 0.65, 0.6, 18, 0), bold: true, color: dark ? "FFFFFF" : main });
        say(sheet, item.text, { x: x + 0.3, y: area.y + 1.78, w: w - 0.6, h: area.h - 1.95 }, { fontSize: 13, color: dark ? pale : PALETTE.muted });
      });
    } else if (block.type === "ring") {
      const side = Math.min(area.h - 1.1, area.w - 0.2, 3.1);
      const x = area.x + (area.w - side) / 2;
      const part = Math.max(0, Math.min(100, block.percent));
      sheet.addChart(deck.ChartType.doughnut, [{ name: block.label, labels: [block.label, "—"], values: [part, 100 - part] }], { x, y: area.y, w: side, h: side, holeSize: 76, chartColors: [block.good ? money1 : money2, "DDE2EC"], showLegend: false, showPercent: false, showValue: false, showLabel: false, showTitle: false, dataBorder: { pt: 0, color: "FFFFFF" }, layout: { x: 0.03, y: 0.03, w: 0.94, h: 0.94 } });
      say(sheet, `${Math.round(part)}\u00a0%`, { x, y: area.y, w: side, h: side }, { fontSize: 34, bold: true, color: main, align: "center", valign: "middle" });
      say(sheet, [{ text: block.label, options: { bold: true, fontSize: 15, color: main, breakLine: true } }, { text: block.note, options: { fontSize: 12, color: PALETTE.muted } }], { x: area.x, y: area.y + side + 0.12, w: area.w, h: area.h - side - 0.12 }, { align: "center" });
    } else if (block.type === "donut") {
      const sorted = block.items.filter((item) => item.value > 0).sort((a, b) => b.value - a.value);
      const items = sorted.length > slices.length ? [...sorted.slice(0, slices.length - 1), { label: block.other, value: sorted.slice(slices.length - 1).reduce((sum, item) => sum + item.value, 0) }] : sorted;
      const whole = items.reduce((sum, item) => sum + item.value, 0);
      if (whole <= 0) return;
      const side = Math.min(area.h, area.w * 0.46);
      const y = area.y + (area.h - side) / 2;
      sheet.addChart(deck.ChartType.doughnut, [{ name: block.centre.label, labels: items.map((item) => item.label), values: items.map((item) => Math.round(item.value * 100) / 100) }], { x: area.x, y, w: side, h: side, holeSize: 62, chartColors: items.map((_, index) => slices[index].fill), showLegend: false, showPercent: false, showValue: false, showLabel: false, showTitle: false, dataBorder: { pt: 2, color: "FFFFFF" }, layout: { x: 0.02, y: 0.02, w: 0.96, h: 0.96 } });
      const inner = side * 0.54;
      say(sheet, [{ text: block.centre.value, options: { bold: true, fontSize: sizeFor([block.centre.value], inner * 0.92, 0.5, 26, 0), color: main, breakLine: true } }, { text: block.centre.label, options: { fontSize: 13, color: PALETTE.muted } }], { x: area.x + (side - inner) / 2, y, w: inner, h: side }, { align: "center", valign: "middle" });
      const from = area.x + side + 0.45;
      const room = area.x + area.w - from;
      // Too narrow for a name and its amount on one line: the amount goes under the name.
      const narrow = room < 4.2 && area.h / items.length > 0.75;
      const height = Math.min(narrow ? 0.95 : 0.62, area.h / items.length);
      const top = area.y + (area.h - height * items.length) / 2;
      const size = height < 0.42 ? 12 : 14;
      const most = Math.max(...items.map((item) => widthOf(money(item.value), size, true))) + 0.1;
      items.forEach((item, index) => {
        const line = top + index * height;
        if (narrow) {
          sheet.addShape("ellipse", { x: from, y: line + 0.12, w: 0.17, h: 0.17, fill: { color: slices[index].fill } });
          const fit = widthOf(item.label, 14) > room - 0.3 ? Math.max(10, (14 * (room - 0.3)) / widthOf(item.label, 14)) : 14;
          say(sheet, item.label, { x: from + 0.3, y: line + 0.05, w: room - 0.3, h: 0.3 }, { fontSize: fit, valign: "middle" });
          say(sheet, money(item.value), { x: from + 0.3, y: line + 0.36, w: room - 1, h: 0.32 }, { fontSize: 16, bold: true, color: main, valign: "middle" });
          say(sheet, `${Math.round((item.value * 100) / whole)}\u00a0%`, { x: from + room - 0.7, y: line + 0.36, w: 0.7, h: 0.32 }, { fontSize: 14, color: PALETTE.muted, align: "right", valign: "middle" });
          box(sheet, { x: from + 0.3, y: line + 0.74, w: room - 0.3, h: 0.04 }, "E1E6EF");
          box(sheet, { x: from + 0.3, y: line + 0.74, w: Math.max(0.03, ((room - 0.3) * item.value) / items[0].value), h: 0.04 }, slices[index].fill);
          return;
        }
        sheet.addShape("ellipse", { x: from, y: line + height * 0.32, w: 0.17, h: 0.17, fill: { color: slices[index].fill } });
        const width = room - 0.3 - most - 0.75;
        const own = widthOf(item.label, size) > width ? Math.max(10, size * (width / widthOf(item.label, size))) : size;
        say(sheet, item.label, { x: from + 0.3, y: line, w: width, h: height * 0.78 }, { fontSize: own, valign: "middle" });
        say(sheet, money(item.value), { x: from + room - most - 0.65, y: line, w: most, h: height * 0.78 }, { fontSize: size, bold: true, align: "right", valign: "middle" });
        say(sheet, `${Math.round((item.value * 100) / whole)}\u00a0%`, { x: from + room - 0.6, y: line, w: 0.6, h: height * 0.78 }, { fontSize: size, color: PALETTE.muted, align: "right", valign: "middle" });
        // The share again as a thin line under each name.
        if (height >= 0.42) {
          box(sheet, { x: from + 0.3, y: line + height * 0.84, w: room - 0.3, h: 0.035 }, "E1E6EF");
          box(sheet, { x: from + 0.3, y: line + height * 0.84, w: Math.max(0.03, ((room - 0.3) * item.value) / items[0].value), h: 0.035 }, slices[index].fill);
        }
      });
    } else if (block.type === "area" || block.type === "bars") {
      if (block.labels.length === 0) return;
      const axes: PptxGenJS.IChartOpts = {
        catAxisLabelFontSize: 12,
        catAxisLabelFontFace: FONT,
        catAxisLabelColor: PALETTE.ink,
        catAxisLineShow: false,
        catGridLine: { style: "none" },
        valAxisLabelFontSize: 11,
        valAxisLabelFontFace: FONT,
        valAxisLabelColor: PALETTE.muted,
        valAxisLabelFormatCode: NUMBER,
        valAxisLineShow: false,
        valGridLine: { color: "DDE3EC", size: 0.75, style: "dash" },
        legendPos: "t",
        legendFontSize: 12,
        legendFontFace: FONT,
        legendColor: PALETTE.ink,
      };
      const whole = (values: number[]) => values.map((value) => Math.round(value));
      if (block.type === "area") {
        const data = [{ name: block.name, labels: block.labels, values: whole(block.values) }];
        // The same figures twice: the colour that fades, and the line on top.
        sheet.addChart([{ type: deck.ChartType.area, data, options: { chartColors: [glow] } }, { type: deck.ChartType.line, data: [{ ...data[0], values: [...data[0].values] }], options: { chartColors: [hex(look.from)], lineSize: 3, lineSmooth: false, lineDataSymbol: "circle", lineDataSymbolSize: 8 } }] as never, { ...area, ...axes, showLegend: false } as never);
        return;
      }
      const several = block.series.length + (block.line ? 1 : 0) > 1;
      // Amounts at the end of the bars, or a scale beside them: never both.
      const written = Boolean(block.horizontal && !block.stacked);
      const fills = { in: block.horizontal ? across1 : money1, out: block.horizontal ? across2 : money2, main, accent: gold, quiet: "C3CAD6" };
      const data = block.series.map((series) => ({ name: series.name, labels: block.labels, values: whole(series.values) }));
      const bars: PptxGenJS.IChartOpts = { barDir: block.horizontal ? "bar" : "col", barGrouping: block.stacked ? "stacked" : "clustered", barGapWidthPct: block.labels.length <= 3 ? 90 : block.horizontal ? 45 : 60, chartColors: block.series.map((series) => fills[series.tone]) };
      if (block.line) {
        sheet.addChart([{ type: deck.ChartType.bar, data, options: bars }, { type: deck.ChartType.line, data: [{ name: block.line.name, labels: block.labels, values: whole(block.line.values) }], options: { chartColors: [hex(look.accent)], lineSize: 3, lineDataSymbol: "circle", lineDataSymbolSize: 8 } }] as never, { ...area, ...axes, showLegend: true, catAxisLabelPos: "low" } as never);
        return;
      }
      sheet.addChart(deck.ChartType.bar, data, {
        ...area,
        ...axes,
        ...bars,
        showLegend: several,
        // Bars are compared by their length: they always start at zero.
        ...(data.every((series) => series.values.every((value) => value >= 0)) ? { valAxisMinVal: 0 } : {}),
        valAxisHidden: written,
        ...(written ? { valGridLine: { style: "none" as const } } : {}),
        showValue: written,
        ...(written ? { dataLabelPosition: "outEnd" as const, dataLabelFormatCode: `${NUMBER};-${NUMBER};` } : {}),
        dataLabelFontSize: several ? 10 : 12,
        dataLabelFontFace: FONT,
        dataLabelColor: PALETTE.ink,
        ...(block.horizontal ? ({ catAxisOrientation: "maxMin" } as object) : {}),
      });
    }
  };

  /** The picture, dissolved into the page on the left and at the foot. */
  const picture = (sheet: Sheet, from = 0) => {
    if (!brand.photo) return box(sheet, { x: 0, y: 0, w: W, h: H }, paper);
    sheet.addImage({ data: brand.photo, x: 0, y: 0, w: W, h: H, altText: report.church });
    box(sheet, { x: 0, y: 0, w: W * (from || 0.78), h: H }, fade);
    box(sheet, { x: 0, y: H - 1.8, w: W, h: 1.8 }, mist);
  };
  if (report.cover) {
    const sheet = deck.addSlide();
    sheet.background = { color: "FFFFFF" };
    const room = 6.4;
    picture(sheet);
    if (brand.logo) sheet.addImage({ data: brand.logo, x: 0.8, y: 0.6, w: 0.9, h: 0.9, rounding: true, altText: report.church });
    say(sheet, report.church, { x: brand.logo ? 1.9 : 0.8, y: 0.6, w: 5, h: 0.9 }, { fontSize: 18, bold: true, color: main, valign: "middle" });
    say(sheet, report.title, { x: 0.8, y: 1.95, w: room, h: 1.7 }, { fontSize: sizeFor([report.title], room * 0.92, 1.65, 54, 0), bold: true, color: lead, valign: "bottom" });
    const size = sizeFor([report.subtitle], room - 0.7, 0.36, 17, 0);
    const pill = Math.min(room, widthOf(report.subtitle, size, true) + 0.75);
    sheet.addShape("roundRect", { x: 0.8, y: 3.9, w: pill, h: 0.52, rectRadius: 0.26, fill: { color: lead } });
    say(sheet, report.subtitle, { x: 0.8, y: 3.9, w: pill, h: 0.52 }, { fontSize: size, bold: true, color: "FFFFFF", align: "center", valign: "middle" });
    if (report.facts) {
      const w = 5.5 / report.facts.length;
      report.facts.forEach((fact, index) => {
        say(sheet, fact.value, { x: 0.8 + index * w, y: 4.8, w: w - 0.1, h: 0.45 }, { fontSize: 18, bold: true, color: main, valign: "middle" });
        say(sheet, fact.label, { x: 0.8 + index * w, y: 5.25, w: w - 0.1, h: 0.5 }, { fontSize: 13, color: PALETTE.muted });
      });
    }
    say(sheet, report.lines.map((text, index) => ({ text, options: { breakLine: index < report.lines.length - 1 } })), { x: 0.8, y: 5.95, w: room, h: 0.95 }, { fontSize: 13, color: PALETTE.muted, valign: "bottom", paraSpaceAfter: 3 });
  }

  for (const { rows: every, ...rest } of report.slides.filter((row) => !row.pdfOnly)) {
    const slide: Slide = { ...rest, rows: every.filter((row) => row.only !== "pdf").map((row) => ({ ...row, parts: row.parts.filter((part) => !part.pdfOnly) })).filter((row) => row.parts.length > 0) };
    const only = slide.rows.length === 1 && slide.rows[0].parts.length === 1 && !slide.card ? slide.rows[0].parts[0] : null;
    if (only?.type === "table") {
      const { size, pages } = layTable(only, WIDTH, BOTTOM - TOP);
      pages.forEach((rows, index) => addTable(open(slide, pages.length > 1 ? ` (${index + 1}/${pages.length})` : ""), only, rows, size, { x: LEFT, y: TOP, w: WIDTH, h: 0 }));
      continue;
    }
    const sheet = open(slide);
    let from = LEFT;
    if (slide.card) {
      const panel = { x: LEFT, y: TOP, w: 3.5, h: BOTTOM - TOP };
      sheet.addShape("roundRect", { ...panel, rectRadius: 0.14, fill: { color: night }, shadow: soft() });
      say(sheet, slide.card.big, { x: panel.x + 0.3, y: panel.y + 0.25, w: panel.w - 0.6, h: 0.75 }, { fontSize: sizeFor([slide.card.big], panel.w - 0.75, 0.75, 40, 0), bold: true, color: "FFFFFF", valign: "middle" });
      say(sheet, slide.card.small, { x: panel.x + 0.3, y: panel.y + 1.02, w: panel.w - 0.6, h: 0.35 }, { fontSize: 16, color: pale, valign: "middle" });
      sheet.addShape("ellipse", { x: panel.x + 0.3, y: panel.y + 1.63, w: 0.16, h: 0.16, fill: { color: hex(slide.card.color) }, line: { color: "FFFFFF", width: 0.75 } });
      say(sheet, slide.card.category, { x: panel.x + 0.55, y: panel.y + 1.5, w: panel.w - 0.8, h: 0.42 }, { fontSize: 14, color: "FFFFFF", valign: "middle" });
      const facts = slide.rows.flatMap((row) => row.parts).flatMap((part) => (part.type === "pairs" ? part.items.filter((item) => item.card) : []));
      if (facts.length > 0) {
        const size = sizeFor(facts.flatMap((item) => [item.label, item.value]), panel.w - 0.7, 2.1 - 0.08 * facts.length, 15, 4);
        say(sheet, facts.flatMap((item, index) => [{ text: item.label, options: { fontSize: Math.max(10, size - 3), color: pale, breakLine: true } }, { text: item.value, options: { fontSize: size, color: "FFFFFF", breakLine: index < facts.length - 1, paraSpaceAfter: 8 } }]), { x: panel.x + 0.3, y: panel.y + 2.1, w: panel.w - 0.6, h: 2.15 });
      }
      if (slide.card.progress && slide.card.progress.total > 0) {
        const { done, total, label } = slide.card.progress;
        const foot = panel.y + panel.h - 0.75;
        say(sheet, label, { x: panel.x + 0.3, y: foot, w: panel.w - 0.6, h: 0.3 }, { fontSize: 13, bold: true, color: "FFFFFF", valign: "middle" });
        sheet.addShape("roundRect", { x: panel.x + 0.3, y: foot + 0.36, w: panel.w - 0.6, h: 0.13, rectRadius: 0.065, fill: { color: "FFFFFF", transparency: 70 } });
        if (done > 0) sheet.addShape("roundRect", { x: panel.x + 0.3, y: foot + 0.36, w: Math.max(0.13, ((panel.w - 0.6) * done) / total), h: 0.13, rectRadius: 0.065, fill: { color: gold } });
      }
      from = panel.x + panel.w + GAP;
    }
    const wide = W - LEFT - from;
    const fixed = slide.rows.reduce((sum, row) => sum + (row.height ?? 0), 0);
    const free = slide.rows.filter((row) => row.height === undefined).length;
    const left = (BOTTOM - TOP - fixed - 0.3 * (slide.rows.length - 1)) / Math.max(1, free);
    const spill: { part: Extract<Part, { type: "table" }>; rows: TableRow[] }[] = [];
    let y = TOP;
    for (const row of slide.rows) {
      const height = row.height ?? left;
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
  if (report.end) {
    const sheet = deck.addSlide();
    sheet.background = { color: "FFFFFF" };
    picture(sheet, 0.85);
    if (brand.logo) sheet.addImage({ data: brand.logo, x: 0.8, y: 1.55, w: 1.3, h: 1.3, rounding: true, altText: report.church });
    say(sheet, report.end, { x: 0.8, y: 3.05, w: 6, h: 1 }, { fontSize: 60, bold: true, color: lead, valign: "middle" });
    say(sheet, report.church, { x: 0.8, y: 4.15, w: 6, h: 0.45 }, { fontSize: 20, color: main, valign: "middle" });
  }

  // Written without compression by the library: packed again, about ten times lighter to send.
  const packed = await JSZip.loadAsync((await deck.write({ outputType: "nodebuffer" })) as Uint8Array);
  for (const name of Object.keys(packed.files)) if (/^ppt\/(slides|slideLayouts|slideMasters|charts)\/[^/]+\.xml$/.test(name)) packed.file(name, shade.fill(await packed.file(name)!.async("string")), { createFolders: false });
  // Empty folders are not part of the format, and some services refuse them.
  for (const name of Object.keys(packed.files)) if (packed.files[name].dir) delete packed.files[name];
  return new Uint8Array(await packed.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }));
}
