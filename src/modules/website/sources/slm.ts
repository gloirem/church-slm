import archive from "../../../../content/slm/archive-content.json";
import media from "../../../../content/slm/media.json";
import content from "../../../../content/slm/site-content.json";
import { buildImportData } from "../../../../scripts/slm-rows.mjs";
import { EMPTY_DATASET, fileId, rowBuilder } from "./build";
import type { Dataset } from "./types";

/**
 * Pilot church content, served while no database is configured: what was
 * copied from its live website on 19 December 2026, and what the source of its
 * former website (supplied by the owner) adds — photos, the weekly programme,
 * messages, events, department pages, the about page, the gallery. Nothing here
 * is invented: a field the files do not contain stays empty.
 *
 * The rows come from `scripts/slm-rows.mjs`, the mapping that
 * `scripts/build-slm-import.mjs` loads into the database, so the site looks
 * the same before and after the database is connected.
 */
const COPIED_AT = "2026-12-19T00:00:00+02:00";
const ORGANIZATION_ID = fileId(0, 1);
const build = rowBuilder(ORGANIZATION_ID, COPIED_AT);
const data = buildImportData(content, archive, media);

const series = data.series.map((item, index) => build.series(fileId(4, index + 1), item.slug, item.title));

export const SLM_DATASET: Dataset = {
  ...EMPTY_DATASET,
  // INTERIM: the images are static files under public/churches/slm until Supabase Storage is live.
  media: data.media.map((image) =>
    build.media(image.id, `site/${image.file}`, image.mime_type, image.bytes, image.alt, {
      path: image.static_path,
      width: image.width,
      height: image.height,
    }),
  ),
  profile: build.profile(data.profile),
  schedules: data.schedules.map((slot, index) => ({
    ...build.schedule(fileId(1, index + 1), slot.weekday, slot.start_time.slice(0, 5), slot.label, slot.position, slot.end_time.slice(0, 5), slot.is_main),
  })),
  sections: data.sections.map((section, index) => build.section(fileId(11, index + 1), section.code, section.content, section.position)),
  // The seeded headquarters branch has a placeholder name and no address yet.
  branches: [{ id: fileId(12, 1), name: content.organization.name, is_headquarters: true, address: null, service_times: null }],
  series,
  sermons: data.sermons.map(({ series: seriesSlug, thumbnail, ...sermon }, index) =>
    build.sermon({
      ...sermon,
      id: fileId(2, index + 1),
      series_id: series.find((item) => item.slug === seriesSlug)?.id ?? null,
      thumbnail_media_id: thumbnail,
    }),
  ),
  events: data.events.map(({ image, ...event }, index) => build.event({ ...event, id: fileId(3, index + 1), image_media_id: image })),
  pages: data.pages.map(({ image, ...page }, index) => build.page({ ...page, id: fileId(6, index + 1), og_image_media_id: image })),
};
