-- Phase 2 gaps · 01 · homepage sections, and the columns the public site was missing.
-- Contract: docs/phase-2-contract.md ("As built"). Found while building the
-- front end (DEVELOPMENT_STATUS.md, "Gaps between the contract and what the
-- site needs"). Nothing applied earlier is renamed, retyped or removed.

-- ---------------------------------------------------------------------------
-- website_sections — the blocks of the homepage that had no home: hero, vision,
-- mission (pillars, values), about (church description), departments,
-- magazine (and its issues), closing call, footer (verse, tagline, city).
--
-- Why ONE table keyed by a section code, with the content as jsonb:
--   * each section has its own shape (a list of pillars, a list of nine
--     departments, magazine issues …) and exactly one row per church. Eight
--     typed tables, or some thirty nullable columns on the public profile,
--     would cost a migration every time the homepage design gains or changes
--     a block; here a new block is a new code and the app owns its shape;
--   * the rows are small, always read together (one query for the homepage)
--     and never filtered by what is inside the jsonb;
--   * position and is_visible let a church reorder or hide a block without
--     losing its text.
-- Why not the publication workflow (status / set_content_status): these blocks
-- are part of the church's standing presentation, like the public profile, the
-- menus and the service times. They follow the SAME pattern as those tables:
-- live at once, public when is_visible, written with cms.publish at
-- organization scope, every change in audit_logs. There is no DELETE: a block
-- is hidden, not removed.
--
-- content: bilingual texts are {"fr": "...", "en": "..."} as everywhere else;
-- the app validates the shape per code (src/modules/website/sections.ts). The
-- database bounds what it stores: an object, at most 60 000 characters, no
-- single text longer than 5 000. Like every other text here it is plain text —
-- rendered escaped by the server, never as HTML.
-- ---------------------------------------------------------------------------
create function app.is_section_content(p_value jsonb) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select p_value is not null
     and jsonb_typeof(p_value) = 'object'
     and length(p_value::text) <= 60000
     and not exists (select 1 from jsonb_path_query(p_value, 'strict $.**') v
                     where jsonb_typeof(v) = 'string' and length(v #>> '{}') > 5000)
$$;
grant execute on function app.is_section_content(jsonb) to authenticated;

create table public.website_sections (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  code            text not null check (code ~ '^[a-z][a-z0-9_]{0,39}$'),
  content         jsonb not null default '{}' check (app.is_section_content(content)),
  position        int not null default 0,
  is_visible      boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, code)            -- one row per section and church; also the policy index
);

-- ---------------------------------------------------------------------------
-- organization_public_profiles — bilingual address, landmark, pastor name.
-- SLM's address and pastors' names differ in French and English. The applied
-- text columns `address` and `pastor_name` stay as they are (language-neutral
-- value, and the fallback when the bilingual field is empty); the bilingual
-- value, when present, is what the site shows.
-- ---------------------------------------------------------------------------
alter table public.organization_public_profiles
  add column address_i18n     jsonb check (app.is_i18n(address_i18n)),
  add column landmark         jsonb check (app.is_i18n(landmark)),
  add column pastor_name_i18n jsonb check (app.is_i18n(pastor_name_i18n));

-- ---------------------------------------------------------------------------
-- service_schedules — end of the service (optional; same local day).
-- ---------------------------------------------------------------------------
alter table public.service_schedules
  add column end_time time,
  add constraint service_schedules_end_after_start check (end_time is null or end_time > start_time);

-- ---------------------------------------------------------------------------
-- events — all-day flag. Until now a date-only event had to be stored as
-- "starts at 00:00" and guessed by the page. With is_all_day the times of
-- starts_at / ends_at are ignored for display; they still bound the event
-- (first day 00:00, last day end of day, in the church's time zone).
-- ---------------------------------------------------------------------------
alter table public.events
  add column is_all_day boolean not null default false;
