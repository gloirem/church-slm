import type { ReactNode } from "react";

/**
 * Charts drawn on the server as plain SVG and HTML: nothing to download, nothing
 * to run in the browser, so a dashboard appears with the page. Colours come
 * from the `--chart-*` tokens of the staff area. Every mark carries its value
 * as a tooltip, and every chart has a text alternative.
 */
const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const W = 640;
const H = 240;
const PAD = { top: 12, right: 8, bottom: 28, left: 52 };

/** A "nice" upper bound and four steps for an axis that starts at zero. */
export function axisTicks(max: number): number[] {
  if (!(max > 0)) return [0, 1];
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? rough;
  const count = Math.ceil(max / step);
  return Array.from({ length: count + 1 }, (_, i) => Math.round(i * step * 100) / 100);
}

function Frame({ label, ticks, format, children }: { label: string; ticks: number[]; format: (n: number) => string; children: ReactNode }) {
  const top = ticks[ticks.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full">
      {ticks.map((tick) => {
        const y = PAD.top + (H - PAD.top - PAD.bottom) * (1 - tick / top);
        return (
          <g key={tick}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} stroke="var(--color-neutral-200)" strokeWidth="1" />
            <text x={PAD.left - 8} y={y + 4} textAnchor="end" fontSize="11" fill="var(--color-neutral-600)">
              {format(tick)}
            </text>
          </g>
        );
      })}
      {children}
    </svg>
  );
}

export function Legend({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-neutral-600">
      {items.map((item, index) => (
        <li key={item} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: COLORS[index % COLORS.length] }} />
          {item}
        </li>
      ))}
    </ul>
  );
}

/** Two bars side by side per label (income and expenses, actual and budget). */
export function BarPairs({ label, data, names, format }: { label: string; data: { label: string; a: number; b: number }[]; names: [string, string]; format: (n: number) => string }) {
  const ticks = axisTicks(Math.max(1, ...data.flatMap((d) => [d.a, d.b])));
  const top = ticks[ticks.length - 1];
  const inner = { w: W - PAD.left - PAD.right, h: H - PAD.top - PAD.bottom };
  const slot = inner.w / Math.max(1, data.length);
  const bar = Math.min(22, slot * 0.32);
  return (
    <div className="flex flex-col gap-2">
      <Frame label={label} ticks={ticks} format={format}>
        {data.map((d, index) => {
          const x = PAD.left + slot * index + slot / 2;
          return (
            <g key={d.label}>
              {([d.a, d.b] as const).map((value, k) => {
                const h = (inner.h * value) / top;
                return (
                  <rect key={k} x={x + (k === 0 ? -bar - 1 : 1)} y={PAD.top + inner.h - h} width={bar} height={Math.max(0, h)} rx="3" fill={COLORS[k === 0 ? 0 : 2]}>
                    <title>{`${d.label} · ${names[k]} : ${format(value)}`}</title>
                  </rect>
                );
              })}
              <text x={x} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--color-neutral-600)">
                {d.label}
              </text>
            </g>
          );
        })}
      </Frame>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-neutral-600">
        {names.map((name, k) => (
          <li key={name} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: COLORS[k === 0 ? 0 : 2] }} />
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One or two lines over time with a soft fill under each. */
export function AreaLines({ label, labels, series, format }: { label: string; labels: string[]; series: { name: string; values: number[] }[]; format: (n: number) => string }) {
  const ticks = axisTicks(Math.max(1, ...series.flatMap((s) => s.values)));
  const top = ticks[ticks.length - 1];
  const inner = { w: W - PAD.left - PAD.right, h: H - PAD.top - PAD.bottom };
  const x = (i: number) => PAD.left + (labels.length <= 1 ? inner.w / 2 : (inner.w * i) / (labels.length - 1));
  const y = (v: number) => PAD.top + inner.h * (1 - v / top);
  const every = Math.ceil(labels.length / 6);
  return (
    <div className="flex flex-col gap-2">
      <Frame label={label} ticks={ticks} format={format}>
        {series.map((s, k) => {
          const points = s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
          return (
            <g key={s.name}>
              <polygon points={`${x(0)},${y(0)} ${points} ${x(s.values.length - 1)},${y(0)}`} fill={COLORS[k === 0 ? 0 : 2]} opacity="0.14" />
              <polyline points={points} fill="none" stroke={COLORS[k === 0 ? 0 : 2]} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              {s.values.map((v, i) => (
                <circle key={i} cx={x(i)} cy={y(v)} r={i === s.values.length - 1 ? 4 : 2.5} fill={COLORS[k === 0 ? 0 : 2]}>
                  <title>{`${labels[i]} · ${s.name} : ${format(v)}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
        {labels.map((text, i) =>
          i % every === 0 || i === labels.length - 1 ? (
            <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"} fontSize="11" fill="var(--color-neutral-600)">
              {text}
            </text>
          ) : null,
        )}
      </Frame>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-neutral-600">
        {series.map((s, k) => (
          <li key={s.name} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: COLORS[k === 0 ? 0 : 2] }} />
            {s.name}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Shares of a whole, with the legend carrying each value. At most five slices; the rest are grouped by the caller. */
export function Donut({ label, slices, format, centre }: { label: string; slices: { label: string; value: number }[]; format: (n: number) => string; centre?: string }) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const R = 15.915; // circumference 100
  const offsets = slices.map((_, index) => slices.slice(0, index).reduce((sum, slice) => sum + (total > 0 ? (slice.value * 100) / total : 0), 0));
  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 42 42" role="img" aria-label={label} className="size-40 shrink-0">
        <circle cx="21" cy="21" r={R} fill="none" stroke="var(--color-neutral-100)" strokeWidth="6" />
        {slices.map((slice, index) => {
          const share = total > 0 ? (slice.value * 100) / total : 0;
          return (
            <circle key={slice.label} cx="21" cy="21" r={R} fill="none" stroke={COLORS[index % COLORS.length]} strokeWidth="6" strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={25 - offsets[index]}>
              <title>{`${slice.label} : ${format(slice.value)}`}</title>
            </circle>
          );
        })}
        {centre && (
          <text x="21" y="22.5" textAnchor="middle" fontSize="4.6" fontWeight="600" fill="var(--color-neutral-900)">
            {centre}
          </text>
        )}
      </svg>
      <ul className="flex min-w-40 flex-1 flex-col gap-1.5 text-body-sm">
        {slices.map((slice, index) => (
          <li key={slice.label} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2 text-neutral-700">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-sm" style={{ background: COLORS[index % COLORS.length] }} />
              <span className="truncate">{slice.label}</span>
            </span>
            <span className="shrink-0 font-medium text-neutral-900 tabular-nums">
              {format(slice.value)}
              {total > 0 && <span className="font-normal text-neutral-600"> · {Math.round((slice.value * 100) / total)} %</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A ranked list with a bar behind each value. `of` draws a second, lighter bar (a budget, a target). */
export function HBars({ rows, format }: { rows: { label: string; value: number; of?: number; hint?: string }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...rows.flatMap((row) => [row.value, row.of ?? 0]));
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => (
        <li key={row.label} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-body-sm">
            <span className="min-w-0 truncate text-neutral-700">{row.label}</span>
            <span className="shrink-0 font-medium text-neutral-900 tabular-nums">
              {format(row.value)}
              {row.hint && <span className="font-normal text-neutral-600"> · {row.hint}</span>}
            </span>
          </div>
          <div className="relative h-2 overflow-hidden rounded-full bg-neutral-100">
            {row.of !== undefined && <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(row.of * 100) / max}%`, background: "var(--chart-5)" }} />}
            <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(row.value * 100) / max}%`, background: "var(--chart-2)" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A key figure with an optional status line under it. */
export function Kpi({ label, value, note, tone = "neutral" }: { label: string; value: string | null; note?: string; tone?: "neutral" | "good" | "warn" | "bad" }) {
  const tones = { neutral: "bg-neutral-100 text-neutral-700", good: "bg-success-soft text-success-ink", warn: "bg-warning-soft text-warning-ink", bad: "bg-danger-soft text-danger-ink" };
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-neutral-200 bg-neutral-0 p-4">
      <dt className="text-body-sm text-neutral-600">{label}</dt>
      <dd className={`font-display font-semibold break-words text-neutral-900 tabular-nums ${/[A-Za-z]/.test(value ?? "") || (value ?? "").length > 7 ? "text-h3" : "text-h1"}`}>{value ?? <span className="font-normal text-neutral-500">—</span>}</dd>
      {note && <dd className={`w-max max-w-full truncate rounded-full px-2 py-0.5 text-caption font-semibold ${tones[tone]}`}>{note}</dd>}
    </div>
  );
}
