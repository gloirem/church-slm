-- Phase 2 website and CMS · 02 · public-read helper, guards, stamping, audit.

-- ---------------------------------------------------------------------------
-- Helper for the public (not signed in) read policies.
--
-- Organizations that are ACTIVE and whose live subscription includes the
-- module. Used as `organization_id = any ((select app.public_org_ids('website'))::uuid[])`
-- so it is evaluated once per statement.
--
-- This is the first helper `anon` may execute, so `anon` now needs USAGE on
-- schema `app` (policy expressions run with the caller's privileges). `app` is
-- still not an exposed API schema, and every other function in it remains
-- closed to anon (checked by test A06 / K26). What the function reveals — ids
-- of churches that have a public site — is not secret: the same ids are on
-- every public row.
-- ---------------------------------------------------------------------------
create function app.public_org_ids(p_module_code text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(o.id), '{}')
  from public.organizations o
  where o.status = 'active'
    and app._module_enabled(o.id, p_module_code)
$$;

grant usage on schema app to anon;
grant execute on function app.public_org_ids(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Workflow guard (website_pages, sermon_series, sermons, announcements, events).
--
-- status, published_at and archived_at change ONLY through
-- public.set_content_status(). That function is SECURITY DEFINER, so inside it
-- current_user is the owner and app.is_api_user() is false; a direct INSERT or
-- UPDATE through the API is an API user and is refused here.
-- Same convention as the Phase 1 column guards: service_role / back-office
-- sessions are not API users and are trusted.
-- ---------------------------------------------------------------------------
create function app.guard_content_workflow() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not app.is_api_user() then return new; end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.published_at is not null or new.archived_at is not null then
      raise exception 'new content starts as a draft; use set_content_status() to move it on' using errcode = '42501';
    end if;
  elsif (new.status, new.published_at, new.archived_at) is distinct from (old.status, old.published_at, old.archived_at) then
    raise exception 'status, published_at and archived_at change only through set_content_status()' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger website_pages_guard before insert or update on public.website_pages for each row execute function app.guard_content_workflow();
create trigger sermon_series_guard before insert or update on public.sermon_series for each row execute function app.guard_content_workflow();
create trigger sermons_guard       before insert or update on public.sermons       for each row execute function app.guard_content_workflow();
create trigger announcements_guard before insert or update on public.announcements for each row execute function app.guard_content_workflow();
create trigger events_guard        before insert or update on public.events        for each row execute function app.guard_content_workflow();

-- contact_inquiries: staff follow an inquiry up (status, handled_by); what the
-- visitor wrote is never edited through the API.
create function app.guard_contact_inquiry_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_api_user()
     and (to_jsonb(new) - array['status', 'handled_by', 'updated_at', 'updated_by'])
       is distinct from (to_jsonb(old) - array['status', 'handled_by', 'updated_at', 'updated_by']) then
    raise exception 'only status and handled_by of an inquiry can be changed' using errcode = '42501';
  end if;
  -- Through the API you take an inquiry yourself or release it; you do not
  -- point it at an arbitrary login (which could belong to another church).
  if app.is_api_user() and new.handled_by is distinct from old.handled_by
     and new.handled_by is not null and new.handled_by is distinct from (select auth.uid()) then
    raise exception 'handled_by can only be set to yourself or cleared' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger contact_inquiries_guard before update on public.contact_inquiries
  for each row execute function app.guard_contact_inquiry_update();

-- content_revisions: append-only for everyone, table owner included.
create trigger content_revisions_append_only before update or delete on public.content_revisions
  for each row execute function app.append_only();
create trigger content_revisions_no_truncate before truncate on public.content_revisions
  for each statement execute function app.append_only();

-- ---------------------------------------------------------------------------
-- Tenant key immutable, stamping, audit — on every new table.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'organization_public_profiles', 'media_assets', 'website_pages', 'website_navigation',
    'sermon_series', 'sermons', 'announcements', 'events', 'service_schedules', 'contact_inquiries']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()',
                   t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
  end loop;
end $$;
-- content_revisions has created_by but is never updated.
create trigger zz_stamp before insert on public.content_revisions
  for each row execute function app.stamp();

create trigger audit after insert or update or delete on public.organization_public_profiles for each row execute function app.audit();
create trigger audit after insert or update or delete on public.media_assets                 for each row execute function app.audit();
create trigger audit after insert or update or delete on public.website_pages                for each row execute function app.audit();
create trigger audit after insert or update or delete on public.website_navigation           for each row execute function app.audit();
create trigger audit after insert or update or delete on public.sermon_series                for each row execute function app.audit();
create trigger audit after insert or update or delete on public.sermons                      for each row execute function app.audit();
create trigger audit after insert or update or delete on public.announcements                for each row execute function app.audit();
create trigger audit after insert or update or delete on public.events                       for each row execute function app.audit();
create trigger audit after insert or update or delete on public.service_schedules            for each row execute function app.audit();
-- What the visitor wrote is personal data and audit_logs is append-only (it
-- could never be erased from there): log that an inquiry arrived and who
-- handled it, not its content.
create trigger audit after insert or update or delete on public.contact_inquiries
  for each row execute function app.audit('name', 'email', 'phone', 'message');
-- content_revisions is itself a history; it is not audited a second time.
