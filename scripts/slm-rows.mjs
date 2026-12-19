// The pilot church's content as database-shaped rows. Pure data mapping, no
// file or network access: used by BOTH the site (src/modules/website/sources/slm.ts,
// when no database is configured) and the import (scripts/build-slm-import.mjs),
// so the two cannot drift apart.
//
//   content  content/slm/site-content.json     copied from the live site (homepage)
//   archive  content/slm/archive-content.json  extracted from the former site's source
//   media    content/slm/media.json            optimised images and their alt texts

/** The church's time zone is Africa/Lubumbashi: UTC+02:00 all year. */
const UTC_OFFSET = "+02:00";

/** Same rule as `slugify` in src/modules/website/sources/build.ts. */
export function slugify(text) {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/, "");
}

export function buildImportData(content, archive, media) {
  const departmentItems = archive.sections.departments_items;
  const issues = archive.sections.magazine.issues;
  if (departmentItems.length !== content.departments.items.length || issues.length !== content.magazine.issues.length) {
    throw new Error("The archive and the content file no longer list the same departments or magazine issues");
  }
  return {
    media: media.images.map((image) => ({
      id: image.id,
      file: image.file,
      static_path: image.static_path,
      mime_type: image.mime_type,
      width: image.width,
      height: image.height,
      bytes: image.bytes,
      alt: image.alt,
    })),
    profile: {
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
        maps: archive.links.maps,
      },
      logo_media_id: archive.images.logo,
      hero_media_id: archive.images.hero,
      brand_primary: archive.brand.primary,
      brand_accent: archive.brand.accent,
    },
    // The two main Sunday services, then the other weekly gatherings.
    schedules: [
      ...content.service_times.map((service) => ({ ...service, is_main: true })),
      ...archive.gatherings.map((gathering) => ({ ...gathering, is_main: false })),
    ].map((row, position) => ({
      weekday: row.weekday,
      start_time: `${row.start}:00`,
      end_time: `${row.end}:00`,
      label: row.label,
      position,
      is_main: row.is_main,
    })),
    sections: [
      { code: "hero", content: { eyebrow: content.hero.eyebrow, actions: content.hero.actions } },
      { code: "about", content: { church_description: content.pastors.church_description } },
      { code: "vision", content: content.vision },
      { code: "mission", content: content.mission },
      { code: "departments", content: { headline: content.departments.headline, intro: content.departments.intro, items: departmentItems } },
      {
        code: "magazine",
        content: { name: content.magazine.name, description: content.magazine.description, issues, note: archive.sections.magazine.note },
      },
      { code: "closing_call", content: content.closing_call },
      {
        code: "footer",
        content: {
          tagline: content.organization.tagline,
          verse: content.organization.footer_verse,
          city: content.organization.city,
        },
      },
      { code: "about_page", content: archive.sections.about_page },
      { code: "gallery", content: archive.sections.gallery },
      { code: "appearance", content: archive.sections.appearance },
    ].map((section, position) => ({ ...section, position })),
    series: archive.series,
    sermons: archive.sermons.map((sermon) => ({ ...sermon, language: "fr" })),
    /**
     * The one-line "latest message" loaded on 19 December 2026 from the live homepage. The archive
     * holds the three messages of that series, so the summary row is archived (never deleted).
     */
    superseded_sermons: [slugify(content.latest_message.title.fr.split(/\s:\s/)[0])],
    events: [
      {
        slug: slugify(content.current_event.title.fr),
        title: content.current_event.title,
        description: content.current_event.theme,
        venue: null,
        // The source gives days without hours.
        starts_at: `${content.current_event.starts_on}T00:00:00${UTC_OFFSET}`,
        ends_at: `${content.current_event.ends_on}T23:59:00${UTC_OFFSET}`,
        is_all_day: true,
        image: null,
      },
      ...archive.events,
    ],
    pages: archive.pages,
  };
}
