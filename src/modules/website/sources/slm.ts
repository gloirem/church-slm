import content from "../../../../content/slm/site-content.json";
import type { SectionCode, SectionContent } from "../sections";
import { EMPTY_DATASET, fileId, rowBuilder, slugify } from "./build";
import type { Dataset } from "./types";

/**
 * Pilot church content, copied from its live website on 19 December 2026 and
 * served while no database is configured. Nothing here is invented: a field
 * the file does not contain stays empty.
 *
 * The rows have the shape of the database rows, and the mapping is the one
 * `scripts/build-slm-import.mjs` uses to load the same file into the database
 * (a unit test compares the two), so the site looks the same before and after
 * the database is connected.
 */
const COPIED_AT = "2026-12-19T00:00:00+02:00";
const ORGANIZATION_ID = fileId(0, 1);
const build = rowBuilder(ORGANIZATION_ID, COPIED_AT);

const [messageStart] = content.latest_message.dates.split(" to ");

/** Homepage sections in display order: the position is the index. */
const SECTIONS: { [Code in SectionCode]: SectionContent[Code] } = {
  hero: { eyebrow: content.hero.eyebrow, actions: content.hero.actions },
  about: { church_description: content.pastors.church_description },
  vision: content.vision,
  mission: content.mission,
  departments: content.departments,
  magazine: content.magazine,
  closing_call: content.closing_call,
  footer: {
    tagline: content.organization.tagline,
    verse: content.organization.footer_verse,
    city: content.organization.city,
  },
};

export const SLM_DATASET: Dataset = {
  ...EMPTY_DATASET,
  profile: build.profile({
    welcome_headline: content.hero.headline,
    welcome_message: content.hero.message,
    pastor_name: content.pastors.names.fr,
    pastor_name_i18n: content.pastors.names,
    pastor_title: content.pastors.title,
    address: content.location.address.fr,
    address_i18n: content.location.address,
    landmark: content.location.landmark,
    phone: content.contact.phone,
    whatsapp: content.contact.whatsapp,
    email: content.contact.email,
    social: {
      facebook: content.contact.facebook,
      youtube: content.contact.youtube,
      whatsapp_channel: content.contact.whatsapp_channel,
    },
  }),
  schedules: content.service_times.map((service, index) =>
    build.schedule(fileId(1, index + 1), service.weekday, service.start, service.label, index, service.end),
  ),
  sections: (Object.keys(SECTIONS) as SectionCode[]).map((code, index) =>
    build.section(fileId(11, index + 1), code, SECTIONS[code], index),
  ),
  // The seeded headquarters branch has a placeholder name and no address yet.
  branches: [{ id: fileId(12, 1), name: content.organization.name, is_headquarters: true, address: null, service_times: null }],
  sermons: [
    build.sermon({
      id: fileId(2, 1),
      slug: slugify(content.latest_message.title.fr.split(/\s:\s/)[0]),
      title: content.latest_message.title,
      speaker_name: content.latest_message.speaker,
      preached_on: messageStart,
    }),
  ],
  events: [
    build.event({
      id: fileId(3, 1),
      slug: slugify(content.current_event.title.fr),
      title: content.current_event.title,
      description: content.current_event.theme,
      // The source gives days without hours.
      starts_at: `${content.current_event.starts_on}T00:00:00+02:00`,
      ends_at: `${content.current_event.ends_on}T23:59:00+02:00`,
      is_all_day: true,
    }),
  ],
};
