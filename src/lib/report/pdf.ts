import "server-only";
import { crc32, deflateSync } from "node:zlib";
import { GState, jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import QRCode from "qrcode";
import { MANROPE } from "./manrope";
import { fewSteps, hex, PALETTE, runSteps, type Block, type Brand, type Part, type Report, type Slide, type Tone } from "./model";

// A brochure on A4: a first page in the church's colours, contents with a picture, pages with a coloured
// column, running pages for the tables, and a last page with the church's address.
const W = 210;
const H = 297;
const M = 16;
const ROOM = W - 2 * M;
const TOP = 25;
const END = H - 22;
/** The coloured column of the summary. */
const STRIP = 72;

const rgb = (color: string): [number, number, number] => [0, 2, 4].map((at) => parseInt(color.slice(at, at + 2), 16)) as [number, number, number];
/** A colour between two others: 0 is the first, 1 the second. */
export function mix(from: string, to: string, part: number): string {
  const [a, b] = [rgb(from), rgb(to)];
  return a.map((value, at) => Math.round(value + (b[at] - value) * part).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** One colour going from one opacity to another, as a picture 256 points high (or wide). */
export function veilPicture(color: string, first: number, last: number, across = false): string {
  const line = (index: number) => Buffer.from([...rgb(color), Math.round(255 * (first + ((last - first) * index) / 255))]);
  const pixels = across ? Buffer.concat([Buffer.from([0]), ...Array.from({ length: 256 }, (_, index) => line(index))]) : Buffer.concat(Array.from({ length: 256 }, (_, index) => Buffer.concat([Buffer.from([0]), line(index)])));
  const chunk = (name: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(across ? 256 : 1, 0);
  head.writeUInt32BE(across ? 1 : 256, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return `data:image/png;base64,${Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(pixels)), chunk("IEND", Buffer.alloc(0))]).toString("base64")}`;
}

/** The page's own letters hold European text only: other signs get their nearest equivalent. */
export function plainSigns(text: string): string {
  return text
    .replace(/[\u202f\u2007\u2009]/g, "\u00a0")
    .replace(/\u2212/g, "–")
    .replace(/→/g, "-")
    .replace(/≈\s?/g, "~")
    .replace(/[▲▼●✓✗]\s?/g, "")
    .replace(/[ŠšŽžŸ]/g, (letter) => letter.normalize("NFD")[0])
    .replace(/[^\n\u0020-\u007e\u00a0-\u00ff\u0152\u0153\u2013\u2014\u2018-\u201e\u2022\u2026\u2039\u203a\u20ac\u2122]/g, "");
}

/** 1, 2, 2.5 or 5 times a power of ten: the marks of a scale people can read. */
export function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(rough, 1)));
  return ([1, 2, 2.5, 5].find((factor) => factor * power >= rough) ?? 10) * power;
}

type Weight = "normal" | "medium" | "bold";
/** Where a block is drawn, and on what: `dark` is the church's blue. */
interface Box { x: number; w: number; dark?: boolean }

/** The report as an A4 PDF: real text that can be searched and copied, page numbers at the foot. */
export function pdfFile(report: Report, brand: Brand, money: (value: number) => string): Uint8Array<ArrayBuffer> {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  for (const [weight, file] of Object.entries(MANROPE)) {
    doc.addFileToVFS(`manrope-${weight}.ttf`, file);
    doc.addFont(`manrope-${weight}.ttf`, "manrope", weight);
  }
  doc.setProperties({ title: plainSigns(report.title), author: plainSigns(report.church) });

  const main = hex(brand.main);
  const gold = hex(brand.accent);
  const deep = mix(main, "050B1C", 0.55);
  const royal = mix(main, "2A4FC4", 0.5);
  const from = hex(brand.gradient?.from ?? PALETTE.out);
  const to = hex(brand.gradient?.to ?? brand.main);
  const pale = mix("FFFFFF", royal, 0.06);
  const tint = mix("FFFFFF", royal, 0.12);
  const soft = mix("FFFFFF", main, 0.62);
  const onDark = mix("FFFFFF", main, 0.22);
  const tones: Record<Tone | "quiet", string> = { in: mix(royal, "3F6FE0", 0.45), out: from, main, accent: gold, quiet: mix("FFFFFF", main, 0.25) };
  const lights: Record<Tone | "quiet", string> = { in: "8FB0FF", out: mix(from, "FFFFFF", 0.42), main: "FFFFFF", accent: gold, quiet: mix(royal, "FFFFFF", 0.3) };
  const shares = {
    light: [from, to, tones.in, gold, main, mix(from, "FFFFFF", 0.45), mix(to, "FFFFFF", 0.45), mix(tones.in, "FFFFFF", 0.5), mix(gold, "FFFFFF", 0.45), mix(main, "FFFFFF", 0.5)],
    dark: ["FFFFFF", gold, "8FB0FF", mix(from, "FFFFFF", 0.35), mix(to, "FFFFFF", 0.5), "5B7FE8", mix(gold, "FFFFFF", 0.55), mix(from, "FFFFFF", 0.65), "C3D2FF", mix(royal, "FFFFFF", 0.4)],
  };
  let y = 0;
  /** A page drawn whole: nothing in it opens another. */
  let whole = false;
  const sections: { title: string; text?: string; page: number }[] = [];
  /** What stands behind the foot of each page. */
  const feet: ("none" | "plain" | "strip" | "split" | "photo")[] = ["plain"];

  const fill = (color: string) => doc.setFillColor(...rgb(color));
  const write = (text: string, x: number, at: number, size: number, options: { color?: string; weight?: Weight; align?: "left" | "right" | "center" } = {}) => {
    doc.setFont("manrope", options.weight ?? "normal");
    doc.setFontSize(size);
    doc.setTextColor(...rgb(options.color ?? PALETTE.ink));
    doc.text(plainSigns(text).replace(/\u00a0/g, " "), x, at, { align: options.align ?? "left" });
  };
  const wrap = (text: string, width: number, size: number, weight: Weight = "normal"): string[] => {
    doc.setFont("manrope", weight);
    doc.setFontSize(size);
    return doc.splitTextToSize(plainSigns(text), width) as string[];
  };
  const long = (text: string, size: number, weight: Weight = "normal") => {
    doc.setFont("manrope", weight);
    doc.setFontSize(size);
    return doc.getTextWidth(plainSigns(text).replace(/\u00a0/g, " "));
  };
  /** The longest beginning of a text that fits. */
  const cut = (text: string, width: number, size: number, weight: Weight = "normal") => {
    const [first, ...others] = wrap(text, width, size, weight);
    return others.length > 0 ? `${first.replace(/\s+$/, "").slice(0, -1).replace(/[\s,;:]+$/, "")}…` : (first ?? "");
  };
  /** The largest size at which a text stays on one line. */
  const fit = (text: string, width: number, size: number, least: number, weight: Weight) => {
    while (size > least && long(text, size, weight) > width) size -= 0.5;
    return size;
  };
  /** Paragraph written from a height; gives the height after it. */
  const paragraph = (text: string, x: number, at: number, width: number, size: number, options: { color?: string; weight?: Weight; lead?: number } = {}) => {
    const lead = options.lead ?? size * 0.5;
    for (const line of wrap(text, width, size, options.weight)) {
      write(line, x, at, size, options);
      at += lead;
    }
    return at;
  };
  const faint = (opacity: number, paint: () => void) => {
    doc.saveGraphicsState();
    doc.setGState(new GState({ opacity }));
    paint();
    doc.restoreGraphicsState();
  };
  /** A surface going from one colour to another. Each band covers the rest, so no thread shows between two. */
  const wash = (x: number, top: number, w: number, h: number, first: string, last: string, across = false) => {
    const steps = 72;
    for (let step = 0; step < steps; step += 1) {
      fill(mix(first, last, step / (steps - 1)));
      const gone = step / steps;
      if (across) doc.rect(x + w * gone, top, w * (1 - gone), h, "F");
      else doc.rect(x, top + h * gone, w, h * (1 - gone), "F");
    }
  };
  /** Draws inside a shape only. */
  const inside = (shape: () => void, paint: () => void) => {
    doc.saveGraphicsState();
    shape();
    doc.clip();
    doc.discardPath();
    paint();
    doc.restoreGraphicsState();
  };
  /** The church's blue, with large quiet circles. */
  const field = (x: number, top: number, w: number, h: number, circles: [number, number, number][]) =>
    inside(() => doc.rect(x, top, x + w >= W ? w + 1 : w, top + h >= H ? h + 1 : h, null), () => {
      wash(x, top, x + w >= W ? w + 1 : w, h + 1, deep, royal);
      faint(0.07, () => {
        fill("FFFFFF");
        for (const [cx, cy, radius] of circles) doc.circle(cx, cy, radius, "F");
      });
    });
  const veil = (x: number, top: number, w: number, h: number, color: string, first: number, last: number, across = false) => doc.addImage(veilPicture(color, first, last, across), "PNG", x, top, w, h, undefined, "FAST");
  const photos = brand.photos;
  /** A photo of the church over a whole surface; `ratio` is read from the file. */
  const photo = (data: string | null | undefined, x: number, top: number, w: number, h: number, focus = 0.5) => {
    if (!data) return false;
    let done = false;
    inside(() => doc.rect(x, top, w, h, null), () => {
      try {
        const { width, height } = doc.getImageProperties(data);
        done = picture(data, x, top, w, h, width / height, focus);
      } catch {
        // Not a picture: the coloured surface stays.
      }
    });
    return done;
  };
  const picture = (data: string | null | undefined, x: number, top: number, w: number, h: number, ratio: number, focus = 0.5) => {
    if (!data) return false;
    try {
      const wide = Math.max(w, h * ratio);
      const high = wide / ratio;
      doc.addImage(data, x - (wide - w) * focus, top - (high - h) / 2, wide, high, undefined, "FAST");
      return true;
    } catch {
      // A picture the page cannot hold is left out.
      return false;
    }
  };
  const logo = (x: number, top: number, size: number) => {
    if (!brand.logo) return 0;
    let done = false;
    fill("FFFFFF");
    doc.circle(x + size / 2, top + size / 2, size / 2 + 0.6, "F");
    inside(() => doc.circle(x + size / 2, top + size / 2, size / 2, null), () => { done = picture(brand.logo, x, top, size, size, 1); });
    return done ? size : 0;
  };
  /** A share of a ring, from one angle to another (in turns, from the top). */
  const arc = (cx: number, cy: number, outer: number, inner: number, start: number, end: number, color: string) => {
    if (end - start < 0.0005) return;
    const steps = Math.max(2, Math.ceil((end - start) * 120));
    const at = (radius: number, turn: number): [number, number] => [cx + radius * Math.sin(turn * 2 * Math.PI), cy - radius * Math.cos(turn * 2 * Math.PI)];
    const points = [...Array.from({ length: steps + 1 }, (_, step) => at(outer, start + ((end - start) * step) / steps)), ...Array.from({ length: steps + 1 }, (_, step) => at(inner, end - ((end - start) * step) / steps))];
    fill(color);
    doc.lines(points.slice(1).map(([px, py], index) => [px - points[index][0], py - points[index][1]]), points[0][0], points[0][1], [1, 1], "F", true);
  };
  /** Amounts beside a scale: no cents and no currency, already said in the title. */
  const mark = (value: number) => money(value).replace(/[,.]00(?!\d)/, "").replace(/\s?(USD|\$)\s?/, "");

  const verses = [...(report.verses ?? [])];
  const panels = [...(photos?.panels ?? [])];
  /** Where a page of tables ends early, a photo of the church and a verse take the empty part. */
  const fillPage = () => {
    if (feet[feet.length - 1] !== "plain" || y <= TOP + 1 || H - y < 96 || sections.length === 0) return;
    const [verse, data] = [verses[0], panels[0]];
    if (!verse || !data) return;
    const top = Math.max(y + 9, H - 132);
    const high = H - top;
    if (!photo(data, 0, top, W + 1, high + 1, 0.5)) return;
    verses.shift();
    panels.shift();
    veil(0, top, W * 0.86, high + 1, deep, 0.96, 0, true);
    veil(0, H - 40, W + 1, 41, deep, 0, 0.75);
    fill(from);
    inside(() => doc.rect(0, top, W, 1.6, null), () => wash(0, top, W + 1, 1.6, from, to, true));
    const lines = wrap(verse.text, 96, 15, "bold");
    let at = top + (high - 12 - lines.length * 7.2) / 2 + 2;
    write("“", M - 0.6, at - 1, 44, { weight: "bold", color: gold });
    at += 2;
    for (const line of lines) {
      write(line, M, at, 15, { weight: "bold", color: "FFFFFF" });
      at += 7.2;
    }
    write(verse.from, M, at + 2.4, 9.5, { weight: "medium", color: gold });
    feet[feet.length - 1] = "photo";
  };
  const page = (foot: (typeof feet)[number] = "plain") => {
    if (!whole) fillPage();
    doc.addPage();
    feet.push(foot);
    y = TOP;
  };
  const need = (height: number) => {
    if (!whole && y + height > END) page();
  };

  // ---------------------------------------------------------------- blocks
  const kpis = (items: Extract<Block, { type: "kpis" }>["items"], { x, w }: Box, columns: number) => {
    const gap = 4;
    const wide = (w - gap * (columns - 1)) / columns;
    const high = 33;
    items.forEach((item, index) => {
      const left = x + (index % columns) * (wide + gap);
      const top = y + Math.floor(index / columns) * (high + gap);
      if (item.hero) inside(() => doc.roundedRect(left, top, wide, high, 2.5, 2.5, null), () => wash(left, top, wide, high, from, to, true));
      else {
        fill(pale);
        doc.roundedRect(left, top, wide, high, 2.5, 2.5, "F");
      }
      const color = item.hero ? "FFFFFF" : tones[item.tone];
      fill(item.hero ? "FFFFFF" : color);
      doc.circle(left + 8, top + 8, 3.2, "F");
      doc.setDrawColor(...rgb(item.hero ? from : "FFFFFF"));
      doc.setLineWidth(0.55);
      doc.setLineCap("round");
      const sign = (lines: number[][]) => lines.forEach(([ax, ay, bx, by]) => doc.line(left + 8 + ax, top + 8 + ay, left + 8 + bx, top + 8 + by));
      // Money in, money out, what is left, what is held.
      sign(item.icon === "in" ? [[0, -1.4, 0, 1.3], [-1, 0.3, 0, 1.3], [1, 0.3, 0, 1.3]] : item.icon === "out" ? [[0, 1.4, 0, -1.3], [-1, -0.3, 0, -1.3], [1, -0.3, 0, -1.3]] : item.icon === "cash" ? [[-1.3, -0.9, 1.3, -0.9], [-1.3, 0, 1.3, 0], [-1.3, 0.9, 1.3, 0.9]] : [[-1.2, -0.6, 1.2, -0.6], [-1.2, 0.6, 1.2, 0.6]]);
      wrap(item.label, wide - 18, 8, "medium").slice(0, 2).forEach((line, at, all) => write(line, left + 13.5, top + (all.length > 1 ? 7.4 : 9.2) + at * 3.6, 8, { weight: "medium", color: item.hero ? "FFFFFF" : soft }));
      write(item.value, left + 5, top + 21, fit(item.value, wide - 9, 15, 8, "bold"), { weight: "bold", color: item.hero ? "FFFFFF" : main });
      wrap(item.note, wide - 9, 7).slice(0, 2).forEach((line, at) => write(line, left + 5, top + 26 + at * 3.3, 7, { color: item.hero ? "FFFFFF" : soft }));
    });
    y += Math.ceil(items.length / columns) * (high + gap) + 2;
  };

  const donut = (block: Extract<Block, { type: "donut" }>, { x, w, dark }: Box, beside = false) => {
    const rows = block.items.filter((item) => item.value > 0).sort((a, b) => b.value - a.value);
    const sum = rows.reduce((total, item) => total + item.value, 0);
    if (sum <= 0) return;
    const colours = dark ? shares.dark : shares.light;
    const grey = dark ? mix(royal, "FFFFFF", 0.25) : mix("FFFFFF", main, 0.2);
    const radius = beside ? 21 : Math.min(31, w / 2.5);
    const [cx, cy] = [beside ? x + radius : x + w / 2, y + radius + 1];
    let turn = 0;
    // Nine shares at most have a colour of their own, and none below two in a hundred.
    const own = rows.filter((item, index) => index < 9 && item.value / sum >= 0.02).length || 1;
    rows.slice(0, own).forEach((item, index) => {
      const next = turn + item.value / sum;
      arc(cx, cy, radius, radius * 0.63, turn + (own > 1 ? 0.0025 : 0), next - (own > 1 ? 0.0025 : 0), colours[index]);
      turn = next;
    });
    if (rows.length > own) arc(cx, cy, radius, radius * 0.63, turn + 0.0025, 0.9975, grey);
    write(block.centre.value, cx, cy + 1.2, fit(block.centre.value, radius * 1.12, 13, 7, "bold"), { align: "center", weight: "bold", color: dark ? "FFFFFF" : main });
    write(cut(block.centre.label, radius * 1.15, 7.5), cx, cy + 6, 7.5, { align: "center", color: dark ? onDark : soft });
    const most = beside ? 5 : 16;
    const listed = rows.length > most ? [...rows.slice(0, most - 1), { label: block.other, value: rows.slice(most - 1).reduce((total, item) => total + item.value, 0) }] : rows;
    if (beside) {
      // Two lines each at the right of the ring.
      const left = cx + radius + 7;
      y = cy - (listed.length * 9.4) / 2 + 3;
      listed.forEach((item, index) => {
        fill(index < own ? colours[index] : grey);
        doc.circle(left + 1.3, y - 1.1, 1.3, "F");
        write(cut(item.label, x + w - left - 5, 7.6), left + 5, y, 7.6, { color: dark ? onDark : soft });
        write(money(item.value), left + 5, y + 4, 8.2, { weight: "bold", color: dark ? "FFFFFF" : main });
        y += 9.4;
      });
      y = cy + radius + 6;
      return;
    }
    y = cy + radius + 10;
    const space = Math.min(13.5, (END + 4 - y) / listed.length);
    listed.forEach((item, index) => {
      const color = index < own ? colours[index] : grey;
      const amount = money(item.value);
      const width = long(amount, 8.2, "bold");
      const share = `${Math.round((item.value * 100) / sum)} %`;
      fill(color);
      doc.circle(x + 1.3, y - 1.1, 1.3, "F");
      const name = fit(item.label, w - width - 19, 8.2, 6.6, "medium");
      write(cut(item.label, w - width - 19, name, "medium"), x + 5, y, name, { weight: "medium", color: dark ? "FFFFFF" : PALETTE.ink });
      write(amount, x + w - 11, y, 8.2, { weight: "bold", align: "right", color: dark ? "FFFFFF" : main });
      write(share, x + w, y, 7.4, { align: "right", color: dark ? onDark : soft });
      if (space >= 6) {
        fill(dark ? mix(royal, "FFFFFF", 0.12) : tint);
        doc.rect(x + 5, y + 2, w - 5, 0.7, "F");
        fill(color);
        doc.rect(x + 5, y + 2, Math.max(0.4, ((w - 5) * item.value) / rows[0].value), 0.7, "F");
      }
      y += space;
    });
  };

  const area = (block: Extract<Block, { type: "area" }>, { x, w, dark }: Box, high: number) => {
    if (block.values.length < 2) return;
    const least = Math.min(0, ...block.values);
    const step = niceStep((Math.max(1, ...block.values) - least) / 4);
    const low = Math.floor(least / step) * step;
    const top = Math.max(step, Math.ceil((Math.max(...block.values) * 1.05) / step) * step);
    const names = 13;
    const base = y + high;
    const at = (value: number) => base - ((value - low) / (top - low)) * high;
    for (let value = low; value <= top + 0.01; value += step) {
      doc.setDrawColor(...rgb(dark ? mix(royal, "FFFFFF", 0.2) : tint));
      doc.setLineWidth(0.15);
      doc.line(x + names, at(value), x + w, at(value));
      write(mark(value), x + names - 1.5, at(value) + 1, 6.6, { align: "right", color: dark ? onDark : soft });
    }
    const points = block.values.map((value, index): [number, number] => [x + names + ((w - names) * index) / (block.values.length - 1), at(value)]);
    const path = (all: [number, number][]) => all.slice(1).map(([px, py], index) => [px - all[index][0], py - all[index][1]]);
    const closed: [number, number][] = [[points[0][0], at(Math.max(0, low))], ...points, [points[points.length - 1][0], at(Math.max(0, low))]];
    faint(dark ? 0.25 : 0.14, () => {
      fill(dark ? "FFFFFF" : tones.in);
      doc.lines(path(closed), closed[0][0], closed[0][1], [1, 1], "F", true);
    });
    doc.setDrawColor(...rgb(dark ? gold : tones.in));
    doc.setLineWidth(0.6);
    doc.setLineJoin("round");
    doc.lines(path(points), points[0][0], points[0][1], [1, 1], "S");
    const peak = block.values.indexOf(Math.max(...block.values));
    fill(from);
    doc.circle(points[peak][0], points[peak][1], 1.2, "F");
    const label = money(block.values[peak]);
    const half = long(label, 7, "bold") / 2;
    write(label, Math.min(x + w - half, Math.max(x + names + half, points[peak][0])), points[peak][1] - 2.6, 7, { align: "center", weight: "bold", color: dark ? "FFFFFF" : main });
    const every = Math.max(1, Math.round(block.labels.length / 8));
    block.labels.forEach((text, index) => {
      if (index % every === 0 && index < block.labels.length - every / 2) write(text, points[index][0], base + 4.5, 6.6, { align: "center", color: dark ? onDark : soft });
    });
    y = base + 9;
  };

  const ring = (block: Extract<Block, { type: "ring" }>, { x, w, dark }: Box) => {
    const radius = Math.min(24, w / 2.4);
    const [cx, cy] = [x + w / 2, y + radius + 1];
    const part = Math.min(1, Math.max(0, block.percent / 100));
    arc(cx, cy, radius, radius * 0.76, 0, 1, dark ? mix(royal, "FFFFFF", 0.18) : tint);
    arc(cx, cy, radius, radius * 0.76, 0, part, block.good ? "5BC492" : dark ? gold : from);
    write(`${Math.floor(block.percent)} %`, cx, cy + 2.4, 20, { align: "center", weight: "bold", color: dark ? "FFFFFF" : main });
    y = cy + radius + 7;
    for (const [text, size, weight] of [[block.label, 9, "bold"], [block.note, 7.6, "normal"]] as const) {
      for (const line of wrap(text, w, size, weight)) {
        write(line, cx, y, size, { align: "center", weight, color: dark ? (weight === "bold" ? "FFFFFF" : onDark) : weight === "bold" ? main : soft });
        y += size * 0.48;
      }
    }
    y += 3;
  };

  const key = (series: { name: string; tone: Tone | "quiet" }[], x: number, colours: typeof tones, dark?: boolean) => {
    let left = x;
    for (const { name, tone } of series) {
      fill(colours[tone]);
      doc.circle(left + 1.4, y + 1.6, 1.4, "F");
      write(name, left + 4.4, y + 2.6, 7.6, { color: dark ? onDark : soft });
      left += long(name, 7.6) + 10;
    }
    y += 7;
  };
  const bars = (block: Extract<Block, { type: "bars" }>, { x, w, dark }: Box, high: number) => {
    if (block.labels.length === 0) return;
    const colours = dark ? lights : tones;
    const quiet = dark ? onDark : soft;
    const totals = block.labels.map((_, index) => block.series.map((series) => series.values[index] ?? 0));
    const max = Math.max(1, ...totals.map((values) => (block.stacked ? values.reduce((sum, value) => sum + Math.max(0, value), 0) : Math.max(...values))));
    if (block.horizontal) {
      const names = Math.min(58, w * 0.34);
      const room = w - names - 27;
      const thick = block.stacked || block.series.length === 1 ? 3.6 : 2.6;
      const height = block.stacked || block.series.length === 1 ? 7 : block.series.length * thick + 3.2;
      if (block.series.length > 1) {
        need(height + 8);
        key(block.series, x, colours, dark);
      }
      for (const [index, label] of block.labels.entries()) {
        need(height);
        write(cut(label, names - 3, 8, "medium"), x, y + height / 2 + 0.6, 8, { weight: "medium", color: dark ? "FFFFFF" : PALETTE.ink });
        let left = x + names;
        const beside = block.stacked || block.series.length === 1;
        fill(dark ? mix(royal, "FFFFFF", 0.1) : pale);
        doc.rect(left, y + 0.6, room, height - 2.6, "F");
        block.series.forEach((series, at) => {
          const value = Math.max(0, series.values[index] ?? 0);
          fill(colours[series.tone]);
          if (value > 0) doc.rect(block.stacked ? left : x + names, beside ? y + 0.6 : y + 0.6 + at * thick, Math.max(0.4, (value / max) * room), beside ? height - 2.6 : thick, "F");
          if (block.stacked) left += (value / max) * room;
        });
        write(money(block.stacked ? totals[index].reduce((sum, value) => sum + value, 0) : totals[index][0]), x + w, y + height / 2 + 0.6, 7.8, { align: "right", weight: "bold", color: dark ? "FFFFFF" : main });
        y += height;
      }
      y += 3;
      return;
    }
    const step = niceStep(max / 4);
    const top = Math.max(1, Math.ceil(max / step)) * step;
    if (block.series.length > 1) key(block.series, x, colours, dark);
    const names = 13;
    const base = y + high;
    const slot = (w - names) / block.labels.length;
    const wide = Math.min(8, (slot * 0.66) / block.series.length);
    for (let value = 0; value <= top; value += step) {
      const at = base - (value / top) * high;
      doc.setDrawColor(...rgb(dark ? mix(royal, "FFFFFF", 0.2) : tint));
      doc.setLineWidth(0.15);
      doc.line(x + names, at, x + w, at);
      write(mark(value), x + names - 1.5, at + 1, 6.6, { align: "right", color: quiet });
    }
    const every = Math.ceil(Math.max(...block.labels.map((label) => long(label, 6.8) + 1.5)) / slot);
    block.labels.forEach((label, index) => {
      const centre = x + names + slot * (index + 0.5);
      block.series.forEach((series, at) => {
        const value = Math.max(0, series.values[index] ?? 0);
        fill(colours[series.tone]);
        if (value > 0) doc.rect(centre + (at - block.series.length / 2) * wide, base - (value / top) * high, wide - Math.min(0.5, wide * 0.12), (value / top) * high, "F");
      });
      if (index % every === 0) write(label, centre, base + 4.5, 6.8, { align: "center", color: quiet });
    });
    y = base + 10;
  };

  const waterfall = (block: Extract<Block, { type: "waterfall" }>, { x, w }: Box) => {
    const steps = runSteps(fewSteps(block.steps, block.other));
    const low = Math.min(0, ...steps.flatMap((step) => [step.from, step.to]));
    const high = Math.max(1, ...steps.flatMap((step) => [step.from, step.to]));
    const names = 60;
    const room = w - names - 34;
    const place = (value: number) => x + names + ((value - low) / (high - low)) * room;
    need(Math.min(steps.length * 7.4 + 2, END - TOP));
    steps.forEach((step, index) => {
      const whole = step.kind === "total";
      if (whole) {
        fill(tint);
        doc.roundedRect(x - 3, y, w + 6, 7.4, 1.5, 1.5, "F");
      }
      write(cut(step.label, names - 3, 8.4, whole ? "bold" : "medium"), x, y + 4.8, 8.4, { weight: whole ? "bold" : "medium", color: whole ? main : PALETTE.ink });
      const left = place(Math.min(step.from, step.to));
      const wide = Math.max(0.5, place(Math.max(step.from, step.to)) - left);
      if (whole) wash(left, y + 1.4, wide, 4.6, main, royal, true);
      else {
        fill(step.kind === "up" ? tones.in : tones.out);
        doc.rect(left, y + 1.4, wide, 4.6, "F");
      }
      if (index < steps.length - 1) {
        doc.setDrawColor(...rgb(mix("FFFFFF", main, 0.35)));
        doc.setLineWidth(0.12);
        doc.line(place(step.to), y + 6, place(step.to), y + 8.8);
      }
      write(whole ? money(step.value) : `${step.value >= 0 ? "+" : "−"}${money(Math.abs(step.value))}`, x + w, y + 4.8, 8.4, { weight: "bold", align: "right", color: whole ? main : step.kind === "up" ? tones.in : tones.out });
      y += 7.4;
    });
    y += 4;
  };

  const table = (block: Extract<Block, { type: "table" }>) => {
    const share = block.widths.reduce((sum, width) => sum + width, 0);
    const before = doc.getNumberOfPages();
    const small = block.head.length > 5 ? 0.8 : 0;
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, top: TOP, bottom: H - END },
      head: [block.head.map(plainSigns)],
      body: block.rows.map((row) =>
        row.cells.map((text, index) => {
          const late = row.style === "late" && index === 0;
          const right = block.align[index] === "right";
          const strong = late || row.style === "total" || row.style === "result";
          const red = late || row.red?.includes(index);
          return {
            content: right ? plainSigns(text).replace(/\u00a0/g, " ") : plainSigns(text),
            styles: {
              ...(right ? { overflow: "visible" as const } : {}),
              ...(strong || index === 0 || right ? { font: "manrope", fontStyle: (strong ? "bold" : "medium") as never } : {}),
              textColor: rgb(row.style === "result" ? "FFFFFF" : red ? from : row.style === "total" ? main : PALETTE.ink),
              ...(row.style === "total" ? { fillColor: rgb(tint) } : row.style === "result" ? { fillColor: rgb(main) } : {}),
            },
          };
        }),
      ),
      theme: "plain",
      rowPageBreak: "avoid",
      styles: { font: "manrope", fontSize: 8 - small, cellPadding: { top: 2, bottom: 2, left: 2.2 - small, right: 2.2 - small }, lineColor: rgb(tint), lineWidth: { bottom: 0.2 }, valign: "middle", overflow: "linebreak" },
      headStyles: { fillColor: rgb(main), textColor: 255, fontStyle: "bold", fontSize: 7.8, cellPadding: { top: 2.8, bottom: 2.8, left: 2.2 - small, right: 2.2 - small }, lineWidth: 0 },
      alternateRowStyles: { fillColor: rgb(mix("FFFFFF", royal, 0.03)) },
      columnStyles: Object.fromEntries(block.widths.map((width, index) => [index, { cellWidth: (width / share) * ROOM, halign: block.align[index], ...(block.small?.includes(index) ? { fontSize: 7.3 } : {}) }])),
      // The share as a bar, at the left of its figure.
      didDrawCell: (data) => {
        const part = data.section === "body" && data.column.index === block.head.length - 1 ? block.rows[data.row.index]?.part : undefined;
        if (part === undefined) return;
        const [left, room, at] = [data.cell.x + 9, data.cell.width - 21, data.cell.y + data.cell.height / 2 - 1.1];
        fill(tint);
        doc.roundedRect(left, at, room, 2.2, 1.1, 1.1, "F");
        inside(() => doc.roundedRect(left, at, Math.max(2.2, room * part), 2.2, 1.1, 1.1, null), () => wash(left, at, room, 2.2, from, to, true));
      },
      didParseCell: (data) => {
        if (data.section === "head") data.cell.styles.halign = block.align[data.column.index];
      },
    });
    for (let more = doc.getNumberOfPages() - before; more > 0; more -= 1) feet.push("plain");
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
    if (block.note) {
      y -= 3;
      draw({ type: "text", text: block.note, tone: "quiet" }, { x: M, w: ROOM });
      y += 5;
    }
  };

  const draw = (block: Block, box: Box, high = 50) => {
    const { x, w, dark } = box;
    if (block.type === "contents") return;
    if (block.type === "kpis") {
      const columns = w > 150 ? Math.min(4, block.items.length) : 2;
      if (!dark) need(Math.ceil(block.items.length / columns) * 37);
      kpis(block.items, box, columns);
    } else if (block.type === "donut") donut(block, box, high < 40);
    else if (block.type === "area") area(block, box, high);
    else if (block.type === "ring") ring(block, box);
    else if (block.type === "bullets") {
      for (const text of block.lines) {
        const lines = wrap(text, w - 5, 9);
        if (!dark) need(lines.length * 4.7 + 3);
        fill(gold);
        doc.circle(x + 1.1, y + 1.7, 0.9, "F");
        for (const line of lines) {
          write(line, x + 5, y + 2.8, 9, { color: dark ? "FFFFFF" : PALETTE.ink });
          y += 4.7;
        }
        y += 3;
      }
    } else if (block.type === "pairs") {
      const names = Math.min(44, w * 0.3);
      for (const { label, value, alert } of block.items) {
        const lines = wrap(value, w - names, 9);
        need(lines.length * 4.7 + 3);
        write(cut(label, names - 3, 8.6, "bold"), x, y + 3.2, 8.6, { weight: "bold", color: alert ? from : main });
        for (const line of lines) {
          write(line, x + names, y + 3.2, 9, { color: alert ? from : PALETTE.ink });
          y += 4.7;
        }
        doc.setDrawColor(...rgb(tint));
        doc.setLineWidth(0.2);
        doc.line(x, y + 1, x + w, y + 1);
        y += 2.6;
      }
      y += 2;
    } else if (block.type === "text") {
      const strong = block.tone === "strong" || block.tone === "alert";
      for (const line of wrap(block.text, w, 9, strong ? "bold" : "normal")) {
        if (!dark) need(5);
        write(line, x, y + 3, 9, { weight: strong ? "bold" : "normal", color: dark ? "FFFFFF" : block.tone === "alert" ? from : block.tone === "quiet" ? soft : block.tone === "strong" ? main : PALETTE.ink });
        y += 4.8;
      }
      y += 2;
    } else if (block.type === "alert") {
      const lines = block.text ? wrap(block.text, w - 24, 9) : [];
      const height = 13 + lines.length * 4.7;
      need(height + 4);
      fill(mix("FFFFFF", from, 0.08));
      doc.roundedRect(x, y, w, height, 2.5, 2.5, "F");
      fill(from);
      doc.circle(x + 9, y + height / 2, 4, "F");
      write("!", x + 9, y + height / 2 + 1.7, 13, { align: "center", weight: "bold", color: "FFFFFF" });
      const first = y + (height - lines.length * 4.7) / 2 + 1.4;
      write(cut(block.title, w - 24, 10, "bold"), x + 18, first, 10, { weight: "bold", color: from });
      lines.forEach((line, at) => write(line, x + 18, first + 5 + at * 4.7, 9));
      y += height + 5;
    } else if (block.type === "table") table(block);
    else if (block.type === "waterfall") waterfall(block, box);
    else if (block.type === "timeline") {
      const names = 58;
      const room = w - names;
      const head = () => {
        block.months.forEach((month, index) => write(month, x + names + ((index + 0.5) * room) / 12, y + 3, 7.2, { align: "center", weight: "medium", color: soft }));
        y += 5.5;
      };
      need(24);
      head();
      for (const row of block.rows) {
        const each = block.dated ? 9 : 7;
        if (y + each > END) {
          page();
          head();
        }
        write(cut(row.label, names - 3, 8.2, "medium"), x, y + 4.2, 8.2, { weight: "medium" });
        const color = row.color ? hex(row.color) : mix(from, to, row.part ?? 0);
        fill(pale);
        doc.roundedRect(x + names, y + 0.8, room, 4.8, 1.2, 1.2, "F");
        fill(color);
        const left = x + names + (row.left / 100) * room;
        if (block.dated) {
          // One day: a round mark with its date, on the side that has room.
          doc.circle(left + 1.4, y + 3.2, 2.4, "F");
          const end = left + 6 + long(row.note, 7.4, "bold") > x + w;
          write(row.note, end ? left - 2.4 : left + 5.4, y + 4.3, 7.4, { weight: "bold", color, align: end ? "right" : "left" });
        } else doc.roundedRect(left, y + 0.8, Math.max(1.6, (row.width / 100) * room), 4.8, 0.8, 0.8, "F");
        y += each;
      }
      y += 3;
      if (block.key.length === 0) return;
      let left = x;
      for (const entry of block.key) {
        const width = long(entry.label, 7.4) + 10;
        if (left + width > x + w) {
          left = x;
          y += 5;
        }
        fill(hex(entry.color));
        doc.circle(left + 1.4, y + 1.6, 1.4, "F");
        write(entry.label, left + 4.4, y + 2.6, 7.4, { color: soft });
        left += width;
      }
      y += 8;
    } else {
      if (!block.horizontal && !dark) need(high + 18);
      bars(block, box, high);
    }
  };

  // ---------------------------------------------------------------- pages
  const partsOf = (slide: Slide) => slide.rows.filter((row) => row.only !== "slides").flatMap((row) => row.parts).filter((part) => !part.slideOnly);
  const smallHeading = (text: string, box: Box) => {
    for (const line of wrap(text, box.w, 10.5, "bold")) {
      write(line, box.x, y + 3, 10.5, { weight: "bold", color: box.dark ? "FFFFFF" : main });
      y += 5;
    }
    y += 3.5;
  };

  /** The section's number, name and what it shows, in a coloured surface or on the page. */
  const title = (slide: Slide, box: Box, size: number) => {
    const number = String(sections.length).padStart(2, "0");
    write(number, box.x, y, 10, { weight: "bold", color: box.dark ? gold : from });
    if (!box.dark && report.cover) write(number, box.x + box.w, y + 11, 46, { weight: "bold", align: "right", color: tint });
    y += size * 0.42 + 2.6;
    y = paragraph(slide.title, box.x, y, box.w, size, { weight: "bold", color: box.dark ? "FFFFFF" : main, lead: size * 0.43 });
    for (const [text, strong] of [[slide.headline, true], [slide.subtitle, false]] as const) if (text) y = paragraph(text, box.x, y + 0.6, box.w, 10, { weight: strong ? "medium" : "normal", color: box.dark ? onDark : soft, lead: 5 });
    y += 4;
  };

  const strip = (slide: Slide, parts: Part[]) => {
    page("strip");
    sections[sections.length - 1].page = doc.getNumberOfPages();
    if (photos?.column) {
      fill(deep);
      doc.rect(0, 0, STRIP, H, "F");
      photo(photos.column, 0, H - 128, STRIP, 129);
      veil(0, H - 129, STRIP, 100, deep, 1, 0);
      veil(0, H - 50, STRIP, 51, deep, 0, 0.85);
    } else field(0, 0, STRIP, H, [[10, 270, 62], [70, 232, 40]]);
    y = 30;
    title(slide, { x: 12, w: STRIP - 22, dark: true }, 21);
    y += 4;
    for (const part of parts.filter((part) => part.type === "bullets" || part.type === "text")) draw(part, { x: 12, w: STRIP - 22, dark: true });
    y = 22;
    const box = { x: STRIP + 9, w: W - STRIP - 9 - 13 };
    const charts = parts.filter((part) => part.type !== "bullets" && part.type !== "text");
    const drawn = charts.filter((part) => part.type !== "kpis").length;
    for (const part of charts) {
      if (part.heading) smallHeading(part.heading, box);
      draw(part, box, drawn > 1 ? 58 : 90);
      y += 5;
    }
  };

  const split = (slide: Slide, parts: Part[]) => {
    page("split");
    sections[sections.length - 1].page = doc.getNumberOfPages();
    field(0, 0, W / 2, H, [[0, 40, 60], [105, 280, 70]]);
    y = 26;
    write(String(sections.length).padStart(2, "0"), 13, y, 10, { weight: "bold", color: gold });
    parts.slice(0, 2).forEach((part, index) => {
      const box = { x: index === 0 ? 13 : W / 2 + 13, w: W / 2 - 26, dark: index === 0 };
      y = 36;
      if (part.heading) y = paragraph(part.heading, box.x, y, box.w, 17, { weight: "bold", color: index === 0 ? "FFFFFF" : main, lead: 7.4 });
      y = 52;
      draw(part, box);
    });
  };

  const band = (slide: Slide, parts: Part[]) => {
    const height = 104;
    need(height + 11);
    if (y > TOP + 1) y += 9;
    else y = 0;
    sections[sections.length - 1].page = doc.getNumberOfPages();
    const top = y;
    field(0, top, W, height + (top === 0 ? 8 : 0), [[190, top + 10, 48], [20, top + height, 40]]);
    y = top + (top === 0 ? 20 : 13);
    title(slide, { x: M, w: ROOM, dark: true }, 17);
    const start = y + 1;
    const all = parts.reduce((sum, part) => sum + (part.width ?? 1), 0);
    let left = M;
    for (const part of parts) {
      const w = ((ROOM - 10 * (parts.length - 1)) * (part.width ?? 1)) / all;
      y = start;
      if (part.heading) smallHeading(part.heading, { x: left, w, dark: true });
      draw(part, { x: left, w, dark: true }, 38);
      left += w + 10;
    }
    y = top + height + (top === 0 ? 8 : 0) + 12;
  };

  const running = (slide: Slide, parts: Part[]) => {
    const [only] = parts;
    // A short table is not cut in two when it fits on the next page.
    const tall = (part: Part) => (part.type === "table" ? 11 + part.rows.length * 7.6 : part.type === "pairs" ? part.items.length * 8 : part.type === "waterfall" ? Math.min(14, part.steps.length) * 7.4 : part.type === "bars" && part.horizontal ? 10 + part.labels.length * (part.stacked || part.series.length === 1 ? 7 : part.series.length * 2.6 + 3.2) : 0);
    const together = parts.every((part) => tall(part) > 0) ? 30 + parts.reduce((sum, part) => sum + tall(part) + (part.heading ? 9 : 0), 0) : 0;
    const keep = together > 0 && together <= END - TOP ? together : 34 + (only.heading ? 10 : 0) + Math.min(120, tall(only) || 44);
    if (y > TOP) y += 6;
    need(Math.min(keep, END - TOP));
    y += 3;
    sections[sections.length - 1].page = doc.getNumberOfPages();
    title(slide, { x: M, w: ROOM }, 18);
    for (const part of parts) {
      if (part.heading) {
        need(part.type === "table" && part.rows.length <= 16 ? 18 + part.rows.length * 7 : 34);
        smallHeading(part.heading, { x: M, w: ROOM });
      }
      draw(part, { x: M, w: ROOM }, 58);
      y += 1;
    }
  };

  const slides = report.slides.filter((slide) => !slide.slideOnly && partsOf(slide).length > 0);
  if (report.cover) {
    feet[0] = "none";
    field(0, 0, W, H, photos?.cover ? [[18, 306, 78]] : [[196, 196, 118], [196, 196, 84], [18, 306, 78]]);
    const front = photo(photos?.cover, 0, 0, W + 1, 190, 0.5);
    if (front) {
      veil(0, 0, W + 1, 62, deep, 0.82, 0);
      veil(0, 86, W + 1, 104.2, mix(deep, royal, 190 / H), 0, 1);
      inside(() => doc.rect(0, 0, W + 1, H + 1, null), () => {
        inside(() => doc.circle(182, 262, 58, null), () => wash(124, 204, 117, 117, from, to, true));
        faint(0.14, () => {
          fill("FFFFFF");
          doc.circle(182, 262, 40, "F");
        });
      });
    } else if (brand.photo) {
      fill("FFFFFF");
      doc.circle(168, 206, 76.6, "F");
      inside(() => doc.circle(168, 206, 75, null), () => picture(brand.photo, 93, 131, 150, 150, 16 / 9, 0.62));
    }
    const size = logo(M, 20, 19);
    write(report.church, M + (size ? size + 6 : 0), 28.6, 12, { weight: "bold", color: "FFFFFF" });
    if (brand.contact?.tagline) write(brand.contact.tagline, M + (size ? size + 6 : 0), 34.2, 8.6, { color: onDark });
    y = front ? 188 : 76;
    for (const line of wrap(report.title.toUpperCase(), 150, fit(report.title.toUpperCase().split(" ").sort((a, b) => b.length - a.length)[0], 150, 45, 20, "bold"), "bold")) {
      write(line, M - 0.8, y, doc.getFontSize(), { weight: "bold", color: "FFFFFF" });
      y += doc.getFontSize() * 0.39;
    }
    if (report.mark) {
      if (front) write(report.mark, 182, 267, fit(report.mark, 46, 38, 12, "bold"), { weight: "bold", align: "center", color: "FFFFFF" });
      else {
        write(report.mark, M - 0.8, y, 45, { weight: "bold", color: gold });
        y += 12;
      }
    }
    y = paragraph(report.subtitle, M, y - 2, 110, 12, { weight: "medium", color: front ? gold : "FFFFFF", lead: 6 });
    y = H - 20 - (report.lines.length - 1) * 5;
    for (const line of report.lines) {
      write(cut(line, 120, 8.6), M, y, 8.6, { color: onDark });
      y += 5;
    }
    // Contents: written at the end, when the pages are known.
    page("plain");
  } else {
    field(0, 0, W, 50, [[190, 0, 46], [150, 60, 30]]);
    const size = logo(M, 15, 20);
    const x = M + (size ? size + 7 : 0);
    write(report.church, x, 19.5, 9, { weight: "medium", color: onDark });
    y = 28;
    const [first, second] = wrap(report.title, W - M - x, 17, "bold");
    write(second ? cut(report.title, W - M - x, 17, "bold") : first, x, y, 17, { weight: "bold", color: "FFFFFF" });
    write(cut(report.subtitle, W - M - x, 10, "medium"), x, 35.5, 10, { weight: "medium", color: gold });
    y = 60;
    for (const line of report.lines) y = paragraph(line, M, y, ROOM, 8.6, { color: soft, lead: 4.8 });
  }

  let fresh = report.cover;
  if (report.facts) {
    page();
    fresh = false;
    draw({ type: "kpis", items: report.facts.map((fact, index) => ({ label: fact.label, value: fact.value, note: "", hero: index === 0, tone: (["main", "out", "in", "accent"] as const)[index % 4], icon: (["result", "out", "in", "cash"] as const)[index % 4] })) }, { x: M, w: ROOM });
  }
  for (const slide of slides) {
    const parts = partsOf(slide);
    sections.push({ title: slide.title, text: slide.headline ?? slide.subtitle, page: 0 });
    if (slide.page === "strip" || slide.page === "split") {
      whole = true;
      (slide.page === "strip" ? strip : split)(slide, parts);
      whole = false;
      fresh = true;
      continue;
    }
    if (fresh) page();
    fresh = false;
    (slide.page === "band" ? band : running)(slide, parts);
  }

  if (report.cover) {
    // Last page: the church, its address and its site.
    page("none");
    const back = photos?.last;
    field(0, 0, W, H, back ? [[18, 306, 78]] : [[196, 90, 118], [196, 90, 84], [18, 306, 78]]);
    if (back && photo(back, 0, 0, W + 1, 200, 0.5)) {
      veil(0, 0, W + 1, 200, deep, 0.4, 0);
      veil(0, 60, W + 1, 140.2, mix(deep, royal, 200 / H), 0, 1);
    }
    const low = back ? 68 : 0;
    write((report.end ?? report.church).toUpperCase(), M - 0.8, 120 + low, 45, { weight: "bold", color: "FFFFFF" });
    const size = logo(M, 134 + low, 19);
    write(report.church, M + (size ? size + 6 : 0), 142.6 + low, 12, { weight: "bold", color: "FFFFFF" });
    if (brand.contact?.tagline) write(brand.contact.tagline, M + (size ? size + 6 : 0), 148.2 + low, 8.6, { color: onDark });
    const site = brand.contact?.site;
    const lines = brand.contact?.lines ?? [];
    y = H - 20 - (lines.length + (site ? 1 : 0) - 1) * 5.6;
    for (const line of lines) {
      write(cut(line, 130, 9), M, y, 9, { color: "FFFFFF" });
      y += 5.6;
    }
    if (site) {
      // Said as people type it; a site under another address (app.church.org) keeps its own.
      const host = site.replace(/^https?:\/\//, "").replace(/\/$/, "");
      const address = /^[^./]+\.[^./]+$/.test(host) ? `www.${host}` : host;
      write(address, M, y, 10.5, { weight: "bold", color: gold });
      doc.link(M, y - 4.5, long(address, 10.5, "bold"), 6.5, { url: site });
    }
    if (brand.contact?.site) {
      const { modules } = QRCode.create(brand.contact.site, { errorCorrectionLevel: "M" });
      const side = 25;
      const cell = side / modules.size;
      const [left, top] = [W - M - side - 2.5, H - 17 - side - 2.5];
      fill("FFFFFF");
      doc.roundedRect(left - 2.5, top - 2.5, side + 5, side + 5, 1.8, 1.8, "F");
      doc.link(left - 2.5, top - 2.5, side + 5, side + 5, { url: brand.contact.site });
      fill(deep);
      for (let row = 0; row < modules.size; row += 1) for (let column = 0; column < modules.size; column += 1) if (modules.get(row, column)) doc.rect(left + column * cell, top + row * cell, cell + 0.03, cell + 0.03, "F");
    }

    doc.setPage(2);
    const beside = photos?.contents && sections.length <= 14 ? photos.contents : null;
    if (beside) {
      const side = 84;
      photo(beside, 0, 0, side, H + 1);
      veil(0, H - 90, side, 91, deep, 0, 0.85);
      feet[1] = "strip";
      inside(() => doc.rect(side - 26, 34, 104, 46, null), () => wash(side - 26, 34, 104, 46, from, to, true));
      const word = report.contents ?? report.title;
      write(word, side - 14, 59, fit(word, 84, 30, 14, "bold"), { weight: "bold", color: "FFFFFF" });
      write(cut(report.subtitle, 84, 9.5, "medium"), side - 14, 68, 9.5, { weight: "medium", color: "FFFFFF" });
      const left = side + 14;
      const wide = W - 14 - left;
      const space = Math.min(16, (END - 100) / sections.length);
      sections.forEach((section, index) => {
        const at = 102 + index * space;
        const says = space > 12.5 ? section.text : undefined;
        write(String(index + 1).padStart(2, "0"), left, at, 10, { weight: "bold", color: from });
        const size = fit(section.title, wide - 22, 10.5, 8.4, "bold");
        write(cut(section.title, wide - 22, size, "bold"), left + 11, at, size, { weight: "bold", color: main });
        if (says) write(cut(says, wide - 22, 7.6), left + 11, at + 4.4, 7.6, { color: soft });
        write(String(section.page), left + wide, at, 10.5, { weight: "bold", align: "right", color: main });
        doc.link(left, at - 6, wide, space - 1, { pageNumber: section.page });
        if (index < sections.length - 1) {
          doc.setDrawColor(...rgb(tint));
          doc.setLineWidth(0.25);
          doc.line(left, at + space * 0.56, left + wide, at + space * 0.56);
        }
      });
    } else {
    const high = 112;
    const real = photo(photos?.panels.at(-1), 0, 0, W + 1, high);
    if (!real && !brand.photo) field(0, 0, W, high, [[180, 20, 70], [40, 120, 50]]);
    else if (!real) inside(() => doc.rect(0, 0, W, high, null), () => picture(brand.photo, 0, 0, W, high, 16 / 9, 0.5));
    inside(() => doc.rect(M, high - 26, 108, 44, null), () => wash(M, high - 26, 108, 44, from, to, true));
    write(report.contents ?? report.title, M + 11, high - 1, fit(report.contents ?? report.title, 88, 27, 14, "bold"), { weight: "bold", color: "FFFFFF" });
    write(cut(report.subtitle, 88, 9, "medium"), M + 11, high + 7, 9, { weight: "medium", color: "FFFFFF" });
    const columns = sections.length > 12 ? 2 : 1;
    const each = Math.ceil(sections.length / columns);
    const wide = (ROOM - (columns - 1) * 10) / columns;
    const space = Math.min(columns === 1 ? 15 : 11, (END - high - 30) / each);
    sections.forEach((section, index) => {
      const left = M + Math.floor(index / each) * (wide + 10);
      const at = high + 32 + (index % each) * space;
      const says = columns === 1 && space > 10.9 && section.text;
      write(String(index + 1).padStart(2, "0"), left, at, 10, { weight: "bold", color: from });
      write(cut(section.title, wide - 24, columns === 1 ? 11 : 9, "bold"), left + 11, at, columns === 1 ? 11 : 9, { weight: "bold", color: main });
      if (says) write(cut(says, wide - 24, 8), left + 11, at + 4.4, 8, { color: soft });
      write(String(section.page), left + wide, at, columns === 1 ? 11 : 9, { weight: "bold", align: "right", color: main });
      doc.link(left, at - 5, wide, space - 1, { pageNumber: section.page });
      doc.setDrawColor(...rgb(tint));
      doc.setLineWidth(0.25);
      doc.line(left, at + (says ? 7.6 : space * 0.38), left + wide, at + (says ? 7.6 : space * 0.38));
    });
    }
  }

  const pages = doc.getNumberOfPages();
  for (let number = 1; number <= pages; number += 1) {
    const foot = feet[number - 1] ?? "plain";
    if (foot === "none") continue;
    doc.setPage(number);
    const dark = foot !== "plain";
    write(cut(report.footer, foot === "strip" ? STRIP - 22 : foot === "split" ? W / 2 - 26 : ROOM - 24, 7.2), dark ? (foot === "strip" ? 12 : foot === "photo" ? M : 13) : M, H - 9, 7.2, { color: dark ? onDark : soft });
    fill(main);
    doc.rect(W - 19, H - 15, 19, 9.5, "F");
    write(String(number), W - 9.5, H - 8.8, 9, { align: "center", weight: "bold", color: "FFFFFF" });
  }
  return new Uint8Array(doc.output("arraybuffer"));
}
