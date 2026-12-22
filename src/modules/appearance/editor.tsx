"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { colorsFromImage } from "./extract";
import {
  appearanceData,
  appearanceStyle,
  BACKGROUNDS,
  CHART_PRESETS,
  CHART_STYLES,
  CORNERS,
  DEFAULT_LOOK_NAME,
  fullLook,
  isDark,
  lookFromColors,
  lookPreset,
  LOOKS,
  MENUS,
  type Look,
  type AppearanceSettings,
} from "./model";

export interface EditorLabels {
  looksTitle: string;
  looksHelp: string;
  /** With {name} where the look's name goes. */
  lookChosen: string;
  looks: Record<Look, string>;
  looksAbout: Record<Look, string>;
  logoTitle: string;
  logoHelp: string;
  logoChange: string;
  logoRemove: string;
  logoNone: string;
  logoTooBig: string;
  fromLogo: string;
  fromLogoDone: string;
  fromLogoNone: string;
  found: string;
  useAsPrimary: string;
  useAsAccent: string;
  colorsTitle: string;
  primary: string;
  primaryHelp: string;
  accent: string;
  accentHelp: string;
  heroFrom: string;
  heroTo: string;
  menu: string;
  menus: Record<(typeof MENUS)[number], string>;
  chartsTitle: string;
  palette: string;
  presets: Record<string, string>;
  presetLogo: string;
  chartStyle: string;
  chartStyles: Record<(typeof CHART_STYLES)[number], string>;
  styleTitle: string;
  corners: string;
  cornerOptions: Record<(typeof CORNERS)[number], string>;
  background: string;
  backgrounds: Record<(typeof BACKGROUNDS)[number], string>;
  preview: string;
  previewHello: string;
  previewMenu: string;
  previewOther: string;
  previewButton: string;
  previewSecondary: string;
  previewMembers: string;
  previewVisitors: string;
  previewFamilies: string;
  previewChart: string;
  reset: string;
  resetDone: string;
}

const MAX_LOGO = 380_000;

/** Shrinks a logo to at most 512 pixels, as PNG (keeps transparency) or JPEG if smaller. */
async function shrinkLogo(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const png = canvas.toDataURL("image/png");
  if (png.length <= MAX_LOGO) return png;
  for (const quality of [0.9, 0.8, 0.7]) {
    const jpeg = canvas.toDataURL("image/jpeg", quality);
    if (jpeg.length <= MAX_LOGO) return jpeg;
  }
  return null;
}

function Choice<T extends string>({ name, value, options, labels, onChange }: { name: string; value: T; options: readonly T[]; labels: Record<T, string>; onChange: (value: T) => void }) {
  return (
    <div role="radiogroup" className="flex flex-wrap gap-2">
      {options.map((option) => (
        <label key={option} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-body-sm font-semibold ${value === option ? "border-brand bg-brand-soft text-neutral-900" : "border-neutral-200 bg-neutral-0 text-neutral-700"}`}>
          <input type="radio" name={name} value={option} checked={value === option} onChange={() => onChange(option)} className="sr-only" />
          {labels[option]}
        </label>
      ))}
    </div>
  );
}

function ColorField({ id, label, help, value, onChange }: { id: string; label: string; help?: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex items-center gap-3">
      <input id={id} type="color" value={value.toLowerCase()} onChange={(event) => onChange(event.target.value.toUpperCase())} className="size-12 shrink-0 cursor-pointer rounded-xl border border-neutral-200 bg-neutral-0 p-1" />
      <label htmlFor={id} className="flex flex-col">
        <span className="text-body-sm font-semibold text-neutral-900">{label}</span>
        <span className="text-caption text-neutral-600">{help ? `${help} · ` : ""}{value}</span>
      </label>
    </div>
  );
}

/** A tiny drawing of a look: menu, banner, figures and a curve in its colours. */
function LookThumb({ look }: { look: Required<AppearanceSettings> }) {
  const dark = isDark(look.look);
  const [page, card, line] = dark ? ["#090E1A", "#16203A", "#33415F"] : look.look === "pastel" ? ["#F1EEFB", "#FFFFFF", "#D9D3F2"] : ["#F1F3F6", "#FFFFFF", "#D5DAE3"];
  return (
    <svg viewBox="0 0 160 96" className="h-auto w-full" aria-hidden="true">
      <rect width="160" height="96" fill={page} />
      <rect x="6" y="6" width="34" height="84" rx="6" fill={card} />
      <circle cx="14" cy="15" r="4" fill={look.accent} />
      {[28, 38, 58, 68].map((y) => <rect key={y} x="11" y={y} width="22" height="3" rx="1.5" fill={line} />)}
      <rect x="9" y="45" width="28" height="9" rx="3" fill={look.primary} />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x={46 + i * 37} y="6" width="33" height="22" rx="4" fill={look.look === "pastel" || look.look === "classic" ? look.chart[i] : card} fillOpacity={look.look === "pastel" || look.look === "classic" ? 0.25 : 1} />
          <rect x={50 + i * 37} y="16" width="18" height="5" rx="2" fill={dark ? "#EEF2FA" : "#1C2433"} />
        </g>
      ))}
      <rect x="46" y="33" width="107" height="57" rx="5" fill={card} />
      <path d="M52 78 C62 58 72 50 84 60 S104 74 116 54 S138 46 147 66" fill="none" stroke={look.chart[0]} strokeWidth="2.5" strokeLinecap="round" />
      <path d="M52 82 C64 70 74 66 86 68 S106 78 118 66 S138 60 147 74" fill="none" stroke={look.chart[1]} strokeWidth="1.8" strokeDasharray="4 3" strokeLinecap="round" />
    </svg>
  );
}

/** What a few screens look like with the chosen look: banner, menu, buttons, figures and charts. */
function Preview({ settings, logo, labels }: { settings: Required<AppearanceSettings>; logo: string | null; labels: EditorLabels }) {
  const bars = [42, 58, 51, 66, 72, 61];
  const line = [30, 36, 33, 44, 49, 57];
  const max = 80;
  const path = line.map((v, i) => `${i === 0 ? "M" : "L"}${20 + i * 52},${110 - (v / max) * 90}`).join(" ");
  return (
    <div
      className="look-preview flex flex-col gap-3 overflow-hidden rounded-2xl border border-neutral-200 p-3"
      style={appearanceStyle(settings)}
      {...appearanceData(settings)}
    >
      <div className="hero-card relative overflow-hidden rounded-[18px] px-4 py-4 text-white">
        <div className="relative z-10 flex items-center gap-3">
          {logo && (
            // A data URL or a file of the site: shown as is.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" className="size-10 rounded-xl bg-white object-contain p-0.5" />
          )}
          <p className="text-body font-bold !text-white">{labels.previewHello}</p>
        </div>
      </div>
      <div className="grid grid-cols-[7.5rem_1fr] gap-3">
        <div className="rail flex flex-col gap-1 rounded-[16px] p-2">
          <nav className="flex flex-col gap-1 text-caption">
            <a aria-current="page" className="flex min-h-9 items-center gap-2 px-2 font-semibold">
              <Icon name="users" className="size-4" />
              {labels.previewMenu}
            </a>
            <a className="flex min-h-9 items-center gap-2 px-2">
              <Icon name="calendar" className="size-4" />
              {labels.previewOther}
            </a>
          </nav>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <dl className="grid grid-cols-3 gap-2">
            {[
              [labels.previewMembers, "345"],
              [labels.previewVisitors, "89"],
              [labels.previewFamilies, "137"],
            ].map(([label, value]) => (
              <div key={label} className="kpi relative flex min-w-0 flex-col gap-0.5 overflow-hidden rounded-[14px] p-2.5">
                <dt className="truncate text-caption text-neutral-700">{label}</dt>
                <dd className="text-h3 font-bold text-neutral-900 tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="ui-card border border-neutral-100 bg-neutral-0 p-3">
            <p className="text-caption font-semibold text-neutral-700">{labels.previewChart}</p>
            <svg viewBox="0 0 300 120" className="chart h-auto w-full" role="img" aria-label={labels.previewChart}>
              <defs>
                <linearGradient id="look-area" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-2)" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="var(--chart-2)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[20, 50, 80].map((y) => (
                <line key={y} className="chart-grid" x1="10" x2="292" y1={y + 30} y2={y + 30} stroke="var(--chart-grid, #e6eaf1)" strokeWidth="1" strokeDasharray="3 5" />
              ))}
              {bars.map((v, i) => (
                <rect key={i} className="chart-bar" x={12 + i * 48} y={110 - (v / max) * 90} width="16" height={(v / max) * 90} rx="7" fill={i % 2 ? "var(--chart-1)" : "var(--chart-3)"} />
              ))}
              <path className="chart-area" d={`${path} L${20 + 5 * 52},110 L20,110 Z`} fill="url(#look-area)" />
              <path className="chart-line" d={path} fill="none" stroke="var(--chart-2)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ animation: "none", strokeDasharray: "none" }} />
              <circle className="chart-dot" cx={20 + 5 * 52} cy={110 - (line[5] / max) * 90} r="5" fill="var(--color-neutral-0)" stroke="var(--chart-2)" strokeWidth="2.5" />
            </svg>
            <div className="mt-1 flex gap-1.5">
              {settings.chart.map((color, i) => (
                <span key={`${color}-${i}`} className="h-2 flex-1 rounded-full" style={{ background: `var(--chart-${i + 1})` }} />
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="btn btn-primary inline-flex min-h-10 items-center bg-brand px-4 text-body-sm font-semibold text-white">{labels.previewButton}</span>
            <span className="btn inline-flex min-h-10 items-center border border-neutral-300 bg-neutral-0 px-4 text-body-sm font-semibold text-link">{labels.previewSecondary}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Administration → Apparence: the church's own colours (taken from its logo
 * in one click), chart palette and style, corners and background, seen live
 * before saving. The saved look applies to the workspace and the member space.
 */
export function AppearanceEditor({ initial, theme, initialLogo, fallbackLogo, labels, canEdit }: { initial: AppearanceSettings; theme?: string; initialLogo: string | null; fallbackLogo: string | null; labels: EditorLabels; canEdit: boolean }) {
  const [settings, setSettings] = useState<Required<AppearanceSettings>>(fullLook(initial, theme));
  const [chosen, setChosen] = useState<AppearanceSettings>(initial);
  const [logo, setLogo] = useState<string | null>(initialLogo);
  const [logoMode, setLogoMode] = useState<"keep" | "set" | "remove">("keep");
  const [found, setFound] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [lookMessage, setLookMessage] = useState("");
  const shownLogo = logo ?? (logoMode === "remove" ? fallbackLogo : initialLogo ?? fallbackLogo);

  const set = <K extends keyof AppearanceSettings>(key: K, value: Required<AppearanceSettings>[K]) => {
    setSettings((current) => ({ ...current, [key]: value }));
    setChosen((current) => ({ ...current, [key]: value }));
  };
  const setMany = (values: AppearanceSettings) => {
    setSettings((current) => ({ ...current, ...values }) as Required<AppearanceSettings>);
    setChosen((current) => ({ ...current, ...values }));
  };
  const pickLook = (look: Look) => {
    const preset = lookPreset(look, theme);
    setSettings(preset);
    setChosen(preset);
    setLookMessage(labels.lookChosen.replace("{name}", labels.looks[look]));
  };
  const saved = useMemo(() => JSON.stringify(chosen), [chosen]);

  async function pickLogo(file: File | undefined) {
    if (!file) return;
    const data = await shrinkLogo(file).catch(() => null);
    if (!data) {
      setMessage(labels.logoTooBig);
      return;
    }
    setLogo(data);
    setLogoMode("set");
    setMessage("");
    await takeColors(data);
  }

  async function takeColors(src = shownLogo) {
    if (!src) return;
    const colors = await colorsFromImage(src).catch(() => []);
    setFound(colors);
    if (colors.length === 0) {
      setMessage(labels.fromLogoNone);
      return;
    }
    setMany(lookFromColors(colors));
    setMessage(labels.fromLogoDone);
  }

  const presetNames = Object.keys(CHART_PRESETS);
  const section = "flex flex-col gap-4 rounded-2xl border border-neutral-200 bg-neutral-0 p-4";
  const heading = "text-body font-bold text-neutral-900";

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
      <input type="hidden" name="settings" value={saved} />
      <input type="hidden" name="logo" value={logoMode === "set" && logo ? logo : ""} />
      <input type="hidden" name="logo_mode" value={logoMode} />
      <fieldset disabled={!canEdit} className="flex min-w-0 flex-col gap-5">
        <section className={section}>
          <h2 className={heading}>{labels.looksTitle}</h2>
          <p className="text-body-sm text-neutral-600">{labels.looksHelp}</p>
          <div role="radiogroup" aria-label={labels.looksTitle} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {LOOKS.map((look) => (
              <label key={look} className={`flex cursor-pointer flex-col overflow-hidden rounded-2xl border-2 bg-neutral-0 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand/40 ${settings.look === look ? "border-brand" : "border-neutral-200"}`}>
                <input type="radio" name="look-name" value={look} checked={settings.look === look} onChange={() => pickLook(look)} className="sr-only" />
                <LookThumb look={lookPreset(look, theme)} />
                <span className="flex items-start justify-between gap-2 p-3">
                  <span className="flex flex-col">
                    <span className="text-body-sm font-bold text-neutral-900">{labels.looks[look]}</span>
                    <span className="text-caption text-neutral-600">{labels.looksAbout[look]}</span>
                  </span>
                  {settings.look === look && <Icon name="check" className="size-5 shrink-0 text-brand" />}
                </span>
              </label>
            ))}
          </div>
          <p role="status" className="text-body-sm text-neutral-700">{lookMessage}</p>
        </section>

        <section className={section}>
          <h2 className={heading}>{labels.logoTitle}</h2>
          <p className="text-body-sm text-neutral-600">{labels.logoHelp}</p>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex size-24 items-center justify-center overflow-hidden rounded-2xl border border-neutral-200 bg-white">
              {shownLogo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shownLogo} alt="" className="size-full object-contain p-1" />
              ) : (
                <span className="px-2 text-center text-caption text-neutral-600">{labels.logoNone}</span>
              )}
            </div>
            <div className="flex flex-col items-start gap-2">
              <Button type="button" onClick={() => takeColors()} disabled={!shownLogo}>
                {labels.fromLogo}
              </Button>
              <label className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-neutral-300 bg-neutral-0 px-4 text-body-sm font-semibold text-neutral-900 hover:bg-neutral-50">
                {labels.logoChange}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => pickLogo(event.target.files?.[0])} />
              </label>
              {(logo || initialLogo) && logoMode !== "remove" && (
                <button type="button" className="text-body-sm font-medium text-link underline underline-offset-4" onClick={() => { setLogo(null); setLogoMode("remove"); }}>
                  {labels.logoRemove}
                </button>
              )}
            </div>
          </div>
          <p role="status" className="text-body-sm text-neutral-700">{message}</p>
          {found.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-body-sm font-semibold text-neutral-900">{labels.found}</p>
              <ul className="flex flex-wrap gap-2">
                {found.map((color) => (
                  <li key={color} className="flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-0 py-1 pr-1 pl-1.5">
                    <span className="size-7 rounded-full border border-neutral-200" style={{ background: color }} aria-hidden="true" />
                    <span className="text-caption font-medium text-neutral-700">{color}</span>
                    <button type="button" className="rounded-full bg-neutral-100 px-2 py-1 text-caption font-semibold text-neutral-800" onClick={() => set("primary", color)}>{labels.useAsPrimary}</button>
                    <button type="button" className="rounded-full bg-neutral-100 px-2 py-1 text-caption font-semibold text-neutral-800" onClick={() => set("accent", color)}>{labels.useAsAccent}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className={section}>
          <h2 className={heading}>{labels.colorsTitle}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <ColorField id="look-primary" label={labels.primary} help={labels.primaryHelp} value={settings.primary} onChange={(value) => set("primary", value)} />
            <ColorField id="look-accent" label={labels.accent} help={labels.accentHelp} value={settings.accent} onChange={(value) => set("accent", value)} />
            <ColorField id="look-hero-from" label={labels.heroFrom} value={settings.heroFrom} onChange={(value) => set("heroFrom", value)} />
            <ColorField id="look-hero-to" label={labels.heroTo} value={settings.heroTo} onChange={(value) => set("heroTo", value)} />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-body-sm font-semibold text-neutral-900">{labels.menu}</p>
            <Choice name="look-menu" value={settings.menu} options={MENUS} labels={labels.menus} onChange={(value) => set("menu", value)} />
          </div>
        </section>

        <section className={section}>
          <h2 className={heading}>{labels.chartsTitle}</h2>
          <div className="flex flex-col gap-2">
            <p className="text-body-sm font-semibold text-neutral-900">{labels.palette}</p>
            <div className="flex flex-wrap gap-2">
              {settings.chart.map((color, i) => (
                <input
                  key={i}
                  type="color"
                  aria-label={`${labels.palette} ${i + 1}`}
                  value={color.toLowerCase()}
                  onChange={(event) => set("chart", settings.chart.map((c, k) => (k === i ? event.target.value.toUpperCase() : c)))}
                  className="size-11 cursor-pointer rounded-xl border border-neutral-200 bg-neutral-0 p-1"
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {found.length > 0 && (
                <button type="button" className="rounded-full border border-neutral-200 bg-neutral-0 px-3 py-1.5 text-caption font-semibold" onClick={() => setMany({ chart: lookFromColors(found).chart })}>
                  {labels.presetLogo}
                </button>
              )}
              {presetNames.map((name) => (
                <button key={name} type="button" className="flex items-center gap-2 rounded-full border border-neutral-200 bg-neutral-0 px-3 py-1.5 text-caption font-semibold" onClick={() => set("chart", CHART_PRESETS[name])}>
                  <span className="flex" aria-hidden="true">
                    {CHART_PRESETS[name].slice(0, 4).map((color) => <span key={color} className="-ml-1 size-3.5 rounded-full border border-white first:ml-0" style={{ background: color }} />)}
                  </span>
                  {labels.presets[name] ?? name}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-body-sm font-semibold text-neutral-900">{labels.chartStyle}</p>
            <Choice name="look-chart-style" value={settings.chartStyle} options={CHART_STYLES} labels={labels.chartStyles} onChange={(value) => set("chartStyle", value)} />
          </div>
        </section>

        <section className={section}>
          <h2 className={heading}>{labels.styleTitle}</h2>
          <div className="flex flex-col gap-2">
            <p className="text-body-sm font-semibold text-neutral-900">{labels.corners}</p>
            <Choice name="look-corners" value={settings.corners} options={CORNERS} labels={labels.cornerOptions} onChange={(value) => set("corners", value)} />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-body-sm font-semibold text-neutral-900">{labels.background}</p>
            <Choice name="look-background" value={settings.background} options={BACKGROUNDS} labels={labels.backgrounds} onChange={(value) => set("background", value)} />
          </div>
          <div>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setSettings(lookPreset(DEFAULT_LOOK_NAME, theme));
                setChosen({});
                setLookMessage("");
                setMessage(labels.resetDone);
              }}
            >
              {labels.reset}
            </Button>
          </div>
        </section>
      </fieldset>

      <aside className="flex flex-col gap-2 xl:sticky xl:top-24 xl:self-start">
        <p className="text-body-sm font-semibold text-neutral-900">{labels.preview}</p>
        <Preview settings={settings} logo={shownLogo} labels={labels} />
      </aside>
    </div>
  );
}
