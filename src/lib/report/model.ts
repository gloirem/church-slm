/** A report as content only. The same one is drawn as a PowerPoint file or as a PDF. */
export type Tone = "in" | "out" | "main" | "accent";
export type Align = "left" | "right";
export interface TableRow {
  cells: string[];
  /** `total` and `result` are bands; `late` colours the first cell. */
  style?: "total" | "result" | "late";
  /** Cells written in red. */
  red?: number[];
}
export interface Step {
  label: string;
  value: number;
  kind: "total" | "up" | "down";
}
export type Block =
  | { type: "kpis"; items: { label: string; value: string; note: string; tone: Tone }[] }
  | { type: "bullets"; lines: string[] }
  | { type: "pairs"; items: { label: string; value: string; alert?: boolean }[] }
  | { type: "text"; text: string; tone?: "quiet" | "strong" | "alert" }
  | { type: "alert"; title: string; text: string }
  | { type: "table"; head: string[]; widths: number[]; align: Align[]; rows: TableRow[]; small?: number[]; note?: string }
  | { type: "waterfall"; steps: Step[]; other: string }
  | { type: "bars"; labels: string[]; series: { name: string; values: number[]; tone: Tone | "quiet" }[]; horizontal?: boolean; stacked?: boolean };
/** One part of a slide: a title of its own when it shares the slide, and its share of the width. */
export type Part = Block & { heading?: string; width?: number };
export interface Slide {
  title: string;
  subtitle?: string;
  /** Left out of the PowerPoint file. */
  pdfOnly?: boolean;
  /** Colour band on the left, for an activity's category. */
  color?: string;
  rows: { parts: Part[]; height?: number }[];
}
export interface Report {
  title: string;
  subtitle: string;
  lines: string[];
  church: string;
  /** Written at the foot of every page. */
  footer: string;
  /** A single activity needs no first page. */
  cover: boolean;
  slides: Slide[];
}
export interface Brand {
  main: string;
  accent: string;
  /** PNG or JPEG as a data address. */
  logo: string | null;
}

export const PALETTE = { in: "2563A8", out: "B02A3F", ink: "1F2937", muted: "6B7280", line: "D6DBE3", quiet: "B8C1CC", red: "8E1B2C", band: "EEF1F5", soft: "F4F6F9", result: "FBF1D6", alert: "FBEFF1" } as const;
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

/** Rows cut into pages by the height they need, so a long text never runs off a slide. */
export function pageRows(rows: TableRow[], characters: number[], space: number, unit: { line: number; row: number }): TableRow[][] {
  const pages: TableRow[][] = [[]];
  let left = space;
  for (const row of rows) {
    const height = Math.max(...row.cells.map((cell, index) => linesOf(cell, characters[index]))) * unit.line + unit.row;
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
