import type { TitheView } from "./direction";

/** Charts of the leadership's dashboard, drawn on the server. Wide ones slide sideways on a phone rather than shrink. */
const W = 1080;
const L = 52;
const R = 12;
const AXIS = "var(--chart-axis, var(--color-neutral-500))";
const GRID = "var(--chart-grid, var(--color-neutral-200))";
const INK = "var(--color-neutral-900)";
const SURFACE = "var(--color-neutral-0)";
const HALO = { paintOrder: "stroke", stroke: SURFACE, strokeWidth: 4, strokeLinejoin: "round" } as const;
const GOOD = "var(--color-success)";
const BAD = "var(--color-danger)";
const QUIET = "var(--color-neutral-400)";
const TREND = "var(--chart-5)";

function nice(value: number): number {
  if (!(value > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const n = value / power;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * power;
}

export interface TitheWords {
  chart: string;
  gaps: string;
  forecast: string;
  average: string;
  running: string;
  /** Full sentence of a month, for the tooltip. */
  month: (index: number) => string;
  forecastMonth: (index: number) => string;
}

/** Tithes month by month: green above the average, red below, grey while the month runs; then the trend and the six months ahead. */
export function TitheChart({ view, names, short, words }: { view: TitheView; names: (index: number) => string; short: (value: number) => string; words: TitheWords }) {
  const { values, average, running, trend } = view;
  const count = trend ? Math.max(12, trend.months[5].index + 1) : 12;
  const top = 28;
  const height = 270;
  const inner = height - top - 26;
  const slot = (W - L - R) / count;
  const bar = Math.min(40, slot * 0.62);
  const max = 4 * nice((Math.max(1, average, ...values, ...(trend ? trend.months.map((month) => month.value + trend.spread) : [])) * 1.1) / 4);
  const x = (index: number) => L + slot * index + slot / 2;
  const y = (value: number) => top + inner - (inner * Math.max(0, value)) / max;
  const tone = (index: number) => (!average || index === running ? QUIET : values[index] >= average ? GOOD : BAD);
  const line = (index: number) => Math.max(0, trend ? trend.slope * index + trend.base : 0);
  const ahead = trend ? trend.months[0].index : -1;

  const gaps = values.map((value) => (average && value ? value - average : 0));
  const mid = 68;
  const scale = (mid - 32) / Math.max(1, ...gaps.map(Math.abs));

  return (
    <div className="flex flex-col gap-4 overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={words.chart} className="chart h-auto w-full min-w-[760px]">
        {[0, 1, 2, 3, 4].map((step) => (
          <g key={step}>
            <line x1={L} x2={W - R} y1={y((max * step) / 4)} y2={y((max * step) / 4)} stroke={GRID} strokeDasharray={step === 0 ? undefined : "3 5"} />
            <text x={L - 8} y={y((max * step) / 4) + 4} textAnchor="end" fontSize="12" fill={AXIS}>{short((max * step) / 4)}</text>
          </g>
        ))}
        {trend && (
          <g>
            <rect x={L + slot * ahead} y={top} width={slot * 6} height={inner} fill="var(--color-neutral-500)" opacity="0.08" rx="8" />
            <text x={L + slot * ahead + 8} y={top + 15} fontSize="12" fontWeight="600" fill={AXIS}>{words.forecast}</text>
          </g>
        )}
        {values.map((value, index) => {
          const h = (inner * value) / max;
          return (
            <g key={index}>
              {h > 0 && <rect x={x(index) - bar / 2} y={y(value)} width={bar} height={h} rx={Math.min(5, h)} fill={tone(index)} opacity={index === running ? 0.45 : 1} />}
            </g>
          );
        })}
        {average > 0 && <line x1={L} x2={W - R} y1={y(average)} y2={y(average)} stroke={INK} strokeWidth="1.5" strokeDasharray="6 4" />}
        {trend && (
          <g>
            <polygon points={[...trend.months.map((month) => `${x(month.index)},${y(month.value + trend.spread)}`), ...[...trend.months].reverse().map((month) => `${x(month.index)},${y(month.value - trend.spread)}`)].join(" ")} fill={TREND} opacity="0.18" />
            <line x1={x(trend.first)} y1={y(line(trend.first))} x2={x(ahead)} y2={y(line(ahead))} stroke={TREND} strokeWidth="2" />
            <line x1={x(ahead)} y1={y(line(ahead))} x2={x(ahead + 5)} y2={y(line(ahead + 5))} stroke={TREND} strokeWidth="2.5" strokeDasharray="7 5" />
            {trend.months.map((month) => (
              <g key={month.index}>
                <circle cx={x(month.index)} cy={y(month.value)} r="5" fill={SURFACE} stroke={TREND} strokeWidth="2.5" />
                <text x={x(month.index)} y={y(month.value + trend.spread) - 8} textAnchor="middle" fontSize="12" fontWeight="700" fill={INK} style={HALO}>≈ {short(month.value)}</text>
              </g>
            ))}
          </g>
        )}
        {values.map((value, index) => (value > 0 && !(trend && index === running) ? <text key={index} x={x(index)} y={y(value) - 8} textAnchor="middle" fontSize="12" fontWeight="600" fill={INK} style={HALO}>{short(value)}</text> : null))}
        {Array.from({ length: count }, (_, index) => (
          <g key={index}>
            <text x={x(index)} y={height - 7} textAnchor="middle" fontSize="12" fill={AXIS} fontStyle={trend && index >= ahead ? "italic" : undefined}>{names(index)}</text>
            <rect x={L + slot * index} y={0} width={slot} height={height} fill="transparent">
              <title>{trend && index >= ahead ? words.forecastMonth(index) : words.month(index)}</title>
            </rect>
          </g>
        ))}
      </svg>
      {average > 0 && (
        <figure className="flex min-w-[760px] flex-col gap-1">
          <figcaption className="text-body-sm font-semibold text-neutral-900">{words.gaps}</figcaption>
          <svg viewBox={`0 0 ${W} ${mid * 2}`} role="img" aria-label={words.gaps} className="chart h-auto w-full">
            <line x1={L} x2={W - R} y1={mid} y2={mid} stroke={INK} strokeWidth="1.5" strokeDasharray="6 4" />
            <text x={L - 8} y={mid + 4} textAnchor="end" fontSize="12" fill={AXIS}>{words.average}</text>
            {gaps.map((gap, index) => {
              if (!gap) return null;
              const h = Math.max(2, Math.abs(gap) * scale);
              const up = gap >= 0;
              const label = up ? mid - h - 17 : mid + h + 14;
              const ink = index === running ? AXIS : up ? "var(--color-success-ink)" : "var(--color-danger-ink)";
              return (
                <g key={index}>
                  <rect x={x(index) - bar / 2} y={up ? mid - h : mid} width={bar} height={h} rx="3" fill={tone(index)} opacity={index === running ? 0.45 : 1} />
                  <text x={x(index)} y={label} textAnchor="middle" fontSize="12" fontWeight="700" fill={ink} style={HALO}>{up ? "▲ +" : "▼ −"}{short(Math.abs(gap))}</text>
                  <text x={x(index)} y={label + 13} textAnchor="middle" fontSize="12" fill={ink} style={HALO}>{index === running ? words.running : `${up ? "+" : "−"}${Math.abs(Math.round((gap / average) * 100))} %`}</text>
                </g>
              );
            })}
          </svg>
        </figure>
      )}
    </div>
  );
}

/** Money held at the end of each month; may go below zero. */
export function BalanceChart({ values, names, short, label, last }: { values: number[]; names: string[]; short: (value: number) => string; label: string; last: string }) {
  const width = 640;
  const height = 240;
  const top = 26;
  const inner = height - top - 28;
  const slot = (width - L - R) / 12;
  const step = nice((Math.max(0, ...values) - Math.min(0, ...values)) / 4 || 1);
  const low = Math.floor(Math.min(0, ...values) / step) * step;
  const high = Math.max(low + step, Math.ceil(Math.max(0, ...values) / step) * step);
  const x = (index: number) => L + slot * (index + 0.5);
  const y = (value: number) => top + inner - ((value - low) / (high - low)) * inner;
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, index) => low + index * step);
  const end = values.length - 1;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="chart h-auto w-full">
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={L} x2={width - R} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? AXIS : GRID} strokeDasharray={tick === 0 ? undefined : "3 5"} />
          <text x={L - 8} y={y(tick) + 4} textAnchor="end" fontSize="11" fill={AXIS}>{short(tick)}</text>
        </g>
      ))}
      <path d={values.map((value, index) => `${index ? "L" : "M"}${x(index).toFixed(1)},${y(value).toFixed(1)}`).join("")} fill="none" stroke="var(--chart-1)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {values.map((value, index) => (
        <circle key={index} cx={x(index)} cy={y(value)} r="4" fill={SURFACE} stroke="var(--chart-1)" strokeWidth="2.5">
          <title>{`${names[index]} : ${short(value)}`}</title>
        </circle>
      ))}
      {names.map((name, index) => (index % 2 === 0 || names.length < 7 ? <text key={index} x={x(index)} y={height - 8} textAnchor="middle" fontSize="11" fill={AXIS}>{name}</text> : null))}
      {end >= 0 && <text x={Math.min(x(end) + 20, width - R)} y={y(values[end]) - 12} textAnchor="end" fontSize="12" fontWeight="700" fill={INK} style={HALO}>{last}</text>}
    </svg>
  );
}

/** How much of a budget is used: green, then gold from 90 %, red beyond it. Without a budget (`plain`), bars compare with one another. */
export function BudgetBars({ rows }: { rows: { label: string; width: number; value: string; detail?: string; tone: "plain" | "ok" | "near" | "over" }[] }) {
  const colors = { plain: "var(--chart-1)", ok: GOOD, near: "var(--color-warning)", over: BAD };
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => (
        <li key={row.label} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-body-sm">
            <span className="min-w-0 font-medium text-neutral-700">{row.label}</span>
            <span className="shrink-0 font-semibold text-neutral-900 tabular-nums">{row.value}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full" style={{ background: "var(--chart-track, var(--color-neutral-100))" }}>
            <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, row.width))}%`, background: colors[row.tone] }} />
          </div>
          {row.detail && <p className="text-caption text-neutral-600 tabular-nums">{row.detail}</p>}
        </li>
      ))}
    </ul>
  );
}
