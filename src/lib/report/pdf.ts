import "server-only";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { fewSteps, hex, PALETTE, runSteps, toneColor, type Block, type Brand, type Report } from "./model";

const W = 210;
const H = 297;
const M = 14;
const ROOM = W - 2 * M;
const END = H - 18;
const rgb = (color: string): [number, number, number] => [0, 2, 4].map((at) => parseInt(color.slice(at, at + 2), 16)) as [number, number, number];

/** The page's own letters hold European text only: other signs get their nearest equivalent. */
export function plainSigns(text: string): string {
  return text
    .replace(/[\u202f\u2007\u2009]/g, "\u00a0")
    .replace(/\u2212/g, "–")
    .replace(/→/g, "-")
    .replace(/≈\s?/g, "~")
    .replace(/[▲▼●✓✗]\s?/g, "")
    .replace(/[^\n\u0020-\u007e\u00a0-\u00ff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u2013\u2014\u2018-\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]/g, "");
}

/** 1, 2, 2.5 or 5 times a power of ten: the marks of a scale people can read. */
export function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(rough, 1)));
  return ([1, 2, 2.5, 5].find((factor) => factor * power >= rough) ?? 10) * power;
}

/** The report as an A4 PDF: real text that can be searched and copied, page numbers at the foot. */
export function pdfFile(report: Report, brand: Brand, money: (value: number) => string): Uint8Array<ArrayBuffer> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const main = hex(brand.main);
  const accent = hex(brand.accent);
  doc.setProperties({ title: plainSigns(report.title), author: plainSigns(report.church) });
  let y = 0;
  const fill = (color: string) => doc.setFillColor(...rgb(color));
  const write = (text: string, x: number, at: number, size: number, options: { color?: string; bold?: boolean; italic?: boolean; align?: "left" | "right" | "center" } = {}) => {
    doc.setFont("helvetica", options.bold ? "bold" : options.italic ? "italic" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...rgb(options.color ?? PALETTE.ink));
    doc.text(plainSigns(text).replace(/\u00a0/g, " "), x, at, { align: options.align ?? "left" });
  };
  const wrap = (text: string, width: number, size: number, bold = false): string[] => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    return doc.splitTextToSize(plainSigns(text), width) as string[];
  };
  /** The longest beginning of a text that fits. */
  const cut = (text: string, width: number, size: number, bold = false) => {
    const [first, ...others] = wrap(text, width, size, bold);
    return others.length > 0 ? `${first.replace(/\s+$/, "").slice(0, -1)}…` : first;
  };
  const need = (height: number) => {
    if (y + height <= END) return;
    doc.addPage();
    y = 16;
  };

  // First page: a band with the church, the title and the period.
  fill(main);
  doc.rect(0, 0, W, 34, "F");
  fill(accent);
  doc.rect(0, 34, W, 1.2, "F");
  let x = M;
  if (brand.logo) {
    try {
      doc.saveGraphicsState();
      doc.circle(M + 10, 17, 10, null);
      doc.clip();
      doc.discardPath();
      doc.addImage(brand.logo, M, 7, 20, 20);
      doc.restoreGraphicsState();
      x = M + 26;
    } catch {
      // A picture the page cannot hold is left out.
    }
  }
  write(report.church, x, 12, 9.5, { color: "D6DEEA" });
  write(cut(report.title, W - M - x, 17, true), x, 20, 17, { color: "FFFFFF", bold: true });
  let size = 11;
  while (size > 8 && wrap(report.subtitle, W - M - x, size).length > 1) size -= 0.5;
  write(cut(report.subtitle, W - M - x, size), x, 27, size, { color: accent });
  y = 42;
  for (const line of report.lines) for (const part of wrap(line, ROOM, 9)) {
    write(part, M, y, 9, { color: PALETTE.muted });
    y += 4.4;
  }

  const heading = (text: string, size: number, color: string, keep: number) => {
    need(size / 2 + keep);
    y += size / 2.6;
    for (const line of wrap(text, ROOM, size, true)) {
      write(line, M, y, size, { color, bold: true });
      y += size / 2.3;
    }
  };

  const draw = (block: Block) => {
    // Drawn in the PowerPoint file only: here a list of bars says the same.
    if (block.type === "donut" || block.type === "area" || block.type === "ring" || block.type === "contents") return;
    if (block.type === "kpis") {
      const w = (ROOM - 3 * (block.items.length - 1)) / block.items.length;
      need(26);
      block.items.forEach((item, index) => {
        const left = M + index * (w + 3);
        fill(PALETTE.soft);
        doc.rect(left, y, w, 23, "F");
        fill(toneColor(item.tone, brand));
        doc.rect(left, y, 1.2, 23, "F");
        write(cut(item.label, w - 6, 8.5), left + 4, y + 6, 8.5, { color: PALETTE.muted });
        let size = 13;
        while (size > 8 && wrap(item.value, w - 6, size, true).length > 1) size -= 0.5;
        write(item.value, left + 4, y + 12.5, size, { bold: true });
        wrap(item.note, w - 6, 7.5).slice(0, 2).forEach((line, at) => write(line, left + 4, y + 17 + at * 3.3, 7.5, { color: PALETTE.muted }));
      });
      y += 27;
    } else if (block.type === "bullets") {
      for (const text of block.lines) {
        const lines = wrap(text, ROOM - 5, 10);
        need(lines.length * 4.6 + 2);
        write("•", M, y + 3, 10, { color: accent });
        for (const line of lines) {
          write(line, M + 5, y + 3, 10);
          y += 4.6;
        }
        y += 1.6;
      }
    } else if (block.type === "pairs") {
      for (const { label, value, alert } of block.items) {
        const lines = wrap(value, ROOM - 42, 9.5);
        need(lines.length * 4.4 + 1.5);
        write(cut(label, 40, 9.5, true), M, y + 3, 9.5, { bold: true, color: alert ? PALETTE.red : main });
        for (const line of lines) {
          write(line, M + 42, y + 3, 9.5, { color: alert ? PALETTE.red : PALETTE.ink });
          y += 4.4;
        }
        y += 1;
      }
    } else if (block.type === "text") {
      const strong = block.tone === "strong" || block.tone === "alert";
      for (const line of wrap(block.text, ROOM, 9.5, strong)) {
        need(5);
        write(line, M, y + 3, 9.5, { bold: strong, color: block.tone === "alert" ? PALETTE.red : block.tone === "quiet" ? PALETTE.muted : block.tone === "strong" ? main : PALETTE.ink });
        y += 4.5;
      }
      y += 1;
    } else if (block.type === "alert") {
      const lines = wrap(block.text, ROOM - 8, 9.5);
      const height = 9 + lines.length * 4.5;
      need(height + 3);
      fill(PALETTE.alert);
      doc.rect(M, y, ROOM, height, "F");
      fill(PALETTE.red);
      doc.rect(M, y, 1.2, height, "F");
      write(cut(block.title, ROOM - 8, 10, true), M + 5, y + 5.5, 10, { bold: true, color: PALETTE.red });
      lines.forEach((line, at) => write(line, M + 5, y + 10.5 + at * 4.5, 9.5));
      y += height + 3;
    } else if (block.type === "table") {
      const share = block.widths.reduce((sum, width) => sum + width, 0);
      autoTable(doc, {
        startY: y,
        margin: { left: M, right: M, top: 16, bottom: 20 },
        head: [block.head.map(plainSigns)],
        body: block.rows.map((row) =>
          row.cells.map((text, index) => {
            const late = row.style === "late" && index === 0;
            const right = block.align[index] === "right";
            return { content: right ? plainSigns(text).replace(/\u00a0/g, " ") : plainSigns(text), styles: { ...(right ? { overflow: "visible" as const } : {}), textColor: rgb(late || row.red?.includes(index) ? PALETTE.red : PALETTE.ink), ...(late || row.style === "total" || row.style === "result" ? { fontStyle: "bold" as const } : {}), ...(row.style === "total" ? { fillColor: rgb(PALETTE.band) } : row.style === "result" ? { fillColor: rgb(PALETTE.result) } : {}) } };
          }),
        ),
        theme: "grid",
        rowPageBreak: "avoid",
        styles: { font: "helvetica", fontSize: 8.5, cellPadding: { top: 1.4, bottom: 1.4, left: 1.8, right: 1.8 }, lineColor: rgb(PALETTE.line), lineWidth: 0.15, valign: "middle", overflow: "linebreak" },
        headStyles: { fillColor: rgb(main), textColor: 255, fontStyle: "bold" },
        columnStyles: Object.fromEntries(block.widths.map((width, index) => [index, { cellWidth: (width / share) * ROOM, halign: block.align[index], ...(block.small?.includes(index) ? { fontSize: 7.8 } : {}) }])),
        didParseCell: (data) => {
          if (data.section === "head") data.cell.styles.halign = block.align[data.column.index];
        },
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
      if (block.note) draw({ type: "text", text: block.note, tone: "quiet" });
    } else if (block.type === "waterfall") {
      const steps = runSteps(fewSteps(block.steps, block.other));
      const low = Math.min(0, ...steps.flatMap((step) => [step.from, step.to]));
      const high = Math.max(1, ...steps.flatMap((step) => [step.from, step.to]));
      const names = 58;
      const values = 30;
      const room = ROOM - names - values;
      need(steps.length * 6 + 2);
      for (const step of steps) {
        const bold = step.kind === "total";
        write(cut(step.label, names - 2, 8.5, bold), M, y + 4, 8.5, { bold });
        fill(PALETTE.band);
        doc.rect(M + names, y + 2.9, room, 0.2, "F");
        fill(step.kind === "total" ? main : step.kind === "up" ? PALETTE.in : PALETTE.out);
        doc.rect(M + names + ((Math.min(step.from, step.to) - low) / (high - low)) * room, y + 1, Math.max(0.3, (Math.abs(step.to - step.from) / (high - low)) * room), 4, "F");
        write(bold ? money(step.value) : `${step.value >= 0 ? "+" : "−"}${money(Math.abs(step.value))}`, W - M, y + 4, 8.5, { bold, align: "right" });
        y += 6;
      }
      y += 2;
    } else if (block.type === "timeline") {
      const names = 58;
      const room = ROOM - names;
      const head = () => block.months.forEach((month, index) => write(month, M + names + ((index + 0.5) * room) / 12, y + 3, 7.5, { align: "center", color: PALETTE.muted }));
      need(24);
      head();
      y += 5;
      for (const row of block.rows) {
        need(6);
        write(cut(row.label, names - 2, 8.5), M, y + 4, 8.5);
        fill(PALETTE.soft);
        doc.rect(M + names, y + 0.8, room, 4.4, "F");
        fill(hex(row.color));
        doc.rect(M + names + (row.left / 100) * room, y + 0.8, Math.max(1.2, (row.width / 100) * room), 4.4, "F");
        y += 6;
      }
      y += 2;
    } else {
      bars(block);
    }
  };

  const bars = (block: Extract<Block, { type: "bars" }>) => {
    if (block.labels.length === 0) return;
    const totals = block.labels.map((_, index) => block.series.map((series) => series.values[index] ?? 0));
    const max = Math.max(1, ...totals.map((values) => (block.stacked ? values.reduce((sum, value) => sum + Math.max(0, value), 0) : Math.max(...values))));
    if (block.horizontal) {
      const names = 58;
      const room = ROOM - names - 24;
      const thick = block.stacked ? 4 : 3;
      const height = block.stacked ? 6 : block.series.length * thick + 2;
      for (const [index, label] of block.labels.entries()) {
        need(height);
        write(cut(label, names - 2, 8.5), M, y + height / 2 + 1, 8.5);
        let from = M + names;
        block.series.forEach((series, at) => {
          const value = Math.max(0, series.values[index] ?? 0);
          fill(toneColor(series.tone, brand));
          if (value > 0) doc.rect(block.stacked ? from : M + names, block.stacked ? y + 1 : y + at * thick + 0.5, Math.max(0.3, (value / max) * room), block.stacked ? 4 : thick - 0.6, "F");
          if (block.stacked) from += (value / max) * room;
        });
        write(money(block.stacked ? totals[index].reduce((sum, value) => sum + value, 0) : totals[index][0]), W - M, y + height / 2 + 1, 8, { align: "right", color: PALETTE.muted });
        y += height;
      }
      y += 2;
    } else {
      need(64);
      const base = y + 50;
      const slot = (ROOM - 22) / block.labels.length;
      const wide = Math.min(6, (slot * 0.7) / block.series.length);
      const step = niceStep(max / 4);
      const top = Math.max(1, Math.ceil(max / step)) * step;
      for (let mark = 0; mark <= top; mark += step) {
        const at = base - (mark / top) * 46;
        doc.setDrawColor(...rgb(PALETTE.line));
        doc.setLineWidth(0.1);
        doc.line(M + 22, at, W - M, at);
        write(money(mark).replace(/[,.]00/, ""), M + 20, at + 1, 7, { align: "right", color: PALETTE.muted });
      }
      block.labels.forEach((label, index) => {
        const centre = M + 22 + slot * (index + 0.5);
        block.series.forEach((series, at) => {
          const value = Math.max(0, series.values[index] ?? 0);
          fill(toneColor(series.tone, brand));
          if (value > 0) doc.rect(centre + (at - block.series.length / 2) * wide, base - (value / top) * 46, wide - 0.4, (value / top) * 46, "F");
        });
        if (block.labels.length <= 14 || index % Math.ceil(block.labels.length / 14) === 0) write(label, centre, base + 4, 7.5, { align: "center", color: PALETTE.muted });
      });
      y = base + 8;
    }
    if (block.series.length > 1) {
      need(6);
      let left = M;
      for (const series of block.series) {
        fill(toneColor(series.tone, brand));
        doc.rect(left, y + 0.6, 3, 3, "F");
        write(series.name, left + 4.5, y + 3.2, 8, { color: PALETTE.muted });
        left += doc.getTextWidth(plainSigns(series.name)) + 11;
      }
      y += 7;
    }
  };

  if (report.facts) draw({ type: "kpis", items: report.facts.map((fact, index) => ({ label: fact.label, value: fact.value, note: "", tone: (["main", "out", "in", "accent"] as const)[index % 4] })) });
  for (const slide of report.slides.filter((row) => !row.slideOnly)) {
    // A short table is not cut in two when it fits on the next page.
    const parts = slide.rows.filter((row) => row.only !== "slides").flatMap((row) => row.parts).filter((part) => !part.slideOnly);
    const [only, ...others] = parts;
    heading(slide.title, 13, main, only.type === "table" && others.length === 0 && only.rows.length <= 14 ? 22 + only.rows.length * 7 : 24);
    fill(accent);
    doc.rect(M, y - 2.6, 18, 0.6, "F");
    y += 1.5;
    for (const text of [slide.headline, slide.subtitle]) {
      if (!text) continue;
      for (const line of wrap(text, ROOM, 9)) {
        write(line, M, y + 2, 9, { color: PALETTE.muted });
        y += 4.4;
      }
      y += 1;
    }
    for (const part of parts) {
      if (part.heading) heading(part.heading, 10.5, PALETTE.ink, 14);
      draw(part);
    }
    y += 3;
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...rgb(PALETTE.line));
    doc.setLineWidth(0.2);
    doc.line(M, H - 13, W - M, H - 13);
    write(cut(report.footer, ROOM - 20, 8), M, H - 8.5, 8, { color: PALETTE.muted });
    write(`${page} / ${pages}`, W - M, H - 8.5, 8, { align: "right", color: PALETTE.muted });
  }
  return new Uint8Array(doc.output("arraybuffer"));
}
