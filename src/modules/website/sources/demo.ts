import type { I18nText } from "@/lib/i18n-text";
import type { ContentStatus } from "@/services/supabase/types";
import type { SectionCode, SectionContent } from "../sections";
import { EMPTY_DATASET, fileId, rowBuilder } from "./build";
import type { Dataset } from "./types";

/**
 * Fixtures of the fictional demo church. Every value is a bracketed
 * placeholder; links point to example.org. Used to review populated layouts.
 */
const t = (fr: string, en: string): I18nText => ({ fr: `[${fr}]`, en: `[${en}]` });

/** Homepage sections in display order: the position is the index. */
const SECTIONS: { [Code in SectionCode]: SectionContent[Code] } = {
  hero: {
    eyebrow: t("Accroche", "Eyebrow"),
    actions: [t("Préparer votre visite", "Plan your visit"), t("Rendez-vous", "Appointment"), t("Suivre en ligne", "Watch online")],
  },
  about: {
    church_description: t(
      "Présentation de l’église en deux ou trois phrases : son histoire, ce qui la fonde et ce qui l’anime.",
      "Two or three sentences introducing the church: its story, its foundation and what drives it.",
    ),
  },
  vision: {
    eyebrow: t("Notre vision", "Our vision"),
    headline: t("Titre de la vision", "Vision headline"),
    text: t(
      "Texte de la vision de l’église, en un court paragraphe.",
      "The church’s vision statement, in one short paragraph.",
    ),
  },
  mission: {
    eyebrow: t("Notre mission", "Our mission"),
    headline: t("Titre de la mission", "Mission headline"),
    intro: t("Introduction de la mission.", "Mission introduction."),
    pillars: [1, 2, 3, 4].map((n) => ({
      title: t(`Engagement ${n}`, `Commitment ${n}`),
      text: t("Une phrase décrit cet engagement.", "One sentence describes this commitment."),
    })),
    values: { fr: ["[valeur 1]", "[valeur 2]", "[valeur 3]"], en: ["[value 1]", "[value 2]", "[value 3]"] },
  },
  departments: {
    headline: t("Titre des ministères", "Ministries headline"),
    intro: t("Introduction des ministères.", "Ministries introduction."),
    items: [1, 2, 3, 4, 5, 6].map((n) => ({
      name: t(`Ministère ${n}`, `Ministry ${n}`),
      text: t("Une phrase présente ce ministère.", "One sentence introduces this ministry."),
    })),
  },
  magazine: {
    name: "[Magazine]",
    description: t("Présentation du magazine de l’église.", "Introduction to the church magazine."),
    issues: [
      { number: 2, date: "2027-01", title: t("Titre du numéro", "Issue title") },
      { number: 1, date: "2026-12", title: t("Titre du numéro", "Issue title") },
    ],
  },
  closing_call: { eyebrow: t("Invitation", "Invitation"), headline: t("Phrase d’invitation", "Invitation line") },
  footer: {
    tagline: t("Devise de l’église", "Church motto"),
    verse: t("Verset de référence", "Key verse"),
    city: t("Ville", "City"),
  },
};

const NOW = "2026-12-18T09:00:00+02:00";
const build = rowBuilder(fileId(0, 2), NOW);

const SERIES = [1, 2, 3].map((n) =>
  build.series(fileId(4, n), `serie-${n}`, t(`Série ${n}`, `Series ${n}`), n === 3 ? "draft" : "published"),
);
const SPEAKERS = ["[Orateur A]", "[Orateur B]", "[Oratrice C]"];
const SERMON_STATUS: Record<number, ContentStatus> = { 1: "draft", 2: "in_review", 3: "approved" };

const BODY = t(
  "Premier paragraphe du texte, rédigé par l’église.\n\n## Sous-titre\n\nDeuxième paragraphe, avec une **mise en valeur** et une liste :\n\n- premier point ;\n- deuxième point.",
  "First paragraph of the text, written by the church.\n\n## Subheading\n\nSecond paragraph, with some **emphasis** and a list:\n\n- first point;\n- second point.",
);

export const DEMO_DATASET: Dataset = {
  ...EMPTY_DATASET,
  profile: build.profile({
    welcome_headline: t("Titre d’accueil", "Welcome headline"),
    welcome_message: t("Message d’accueil en une ou deux phrases.", "Welcome message in one or two sentences."),
    pastor_name: "[Nom du pasteur]",
    pastor_name_i18n: t("Noms des pasteurs", "Pastors’ names"),
    pastor_title: t("Titre", "Title"),
    pastor_message: t("Courte introduction du pasteur…", "Short introduction from the pastor…"),
    address: "[Adresse]",
    address_i18n: t("Adresse", "Address"),
    landmark: t("Repère", "Landmark"),
    phone: "+000 000 000 000",
    whatsapp: "+000 000 000 000",
    email: "contact@example.org",
    social: { facebook: "https://example.org/facebook", youtube: "https://example.org/youtube" },
    brand_primary: "#1F6F5C",
    brand_accent: "#8A4B2A",
  }),
  media: [
    build.media(fileId(9, 1), "logo.png", "image/png", 14_200, t("Logo", "Logo")),
    build.media(fileId(9, 2), "culte.jpg", "image/jpeg", 118_400, t("Photo du culte", "Service photo")),
    build.media(fileId(9, 3), "programme.pdf", "application/pdf", 240_000, null),
  ],
  schedules: [
    build.schedule(fileId(1, 1), 0, "09:00", t("Culte", "Service"), 0, "11:30"),
    build.schedule(fileId(1, 2), 3, "17:30", t("Étude biblique", "Bible study"), 1),
  ],
  sections: (Object.keys(SECTIONS) as SectionCode[]).map((code, index) => ({
    ...build.section(fileId(11, index + 1), code, SECTIONS[code], index),
    // One hidden section, to review how the editor and the public page treat it.
    is_visible: code !== "magazine",
  })),
  branches: [
    { id: fileId(12, 1), name: "[Siège]", is_headquarters: true, address: "[Adresse du siège]", service_times: null },
    { id: fileId(12, 2), name: "[Annexe 1]", is_headquarters: false, address: "[Adresse de l’annexe]", service_times: null },
    { id: fileId(12, 3), name: "[Annexe 2]", is_headquarters: false, address: null, service_times: null },
  ],
  navigation: [
    build.nav(fileId(5, 1), "header", { fr: "À propos", en: "About" }, "/about", 0),
    build.nav(fileId(5, 2), "header", { fr: "Ministères", en: "Ministries" }, "/ministries", 1),
    build.nav(fileId(5, 3), "header", { fr: "Prédications", en: "Sermons" }, "/sermons", 2),
    build.nav(fileId(5, 4), "header", { fr: "Événements", en: "Events" }, "/events", 3),
    build.nav(fileId(5, 5), "header", { fr: "Contact", en: "Contact" }, "/contact", 4),
    build.nav(fileId(5, 6), "footer", { fr: "Actualités", en: "News" }, "/news", 0),
    build.nav(fileId(5, 7), "footer", { fr: "Confidentialité", en: "Privacy" }, "/privacy", 1),
    { ...build.nav(fileId(5, 8), "footer", { fr: "Mentions légales", en: "Terms" }, "/terms", 2), is_visible: false },
  ],
  announcements: [
    build.announcement({
      id: fileId(6, 1),
      title: t("Annonce en cours", "Current announcement"),
      body: t("Texte court de l’annonce.", "Short announcement text."),
    }),
    build.announcement({ id: fileId(6, 2), title: t("Annonce en préparation", "Announcement in preparation") }, "draft"),
  ],
  series: SERIES,
  sermons: Array.from({ length: 27 }, (_, index) => {
    const n = 27 - index;
    const date = new Date(Date.UTC(2026, 11, 13 - index * 7));
    return build.sermon(
      {
        id: fileId(2, n),
        slug: `predication-${n}`,
        title: t(`Titre de la prédication ${n}`, `Sermon title ${n}`),
        speaker_name: SPEAKERS[index % SPEAKERS.length],
        preached_on: date.toISOString().slice(0, 10),
        series_id: index % 4 === 3 ? null : SERIES[index % 2].id,
        scripture_refs: index % 3 === 0 ? ["[Livre 1:1-10]", "[Livre 2:3]"] : ["[Livre 1:1-10]"],
        description: index === 0 ? BODY : t("Résumé de la prédication en une phrase.", "One-sentence summary of the sermon."),
        language: index % 5 === 4 ? "en" : "fr",
        video_url: index % 2 === 0 ? `https://example.org/demo/video-${n}.mp4` : null,
        audio_url: index % 3 !== 1 ? `https://example.org/demo/audio-${n}.mp3` : null,
        topics: index % 2 === 0 ? ["[thème]"] : [],
      },
      SERMON_STATUS[index] ?? "published",
    );
  }),
  events: [
    build.event({
      id: fileId(3, 1),
      slug: "evenement-1",
      title: t("Titre de l’événement", "Event title"),
      description: BODY,
      venue: "[Lieu]",
      starts_at: "2027-01-10T09:00:00+02:00",
      ends_at: "2027-01-10T12:30:00+02:00",
      capacity: 200,
      registration_open: true,
    }),
    build.event({
      id: fileId(3, 2),
      slug: "evenement-2",
      title: t("Titre de l’événement sur plusieurs jours", "Title of a multi-day event"),
      description: t("Résumé de l’événement.", "Event summary."),
      venue: "[Lieu]",
      starts_at: "2027-01-22T00:00:00+02:00",
      ends_at: "2027-01-24T23:59:00+02:00",
      is_all_day: true,
    }),
    build.event({
      id: fileId(3, 3),
      slug: "evenement-passe",
      title: t("Titre d’un événement passé", "Title of a past event"),
      starts_at: "2026-11-08T15:30:00+02:00",
    }),
    build.event(
      { id: fileId(3, 4), slug: "evenement-brouillon", title: t("Événement en préparation", "Event in preparation"), starts_at: "2027-02-14T10:00:00+02:00" },
      "draft",
    ),
  ],
  pages: [
    build.page({
      id: fileId(7, 1),
      slug: "about",
      title: t("Notre histoire", "Our story"),
      excerpt: t("Résumé de la page.", "Page summary."),
      body: BODY,
      seo_title: t("Titre pour les moteurs de recherche", "Search engine title"),
      seo_description: t("Description pour les moteurs de recherche.", "Search engine description."),
    }),
    build.page({ id: fileId(7, 2), slug: "privacy", title: t("Politique de confidentialité", "Privacy policy"), body: BODY }),
    build.page({ id: fileId(7, 3), slug: "terms", title: t("Mentions légales", "Terms of use") }, "draft"),
    build.page(
      { id: fileId(7, 4), slug: "actualite-1", page_type: "article", title: t("Titre de l’actualité", "News title"), excerpt: t("Résumé de l’actualité en une phrase.", "One-sentence news summary."), body: BODY },
    ),
    build.page(
      { id: fileId(7, 5), slug: "actualite-2", page_type: "article", title: { fr: "[Actualité rédigée en français seulement]" }, excerpt: { fr: "[Résumé en français.]" }, body: { fr: BODY.fr } },
    ),
    build.page(
      { id: fileId(7, 6), slug: "actualite-en-relecture", page_type: "article", title: t("Actualité en relecture", "News item in review") },
      "in_review",
    ),
    build.page(
      { id: fileId(7, 7), slug: "page-programmee", title: t("Page programmée", "Scheduled page"), publish_at: "2027-02-01T06:00:00+02:00" },
    ),
    build.page({ id: fileId(7, 8), slug: "ancienne-page", title: t("Ancienne page", "Old page") }, "archived"),
  ],
  inquiries: [
    build.inquiry({ id: fileId(8, 1), kind: "visit", name: "[Prénom Nom]", phone: "+000 000 000 001", message: "[Message du visiteur.]" }),
    build.inquiry({ id: fileId(8, 2), kind: "contact", name: "[Prénom Nom]", email: "personne@example.org", message: "[Question posée à l’église.]", status: "in_progress" }),
    build.inquiry({ id: fileId(8, 3), kind: "contact", name: "[Prénom Nom]", email: "autre@example.org", message: "[Demande traitée.]", status: "closed", preferred_locale: "en" }),
  ],
  revisions: [
    build.revision(fileId(10, 3), "website_pages", fileId(7, 1), "publish", "approved", "published", "2026-12-17T16:20:00+02:00"),
    build.revision(fileId(10, 2), "website_pages", fileId(7, 1), "approve", "in_review", "approved", "2026-12-17T11:05:00+02:00"),
    build.revision(fileId(10, 1), "website_pages", fileId(7, 1), "submit", "draft", "in_review", "2026-12-16T18:40:00+02:00"),
  ],
};
