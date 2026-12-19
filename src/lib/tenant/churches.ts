import type { Church } from "./types";

export const PILOT_CHURCH_SLUG = "slm";
export const DEMO_CHURCH_SLUG = "demo";

/** Pilot church. Its public content lives in `content/slm/site-content.json`. */
const SLM: Church = {
  slug: PILOT_CHURCH_SLUG,
  name: "Salt and Light Ministries",
  shortName: "SLM",
  location: { fr: "Kolwezi · RD Congo", en: "Kolwezi · DR Congo" },
  defaultLocale: "fr",
  timeZone: "Africa/Lubumbashi",
  // Assumption: the pilot runs on the "growth" tier. To be confirmed by the owner.
  packageId: "growth",
  domains: [],
  // No verified brand colours yet: the platform default brand applies.
  brand: {},
};

/**
 * Fictional tenant used to check theming, module gating and populated layouts.
 * Every value is a bracketed placeholder. Enabled only with ENABLE_DEMO_TENANT=true.
 */
const DEMO: Church = {
  slug: DEMO_CHURCH_SLUG,
  name: "[Nom de l’église]",
  shortName: "[NE]",
  location: { fr: "[Ville, pays]", en: "[City, country]" },
  defaultLocale: "fr",
  timeZone: "Africa/Lubumbashi",
  packageId: "essential",
  domains: [],
  brand: { primary: "#1F6F5C", accent: "#8A4B2A" },
};

export function getChurches(): Church[] {
  return process.env.ENABLE_DEMO_TENANT === "true" ? [SLM, DEMO] : [SLM];
}

export function getChurch(slug: string | undefined): Church | undefined {
  return getChurches().find((church) => church.slug === slug);
}
