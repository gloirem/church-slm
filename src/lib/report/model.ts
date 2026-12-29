/** A report as content only. The same one is drawn as a PowerPoint file or as a PDF. */
export type Tone = "in" | "out" | "main" | "accent";
export type Align = "left" | "right";
export interface TableRow {
  cells: string[];
  /** `total` and `result` are bands; `late` colours the first cell. */
  style?: "total" | "result" | "late";
  /** Cells written in red. */
  red?: number[];
  /** From 0 to 1: a bar beside the last cell. */
  part?: number;
}
export interface Step {
  label: string;
  value: number;
  kind: "total" | "up" | "down";
}
export type Block =
  | { type: "kpis"; items: { label: string; value: string; note: string; tone: Tone; /** The figure to remember. */ hero?: boolean; icon?: "in" | "out" | "result" | "cash" }[] }
  | { type: "bullets"; lines: string[] }
  | { type: "pairs"; items: { label: string; value: string; alert?: boolean; /** Written in the dark card of the slide. */ card?: boolean }[] }
  | { type: "text"; text: string; tone?: "quiet" | "strong" | "alert" }
  | { type: "alert"; title: string; text: string }
  | { type: "table"; head: string[]; widths: number[]; align: Align[]; rows: TableRow[]; small?: number[]; note?: string }
  | { type: "waterfall"; steps: Step[]; other: string }
  /** One bar for each activity over the twelve months of a year, from 0 to 100. */
  | { type: "timeline"; months: string[]; rows: { label: string; note: string; left: number; width: number; color: string; /** Without a colour: its place in the church's gradient, from 0 to 1. */ part?: number }[]; key: { label: string; color: string }[]; /** The notes are written beside the bars. */ dated?: boolean }
  /** Shares of a whole, the largest first, with their names and amounts beside the ring. */
  | { type: "donut"; items: { label: string; value: number }[]; centre: { value: string; label: string }; other: string }
  /** One quantity followed over time. */
  | { type: "area"; name: string; labels: string[]; values: number[] }
  /** One share, in large. */
  | { type: "ring"; percent: number; label: string; note: string; good: boolean }
  /** The parts of the report, on its second slide. */
  | { type: "contents"; items: { title: string; text: string }[] }
  | { type: "bars"; labels: string[]; series: { name: string; values: number[]; tone: Tone | "quiet" }[]; horizontal?: boolean; stacked?: boolean; line?: { name: string; values: number[] } };
/** One part of a slide: a title of its own when it shares the slide, and its share of the width. */
export type Part = Block & { heading?: string; width?: number; /** Left out of the PDF, which already has it further on. */ slideOnly?: boolean; /** Left out of the PowerPoint file. */ pdfOnly?: boolean };
export interface Slide {
  title: string;
  /** What the slide shows, in a sentence: the title of the PowerPoint slide, the introduction of the PDF section. */
  headline?: string;
  subtitle?: string;
  /** Left out of the PowerPoint file, or of the PDF. */
  pdfOnly?: boolean;
  slideOnly?: boolean;
  /** How the PDF draws it: a coloured column beside the charts, two halves, or a coloured band. Otherwise on the running page. */
  page?: "strip" | "split" | "band";
  /** The picture of the first page fades into this slide too. */
  picture?: boolean;
  /** Dark card at the left of an activity's slide: its dates in large, its category's colour. */
  card?: { big: string; small: string; color: string; category: string; progress?: { done: number; total: number; label: string } };
  rows: { parts: Part[]; height?: number; /** Kept in one kind of file. */ only?: "pdf" | "slides" }[];
}
export interface Report {
  title: string;
  subtitle: string;
  lines: string[];
  church: string;
  /** Written at the foot of every page. */
  footer: string;
  /** Large figures of the first page. */
  facts?: { value: string; label: string }[];
  /** Large words under the title of the PDF's first page: the year. */
  mark?: string;
  /** Title of the PDF's contents. */
  contents?: string;
  /** Verses written on the pages that end early, in the PDF. */
  verses?: { text: string; from: string }[];
  /** Last words of the file. */
  end?: string;
  /** A single activity needs no first page. */
  cover: boolean;
  slides: Slide[];
}
export interface Brand {
  main: string;
  accent: string;
  /** PNG or JPEG as a data address. */
  logo: string | null;
  /** Picture of the first page (16:9, its subject at the right), as a data address. */
  photo?: string | null;
  /** The church's photos in the PDF, as data addresses. */
  photos?: { cover: string | null; contents: string | null; column: string | null; panels: string[]; last: string | null };
  /** Written on the last page of the PDF. */
  contact?: { tagline?: string; lines: string[]; site?: string };
  /** The app's own gradient, from the look saved in Apparence. */
  gradient?: { from: string; to: string; deep: string; accent: string };
}

export const PALETTE = { in: "2F6194", out: "A52A3C", ink: "1F2937", muted: "6B7280", line: "D6DBE3", quiet: "B8C1CC", red: "8E1B2C", band: "EEF1F5", soft: "F1F4F8", result: "FBF1D6", alert: "FBEFF1" } as const;
export const hex = (color: string) => color.replace("#", "").toUpperCase();
export const toneColor = (tone: Tone | "quiet", brand: Brand) => (tone === "main" ? hex(brand.main) : tone === "accent" ? hex(brand.accent) : tone === "quiet" ? PALETTE.quiet : PALETTE[tone]);

/** At most 14 bars: the first and last totals, the eleven that matter, the rest together. */
export function fewSteps(steps: Step[], other: string): Step[] {
  if (steps.length <= 14) return steps;
  const middle = steps.slice(1, -1);
  const rest = middle.slice(11).reduce((sum, step) => sum + step.value, 0);
  return [steps[0], ...middle.slice(0, 11), { label: other, value: rest, kind: rest >= 0 ? "up" : "down" }, steps[steps.length - 1]];
}
/** Where each bar starts and ends. */
export function runSteps(steps: Step[]): (Step & { from: number; to: number })[] {
  let run = 0;
  return steps.map((step) => {
    if (step.kind === "total") return { ...step, from: 0, to: (run = step.value) };
    const from = run;
    return { ...step, from, to: (run += step.value) };
  });
}

/** Lines a text takes in a column of so many characters. */
export const linesOf = (text: string, characters: number) => text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / Math.max(1, characters))), 0);

const NARROW = /[\s.,;:!'’|()[\]iljftrI·-]/;
/** Width of a text in Calibri, in inches: figures and capitals are wider than small letters. */
export function widthOf(text: string, size: number, bold = false): number {
  let em = 0;
  for (const letter of text) em += /\d|\+|−|–|=/.test(letter) ? 0.507 : NARROW.test(letter) ? 0.3 : /[A-ZÀ-Þ%mwœ@&]/.test(letter) ? 0.66 : letter === "—" ? 0.9 : 0.5;
  return (em * size * (bold ? 1.03 : 1)) / 72;
}
/** Lines a text takes in a column, cut between words; `broken` when a single word or amount is wider than the column. */
export function wrapped(text: string, width: number, size: number, bold = false): { lines: number; broken: boolean } {
  let lines = 0;
  let broken = false;
  for (const paragraph of text.split("\n")) {
    let used = 0;
    lines += 1;
    for (const word of paragraph.split(" ")) {
      const own = widthOf(word, size, bold);
      if (own > width) broken = true;
      const next = used === 0 ? own : used + widthOf(" ", size) + own;
      if (next > width && used > 0) {
        lines += 1;
        used = own;
      } else used = next;
    }
  }
  return { lines, broken };
}

/** Rows cut into pages by the height they need, so a long text never runs off a slide. */
export function pageRows(rows: TableRow[], heightOf: (row: TableRow) => number, space: number): TableRow[][] {
  const pages: TableRow[][] = [[]];
  let left = space;
  for (const row of rows) {
    const height = heightOf(row);
    if (height > left && pages[pages.length - 1].length > 0) {
      pages.push([]);
      left = space;
    }
    pages[pages.length - 1].push(row);
    left -= height;
  }
  return pages;
}

/** The largest size, down to 8, at which these lines fit in a box (inches). */
export function sizeFor(lines: string[], width: number, height: number, size: number, after: number): number {
  for (let points = size; points > 8; points -= 0.5) {
    const characters = Math.floor((width * 72) / (points * 0.5));
    if (lines.reduce((sum, line) => sum + (linesOf(line, characters) * points * 1.22 + after) / 72, 0) <= height) return points;
  }
  return 8;
}
