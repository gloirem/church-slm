import type { ReactNode } from "react";
import { Icon, type IconName } from "./icon";

/**
 * Charts drawn on the server as plain SVG and HTML: nothing to download, nothing
 * to run in the browser, so a dashboard appears with the page. Colours come
 * from the `--chart-*` tokens of the staff area. Every mark carries its value
 * as a tooltip, and every chart has a text alternative.
 */
const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const W = 640;
const H = 240;
const PAD = { top: 14, right: 10, bottom: 30, left: 52 };

/** A "nice" upper bound and four steps for an axis that starts at zero. */
export function axisTicks(max: number): number[] {
  if (!(max > 0)) return [0, 1];
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? rough;
  const count = Math.ceil(max / step);
  return Array.from({ length: count + 1 }, (_, i) => Math.round(i * step * 100) / 100);
}

/** Stable id for SVG gradients: the same chart drawn twice shares the same definition, which is harmless. */
function gid(label: string, k: number): string {
  let hash = 0;
  for (const char of label) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return `g${Math.abs(hash).toString(36)}-${k}`;
}

/**
 * A smooth line through the points that never overshoots them (monotone cubic):
 * curves like the reference designs, without inventing a dip below zero.
 */
export function smoothPath(points: [number, number][]): string {
  if (points.length === 0) return "";
  if (points.length < 3) return `M${points.map(([x, y]) => `${x},${y}`).join(" L")}`;
  const n = points.length;
  const dx = points.slice(1).map(([x], i) => x - points[i][0]);
  const slope = points.slice(1).map(([, y], i) => (y - points[i][1]) / (dx[i] || 1));
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    return slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  });
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const h = dx[i] / 3;
    d += ` C${x0 + h},${y0 + tangent[i] * h} ${x1 - h},${y1 - tangent[i + 1] * h} ${x1},${y1}`;
  }
  return d;
}

function Frame({ label, ticks, format, children, defs }: { label: string; ticks: number[]; format: (n: number) => string; children: ReactNode; defs?: ReactNode }) {
  const top = ticks[ticks.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="chart h-auto w-full overflow-visible">
      {defs && <defs>{defs}</defs>}
      {ticks.map((tick) => {
        const y = PAD.top + (H - PAD.top - PAD.bottom) * (1 - tick / top);
        return (
          <g key={tick}>
            <line className="chart-grid" x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} stroke="var(--chart-grid, var(--color-neutral-200))" strokeWidth="1" strokeDasharray={tick === 0 ? undefined : "3 5"} />
            <text x={PAD.left - 10} y={y + 4} textAnchor="end" fontSize="11" fill="var(--chart-axis, var(--color-neutral-500))">
              {format(tick)}
            </text>
          </g>
        );
      })}
      {children}
    </svg>
  );
}

/** Which labels to print along the bottom: about six, always the last, never two on top of each other. */
function shownLabels(count: number): Set<number> {
  const every = Math.max(1, Math.ceil(count / 6));
  const shown = new Set<number>();
  for (let i = 0; i < count; i += every) shown.add(i);
  if (count > 0) {
    for (const i of [...shown]) if (i !== count - 1 && count - 1 - i < every * 0.75) shown.delete(i);
    shown.add(count - 1);
  }
  return shown;
}

function Swatches({ names, colors }: { names: string[]; colors: string[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-neutral-600">
      {names.map((name, k) => (
        <li key={name} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: colors[k % colors.length] }} />
          {name}
        </li>
      ))}
    </ul>
  );
}

export function Legend({ items }: { items: string[] }) {
  return <Swatches names={items} colors={COLORS} />;
}

/** Two rounded bars side by side per label (income and expenses, actual and budget). */
export function BarPairs({ label, data, names, format }: { label: string; data: { label: string; a: number; b: number }[]; names: [string, string]; format: (n: number) => string }) {
  const ticks = axisTicks(Math.max(1, ...data.flatMap((d) => [d.a, d.b])));
  const top = ticks[ticks.length - 1];
  const inner = { w: W - PAD.left - PAD.right, h: H - PAD.top - PAD.bottom };
  const slot = inner.w / Math.max(1, data.length);
  const bar = Math.min(18, slot * 0.3);
  const colors = [COLORS[0], COLORS[1]];
  const shown = shownLabels(data.length);
  return (
    <div className="flex flex-col gap-3">
      <Frame
        label={label}
        ticks={ticks}
        format={format}
        defs={colors.map((color, k) => (
          <linearGradient key={k} id={gid(label, k)} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="1" />
            <stop offset="100%" stopColor={color} stopOpacity="0.55" />
          </linearGradient>
        ))}
      >
        {data.map((d, index) => {
          const x = PAD.left + slot * index + slot / 2;
          return (
            <g key={`${d.label}-${index}`}>
              {([d.a, d.b] as const).map((value, k) => {
                const h = Math.max(value > 0 ? 3 : 0, (inner.h * value) / top);
                return (
                  <rect key={k} className="chart-bar" x={x + (k === 0 ? -bar - 2 : 2)} y={PAD.top + inner.h - h} width={bar} height={h} rx={Math.min(bar / 2, 7)} fill={`url(#${gid(label, k)})`}>
                    <title>{`${d.label} · ${names[k]} : ${format(value)}`}</title>
                  </rect>
                );
              })}
              {shown.has(index) && (
                <text x={x} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--chart-axis, var(--color-neutral-500))">
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </Frame>
      <Swatches names={names} colors={colors} />
    </div>
  );
}

/** One or two smooth curves over time, each with a fill that fades into the background. A `dashed` series is a plain dashed line; `endLabels={false}` leaves out the value written at the end. */
export function AreaLines({ label, labels, series, format, endLabels = true }: { label: string; labels: string[]; series: { name: string; values: number[]; dashed?: boolean }[]; format: (n: number) => string; endLabels?: boolean }) {
  const ticks = axisTicks(Math.max(1, ...series.flatMap((s) => s.values)));
  const top = ticks[ticks.length - 1];
  const inner = { w: W - PAD.left - PAD.right, h: H - PAD.top - PAD.bottom };
  const x = (i: number) => PAD.left + (labels.length <= 1 ? inner.w / 2 : (inner.w * i) / (labels.length - 1));
  const y = (v: number) => PAD.top + inner.h * (1 - v / top);
  const colors = series.map((_, k) => COLORS[k % COLORS.length]);
  const shown = shownLabels(labels.length);
  const dots = labels.length <= 16;
  return (
    <div className="flex flex-col gap-3">
      <Frame
        label={label}
        ticks={ticks}
        format={format}
        defs={colors.map((color, k) => (
          <linearGradient key={k} id={gid(label, k)} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.32" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        ))}
      >
        {series.map((s, k) => {
          const points = s.values.map((v, i) => [x(i), y(v)] as [number, number]);
          const line = smoothPath(points);
          const last = points[points.length - 1];
          return (
            <g key={s.name}>
              {!s.dashed && <path className="chart-area" d={`${line} L${x(s.values.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={`url(#${gid(label, k)})`} />}
              <path className={s.dashed ? undefined : "chart-line"} d={line} fill="none" stroke={colors[k]} strokeWidth={s.dashed ? 2 : 3} strokeDasharray={s.dashed ? "6 5" : undefined} strokeLinejoin="round" strokeLinecap="round" />
              {s.values.map((v, i) =>
                dots || i === s.values.length - 1 ? (
                  <circle key={i} className="chart-dot" cx={x(i)} cy={y(v)} r={i === s.values.length - 1 ? 5 : 3} fill="var(--color-neutral-0)" stroke={colors[k]} strokeWidth="2.5">
                    <title>{`${labels[i]} · ${s.name} : ${format(v)}`}</title>
                  </circle>
                ) : (
                  <circle key={i} cx={x(i)} cy={y(v)} r="8" fill="transparent">
                    <title>{`${labels[i]} · ${s.name} : ${format(v)}`}</title>
                  </circle>
                ),
              )}
              {last && endLabels && (
                <g>
                  <rect x={last[0] - 26} y={last[1] - 30} width="52" height="20" rx="10" fill={colors[k]} />
                  <text x={last[0]} y={last[1] - 16} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--chart-on, #ffffff)">
                    {format(s.values[s.values.length - 1])}
                  </text>
                </g>
              )}
            </g>
          );
        })}
        {labels.map((text, i) =>
          shown.has(i) ? (
            <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"} fontSize="11" fill="var(--chart-axis, var(--color-neutral-500))">
              {text}
            </text>
          ) : null,
        )}
      </Frame>
      <Swatches names={series.map((s) => s.name)} colors={colors} />
    </div>
  );
}

/** Shares of a whole as a thick ring with rounded ends; the legend carries each value. At most five slices; the rest are grouped by the caller. */
export function Donut({ label, slices, format, centre }: { label: string; slices: { label: string; value: number }[]; format: (n: number) => string; centre?: string }) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const R = 15.915; // circumference 100
  const gap = slices.filter((slice) => slice.value > 0).length > 1 ? 2.2 : 0;
  const offsets = slices.map((_, index) => slices.slice(0, index).reduce((sum, slice) => sum + (total > 0 ? (slice.value * 100) / total : 0), 0));
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 42 42" role="img" aria-label={label} className="size-44 shrink-0">
        <circle cx="21" cy="21" r={R} fill="none" stroke="var(--chart-track, var(--color-neutral-100))" strokeWidth="5" />
        {slices.map((slice, index) => {
          const share = total > 0 ? (slice.value * 100) / total : 0;
          const shown = Math.max(0, share - gap);
          return shown > 0 ? (
            <circle key={slice.label} className="chart-arc" cx="21" cy="21" r={R} fill="none" stroke={COLORS[index % COLORS.length]} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${shown} ${100 - shown}`} strokeDashoffset={25 - offsets[index] - gap / 2}>
              <title>{`${slice.label} : ${format(slice.value)}`}</title>
            </circle>
          ) : null;
        })}
        {centre && (
          <text x="21" y="23" textAnchor="middle" fontSize="6" fontWeight="700" fill="var(--color-neutral-900)">
            {centre}
          </text>
        )}
      </svg>
      <ul className="flex min-w-40 flex-1 flex-col gap-2 text-body-sm">
        {slices.map((slice, index) => (
          <li key={slice.label} className="flex items-center justify-between gap-3 rounded-xl bg-neutral-50/70 px-3 py-2">
            <span className="flex min-w-0 items-center gap-2 text-neutral-700">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: COLORS[index % COLORS.length] }} />
              <span className="truncate">{slice.label}</span>
            </span>
            <span className="shrink-0 font-semibold text-neutral-900 tabular-nums">
              {format(slice.value)}
              {total > 0 && <span className="font-normal text-neutral-500"> · {Math.round((slice.value * 100) / total)} %</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A ranked list with a rounded bar behind each value. `of` draws a second, lighter bar (a budget, a target). */
export function HBars({ rows, format }: { rows: { label: string; value: number; of?: number; hint?: string }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...rows.flatMap((row) => [row.value, row.of ?? 0]));
  return (
    <ul className="flex flex-col gap-3.5">
      {rows.map((row, index) => (
        <li key={`${row.label}-${index}`} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3 text-body-sm">
            <span className="min-w-0 truncate font-medium text-neutral-700">{row.label}</span>
            <span className="shrink-0 font-semibold text-neutral-900 tabular-nums">
              {format(row.value)}
              {row.hint && <span className="font-normal text-neutral-500"> · {row.hint}</span>}
            </span>
          </div>
          <div className="relative h-2.5 overflow-hidden rounded-full" style={{ background: "var(--chart-track, var(--color-neutral-100))" }}>
            {row.of !== undefined && <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(row.of * 100) / max}%`, background: "color-mix(in srgb, var(--chart-3) 35%, transparent)" }} />}
            <span className="chart-hbar absolute inset-y-0 left-0 rounded-full" style={{ width: `${(row.value * 100) / max}%`, background: `linear-gradient(90deg, color-mix(in srgb, ${COLORS[index % 2]} 70%, #ffffff), ${COLORS[index % 2]})` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** One share as a ring with its percentage in the middle (readers active out of enrolled, objectives achieved…). */
export function Ring({ label, value, of, caption, color = 1, size = "md" }: { label: string; value: number; of: number; caption?: string; color?: number; size?: "sm" | "md" }) {
  const share = of > 0 ? Math.max(0, Math.min(100, (value * 100) / of)) : 0;
  const R = 15.915;
  return (
    <figure className="flex flex-col items-center gap-2 text-center">
      <svg viewBox="0 0 42 42" role="img" aria-label={`${label} : ${Math.round(share)} %`} className={size === "sm" ? "size-24" : "size-32"}>
        <circle cx="21" cy="21" r={R} fill="none" stroke="var(--chart-track, var(--color-neutral-100))" strokeWidth="4" />
        {share > 0 && (
          <circle className="chart-arc" cx="21" cy="21" r={R} fill="none" stroke={COLORS[color % COLORS.length]} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${share} ${100 - share}`} strokeDashoffset="25" />
        )}
        <text x="21" y="23.2" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="var(--color-neutral-900)">
          {Math.round(share)}%
        </text>
      </svg>
      <figcaption className="flex flex-col">
        <span className="text-body-sm font-semibold text-neutral-800">{label}</span>
        {caption && <span className="text-caption text-neutral-500">{caption}</span>}
      </figcaption>
    </figure>
  );
}

/** A half-circle gauge made of ticks, filled up to the share (a score out of 100, a budget used). */
export function Gauge({ label, value, of, caption }: { label: string; value: number; of: number; caption?: string }) {
  const share = of > 0 ? Math.max(0, Math.min(1, value / of)) : 0;
  const ticks = 36;
  return (
    <figure className="flex flex-col items-center gap-1 text-center">
      <svg viewBox="0 0 200 112" role="img" aria-label={`${label} : ${Math.round(share * 100)} %`} className="h-auto w-full max-w-60">
        {Array.from({ length: ticks + 1 }, (_, i) => {
          const angle = Math.PI * (1 - i / ticks);
          const inner = 70;
          const outer = 92;
          const on = i / ticks <= share && share > 0;
          return (
            <line key={i} x1={100 + inner * Math.cos(angle)} y1={102 - inner * Math.sin(angle)} x2={100 + outer * Math.cos(angle)} y2={102 - outer * Math.sin(angle)} stroke={on ? `color-mix(in srgb, var(--chart-1) ${55 + (45 * i) / ticks}%, var(--chart-2))` : "var(--chart-track, var(--color-neutral-100))"} strokeWidth="4.5" strokeLinecap="round" />
          );
        })}
        <text x="100" y="96" textAnchor="middle" fontSize="30" fontWeight="800" fill="var(--color-neutral-900)">
          {Math.round(share * 100)}%
        </text>
      </svg>
      <figcaption className="flex flex-col">
        <span className="text-body-sm font-semibold text-neutral-800">{label}</span>
        {caption && <span className="text-caption text-neutral-500">{caption}</span>}
      </figcaption>
    </figure>
  );
}

/** A small trend line for inside a figure tile. */
export function Sparkline({ values, color = 0, label }: { values: number[]; color?: number; label: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const points = values.map((v, i) => [(100 * i) / (values.length - 1), 28 - (24 * (v - min)) / span] as [number, number]);
  const line = smoothPath(points);
  const id = gid(label, 9);
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" role="img" aria-label={label} className="h-10 w-full">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={COLORS[color % COLORS.length]} stopOpacity="0.35" />
          <stop offset="100%" stopColor={COLORS[color % COLORS.length]} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L100,30 L0,30 Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={COLORS[color % COLORS.length]} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
    </svg>
  );
}

/** Amount and currency apart ("304 511" big, "USD" small), so a figure never breaks inside a word. */
export function splitAmount(value: string): { amount: string; currency: string | null; before: boolean } {
  const after = value.match(/^(.*\d)[\s\u00a0\u202f]+([A-Z]{3})$/);
  if (after) return { amount: after[1], currency: after[2], before: false };
  const before = value.match(/^([A-Z]{3})[\s\u00a0\u202f]+(.*\d)$/);
  if (before) return { amount: before[2], currency: before[1], before: true };
  return { amount: value, currency: null, before: false };
}

function KpiValue({ value }: { value: string | null }) {
  if (value === null) {
    return (
      <dd className="font-display text-display-sm font-bold text-neutral-500">
        <span className="font-normal">—</span>
      </dd>
    );
  }
  const { amount, currency, before } = splitAmount(value);
  const plain = currency === null && /[A-Za-z]/.test(value);
  const size = currency ? "kpi-money" : plain ? "text-h2 break-words" : amount.length > 9 ? "text-h2 whitespace-nowrap" : "text-display-sm whitespace-nowrap";
  const unit = currency && <span className="kpi-unit font-semibold tracking-normal text-neutral-500">{currency}</span>;
  return (
    <dd className={`flex min-w-0 items-baseline gap-x-1.5 font-display font-bold tracking-tight text-neutral-900 tabular-nums ${size}`}>
      {before && unit}
      <span>{amount}</span>
      {!before && unit}
    </dd>
  );
}

/** A key figure in a soft coloured tile, with an optional status line and trend. */
export function Kpi({ label, value, note, tone = "neutral", trend, trendColor = 0, icon }: { label: string; value: string | null; note?: string; tone?: "neutral" | "good" | "warn" | "bad"; trend?: number[]; trendColor?: number; icon?: IconName }) {
  const tones = { neutral: "text-neutral-700", good: "text-success-ink", warn: "text-warning-ink", bad: "text-danger-ink" };
  const marks = { neutral: "", good: "▲ ", warn: "● ", bad: "▼ " };
  return (
    <div className="kpi relative flex min-w-0 flex-col gap-1.5 overflow-hidden rounded-[20px] p-4 md:p-5">
      {icon && (
        <span aria-hidden="true" className="kpi-icon absolute top-4 right-4 flex size-10 items-center justify-center rounded-2xl">
          <Icon name={icon} className="size-5" />
        </span>
      )}
      <dt className={`text-body-sm font-medium text-neutral-700 ${icon ? "pr-12" : ""}`}>{label}</dt>
      <KpiValue value={value} />
      {trend && trend.length > 1 && (
        <dd className="-mx-1">
          <Sparkline values={trend} label={label} color={trendColor} />
        </dd>
      )}
      {note && <dd className={`kpi-note w-max max-w-full truncate rounded-full px-2.5 py-0.5 text-caption font-semibold shadow-sm ${tones[tone]}`}>{marks[tone]}{note}</dd>}
    </div>
  );
}
