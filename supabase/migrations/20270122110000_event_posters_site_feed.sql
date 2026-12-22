-- CHURCH OS · Event posters and the feed read by SLM's own website.
--
-- As in SLM App 7.5: an event has a poster and the details shown on the
-- church's website (theme, speakers, verse, schedule, invitation text). The
-- poster is a small JPEG kept in the database, like 7.5 did, so no public
-- storage is needed. The website (slmkzi.netlify.app) reads one feed:
-- upcoming public events of the church, with their poster, and the current
-- announcements. Nothing private is in it.

create table public.event_site_info (
  event_id          uuid primary key,
  organization_id   uuid not null references public.organizations (id),
  poster            text check (poster is null or (poster ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' and length(poster) <= 700000)),
  poster_updated_at timestamptz,
  theme             text check (theme is null or char_length(theme) <= 300),
  speakers          text check (speakers is null or char_length(speakers) <= 300),
  verse             text check (verse is null or char_length(verse) <= 500),
  verse_ref         text check (verse_ref is null or char_length(verse_ref) <= 80),
  schedule          text check (schedule is null or char_length(schedule) <= 600),
  invitation        text check (invitation is null or char_length(invitation) <= 1200),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  foreign key (organization_id, event_id) references public.events (organization_id, id) on delete cascade
);
create index event_site_info_org_idx on public.event_site_info (organization_id);

create trigger event_site_info_lock_tenant before update on public.event_site_info for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.event_site_info for each row execute function app.stamp();

-- Who may change an event's poster and website details: whoever manages
-- events in a branch that plans this event (or church-wide).
create function app.ev_can_manage_event(p_event uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.events e
     where e.id = p_event
       and (app.has_permission('events.manage', e.organization_id, e.branch_id)
            or exists (select 1 from public.ev_plans p
                        where p.event_id = e.id and app.has_permission('events.manage', p.organization_id, p.branch_id))))
$$;
revoke all on function app.ev_can_manage_event(uuid) from public, anon;
grant execute on function app.ev_can_manage_event(uuid) to authenticated;

alter table public.event_site_info enable row level security;
create policy event_site_info_select on public.event_site_info for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (app.ev_can_manage_event(event_id) or event_id = any ((select app.ev_my_event_ids())::uuid[])));
create policy event_site_info_insert on public.event_site_info for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and app.ev_can_manage_event(event_id));
create policy event_site_info_update on public.event_site_info for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and app.ev_can_manage_event(event_id))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and app.ev_can_manage_event(event_id));
create policy event_site_info_delete on public.event_site_info for delete to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and app.ev_can_manage_event(event_id));
grant select, insert, update, delete on public.event_site_info to authenticated;

-- ---------------------------------------------------------------------------
-- The website feed. Same shape as the "public/site" document SLM App 7.5
-- published, so the website reads it without other changes:
--   { maj, evenements: [{id, titre, type, date, dateFin, heure, lieu, orateur,
--     theme, verset, verseRef, horaires, description, affiche}], annonces: [{titre, texte}] }
-- Only published public events that have not ended, and published
-- announcements in their dates.
-- ---------------------------------------------------------------------------
create function public.site_feed(p_organization_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with o as (
    select id, timezone from public.organizations where slug = p_organization_slug and status = 'active'
  ),
  ev as (
    select e.id, e.title, e.venue, e.description, e.starts_at, e.ends_at, e.is_all_day, s.*, o.timezone,
           (select p.kind from public.ev_plans p where p.event_id = e.id order by p.created_at desc limit 1) as kind
      from public.events e
      join o on o.id = e.organization_id
      left join public.event_site_info s on s.event_id = e.id
     where e.status = 'published' and e.is_public and e.archived_at is null
       and coalesce(e.ends_at, e.starts_at) >= now() - interval '12 hours'
     order by e.starts_at
     limit 12
  )
  select jsonb_build_object(
    'maj', now(),
    'evenements', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', ev.id,
        'titre', coalesce(ev.title ->> 'fr', ev.title ->> 'en'),
        'type', case ev.kind
                  when 'conference' then 'Conférence / Séminaire' when 'seminar' then 'Conférence / Séminaire'
                  when 'retreat' then 'Retraite' when 'crusade' then 'Croisade / Évangélisation'
                  when 'concert' then 'Concert / Louange' when 'wedding' then 'Mariage' when 'funeral' then 'Funérailles'
                  else 'Événement' end,
        'date', to_char(ev.starts_at at time zone ev.timezone, 'YYYY-MM-DD'),
        'dateFin', case when ev.ends_at is not null
                          and (ev.ends_at at time zone ev.timezone)::date > (ev.starts_at at time zone ev.timezone)::date
                        then to_char(ev.ends_at at time zone ev.timezone, 'YYYY-MM-DD') end,
        'heure', case when not ev.is_all_day then to_char(ev.starts_at at time zone ev.timezone, 'HH24:MI') end,
        'lieu', ev.venue,
        'orateur', ev.speakers,
        'theme', ev.theme,
        'verset', ev.verse,
        'verseRef', ev.verse_ref,
        'horaires', ev.schedule,
        'description', coalesce(ev.invitation, left(coalesce(ev.description ->> 'fr', ev.description ->> 'en'), 600)),
        'affiche', ev.poster)) order by ev.starts_at) from ev), '[]'::jsonb),
    'annonces', coalesce((select jsonb_agg(jsonb_build_object(
        'titre', coalesce(a.title ->> 'fr', a.title ->> 'en'),
        'texte', coalesce(a.body ->> 'fr', a.body ->> 'en')) order by a.starts_at desc nulls last)
       from public.announcements a join o on o.id = a.organization_id
      where a.status = 'published' and a.archived_at is null
        and (a.starts_at is null or a.starts_at <= now()) and (a.ends_at is null or a.ends_at >= now())), '[]'::jsonb))
  from o
$$;
revoke all on function public.site_feed(text) from public;
grant execute on function public.site_feed(text) to anon, authenticated;
