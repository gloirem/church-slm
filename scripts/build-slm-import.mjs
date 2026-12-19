// Builds supabase/import/slm_content.sql from content/slm/site-content.json.
//
//   node scripts/build-slm-import.mjs           write the SQL file
//   node scripts/build-slm-import.mjs --print   print the SQL instead
//
// The SQL is idempotent: running it again changes nothing, and a later run
// after the content file changed updates the same rows. It is meant to be run
// by a back-office session (role `postgres`: SQL editor, psql, or the Supabase
// MCP), never through the public API. No secret, no network access here.
//
// What goes where is described in the header of the generated file. The
// mapping mirrors src/modules/website/sources/slm.ts (the content served when
// no database is configured); a unit test keeps the two in step.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const CONTENT_FILE = resolve(ROOT, "content/slm/site-content.json");
export const OUTPUT_FILE = resolve(ROOT, "supabase/import/slm_content.sql");

export const ORG_SLUG = "slm";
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

/** Rows to load, as plain data (also used by the unit test). */
export function buildImportData(content) {
  const [messageStart] = content.latest_message.dates.split(" to ");
  return {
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
      },
    },
    schedules: content.service_times.map((service, position) => ({
      weekday: service.weekday,
      start_time: `${service.start}:00`,
      end_time: `${service.end}:00`,
      label: service.label,
      position,
    })),
    sections: [
      { code: "hero", content: { eyebrow: content.hero.eyebrow, actions: content.hero.actions } },
      { code: "about", content: { church_description: content.pastors.church_description } },
      { code: "vision", content: content.vision },
      { code: "mission", content: content.mission },
      { code: "departments", content: content.departments },
      { code: "magazine", content: content.magazine },
      { code: "closing_call", content: content.closing_call },
      {
        code: "footer",
        content: {
          tagline: content.organization.tagline,
          verse: content.organization.footer_verse,
          city: content.organization.city,
        },
      },
    ].map((section, position) => ({ ...section, position })),
    sermon: {
      slug: slugify(content.latest_message.title.fr.split(/\s:\s/)[0]),
      title: content.latest_message.title,
      speaker_name: content.latest_message.speaker,
      preached_on: messageStart,
      language: "fr",
    },
    event: {
      slug: slugify(content.current_event.title.fr),
      title: content.current_event.title,
      description: content.current_event.theme,
      starts_at: `${content.current_event.starts_on}T00:00:00${UTC_OFFSET}`,
      ends_at: `${content.current_event.ends_on}T23:59:00${UTC_OFFSET}`,
      is_all_day: true,
    },
  };
}

const text = (value) => (value === null || value === undefined ? "null" : `'${String(value).replaceAll("'", "''")}'`);
const json = (value) => (value === null || value === undefined ? "null" : `${text(JSON.stringify(value))}::jsonb`);

export function buildImportSql(content) {
  const data = buildImportData(content);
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
  ];
  const names = profileColumns.map(([name]) => name);

  return `-- GENERATED FILE — do not edit. Source: content/slm/site-content.json
-- Rebuild: node scripts/build-slm-import.mjs
--
-- Loads the pilot church's website content (copied from its live site on
-- 19 December 2026) into the database, for the organization with slug '${ORG_SLUG}'.
-- French and English exactly as in the file. Nothing is invented, no image is
-- loaded (none was supplied), no user is created.
--
-- Run as a back-office session (role postgres), after every migration and the
-- two seed files. IDEMPOTENT: a second run changes no row.
--
--   organization_public_profiles  welcome headline and message (hero), pastors'
--                                 names and title, address, landmark, phone,
--                                 WhatsApp, e-mail, social links. Colours, logo,
--                                 photo and pastor_message are left untouched.
--   service_schedules             the ${data.schedules.length} service times with their end, organization-wide
--                                 (branch_id null), matched on weekday + start time.
--   website_sections              ${data.sections.map((section) => section.code).join(", ")}.
--                                 A section hidden by staff stays hidden.
--   sermons                       the latest message, PUBLISHED.
--   events                        the prayer marathon, PUBLISHED, public, all-day.
--
-- Publication. Status normally changes only through set_content_status(), which
-- needs a signed-in user holding cms.publish — and no user exists yet. A
-- back-office session is not an API user, so the workflow guard lets it write
-- the published state directly; this file sets the SAME fields the function
-- sets (status 'published', published_at now(), archived_at null) and writes
-- the SAME history row to content_revisions (action 'publish', draft →
-- published, snapshot of the row, actor null = back-office import). On a later
-- run an existing sermon or event keeps whatever status staff gave it; only its
-- texts are brought back in line with the file.
--
-- Not loaded (no column for it; reported, not guessed):
--   * latest_message.dates gives a range (${content.latest_message.dates}); sermons
--     has one date, preached_on: the first day is stored.
--   * organization.name is already organizations.name (seed).
--   * _source and existing_site_sections describe the old site; they are not content.

begin;

do $$
begin
  if not exists (select 1 from public.organizations where slug = '${ORG_SLUG}') then
    raise exception 'organization ''${ORG_SLUG}'' not found: apply the seed files first';
  end if;
end $$;

-- 1. Public profile and contacts -------------------------------------------------
insert into public.organization_public_profiles as p (organization_id, ${names.join(", ")})
select o.id,
${profileColumns.map(([, value]) => `       ${value}`).join(",\n")}
from public.organizations o
where o.slug = '${ORG_SLUG}'
on conflict (organization_id) do update
  set ${names.map((name) => `${name} = excluded.${name}`).join(",\n      ")}
  where (${names.map((name) => `p.${name}`).join(", ")})
        is distinct from (${names.map((name) => `excluded.${name}`).join(", ")});

-- 2. Service times ---------------------------------------------------------------
create temporary table _slm_schedules (weekday smallint, start_time time, end_time time, label jsonb, position int)
  on commit drop;
insert into _slm_schedules values
${data.schedules
  .map((s) => `  (${s.weekday}, ${text(s.start_time)}, ${text(s.end_time)}, ${json(s.label)}, ${s.position})`)
  .join(",\n")};

update public.service_schedules s
   set end_time = f.end_time, label = f.label, position = f.position, is_active = true
  from _slm_schedules f, public.organizations o
 where o.slug = '${ORG_SLUG}' and s.organization_id = o.id and s.branch_id is null
   and s.weekday = f.weekday and s.start_time = f.start_time
   and (s.end_time, s.label, s.position, s.is_active) is distinct from (f.end_time, f.label, f.position, true);

insert into public.service_schedules (organization_id, weekday, start_time, end_time, label, position)
select o.id, f.weekday, f.start_time, f.end_time, f.label, f.position
from _slm_schedules f, public.organizations o
where o.slug = '${ORG_SLUG}'
  and not exists (select 1 from public.service_schedules s
                  where s.organization_id = o.id and s.branch_id is null
                    and s.weekday = f.weekday and s.start_time = f.start_time);

-- 3. Homepage sections -----------------------------------------------------------
insert into public.website_sections as w (organization_id, code, content, position)
select o.id, f.code, f.content, f.position
from public.organizations o,
     (values
${data.sections.map((s) => `       (${text(s.code)}, ${json(s.content)}, ${s.position})`).join(",\n")}
     ) as f (code, content, position)
where o.slug = '${ORG_SLUG}'
on conflict (organization_id, code) do update
  set content = excluded.content, position = excluded.position
  where (w.content, w.position) is distinct from (excluded.content, excluded.position);

-- 4. Latest message → published sermon --------------------------------------------
with saved as (
  insert into public.sermons as s
    (organization_id, slug, title, speaker_name, preached_on, language, status, published_at)
  select o.id, ${text(data.sermon.slug)}, ${json(data.sermon.title)}, ${text(data.sermon.speaker_name)},
         ${text(data.sermon.preached_on)}::date, ${text(data.sermon.language)}, 'published', now()
  from public.organizations o
  where o.slug = '${ORG_SLUG}'
  on conflict (organization_id, slug) do update
    set title = excluded.title, speaker_name = excluded.speaker_name,
        preached_on = excluded.preached_on, language = excluded.language
    where (s.title, s.speaker_name, s.preached_on, s.language)
          is distinct from (excluded.title, excluded.speaker_name, excluded.preached_on, excluded.language)
  returning s.id, s.organization_id, s.branch_id, (s.xmax = 0) as is_new, to_jsonb(s) as snapshot
)
insert into public.content_revisions
  (organization_id, branch_id, entity_table, entity_id, action, from_status, to_status, actor_profile_id, snapshot)
select organization_id, branch_id, 'sermons', id, 'publish', 'draft', 'published', null, snapshot
from saved
where is_new;

-- 5. Prayer marathon → published public event -------------------------------------
with saved as (
  insert into public.events as e
    (organization_id, slug, title, description, starts_at, ends_at, is_all_day, is_public, status, published_at)
  select o.id, ${text(data.event.slug)}, ${json(data.event.title)}, ${json(data.event.description)},
         ${text(data.event.starts_at)}::timestamptz, ${text(data.event.ends_at)}::timestamptz,
         ${data.event.is_all_day}, true, 'published', now()
  from public.organizations o
  where o.slug = '${ORG_SLUG}'
  on conflict (organization_id, slug) do update
    set title = excluded.title, description = excluded.description,
        starts_at = excluded.starts_at, ends_at = excluded.ends_at, is_all_day = excluded.is_all_day
    where (e.title, e.description, e.starts_at, e.ends_at, e.is_all_day)
          is distinct from (excluded.title, excluded.description, excluded.starts_at, excluded.ends_at, excluded.is_all_day)
  returning e.id, e.organization_id, e.branch_id, (e.xmax = 0) as is_new, to_jsonb(e) as snapshot
)
insert into public.content_revisions
  (organization_id, branch_id, entity_table, entity_id, action, from_status, to_status, actor_profile_id, snapshot)
select organization_id, branch_id, 'events', id, 'publish', 'draft', 'published', null, snapshot
from saved
where is_new;

commit;
`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sql = buildImportSql(JSON.parse(readFileSync(CONTENT_FILE, "utf8")));
  if (process.argv.includes("--print")) process.stdout.write(sql);
  else {
    writeFileSync(OUTPUT_FILE, sql);
    console.log(`Wrote ${OUTPUT_FILE} (${sql.length} characters)`);
  }
}
