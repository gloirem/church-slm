// Builds supabase/import/slm_content.sql from the pilot church's content files:
//
//   content/slm/site-content.json     copied from the live site (homepage)
//   content/slm/archive-content.json  extracted from the former site's source (scripts/extract-slm-archive.mjs)
//   content/slm/media.json            optimised images (scripts/optimize-slm-images.mjs)
//
//   node scripts/build-slm-import.mjs           write the SQL file
//   node scripts/build-slm-import.mjs --print   print the SQL instead
//
// The SQL is idempotent: running it again changes nothing, and a later run
// after the content files changed updates the same rows. It is meant to be run
// by a back-office session (role `postgres`: SQL editor, psql, or the Supabase
// MCP), never through the public API. No secret, no network access here.
//
// The rows come from scripts/slm-rows.mjs, the same mapping the site uses when
// no database is configured (src/modules/website/sources/slm.ts).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildImportData } from "./slm-rows.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const CONTENT_FILE = resolve(ROOT, "content/slm/site-content.json");
export const ARCHIVE_FILE = resolve(ROOT, "content/slm/archive-content.json");
export const MEDIA_FILE = resolve(ROOT, "content/slm/media.json");
export const OUTPUT_FILE = resolve(ROOT, "supabase/import/slm_content.sql");

export const ORG_SLUG = "slm";

export function readSources() {
  const read = (file) => JSON.parse(readFileSync(file, "utf8"));
  return { content: read(CONTENT_FILE), archive: read(ARCHIVE_FILE), media: read(MEDIA_FILE) };
}

const text = (value) => (value === null || value === undefined ? "null" : `'${String(value).replaceAll("'", "''")}'`);
const json = (value) => (value === null || value === undefined ? "null::jsonb" : `${text(JSON.stringify(value))}::jsonb`);
const uuid = (value) => (value ? `${text(value)}::uuid` : "null::uuid");
const date = (value) => (value ? `${text(value)}::date` : "null::date");
const texts = (values) => (values.length > 0 ? `array[${values.map(text).join(", ")}]::text[]` : "'{}'::text[]");
const rows = (lines) => lines.map((line) => `       (${line})`).join(",\n");
const distinct = (alias, names) =>
  `(${names.map((name) => `${alias}.${name}`).join(", ")})\n          is distinct from (${names.map((name) => `excluded.${name}`).join(", ")})`;
const assign = (names) => names.map((name) => `${name} = excluded.${name}`).join(", ");

/** Upsert of published workflow rows plus the history row `set_content_status()` would have written. */
function publishedUpsert({ table, alias, columns, values, source, updatable }) {
  return `with f (${columns.join(", ")}) as (
     values
${rows(values)}
), saved as (
  insert into public.${table} as ${alias}
    (organization_id, ${source.map(([column]) => column).join(", ")}, status, published_at)
  select o.id, ${source.map(([, expression]) => expression).join(", ")}, 'published', now()
  from f, public.organizations o
  where o.slug = '${ORG_SLUG}'
  on conflict (organization_id, slug) do update
    set ${assign(updatable)}
    where ${distinct(alias, updatable)}
  returning ${alias}.id, ${alias}.organization_id, ${table === "sermon_series" ? "null::uuid as branch_id" : `${alias}.branch_id`}, (${alias}.xmax = 0) as is_new, to_jsonb(${alias}) as snapshot
)
insert into public.content_revisions
  (organization_id, branch_id, entity_table, entity_id, action, from_status, to_status, actor_profile_id, snapshot)
select organization_id, branch_id, '${table}', id, 'publish', 'draft', 'published', null, snapshot
from saved
where is_new;`;
}

export function buildImportSql(data) {
  const p = data.profile;
  const profileColumns = [
    ["welcome_headline", json(p.welcome_headline)],
    ["welcome_message", json(p.welcome_message)],
    ["pastor_name", text(p.pastor_name)],
    ["pastor_name_i18n", json(p.pastor_name_i18n)],
    ["pastor_title", json(p.pastor_title)],
    ["address", text(p.address)],
    ["address_i18n", json(p.address_i18n)],
    ["landmark", json(p.landmark)],
    ["phone", text(p.phone)],
    ["whatsapp", text(p.whatsapp)],
    ["email", text(p.email)],
    ["social", json(p.social)],
    ["logo_media_id", uuid(p.logo_media_id)],
    ["hero_media_id", uuid(p.hero_media_id)],
    ["brand_primary", text(p.brand_primary)],
    ["brand_accent", text(p.brand_accent)],
  ];
  const names = profileColumns.map(([name]) => name);
  const mediaColumns = ["storage_path", "static_path", "mime_type", "alt", "width", "height", "bytes", "is_public"];

  return `-- GENERATED FILE — do not edit.
-- Sources: content/slm/site-content.json, content/slm/archive-content.json, content/slm/media.json
-- Rebuild: node scripts/build-slm-import.mjs
--
-- Loads the pilot church's website content into the database, for the
-- organization with slug '${ORG_SLUG}': what was copied from its live site on
-- 19 December 2026, and what its former website's source (supplied by the owner)
-- adds. French and English exactly as written by the church. Nothing is
-- invented, no user is created, no payment detail is stored.
--
-- Run as a back-office session (role postgres), after every migration and the
-- two seed files. IDEMPOTENT: a second run changes no row.
--
--   media_assets                  ${data.media.length} images. INTERIM: the files are static assets deployed with
--                                 the site (static_path, public/churches/${ORG_SLUG}/); storage_path is
--                                 where each file goes once Supabase Storage is live.
--   organization_public_profiles  welcome headline and message (hero), pastors' names and title,
--                                 address, landmark, phone, WhatsApp, e-mail, social and map links,
--                                 logo, homepage photo and brand colours. pastor_message is untouched.
--   service_schedules             ${data.schedules.filter((s) => s.is_main).length} main services and ${data.schedules.filter((s) => !s.is_main).length} other weekly gatherings (is_main false),
--                                 organization-wide (branch_id null), matched on weekday + start time.
--   website_sections              ${data.sections.map((section) => section.code).join(", ")}.
--                                 A section hidden by staff stays hidden.
--   sermon_series, sermons        ${data.series.length} series and ${data.sermons.length} messages, PUBLISHED.
--   events                        ${data.events.length} events, PUBLISHED, public.
--   website_pages                 ${data.pages.length} pages, PUBLISHED: ${data.pages.map((page) => page.slug).join(", ")}.
--                                 "giving" is information only: nothing is collected.
--
-- Publication. Status normally changes only through set_content_status(), which
-- needs a signed-in user holding cms.publish — and no user exists yet. A
-- back-office session is not an API user, so the workflow guard lets it write
-- the published state directly; this file sets the SAME fields the function
-- sets (status 'published', published_at now(), archived_at null) and writes
-- the SAME history row to content_revisions (action 'publish', draft →
-- published, snapshot of the row, actor null = back-office import). On a later
-- run an existing row keeps whatever status staff gave it; only its texts are
-- brought back in line with the files.
--
-- Superseded. The one-line "latest message" loaded earlier from the live
-- homepage (${data.superseded_sermons.join(", ")}) is replaced by the messages of its series: if
-- it is still published it is ARCHIVED (status 'archived', archived_at now(),
-- history row 'archive') — never deleted; staff can restore it.
--
-- Not loaded (no column for it; reported, not guessed):
--   * a message whose source gives only a month has no preached_on date;
--   * sermons.topics and events.venue are single-language columns: French is stored;
--   * organization.name is already organizations.name (seed).

begin;

do $$
begin
  if not exists (select 1 from public.organizations where slug = '${ORG_SLUG}') then
    raise exception 'organization ''${ORG_SLUG}'' not found: apply the seed files first';
  end if;
end $$;

-- 1. Images (media registry) -------------------------------------------------------
insert into public.media_assets as m (id, organization_id, ${mediaColumns.join(", ")})
select f.id, o.id, o.id::text || '/hq/site/' || f.file, f.static_path, f.mime_type, f.alt, f.width, f.height, f.bytes, true
from public.organizations o,
     (values
${rows(
  data.media.map(
    (image) =>
      `${uuid(image.id)}, ${text(image.file)}, ${text(image.static_path)}, ${text(image.mime_type)}, ${json(image.alt)}, ${image.width}, ${image.height}, ${image.bytes}`,
  ),
)}
     ) as f (id, file, static_path, mime_type, alt, width, height, bytes)
where o.slug = '${ORG_SLUG}'
on conflict (id) do update
  set ${assign(mediaColumns)}
  where m.organization_id = excluded.organization_id
    and ${distinct("m", mediaColumns)};

-- 2. Public profile, contacts, logo and homepage photo ------------------------------
insert into public.organization_public_profiles as p (organization_id, ${names.join(", ")})
select o.id,
${profileColumns.map(([, value]) => `       ${value}`).join(",\n")}
from public.organizations o
where o.slug = '${ORG_SLUG}'
on conflict (organization_id) do update
  set ${names.map((name) => `${name} = excluded.${name}`).join(",\n      ")}
  where (${names.map((name) => `p.${name}`).join(", ")})
        is distinct from (${names.map((name) => `excluded.${name}`).join(", ")});

-- 3. Service times and weekly gatherings -------------------------------------------
create temporary table _slm_schedules (weekday smallint, start_time time, end_time time, label jsonb, position int, is_main boolean)
  on commit drop;
insert into _slm_schedules values
${data.schedules
  .map((s) => `  (${s.weekday}, ${text(s.start_time)}, ${text(s.end_time)}, ${json(s.label)}, ${s.position}, ${s.is_main})`)
  .join(",\n")};

update public.service_schedules s
   set end_time = f.end_time, label = f.label, position = f.position, is_main = f.is_main, is_active = true
  from _slm_schedules f, public.organizations o
 where o.slug = '${ORG_SLUG}' and s.organization_id = o.id and s.branch_id is null
   and s.weekday = f.weekday and s.start_time = f.start_time
   and (s.end_time, s.label, s.position, s.is_main, s.is_active) is distinct from (f.end_time, f.label, f.position, f.is_main, true);

insert into public.service_schedules (organization_id, weekday, start_time, end_time, label, position, is_main)
select o.id, f.weekday, f.start_time, f.end_time, f.label, f.position, f.is_main
from _slm_schedules f, public.organizations o
where o.slug = '${ORG_SLUG}'
  and not exists (select 1 from public.service_schedules s
                  where s.organization_id = o.id and s.branch_id is null
                    and s.weekday = f.weekday and s.start_time = f.start_time);

-- 4. Sections (homepage, about page, gallery) ---------------------------------------
insert into public.website_sections as w (organization_id, code, content, position)
select o.id, f.code, f.content, f.position
from public.organizations o,
     (values
${rows(data.sections.map((s) => `${text(s.code)}, ${json(s.content)}, ${s.position}`))}
     ) as f (code, content, position)
where o.slug = '${ORG_SLUG}'
on conflict (organization_id, code) do update
  set content = excluded.content, position = excluded.position
  where (w.content, w.position) is distinct from (excluded.content, excluded.position);

-- 5. Message series → published -----------------------------------------------------
${publishedUpsert({
  table: "sermon_series",
  alias: "s",
  columns: ["slug", "title"],
  values: data.series.map((series) => `${text(series.slug)}, ${json(series.title)}`),
  source: [["slug", "f.slug"], ["title", "f.title"]],
  updatable: ["title"],
})}

-- 6. Messages → published sermons ----------------------------------------------------
${publishedUpsert({
  table: "sermons",
  alias: "s",
  columns: ["slug", "series_slug", "title", "speaker_name", "preached_on", "language", "description", "video_url", "topics", "scripture_refs", "thumbnail_media_id"],
  values: data.sermons.map(
    (s) =>
      `${text(s.slug)}, ${text(s.series)}, ${json(s.title)}, ${text(s.speaker_name)}, ${date(s.preached_on)}, ${text(s.language)}, ${json(s.description)}, ${text(s.video_url)}, ${texts(s.topics)}, ${texts(s.scripture_refs)}, ${uuid(s.thumbnail)}`,
  ),
  source: [
    ["slug", "f.slug"],
    ["series_id", "(select x.id from public.sermon_series x where x.organization_id = o.id and x.slug = f.series_slug)"],
    ["title", "f.title"],
    ["speaker_name", "f.speaker_name"],
    ["preached_on", "f.preached_on"],
    ["language", "f.language"],
    ["description", "f.description"],
    ["video_url", "f.video_url"],
    ["topics", "f.topics"],
    ["scripture_refs", "f.scripture_refs"],
    ["thumbnail_media_id", "f.thumbnail_media_id"],
  ],
  updatable: ["series_id", "title", "speaker_name", "preached_on", "language", "description", "video_url", "topics", "scripture_refs", "thumbnail_media_id"],
})}

-- 6b. The summary row these messages replace: archived, not deleted -------------------
with gone as (
  update public.sermons s
     set status = 'archived', archived_at = now()
    from public.organizations o
   where o.slug = '${ORG_SLUG}' and s.organization_id = o.id
     and s.slug = any (${texts(data.superseded_sermons)}) and s.status = 'published'
  returning s.id, s.organization_id, s.branch_id, to_jsonb(s) as snapshot
)
insert into public.content_revisions
  (organization_id, branch_id, entity_table, entity_id, action, from_status, to_status, actor_profile_id, snapshot)
select organization_id, branch_id, 'sermons', id, 'archive', 'published', 'archived', null, snapshot
from gone;

-- 7. Events → published public events -------------------------------------------------
${publishedUpsert({
  table: "events",
  alias: "e",
  columns: ["slug", "title", "description", "venue", "starts_at", "ends_at", "is_all_day", "image_media_id"],
  values: data.events.map(
    (e) =>
      `${text(e.slug)}, ${json(e.title)}, ${json(e.description)}, ${text(e.venue)}, ${text(e.starts_at)}::timestamptz, ${text(e.ends_at)}::timestamptz, ${e.is_all_day}, ${uuid(e.image)}`,
  ),
  source: [
    ["slug", "f.slug"],
    ["title", "f.title"],
    ["description", "f.description"],
    ["venue", "f.venue"],
    ["starts_at", "f.starts_at"],
    ["ends_at", "f.ends_at"],
    ["is_all_day", "f.is_all_day"],
    ["image_media_id", "f.image_media_id"],
    ["is_public", "true"],
  ],
  updatable: ["title", "description", "venue", "starts_at", "ends_at", "is_all_day", "image_media_id"],
})}

-- 8. Pages (departments, giving information, appointments) → published ----------------
${publishedUpsert({
  table: "website_pages",
  alias: "w",
  columns: ["slug", "title", "excerpt", "body", "og_image_media_id"],
  values: data.pages.map((page) => `${text(page.slug)}, ${json(page.title)}, ${json(page.excerpt)}, ${json(page.body)}, ${uuid(page.image)}`),
  source: [
    ["slug", "f.slug"],
    ["page_type", "'page'"],
    ["title", "f.title"],
    ["excerpt", "f.excerpt"],
    ["body", "f.body"],
    ["og_image_media_id", "f.og_image_media_id"],
  ],
  updatable: ["title", "excerpt", "body", "og_image_media_id"],
})}

commit;
`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { content, archive, media } = readSources();
  const sql = buildImportSql(buildImportData(content, archive, media));
  if (process.argv.includes("--print")) process.stdout.write(sql);
  else {
    writeFileSync(OUTPUT_FILE, sql);
    console.log(`Wrote ${OUTPUT_FILE} (${sql.length} characters)`);
  }
}
