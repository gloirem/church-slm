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
  // Division 10 (HR) is switched on for the pilot church in the database ahead of any package decision.
  extraModules: ["hr"],
  // The app's own address (owner, 27 Dec 2026); the website is on saltnlightm.com, see externalSite.
  domains: ["app.saltnlightm.com"],
  // No verified brand colours yet for the public site: the platform default brand applies there.
  brand: {},
  // Colours, fonts and logo of the church's own finance tool, supplied by the owner on 20 Dec 2026.
  staff: { theme: "navy", logo: "/churches/slm/logo.jpg", reports: { finance: "/churches/slm/report/finance.jpg", activities: "/churches/slm/report/activities.jpg" },
    brochure: {
      finance: { cover: "/churches/slm/report/people.jpg", contents: "/churches/slm/report/hands.jpg", column: "/churches/slm/report/hand.jpg", panels: ["/churches/slm/report/praise.jpg", "/churches/slm/report/bible.jpg", "/churches/slm/report/raised.jpg"], last: "/churches/slm/report/worship.jpg" },
      activities: { cover: "/churches/slm/report/choir.jpg", contents: "/churches/slm/report/worship.jpg", column: "/churches/slm/report/hand.jpg", panels: ["/churches/slm/report/raised.jpg", "/churches/slm/report/praise.jpg", "/churches/slm/report/bible.jpg"], last: "/churches/slm/report/praying.jpg" },
    } },
  // Owner's choice (21 Dec 2026), for SLM's printed sheets and certificates only; licences in public/churches/slm/fonts/LICENCES.txt.
  printFonts: { title: "/churches/slm/fonts/the-chairman.otf", signature: "/churches/slm/fonts/crustaceans-signature.otf" },
  // Letterhead of SLM App 7.5's interview sheet, kept as it was (owner, 21 Dec 2026).
  letterhead: { line: "Église Sel & Lumière", address: "904, Av. Kabinda, Q/Joli Site, Kolwezi – RDC · Réf. : derrière le Gouvernorat", city: "Kolwezi", stripBranchPrefix: "Sel & Lumière - " },
  // The card of the church's own file (owner, 28 Dec 2026), with the church's own mailbox.
  memberCard: {
    title: "Salt and Light",
    subtitle: "Ministries",
    dark: "#14284a",
    accent: "#c9a24a",
    contact: ["904, avenue Kabinda, Q/Joli Site, Kolwezi — RD Congo", "+243 974 280 960", "info@saltnlightm.com"],
    signatory: { fr: "Pasteur principal", en: "Senior pastor" },
    verse: {
      fr: { text: "« Vous êtes le sel de la terre... Vous êtes la lumière du monde. »", reference: "Matthieu 5 : 13-14" },
      en: { text: "“Ye are the salt of the earth... Ye are the light of the world.”", reference: "Matthew 5:13-14" },
    },
  },
  usualPlace: { province: "Lualaba", ville: "Kolwezi" },
  joinForm: "devenir-membre",
  // Owner, 22 Dec 2026: this platform's public site is switched off for SLM; visitors use SLM's own site, which reads its events from here (/site-feed.json).
  // As published on SLM's own site: every Tuesday, 17:00 to 21:00, 20 minutes each.
  receiving: { weekday: 2, from: "17:00", to: "21:00", stepMinutes: 20, pastors: ["Pasteur Jacques Cremer", "Pasteure Flore Cremer"] },
  externalSite: "https://saltnlightm.com/",
  supportEmail: "support@saltnlightm.com",
  bibleApp: "https://saltnlightm.com/bible.html",
  academyArt: {
    portrait: "/churches/slm/academy/pastor.webp",
    courses: {
      BAP101: {
        cover: "/churches/slm/academy/bible.webp",
        modules: [null, "/churches/slm/academy/raised-hand.webp", "/churches/slm/academy/prayer.webp", "/churches/slm/academy/open-hands.webp", "/churches/slm/academy/bible.webp"],
      },
    },
  },
  // Home-screen app (owner, 22 Dec 2026): icons made from SLM's logo.
  app: { icons: "/churches/slm/app", themeColor: "#1F3A63" },
};

/**
 * Fictional church used to show every screen with invented records (the data is
 * created by `supabase/demo/demo_church.sql`). Nothing about it is real.
 * Enabled only with ENABLE_DEMO_TENANT=true, on its own demonstration site.
 */
const DEMO: Church = {
  slug: DEMO_CHURCH_SLUG,
  name: "Église Lumière (démonstration)",
  shortName: "Lumière",
  location: { fr: "Église fictive · données inventées", en: "Fictional church · invented data" },
  defaultLocale: "fr",
  timeZone: "Africa/Lubumbashi",
  // Every module is on, so that every screen can be shown.
  packageId: "network",
  domains: [],
  brand: { primary: "#1F6F5C", accent: "#8A4B2A" },
};

export function getChurches(): Church[] {
  return process.env.ENABLE_DEMO_TENANT === "true" ? [SLM, DEMO] : [SLM];
}

export function getChurch(slug: string | undefined): Church | undefined {
  return getChurches().find((church) => church.slug === slug);
}
