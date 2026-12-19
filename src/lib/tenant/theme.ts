import type { ChurchBrand } from "./types";

type Rgb = [number, number, number];

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const MIN_TEXT_CONTRAST = 4.5;

export function parseHex(hex: string): Rgb | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function toHex(rgb: Rgb): string {
  return `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  return [0, 1, 2].map((i) => from[i] + (to[i] - from[i]) * amount) as Rgb;
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio between two hex colours. */
export function contrastRatio(a: string, b: string): number {
  const first = parseHex(a);
  const second = parseHex(b);
  if (!first || !second) throw new Error(`Invalid hex colour: ${first ? b : a}`);
  const [light, dark] = [luminance(first), luminance(second)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Darkens a colour step by step until white text on it reaches AA (4.5:1). */
export function ensureReadableOnWhite(hex: string): string | null {
  let rgb = parseHex(hex);
  if (!rgb) return null;
  for (let step = 0; step < 50 && contrastRatio(toHex(rgb), "#FFFFFF") < MIN_TEXT_CONTRAST; step += 1) {
    rgb = mix(rgb, BLACK, 0.06);
  }
  return toHex(rgb);
}

/** Light page surfaces the accent is written on: white cards and the light page of the public site. */
export const LIGHT_SURFACES = ["#FFFFFF", "#F6F3EE"] as const;

/** Darkens a colour step by step until it reads as text (AA, 4.5:1) on every light surface. */
export function ensureReadableOnLight(hex: string): string | null {
  let rgb = parseHex(hex);
  if (!rgb) return null;
  const passes = (colour: string) => LIGHT_SURFACES.every((surface) => contrastRatio(colour, surface) >= MIN_TEXT_CONTRAST);
  for (let step = 0; step < 50 && !passes(toHex(rgb)); step += 1) {
    rgb = mix(rgb, BLACK, 0.06);
  }
  return toHex(rgb);
}

/** Page and raised surface of the dark public theme ("cinematic"): see globals.css. */
export const DARK_SURFACES = ["#262422", "#312E2B"] as const;

/** Lightens a colour step by step until it reads as text (AA, 4.5:1) on every dark surface. */
export function ensureReadableOnDark(hex: string): string | null {
  let rgb = parseHex(hex);
  if (!rgb) return null;
  const passes = (colour: string) => DARK_SURFACES.every((surface) => contrastRatio(colour, surface) >= MIN_TEXT_CONTRAST);
  for (let step = 0; step < 50 && !passes(toHex(rgb)); step += 1) {
    rgb = mix(rgb, WHITE, 0.06);
  }
  return toHex(rgb);
}

export interface BrandColourCheck {
  /** Contrast of white text on the colour, rounded to one decimal. */
  ratio: number;
  /** WCAG 2.x AA for normal text (4.5:1). */
  passes: boolean;
  /** Colour the site would actually use: the input, darkened only if it fails. */
  applied: string;
}

/** Checks a brand colour against white text; `null` for anything but `#RRGGBB`. */
export function checkBrandColour(hex: string): BrandColourCheck | null {
  if (!/^#[0-9a-f]{6}$/i.test(hex.trim())) return null;
  const ratio = contrastRatio(hex, "#FFFFFF");
  return {
    ratio: Math.round(ratio * 10) / 10,
    passes: ratio >= MIN_TEXT_CONTRAST,
    applied: ensureReadableOnWhite(hex)!,
  };
}

/**
 * CSS variables for a church's brand slots. Hover and soft tints are derived,
 * never hand-picked; invalid or missing colours leave the platform default.
 */
export function brandCssVars(brand: ChurchBrand): Record<string, string> {
  const vars: Record<string, string> = {};

  const primary = brand.primary ? ensureReadableOnWhite(brand.primary) : null;
  if (primary) {
    const rgb = parseHex(primary)!;
    vars["--brand-primary"] = primary;
    vars["--brand-primary-hover"] = toHex(mix(rgb, BLACK, 0.25));
    vars["--brand-primary-soft"] = toHex(mix(rgb, WHITE, 0.9));
  }

  // The accent is text on both kinds of surface: darkened for light ones, lightened for dark ones.
  const accent = brand.accent ? ensureReadableOnLight(brand.accent) : null;
  if (accent) {
    vars["--brand-accent"] = accent;
    vars["--accent-on-light"] = accent;
    vars["--accent-on-dark"] = ensureReadableOnDark(brand.accent!)!;
  }

  return vars;
}
