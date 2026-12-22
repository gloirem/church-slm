-- CHURCH OS · Each church's own look for its workspace and member space:
-- colours (often taken from its logo), chart style, corners, background, and
-- its logo. Nothing here is private: the look of the app, not data.

create table public.org_appearance (
  organization_id uuid primary key references public.organizations (id),
  settings        jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object' and length(settings::text) <= 4000),
  logo            text check (logo is null or (logo ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' and length(logo) <= 400000)),
  updated_at      timestamptz not null default now(),
  updated_by      uuid
);
alter table public.org_appearance enable row level security;
-- Read and written only through the two functions below.
create policy org_appearance_select on public.org_appearance for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]));
grant select on public.org_appearance to authenticated;
create trigger org_appearance_lock_tenant before update on public.org_appearance for each row execute function app.lock_tenant_key();

-- What a saved look may contain: colours as #rrggbb, chart palette of up to
-- five colours, and a few named choices.
create function app.valid_appearance(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object'
    and not exists (
      select 1 from jsonb_each(p) e
       where e.key not in ('primary', 'accent', 'heroFrom', 'heroTo', 'menu', 'chart', 'chartStyle', 'corners', 'background')
          or (e.key in ('primary', 'accent', 'heroFrom', 'heroTo') and not (jsonb_typeof(e.value) = 'string' and e.value #>> '{}' ~ '^#[0-9a-fA-F]{6}$'))
          or (e.key = 'menu' and not (e.value #>> '{}' in ('gradient', 'solid')))
          or (e.key = 'chartStyle' and not (e.value #>> '{}' in ('soft', 'bold', 'minimal')))
          or (e.key = 'corners' and not (e.value #>> '{}' in ('soft', 'medium', 'sharp')))
          or (e.key = 'background' and not (e.value #>> '{}' in ('glow', 'plain', 'pattern')))
          or (e.key = 'chart' and not (jsonb_typeof(e.value) = 'array' and jsonb_array_length(e.value) between 1 and 5
                                        and not exists (select 1 from jsonb_array_elements(e.value) c
                                                         where not (jsonb_typeof(c) = 'string' and c #>> '{}' ~ '^#[0-9a-fA-F]{6}$')))))
$$;
alter table public.org_appearance add constraint org_appearance_settings_valid check (app.valid_appearance(settings));

-- The look of a church, by its address name. Read by every page of the app,
-- signed in or not (the sign-in page too).
create function public.app_appearance(p_organization_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('settings', a.settings, 'logo', a.logo)
                     from public.org_appearance a join public.organizations o on o.id = a.organization_id
                    where o.slug = p_organization_slug and o.status = 'active'), '{}'::jsonb)
$$;
revoke all on function public.app_appearance(text) from public;
grant execute on function public.app_appearance(text) to anon, authenticated;

-- Saving the look: whoever manages the church's settings or identity.
-- p_logo_mode: 'keep' the logo, 'set' it to p_logo, or 'remove' it.
create function public.save_appearance(p_organization_id uuid, p_settings jsonb, p_logo text default null, p_logo_mode text default 'keep')
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  if not (app.has_permission('settings.manage', p_organization_id) or app.has_permission('organization.edit', p_organization_id)) then
    raise exception 'changing the look needs the settings permission' using errcode = '42501';
  end if;
  if p_logo_mode not in ('keep', 'set', 'remove') or (p_logo_mode = 'set' and p_logo is null) then
    raise exception 'unknown logo choice' using errcode = '22023';
  end if;
  insert into public.org_appearance as a (organization_id, settings, logo, updated_at, updated_by)
  values (p_organization_id, coalesce(p_settings, '{}'::jsonb), case when p_logo_mode = 'set' then p_logo end, now(), (select auth.uid()))
  on conflict (organization_id) do update
     set settings = excluded.settings,
         logo = case p_logo_mode when 'set' then p_logo when 'remove' then null else a.logo end,
         updated_at = now(), updated_by = (select auth.uid());
end $$;
revoke all on function public.save_appearance(uuid, jsonb, text, text) from public, anon;
grant execute on function public.save_appearance(uuid, jsonb, text, text) to authenticated;
