/**
 * A church's own look for its workspace and member space (Administration →
 * Apparence). Everything is applied as CSS variables and a few data
 * attributes on the workspace, so every screen follows without change.
 */

export const CHART_STYLES = ["soft", "bold", "minimal"] as const;
export const CORNERS = ["soft", "medium", "sharp"] as const;
export const BACKGROUNDS = ["glow", "plain", "pattern"] as const;
export const MENUS = ["gradient", "solid", "soft"] as const;
/** Ready-made looks: the frame of the app (light or dark surfaces, typeface, figure tiles). */
export const LOOKS = ["ivoire", "minuit", "pastel", "classic"] as const;
export type Look = (typeof LOOKS)[number];
/** The look of a church that has not chosen one (owner, 22 Dec 2026). */
export const DEFAULT_LOOK_NAME: Look = "minuit";
export type ChartStyle = (typeof CHART_STYLES)[number];
export type Corners = (typeof CORNERS)[number];
export type Background = (typeof BACKGROUNDS)[number];
export type MenuStyle = (typeof MENUS)[number];

export interface AppearanceSettings {
  look?: Look;
  primary?: string;
  accent?: string;
  heroFrom?: string;
  heroTo?: string;
  menu?: MenuStyle;
  chart?: string[];
  chartStyle?: ChartStyle;
  corners?: Corners;
  background?: Background;
}

export interface Appearance {
  settings: AppearanceSettings;
  logo: string | null;
}

export const HEX = /^#[0-9a-fA-F]{6}$/;

/** The platform's first look ("Classique"). */
export const DEFAULT_LOOK: Required<AppearanceSettings> = {
  look: "classic",
  primary: "#143D2F",
  accent: "#C79A3A",
  heroFrom: "#143D2F",
  heroTo: "#3F7CF0",
  menu: "gradient",
  chart: ["#3F7CF0", "#22B07D", "#F2A33A", "#8B7CF6", "#EF6F8E"],
  chartStyle: "soft",
  corners: "soft",
  background: "glow",
};

/** The look a church had before choosing its own (its tenant theme). */
export const NAVY_LOOK: Required<AppearanceSettings> = {
  ...DEFAULT_LOOK,
  primary: "#8E1B2C",
  accent: "#C9A24A",
  heroFrom: "#1D3A5F",
  heroTo: "#3F6FB3",
};
export function baseLook(theme: string | undefined): Required<AppearanceSettings> {
  return theme === "navy" ? NAVY_LOOK : DEFAULT_LOOK;
}

/** Everything a ready-made look sets; the church can still change each part afterwards. */
export function lookPreset(look: Look, theme?: string): Required<AppearanceSettings> {
  return look === "classic" ? baseLook(theme) : PRESETS[look];
}
const PRESETS: Record<Exclude<Look, "classic">, Required<AppearanceSettings>> = {
  ivoire: {
    look: "ivoire", primary: "#23407A", accent: "#C9962E", heroFrom: "#16294F", heroTo: "#3A5FA8", menu: "soft",
    chart: ["#23407A", "#B4233C", "#C9962E", "#7A93C2", "#D98A99"], chartStyle: "soft", corners: "medium", background: "plain",
  },
  minuit: {
    look: "minuit", primary: "#C92745", accent: "#F2B84B", heroFrom: "#7A1730", heroTo: "#7B2E9E", menu: "soft",
    chart: ["#F2B84B", "#F0566E", "#8B7CF6", "#5EB3F6", "#F9A8D4"], chartStyle: "soft", corners: "medium", background: "glow",
  },
  pastel: {
    look: "pastel", primary: "#5B3FD6", accent: "#E5487A", heroFrom: "#6D4AFF", heroTo: "#C93468", menu: "gradient",
    chart: ["#5B3FD6", "#E5487A", "#F4A340", "#38BDF8", "#34D399"], chartStyle: "soft", corners: "soft", background: "glow",
  },
};
/** The complete look of a church: its ready-made look, with its own choices on top. */
export function fullLook(settings: AppearanceSettings, theme?: string): Required<AppearanceSettings> {
  return { ...lookPreset(settings.look ?? DEFAULT_LOOK_NAME, theme), ...settings } as Required<AppearanceSettings>;
}
export const isDark = (look: Look | undefined) => look === "minuit";
/** Card and page colours of the dark look; the same values are in globals.css. */
const NIGHT = { card: "#111A2C", canvas: "#090E1A" };

/** Ready-made palettes for the charts. */
export const CHART_PRESETS: Record<string, string[]> = {
  fresh: DEFAULT_LOOK.chart,
  ocean: ["#1D4E89", "#2A9D8F", "#56B4E9", "#7B6CF6", "#E9C46A"],
  earth: ["#8E1B2C", "#C9A24A", "#2F6B4F", "#B5651D", "#5C4B8A"],
  royal: ["#4B2E83", "#C9A24A", "#1D3A5F", "#B83B5E", "#2A9D8F"],
  mono: ["#1F3A63", "#3D5F8F", "#6488BC", "#94B0D8", "#C3D3EA"],
};

/** Keeps only well-formed values (a saved look is checked again by the database). */
export function cleanSettings(raw: unknown): AppearanceSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const value = raw as Record<string, unknown>;
  const out: AppearanceSettings = {};
  for (const key of ["primary", "accent", "heroFrom", "heroTo"] as const) {
    const color = value[key];
    if (typeof color === "string" && HEX.test(color)) out[key] = color.toUpperCase();
  }
  const pick = <T extends string>(key: string, allowed: readonly T[]) => (allowed.includes(value[key] as T) ? (value[key] as T) : undefined);
  const look = pick("look", LOOKS);
  const menu = pick("menu", MENUS);
  const chartStyle = pick("chartStyle", CHART_STYLES);
  const corners = pick("corners", CORNERS);
  const background = pick("background", BACKGROUNDS);
  if (look) out.look = look;
  if (menu) out.menu = menu;
  if (chartStyle) out.chartStyle = chartStyle;
  if (corners) out.corners = corners;
  if (background) out.background = background;
  if (Array.isArray(value.chart)) {
    const chart = value.chart.filter((c): c is string => typeof c === "string" && HEX.test(c)).slice(0, 5).map((c) => c.toUpperCase());
    if (chart.length) out.chart = chart;
  }
  return out;
}

// --- Colour arithmetic -------------------------------------------------------------------------

export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}
export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function hslToHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
}
/** Mixes two colours: share = part of `b` (0 to 1). */
export function mix(a: string, b: string, share: number): string {
  const x = hexToRgb(a), y = hexToRgb(b);
  return rgbToHex(x[0] + (y[0] - x[0]) * share, x[1] + (y[1] - x[1]) * share, x[2] + (y[2] - x[2]) * share);
}
/** Relative luminance (WCAG). */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** Darkens a colour until white text on it is readable (4.5:1). */
export function readableOnWhite(hex: string): string {
  let color = hex;
  for (let i = 0; i < 12 && contrast(color, "#FFFFFF") < 4.5; i++) color = mix(color, "#000000", 0.12);
  return color;
}
/** Lightens a colour (same hue) until it stands out on the near-black sign-in page. */
export function glowOnDark(hex: string, min = 4.5, background = SIGN_IN_BACKGROUND): string {
  const [h, s, l] = rgbToHsl(...hexToRgb(hex));
  let color = hex;
  for (let step = 1; step <= 20 && contrast(color, background) < min; step++) {
    color = hslToHex(h, Math.max(s, 0.55), Math.min(0.92, l + step * 0.035));
  }
  return color;
}

/** Background of the sign-in pages. */
export const SIGN_IN_BACKGROUND = "#030504";

export interface SignInLook {
  /** CSS variables for the sign-in pages: button, links, focus, glows. */
  style: Record<string, string>;
  /** Three colours along each ribbon of lines. */
  upper: [string, string, string];
  lower: [string, string, string];
  glow: string;
}

/**
 * The sign-in pages in the church's colours: the lines and the button follow
 * the look chosen in Apparence (or the church's starting look), brightened
 * where needed so they show on the dark background.
 */
export function signInLook(settings: AppearanceSettings, theme: string | undefined): SignInLook {
  const look = fullLook(settings, theme);
  const chart = look.chart.length ? look.chart : DEFAULT_LOOK.chart;
  const line = (hex: string) => glowOnDark(hex, 3.2);
  const buttonFrom = readableOnWhite(look.primary);
  const buttonTo = readableOnWhite(look.heroTo);
  return {
    style: {
      "--auth-button": `linear-gradient(135deg, ${buttonFrom}, ${buttonTo})`,
      "--auth-button-shadow": buttonTo,
      "--auth-link": glowOnDark(look.accent, 7),
      "--auth-focus": glowOnDark(look.heroTo, 5),
      "--auth-tint": look.primary,
      "--auth-halo": glowOnDark(look.primary, 3.2),
    },
    upper: [line(look.primary), line(look.heroTo), line(look.accent)],
    lower: [line(look.heroFrom), line(chart[0]), line(look.primary)],
    glow: look.primary,
  };
}

const hueDistance = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/**
 * A whole look from the colours found in a logo (most used first): the main
 * colour (made readable for white text on buttons), an accent of another
 * hue, the welcome banner, and a chart palette that starts with the logo's
 * own colours and is completed with neighbouring hues.
 */
export function lookFromColors(colors: string[]): AppearanceSettings {
  const usable = colors.filter((c) => HEX.test(c));
  if (usable.length === 0) return {};
  const hsl = usable.map((c, rank) => {
    const h = rgbToHsl(...hexToRgb(c));
    // A strong, clear colour that is used a lot makes the best main colour;
    // dull or very dark ones (outlines, browns) and pale ones score low.
    const score = (h[1] ** 1.5) * Math.max(0, 1 - Math.abs(h[2] - 0.4) * 1.6) / Math.sqrt(rank + 1);
    return { c, h, score };
  });
  const ranked = [...hsl].sort((a, b) => b.score - a.score);
  const main = ranked[0].score > 0 ? ranked[0] : hsl[0];
  const primary = readableOnWhite(main.c);
  const accentPick = ranked.find((x) => x !== main && x.score > 0 && hueDistance(x.h[0], main.h[0]) > 35);
  const accent = accentPick ? accentPick.c : hslToHex((main.h[0] + 40) % 360, Math.max(0.55, main.h[1]), 0.5);
  const [ph, ps] = rgbToHsl(...hexToRgb(primary));
  const heroFrom = hslToHex(ph, Math.min(0.75, Math.max(0.35, ps)), 0.24);
  const heroTo = accentPick ? mix(readableOnWhite(accent), primary, 0.35) : hslToHex((ph + 25) % 360, Math.min(0.7, Math.max(0.4, ps)), 0.45);
  // Charts: the logo's own clear colours first (best first), then lighter
  // shades and close neighbours of the main and accent colours, never
  // unrelated hues.
  const chart: string[] = [];
  const add = (h: number, sat: number, light: number) => {
    const color = hslToHex(h, Math.min(0.78, Math.max(0.42, sat)), Math.min(0.62, Math.max(0.36, light)));
    if (chart.length < 5 && chart.every((c) => {
      const o = rgbToHsl(...hexToRgb(c));
      return hueDistance(o[0], h) > 22 || Math.abs(o[2] - light) > 0.14;
    })) chart.push(color);
  };
  for (const x of ranked) if (x.score > 0.02 && x.h[1] >= 0.25) add(x.h[0], x.h[1], x.h[2]);
  const [ah, as] = rgbToHsl(...hexToRgb(accent));
  for (const [h, sat, light] of [[ph, ps, 0.58], [ah, as, 0.6], [(ph + 30) % 360, ps, 0.45], [(ah + 330) % 360, as, 0.45], [(ph + 330) % 360, ps, 0.62]] as const) add(h, sat, light);
  return { primary, accent: accent.toUpperCase(), heroFrom, heroTo, chart };
}

const CORNER_RADIUS: Record<Corners, [string, string, string]> = {
  // card, button, field
  soft: ["22px", "14px", "12px"],
  medium: ["14px", "10px", "8px"],
  sharp: ["6px", "6px", "4px"],
};

/** CSS variables of a look, set on the workspace (and the member space). Pass a complete look (`fullLook`). */
export function appearanceStyle(settings: AppearanceSettings): Record<string, string> {
  const style: Record<string, string> = {};
  const { primary, accent, heroFrom, heroTo, chart, menu, corners } = settings;
  const dark = isDark(settings.look);
  const surface = dark ? NIGHT.card : "#FFFFFF";
  const canvas = dark ? NIGHT.canvas : "#FFFFFF";
  if (primary) {
    // Text in the church's colour: on dark surfaces the accent reads better than a deep main colour.
    const ink = dark ? glowOnDark(accent ?? primary, 6, NIGHT.card) : readableOnWhite(primary);
    style["--brand-primary"] = primary;
    style["--brand-primary-hover"] = mix(primary, "#000000", 0.16);
    style["--brand-primary-soft"] = mix(primary, surface, dark ? 0.82 : 0.9);
    style["--brand-ink"] = ink;
    style["--link"] = ink;
    style["--focus-ring"] = ink;
    style["--rail-active-shadow"] = menu === "soft" ? "transparent" : primary;
    style["--rail-active"] =
      menu === "soft" ? (dark ? "#1C2741" : mix(primary, "#FFFFFF", 0.91)) : menu === "solid" ? primary : `linear-gradient(135deg, ${primary}, ${mix(primary, accent ?? "#3F7CF0", 0.35)})`;
    style["--rail-active-ink"] = menu !== "soft" ? "#FFFFFF" : dark ? "#EEF2FA" : "#0E1726";
    style["--rail-active-icon"] = menu === "soft" ? ink : "#FFFFFF";
    style["--canvas-glow-a"] = mix(primary, canvas, dark ? 0.78 : 0.86);
    style["--button-fill"] = dark && heroTo ? `linear-gradient(135deg, ${primary}, ${heroTo})` : primary;
  }
  if (accent) {
    style["--brand-accent"] = accent;
    style["--accent-on-light"] = dark ? glowOnDark(accent, 5, NIGHT.card) : readableOnWhite(accent);
    style["--canvas-glow-b"] = mix(accent, canvas, dark ? 0.9 : 0.86);
  }
  if (heroFrom) style["--hero-from"] = heroFrom;
  if (heroTo) style["--hero-to"] = heroTo;
  if (chart?.length) {
    for (let i = 0; i < 5; i++) style[`--chart-${i + 1}`] = chart[i % chart.length];
  }
  if (corners) {
    const [card, button, field] = CORNER_RADIUS[corners];
    style["--card-radius"] = card;
    style["--control-radius"] = button;
    style["--field-radius"] = field;
  }
  return style;
}

/** Data attributes that switch the look, the chart style and the background. */
export function appearanceData(settings: AppearanceSettings): Record<string, string> {
  return {
    "data-look": settings.look ?? DEFAULT_LOOK_NAME,
    "data-charts": settings.chartStyle ?? "soft",
    "data-canvas": settings.background ?? "glow",
    "data-tiles": settings.chart?.length ? "palette" : "default",
  };
}
