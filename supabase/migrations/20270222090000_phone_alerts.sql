-- The phone rings for the people to call back (owner, 30 Dec 2026).
-- A notification leaves at the hour chosen; for calls without an hour, one
-- summary in the morning (8:00) and one in the evening (17:00) if some are left.
-- It names the person and never says why they are to be called.
alter table public.pastor_call_reminders add column notified_at timestamptz;

create table public.push_devices (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  profile_id      uuid not null references public.profiles (id) on delete cascade,
  endpoint        text not null unique check (char_length(endpoint) <= 1000),
  p256dh          text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth            text not null check (auth ~ '^[A-Za-z0-9_-]{16,40}$'),
  locale          text not null default 'fr' check (locale in ('fr', 'en')),
  last_summary    text,
  test_at         timestamptz,
  created_at      timestamptz not null default now()
);
create index push_devices_profile_idx on public.push_devices (profile_id);
create index push_devices_org_idx on public.push_devices (organization_id);
create trigger push_devices_lock_tenant before update on public.push_devices for each row execute function app.lock_tenant_key();
alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon, authenticated;
grant all on public.push_devices to service_role;
grant select (id, organization_id, profile_id, endpoint, created_at) on public.push_devices to authenticated;
create policy push_devices_select on public.push_devices for select to authenticated using (profile_id = (select auth.uid()));

-- Another day or hour: the phone rings again.
create function app.call_moved() returns trigger language plpgsql set search_path = '' as $$
begin
  if app.is_api_user() then new.notified_at := case when tg_op = 'UPDATE' then old.notified_at end; end if;
  if tg_op = 'UPDATE' and (new.call_on, new.call_at) is distinct from (old.call_on, old.call_at) then new.notified_at := null; end if;
  return new;
end $$;
create trigger pastor_call_reminders_moved before insert or update on public.pastor_call_reminders for each row execute function app.call_moved();

-- Address of the sending function and the public half of its key. The private
-- half and the password between the two are in the Vault; nobody reads them.
create table app.push_config (id boolean primary key default true check (id), url text, public_key text);
insert into app.push_config default values;
revoke all on app.push_config from public, anon, authenticated;
create function app.push_secret(p_name text) returns text language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v using p_name;
  return nullif(v, '');
end $$;

create function public.push_public_key() returns text language sql stable security definer set search_path = '' as $$ select public_key from app.push_config where app.is_active() $$;

create function public.push_subscribe(p_organization_id uuid, p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); v_id uuid;
begin
  if v_me is null or not app.is_active() or not p_organization_id = any (app.org_ids()) then raise exception 'not allowed' using errcode = '42501'; end if;
  -- Only the services through which phones and browsers receive notifications.
  if coalesce(p ->> 'endpoint', '') !~ '^https://(fcm\.googleapis\.com|[a-z0-9-]+\.google\.com|[a-z0-9.-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/' then
    raise exception 'unknown notification service' using errcode = '23514';
  end if;
  delete from public.push_devices where endpoint = p ->> 'endpoint' and (profile_id, organization_id) is distinct from (v_me, p_organization_id);
  if (select count(*) from public.push_devices where profile_id = v_me and endpoint <> p ->> 'endpoint') >= 10 then
    delete from public.push_devices where id = (select id from public.push_devices where profile_id = v_me order by created_at limit 1);
  end if;
  insert into public.push_devices (organization_id, profile_id, endpoint, p256dh, auth, locale)
  values (p_organization_id, v_me, p ->> 'endpoint', p ->> 'p256dh', p ->> 'auth', case when p ->> 'locale' = 'en' then 'en' else 'fr' end)
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, locale = excluded.locale
  returning id into v_id;
  return v_id;
end $$;
create function public.push_unsubscribe(p_endpoint text) returns void language sql volatile security definer set search_path = '' as $$
  delete from public.push_devices where endpoint = p_endpoint and profile_id = (select auth.uid()) $$;

-- What has to ring now.
create function app.push_rows() returns table (device_id uuid, reminder_id uuid, summary text, title text, body text)
language sql stable security definer set search_path = '' as $$
  with devices as (
    select d.*, now() at time zone o.timezone as here, o.timezone from public.push_devices d join public.organizations o on o.id = d.organization_id
    where exists (select 1 from public.role_assignments ra join public.role_permissions rp on rp.role_id = ra.role_id
                  where ra.profile_id = d.profile_id and ra.organization_id = d.organization_id and ra.revoked_at is null and rp.permission_code = 'planning.calendar')
  ), slots as (
    select d.*, case when d.here::time >= '17:00' and d.here::time < '20:00' then d.here::date + time '17:00' when d.here::time >= '08:00' and d.here::time < '11:00' then d.here::date + time '08:00' end as slot from devices d
  )
  select d.id, r.id, null::text, case d.locale when 'en' then 'Call ' else 'Appeler ' end || r.name, case d.locale when 'en' then 'It is time to call back.' else 'C''est l''heure de rappeler.' end
  from devices d join public.pastor_call_reminders r on r.owner_profile_id = d.profile_id and r.organization_id = d.organization_id
  where r.done_at is null and r.notified_at is null and r.call_at is not null and r.call_on + r.call_at between d.here - interval '1 hour' and d.here
  union all
  select s.id, null, s.slot::text, case when c.n = 1 then case s.locale when 'en' then '1 person to call back' else '1 personne à rappeler' end else c.n || case s.locale when 'en' then ' people to call back' else ' personnes à rappeler' end end,
         case s.locale when 'en' then 'Touch to open your list.' else 'Touchez pour ouvrir votre liste.' end
  from slots s cross join lateral (
    select count(*) n from public.pastor_call_reminders r
    where r.owner_profile_id = s.profile_id and r.organization_id = s.organization_id and r.done_at is null and r.call_on + coalesce(r.call_at, time '00:00') < s.slot
      and r.created_at at time zone s.timezone < s.slot) c
  where s.slot is not null and s.last_summary is distinct from s.slot::text and c.n > 0
  union all
  select d.id, null, null, case d.locale when 'en' then 'Notifications are on' else 'Les notifications marchent' end, case d.locale when 'en' then 'This phone will remind you of your calls.' else 'Ce téléphone vous rappellera vos appels.' end
  from devices d where d.test_at is not null
$$;

create function app.push_kick() returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_url text; v_token text := app.push_secret('push_hook_token');
begin
  select url into v_url from app.push_config;
  if v_url is null or v_token is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then return; end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, params := ''{}''::jsonb, headers := $2, timeout_milliseconds := 20000)' using v_url, jsonb_build_object('Content-Type', 'application/json', 'x-hook-token', v_token);
end $$;
create function app.push_tick() returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if exists (select 1 from app.push_rows()) then perform app.push_kick(); end if;
end $$;
create function public.push_test(p_endpoint text) returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.push_devices set test_at = now() where endpoint = p_endpoint and profile_id = (select auth.uid()) and test_at is null;
  if not found then return false; end if;
  perform app.push_kick();
  return true;
end $$;

-- For the sending function alone: takes what has to ring, once.
create function public.push_work(p_token text) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb; v_key text;
begin
  if p_token is null or p_token is distinct from app.push_secret('push_hook_token') then raise exception 'not allowed' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('push_work'));
  select public_key into v_key from app.push_config;
  if v_key is null then return jsonb_build_object('items', '[]'::jsonb); end if;
  with rows as materialized (select * from app.push_rows()),
  a as (update public.pastor_call_reminders r set notified_at = now() where r.id in (select reminder_id from rows) returning 1),
  b as (update public.push_devices d set last_summary = coalesce((select max(x.summary) from rows x where x.device_id = d.id), d.last_summary), test_at = null where d.id in (select device_id from rows) returning 1)
  select coalesce(jsonb_agg(jsonb_build_object('device', d.id, 'endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth, 'reminder', x.reminder_id,
    'message', jsonb_build_object('title', x.title, 'body', x.body, 'url', '/' || d.locale || '/app/planning?v=calls', 'tag', coalesce(x.reminder_id::text, 'calls'), 'icon', '/churches/' || o.slug || '/app/icon-192.png'))), '[]'::jsonb)
  into v from rows x join public.push_devices d on d.id = x.device_id join public.organizations o on o.id = d.organization_id;
  return jsonb_build_object('public_key', v_key, 'private_key', app.push_secret('push_private_key'), 'items', v);
end $$;
-- The first time, the function makes its own pair of keys; then, phones that no longer exist.
create function public.push_report(p_token text, p jsonb) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_token is null or p_token is distinct from app.push_secret('push_hook_token') then raise exception 'not allowed' using errcode = '42501'; end if;
  if p ? 'public_key' and (select public_key from app.push_config) is null then
    execute 'select vault.create_secret($1, $2)' using p ->> 'private_key', 'push_private_key';
    update app.push_config set public_key = p ->> 'public_key';
  end if;
  delete from public.push_devices where id in (select value::uuid from jsonb_array_elements_text(coalesce(p -> 'gone', '[]')));
  -- Not delivered: tried again at the next minute, within the hour.
  update public.pastor_call_reminders set notified_at = null where id in (select value::uuid from jsonb_array_elements_text(coalesce(p -> 'failed', '[]')));
end $$;

revoke all on function app.call_moved(), app.push_secret(text), app.push_rows(), app.push_kick(), app.push_tick() from public, anon, authenticated;
revoke all on function public.push_public_key(), public.push_subscribe(uuid, jsonb), public.push_unsubscribe(text), public.push_test(text), public.push_work(text), public.push_report(text, jsonb) from public, anon, authenticated;
grant execute on function public.push_public_key(), public.push_subscribe(uuid, jsonb), public.push_unsubscribe(text), public.push_test(text) to authenticated;
grant execute on function public.push_work(text), public.push_report(text, jsonb) to service_role;
