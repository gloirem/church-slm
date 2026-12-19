-- Phase 2 website and CMS · 01 · content_status and the eleven content tables.
-- Contract: docs/phase-2-contract.md. Design: 02-database-security.md §2.12, §6.2 (tier T0/T2).
--
-- Conventions carried over from Phase 1:
--   * unique (organization_id, id) on every parent, composite foreign keys on
--     every child: a row can never reference another organization's row;
--   * created_by / updated_by carry no foreign key (audit_logs is the trail);
--   * branch_id null = organization-wide content.
-- Additions to the contract (nothing renamed, nothing removed) are marked [+].

create type public.content_status as enum ('draft', 'in_review', 'approved', 'published', 'archived');

-- ---------------------------------------------------------------------------
-- Bilingual fields: {"fr": "...", "en": "..."} and nothing else.
-- ---------------------------------------------------------------------------
-- Shape only: null, or an object whose keys are fr/en and whose values are text.
create function app.is_i18n(p_value jsonb) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select case
    when p_value is null then true
    when jsonb_typeof(p_value) <> 'object' then false
    else not exists (select 1 from jsonb_each(p_value) e
                     where e.key not in ('fr', 'en') or jsonb_typeof(e.value) <> 'string')
  end
$$;

-- Required bilingual field: right shape and at least one language filled in.
-- (French is the source language by contract; the database does not insist on
-- `fr` so that an English-first church is not blocked — see README.)
create function app.is_i18n_filled(p_value jsonb) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select p_value is not null and app.is_i18n(p_value)
     and (btrim(coalesce(p_value ->> 'fr', '')) <> '' or btrim(coalesce(p_value ->> 'en', '')) <> '')
$$;

grant execute on function app.is_i18n(jsonb), app.is_i18n_filled(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- media_assets — registry of uploaded files (the bytes live in Storage).
-- storage_path follows the design convention: first segment = organization id,
-- which is what the storage policies key on (supabase/storage/…).
-- ---------------------------------------------------------------------------
create table public.media_assets (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid,
  storage_path    text not null,
  mime_type       text not null check (mime_type in (
                    'image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif',
                    'application/pdf', 'audio/mpeg', 'audio/mp4', 'audio/ogg')),   -- no SVG/HTML: script risk
  alt             jsonb check (app.is_i18n(alt)),
  width           int check (width  > 0),
  height          int check (height > 0),
  bytes           int check (bytes  > 0),
  is_public       boolean not null default false,
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (storage_path),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  constraint media_assets_path_in_tenant check (
    storage_path like organization_id::text || '/%'
    and storage_path !~ '(^|/)\.\.?(/|$)' and storage_path !~ '[[:cntrl:]\\]' and length(storage_path) <= 512)
);
create index media_assets_org_idx     on public.media_assets (organization_id) where archived_at is null;
create index media_assets_branch_idx  on public.media_assets (branch_id) where branch_id is not null;
create index media_assets_creator_idx on public.media_assets (created_by);

-- ---------------------------------------------------------------------------
-- organization_public_profiles — one row per church: what the public site shows.
-- ---------------------------------------------------------------------------
create table public.organization_public_profiles (
  organization_id  uuid primary key references public.organizations (id),
  welcome_headline jsonb check (app.is_i18n(welcome_headline)),
  welcome_message  jsonb check (app.is_i18n(welcome_message)),
  pastor_name      text,
  pastor_title     jsonb check (app.is_i18n(pastor_title)),
  pastor_message   jsonb check (app.is_i18n(pastor_message)),
  address          text,
  phone            text,
  whatsapp         text,
  email            text check (email is null or email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  social           jsonb check (social is null or jsonb_typeof(social) = 'object'),
  brand_primary    text check (brand_primary ~ '^#[0-9A-Fa-f]{6}$'),
  brand_accent     text check (brand_accent  ~ '^#[0-9A-Fa-f]{6}$'),
  logo_media_id    uuid,
  hero_media_id    uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, logo_media_id) references public.media_assets (organization_id, id),
  foreign key (organization_id, hero_media_id) references public.media_assets (organization_id, id)
);
create index organization_public_profiles_logo_idx on public.organization_public_profiles (logo_media_id) where logo_media_id is not null;
create index organization_public_profiles_hero_idx on public.organization_public_profiles (hero_media_id) where hero_media_id is not null;

-- ---------------------------------------------------------------------------
-- website_pages — pages and articles. Body is Markdown (rendered and sanitised
-- by the server); the database stores text only.
-- A published row with publish_at in the future is scheduled: not public yet.
-- ---------------------------------------------------------------------------
create table public.website_pages (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  branch_id         uuid,
  slug              text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),
  page_type         text not null default 'page' check (page_type in ('page', 'article')),
  title             jsonb not null check (app.is_i18n_filled(title)),
  excerpt           jsonb check (app.is_i18n(excerpt)),
  body              jsonb check (app.is_i18n(body)),
  seo_title         jsonb check (app.is_i18n(seo_title)),
  seo_description   jsonb check (app.is_i18n(seo_description)),
  og_image_media_id uuid,
  noindex           boolean not null default false,
  status            public.content_status not null default 'draft',
  publish_at        timestamptz,
  published_at      timestamptz,
  archived_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  unique (organization_id, id),
  unique (organization_id, slug),
  foreign key (organization_id, branch_id)         references public.branches     (organization_id, id),
  foreign key (organization_id, og_image_media_id) references public.media_assets (organization_id, id),
  check ((status = 'archived') = (archived_at is not null))
);
create index website_pages_public_idx  on public.website_pages (organization_id, page_type, published_at desc) where status = 'published';
create index website_pages_status_idx  on public.website_pages (organization_id, status);
create index website_pages_branch_idx  on public.website_pages (branch_id) where branch_id is not null;
create index website_pages_creator_idx on public.website_pages (created_by) where status = 'draft';
create index website_pages_og_idx      on public.website_pages (og_image_media_id) where og_image_media_id is not null;

-- ---------------------------------------------------------------------------
-- website_navigation — header and footer menus. No workflow: a change is live
-- at once, which is why writing needs cms.publish (see the RLS migration).
-- href is limited to site paths and safe schemes (no javascript:, no data:).
-- ---------------------------------------------------------------------------
create table public.website_navigation (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  location        text not null check (location in ('header', 'footer')),
  label           jsonb not null check (app.is_i18n_filled(label)),
  href            text not null check (href ~ '^(/[^/\\]|/$|https://|mailto:|tel:)' and href !~ '[[:space:][:cntrl:]]' and length(href) <= 500),
  position        int not null default 0,
  is_visible      boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id)
);
create index website_navigation_org_idx on public.website_navigation (organization_id, location, position);

-- ---------------------------------------------------------------------------
-- sermon_series and sermons (module `sermons`). Video and audio stay on an
-- external host (design §7.1): only https links are stored.
-- ---------------------------------------------------------------------------
create table public.sermon_series (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  slug            text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),
  title           jsonb not null check (app.is_i18n_filled(title)),
  description     jsonb check (app.is_i18n(description)),
  status          public.content_status not null default 'draft',
  published_at    timestamptz,                                   -- [+]
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, slug),
  check ((status = 'archived') = (archived_at is not null))
);
create index sermon_series_status_idx  on public.sermon_series (organization_id, status);
create index sermon_series_creator_idx on public.sermon_series (created_by) where status = 'draft';

create table public.sermons (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id),
  branch_id          uuid,
  series_id          uuid,
  slug               text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),
  title              jsonb not null check (app.is_i18n_filled(title)),
  speaker_name       text,
  preached_on        date,
  scripture_refs     text[] not null default '{}',
  description        jsonb check (app.is_i18n(description)),
  language           text not null default 'fr' check (language in ('fr', 'en', 'other')),
  video_url          text check (video_url ~ '^https://[^[:space:][:cntrl:]]+$' and length(video_url) <= 2000),
  audio_url          text check (audio_url ~ '^https://[^[:space:][:cntrl:]]+$' and length(audio_url) <= 2000),
  thumbnail_media_id uuid,
  topics             text[] not null default '{}',
  status             public.content_status not null default 'draft',
  published_at       timestamptz,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  unique (organization_id, id),
  unique (organization_id, slug),
  foreign key (organization_id, branch_id)          references public.branches      (organization_id, id),
  foreign key (organization_id, series_id)          references public.sermon_series (organization_id, id),
  foreign key (organization_id, thumbnail_media_id) references public.media_assets  (organization_id, id),
  check ((status = 'archived') = (archived_at is not null))
);
create index sermons_public_idx  on public.sermons (organization_id, preached_on desc) where status = 'published';
create index sermons_status_idx  on public.sermons (organization_id, status);
create index sermons_branch_idx  on public.sermons (branch_id) where branch_id is not null;
create index sermons_series_idx  on public.sermons (series_id) where series_id is not null;
create index sermons_creator_idx on public.sermons (created_by) where status = 'draft';
create index sermons_thumb_idx   on public.sermons (thumbnail_media_id) where thumbnail_media_id is not null;

-- ---------------------------------------------------------------------------
-- announcements. starts_at / ends_at are the display window; the page applies
-- it, RLS does not (the contract's public rule is status + archive only).
-- ---------------------------------------------------------------------------
create table public.announcements (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid,
  title           jsonb not null check (app.is_i18n_filled(title)),
  body            jsonb check (app.is_i18n(body)),
  starts_at       timestamptz,
  ends_at         timestamptz,
  status          public.content_status not null default 'draft',
  published_at    timestamptz,                                   -- [+]
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check ((status = 'archived') = (archived_at is not null))
);
create index announcements_public_idx  on public.announcements (organization_id, starts_at) where status = 'published';
create index announcements_status_idx  on public.announcements (organization_id, status);
create index announcements_branch_idx  on public.announcements (branch_id) where branch_id is not null;
create index announcements_creator_idx on public.announcements (created_by) where status = 'draft';

-- ---------------------------------------------------------------------------
-- events (module `events`). is_public = false keeps a published event off the
-- public site (internal calendar, later phase). Registration is a later phase:
-- capacity and registration_open are stored, nothing enforces them yet.
-- ---------------------------------------------------------------------------
create table public.events (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  branch_id         uuid,
  slug              text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),
  title             jsonb not null check (app.is_i18n_filled(title)),
  description       jsonb check (app.is_i18n(description)),
  venue             text,
  starts_at         timestamptz not null,
  ends_at           timestamptz,
  is_public         boolean not null default true,
  capacity          int check (capacity > 0),
  registration_open boolean not null default false,
  status            public.content_status not null default 'draft',
  published_at      timestamptz,                                 -- [+]
  archived_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  unique (organization_id, id),
  unique (organization_id, slug),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  check (ends_at is null or ends_at > starts_at),
  check ((status = 'archived') = (archived_at is not null))
);
create index events_public_idx  on public.events (organization_id, starts_at) where status = 'published';
create index events_status_idx  on public.events (organization_id, status);
create index events_branch_idx  on public.events (branch_id) where branch_id is not null;
create index events_creator_idx on public.events (created_by) where status = 'draft';

-- ---------------------------------------------------------------------------
-- service_schedules — weekly service times. No workflow (live at once).
-- ---------------------------------------------------------------------------
create table public.service_schedules (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid,
  weekday         smallint not null check (weekday between 0 and 6),     -- 0 = Sunday
  start_time      time not null,
  label           jsonb check (app.is_i18n(label)),
  position        int not null default 0,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id)
);
create index service_schedules_org_idx    on public.service_schedules (organization_id, weekday, start_time);
create index service_schedules_branch_idx on public.service_schedules (branch_id) where branch_id is not null;

-- ---------------------------------------------------------------------------
-- contact_inquiries — personal data (tier T2). Written only by
-- public.submit_contact_inquiry(); a row without consent cannot exist.
-- Lengths are bounded here as well as in the function (defence in depth).
-- ---------------------------------------------------------------------------
create table public.contact_inquiries (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid,
  kind             text not null check (kind in ('contact', 'visit')),
  name             text not null check (btrim(name) <> '' and length(name) <= 120),
  email            text check (length(email) <= 254),
  phone            text check (length(phone) <= 32),
  message          text check (length(message) <= 4000),
  preferred_locale text check (preferred_locale in ('fr', 'en')),
  consent_given    boolean not null check (consent_given),
  status           text not null default 'new' check (status in ('new', 'in_progress', 'closed')),
  handled_by       uuid references public.profiles (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  check (email is not null or phone is not null)
);
create index contact_inquiries_org_idx     on public.contact_inquiries (organization_id, created_at desc);
create index contact_inquiries_status_idx  on public.contact_inquiries (organization_id, status);
create index contact_inquiries_branch_idx  on public.contact_inquiries (branch_id) where branch_id is not null;
create index contact_inquiries_handler_idx on public.contact_inquiries (handled_by) where handled_by is not null;

-- ---------------------------------------------------------------------------
-- content_revisions — append-only publication history, written only by
-- public.set_content_status(). No foreign key to the entity or the actor: the
-- history must never block, or be altered by, changes to what it describes.
-- [+] branch_id: copied from the entity so branch-scoped staff can read the
--     history of their own branch's content.
-- [-] no updated_at / updated_by: the row is never updated.
-- ---------------------------------------------------------------------------
create table public.content_revisions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid,
  entity_table     text not null check (entity_table in ('website_pages', 'sermon_series', 'sermons', 'announcements', 'events')),
  entity_id        uuid not null,
  action           text not null check (action in ('submit', 'return', 'approve', 'publish', 'unpublish', 'archive', 'restore')),
  from_status      public.content_status not null,
  to_status        public.content_status not null,
  actor_profile_id uuid,
  snapshot         jsonb not null,
  created_at       timestamptz not null default now(),
  created_by       uuid,
  foreign key (organization_id, branch_id) references public.branches (organization_id, id)
);
create index content_revisions_entity_idx on public.content_revisions (organization_id, entity_table, entity_id, created_at desc);
create index content_revisions_branch_idx on public.content_revisions (branch_id) where branch_id is not null;
