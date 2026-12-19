import type { Church } from "./types";

export const PILOT_CHURCH_SLUG = "slm";

/**
 * Pilot church. Only facts confirmed by the owner are filled in (name, city).
 * Everything else stays empty until the church supplies it: never invent
 * addresses, service times, leaders, phone numbers or giving details.
 */
const SLM: Church = {
  slug: PILOT_CHURCH_SLUG,
  name: "Salt and Light Ministries",
  shortName: "SLM",
  location: { fr: "Kolwezi, RDC", en: "Kolwezi, DRC" },
  defaultLocale: "fr",
  timeZone: "Africa/Lubumbashi",
  // Assumption: the pilot runs on the "growth" tier. To be confirmed by the owner.
  packageId: "growth",
  domains: [],
  // No verified brand colours yet: the platform default brand applies.
  brand: {},
  logoSrc: null,
  content: {
    welcomeMessage: null,
    liveUrl: null,
    serviceTimes: [],
    pastorWord: null,
    events: [],
    sermons: [],
    readingCampaign: null,
    branches: [],
    contact: { address: null, phone: null, whatsapp: null, email: null },
  },
};

/**
 * Fictional tenant used to check theming, module gating and populated layouts.
 * Every value is a bracketed placeholder. Enabled only with ENABLE_DEMO_TENANT=true.
 */
const DEMO: Church = {
  slug: "demo",
  name: "[Nom de l’église]",
  shortName: "[NE]",
  location: { fr: "[Ville, pays]", en: "[City, country]" },
  defaultLocale: "fr",
  timeZone: "Africa/Lubumbashi",
  packageId: "essential",
  domains: [],
  brand: { primary: "#1F6F5C", accent: "#8A4B2A" },
  logoSrc: null,
  content: {
    welcomeMessage: {
      fr: "[Message d’accueil en une ligne]",
      en: "[One-line welcome message]",
    },
    liveUrl: null,
    serviceTimes: [
      { id: "st-1", weekday: 0, time: "09:00", branch: "[Église]" },
      { id: "st-2", weekday: 3, time: "17:30", branch: "[Église]" },
    ],
    pastorWord: {
      name: "[Nom du pasteur]",
      title: { fr: "[Titre]", en: "[Title]" },
      intro: { fr: "[Courte introduction du pasteur…]", en: "[Short introduction from the pastor…]" },
    },
    events: [
      {
        id: "ev-1",
        title: { fr: "[Titre de l’événement]", en: "[Event title]" },
        startsAt: "2027-01-10T08:00:00Z",
      },
      {
        id: "ev-2",
        title: { fr: "[Titre de l’événement]", en: "[Event title]" },
        startsAt: "2027-01-24T15:30:00Z",
      },
    ],
    sermons: [
      {
        id: "se-1",
        title: { fr: "[Titre de la prédication]", en: "[Sermon title]" },
        speaker: "[Orateur]",
        formats: ["audio", "text"],
      },
    ],
    readingCampaign: { name: { fr: "[Nom du parcours]", en: "[Campaign name]" } },
    branches: ["[Église A]", "[Église B]"],
    contact: {
      address: "[Adresse]",
      phone: "[Téléphone]",
      whatsapp: "[WhatsApp]",
      email: null,
    },
  },
};

export function getChurches(): Church[] {
  return process.env.ENABLE_DEMO_TENANT === "true" ? [SLM, DEMO] : [SLM];
}

export function getChurch(slug: string | undefined): Church | undefined {
  return getChurches().find((church) => church.slug === slug);
}
