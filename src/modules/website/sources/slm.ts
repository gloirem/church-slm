import content from "../../../../content/slm/site-content.json";
import type { Editorial } from "../types";
import { EMPTY_DATASET, fileId, rowBuilder, slugify } from "./build";
import type { Dataset } from "./types";

/**
 * Pilot church content, copied from its live website on 19 December 2026.
 * Nothing here is invented: a field the file does not contain stays empty.
 */
export const SLM_EDITORIAL: Editorial = content;

const COPIED_AT = "2026-12-19T00:00:00+02:00";
const build = rowBuilder(fileId(0, 1), COPIED_AT);

const scheduleIds = content.service_times.map((_, index) => fileId(1, index + 1));
const [messageStart] = content.latest_message.dates.split(" to ");

export const SLM_DATASET: Dataset = {
  ...EMPTY_DATASET,
  profile: build.profile({
    welcome_headline: content.hero.headline,
    welcome_message: content.hero.message,
    pastor_name: content.pastors.names.fr,
    pastor_title: content.pastors.title,
    pastor_message: content.pastors.church_description,
    address: content.location.address.fr,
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
    build.schedule(scheduleIds[index], service.weekday, service.start, service.label, index),
  ),
  scheduleEndTimes: Object.fromEntries(content.service_times.map((service, index) => [scheduleIds[index], service.end])),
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
      // The source gives dates without times: midnight marks a date-only event.
      starts_at: `${content.current_event.starts_on}T00:00:00+02:00`,
      ends_at: `${content.current_event.ends_on}T23:59:00+02:00`,
    }),
  ],
};
