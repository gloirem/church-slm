-- Phase 2b · images and weekly gatherings (19 December 2026).
-- The owner supplied the pilot church's former website: photos, a logo, the
-- weekly programme, messages, events. Three things had no home. Nothing applied
-- earlier is renamed, retyped or removed; no policy and no grant changes
-- (table-level grants already cover the new columns; RLS is per row).

-- ---------------------------------------------------------------------------
-- 1. media_assets.static_path — INTERIM home of a file while Supabase Storage
--    is not live: a path below /churches/<organization slug>/ in the static
--    assets deployed with the website (public/churches/<slug>/ in the app).
--
--    The row keeps its storage_path (where the file will go in the public
--    bucket). When static_path is set the site serves that file; once the file
--    is uploaded to Storage, static_path is set back to null and nothing else
--    changes: every reference (logo, homepage photo, thumbnails, event images,
--    ids kept inside homepage sections) points at the media row, not at a path.
--
--    Safe by construction:
--      * shape — a site-relative path of lower-case segments ending in an image
--        or PDF extension: no scheme, no host, no "..", no query string;
--      * tenancy — the first folder must be the row's own organization slug;
--      * who — only a back-office session (migration, import) may set it. A file
--        exists there only if it was deployed with the site, so an API user
--        (staff in the CMS) can neither set nor change it; they may clear it.
-- ---------------------------------------------------------------------------
alter table public.media_assets
  add column static_path text,
  add constraint media_assets_static_path_shape check (
    static_path is null
    or (static_path ~ '^/churches/[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+([_-][a-z0-9]+)*)+\.(webp|avif|jpg|jpeg|png|pdf)$'
        and length(static_path) <= 300));

-- SECURITY INVOKER on purpose: app.is_api_user() looks at the calling role. An
-- API user is refused before the slug is read; a back-office session can read
-- public.organizations itself.
create function app.guard_media_static_path() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_slug text;
begin
  if new.static_path is null then return new; end if;
  if tg_op = 'UPDATE' and new.static_path is not distinct from old.static_path then return new; end if;
  if app.is_api_user() then
    raise exception 'static_path is set by the back office only' using errcode = '42501';
  end if;
  select o.slug into v_slug from public.organizations o where o.id = new.organization_id;
  if v_slug is null or new.static_path not like '/churches/' || v_slug || '/%' then
    raise exception 'static_path must be inside the organization''s own folder' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function app.guard_media_static_path() from public;

create trigger media_assets_static_path_guard before insert or update on public.media_assets
  for each row execute function app.guard_media_static_path();

-- ---------------------------------------------------------------------------
-- 2. events.image_media_id — the poster or photo of an event. Same pattern as
--    sermons.thumbnail_media_id: a composite foreign key, so an event can only
--    point at a media row of its own organization.
-- ---------------------------------------------------------------------------
alter table public.events
  add column image_media_id uuid,
  add constraint events_image_media_fk
    foreign key (organization_id, image_media_id) references public.media_assets (organization_id, id);
create index events_image_idx on public.events (image_media_id) where image_media_id is not null;

-- ---------------------------------------------------------------------------
-- 3. service_schedules.is_main — the weekly programme holds more than the main
--    services (morning intercession, teaching service, youth service …). The
--    site announces the "next service" from the main ones only and lists the
--    whole week on the visit page. Default true: every existing row is a main
--    service, as before.
-- ---------------------------------------------------------------------------
alter table public.service_schedules
  add column is_main boolean not null default true;
