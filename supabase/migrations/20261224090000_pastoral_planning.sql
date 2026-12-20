-- CHURCH OS · Division 13 · Pastoral leadership and planning, the plain part:
-- pastor's calendar with delegates, year plan, preaching schedule, guest
-- speakers, preaching invitations, sermon drafts with versions. No AI here.
--
-- Rules of this file:
--  * a calendar belongs to its pastor. A delegate (a secretary) reads it
--    through pastor_agenda(), where a private entry is only a busy block;
--  * a counselling appointment appears in the agenda as a busy block for
--    everyone, the pastor included: its content lives in Division 03;
--  * a sermon draft is read by its author alone.

insert into public.modules (code, name, is_core) values
  ('planning', '{"fr": "Planification pastorale", "en": "Pastoral planning"}', false)
on conflict (code) do nothing;

create table public.pastor_calendar_entries (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  owner_profile_id uuid not null references public.profiles (id),
  kind             text not null default 'meeting' check (kind in ('meeting', 'visit', 'service', 'preaching', 'travel', 'study', 'personal', 'other')),
  title            text not null check (char_length(btrim(title)) between 1 and 160),
  starts_at        timestamptz not null,
  ends_at          timestamptz not null,
  place            text check (place is null or char_length(place) <= 200),
  visibility       text not null default 'delegates' check (visibility in ('delegates', 'private')),
  note             text check (note is null or char_length(note) <= 600),
  invitation_id    uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  check (ends_at > starts_at and ends_at <= starts_at + interval '31 days')
);
create index pastor_calendar_entries_owner_idx on public.pastor_calendar_entries (owner_profile_id, starts_at);
create index pastor_calendar_entries_org_idx on public.pastor_calendar_entries (organization_id);
create unique index pastor_calendar_entries_invitation_idx on public.pastor_calendar_entries (invitation_id) where invitation_id is not null;

create table public.pastor_calendar_delegates (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id),
  owner_profile_id    uuid not null references public.profiles (id),
  delegate_profile_id uuid not null references public.profiles (id),
  can_book            boolean not null default true,
  revoked_at          timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid,
  updated_by          uuid,
  check (owner_profile_id <> delegate_profile_id)
);
create unique index pastor_calendar_delegates_active_idx on public.pastor_calendar_delegates (organization_id, owner_profile_id, delegate_profile_id) where revoked_at is null;
create index pastor_calendar_delegates_delegate_idx on public.pastor_calendar_delegates (delegate_profile_id);

create table public.ministry_year_plans (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  year            integer not null check (year between 2020 and 2100),
  theme           text not null check (char_length(btrim(theme)) between 1 and 200),
  objectives      text check (objectives is null or char_length(objectives) <= 3000),
  status          text not null default 'draft' check (status in ('draft', 'approved')),
  approved_by     uuid,
  approved_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, year)
);

create table public.ministry_year_plan_items (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  plan_id         uuid not null,
  month           integer not null check (month between 1 and 12),
  series          text check (series is null or char_length(series) <= 200),
  focus           text check (focus is null or char_length(focus) <= 600),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (plan_id, month),
  foreign key (organization_id, plan_id) references public.ministry_year_plans (organization_id, id)
);
create index ministry_year_plan_items_org_idx on public.ministry_year_plan_items (organization_id);

create table public.guest_speakers (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name            text not null check (char_length(btrim(name)) between 1 and 160),
  church          text check (church is null or char_length(church) <= 200),
  phone           text check (phone is null or char_length(phone) <= 40),
  email           text check (email is null or char_length(email) <= 200),
  note            text check (note is null or char_length(note) <= 600),
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id)
);

create table public.preaching_schedule (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id),
  branch_id          uuid not null,
  service_date       date not null,
  service_label      text not null default 'Culte' check (char_length(btrim(service_label)) between 1 and 120),
  preacher_person_id uuid,
  guest_speaker_id   uuid,
  passage            text check (passage is null or char_length(passage) <= 200),
  series             text check (series is null or char_length(series) <= 200),
  title              text check (title is null or char_length(title) <= 200),
  status             text not null default 'planned' check (status in ('planned', 'confirmed', 'done', 'cancelled')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  unique (organization_id, id),
  unique (branch_id, service_date, service_label),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, preacher_person_id) references public.persons (organization_id, id),
  foreign key (organization_id, guest_speaker_id) references public.guest_speakers (organization_id, id),
  check (preacher_person_id is null or guest_speaker_id is null)
);
create index preaching_schedule_date_idx on public.preaching_schedule (organization_id, service_date);
create index preaching_schedule_preacher_idx on public.preaching_schedule (preacher_person_id) where preacher_person_id is not null;
create index preaching_schedule_guest_idx on public.preaching_schedule (guest_speaker_id) where guest_speaker_id is not null;
create index preaching_schedule_org_branch_idx on public.preaching_schedule (organization_id, branch_id);

create table public.preaching_invitations (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  direction         text not null check (direction in ('incoming', 'outgoing')),
  counterpart       text not null check (char_length(btrim(counterpart)) between 1 and 200),
  guest_speaker_id  uuid,
  pastor_profile_id uuid references public.profiles (id),
  event_date        date not null,
  end_date          date,
  place             text check (place is null or char_length(place) <= 200),
  theme             text check (theme is null or char_length(theme) <= 300),
  status            text not null default 'received'
                    check (status in ('received', 'under_review', 'tentative', 'draft', 'approved', 'sent', 'no_reply', 'accepted', 'declined', 'confirmed', 'completed', 'cancelled')),
  note              text check (note is null or char_length(note) <= 1000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  unique (organization_id, id),
  foreign key (organization_id, guest_speaker_id) references public.guest_speakers (organization_id, id),
  check (end_date is null or (end_date >= event_date and end_date <= event_date + 60)),
  check ((direction = 'incoming' and status not in ('draft', 'approved', 'sent', 'no_reply'))
      or (direction = 'outgoing' and status not in ('received', 'under_review', 'tentative')))
);
create index preaching_invitations_date_idx on public.preaching_invitations (organization_id, event_date);
create index preaching_invitations_pastor_idx on public.preaching_invitations (pastor_profile_id) where pastor_profile_id is not null;
create index preaching_invitations_guest_idx on public.preaching_invitations (guest_speaker_id) where guest_speaker_id is not null;
alter table public.pastor_calendar_entries
  add constraint pastor_calendar_entries_invitation_fk foreign key (organization_id, invitation_id) references public.preaching_invitations (organization_id, id);

create table public.preaching_invitation_events (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  invitation_id    uuid not null,
  from_status      text,
  to_status        text not null,
  actor_profile_id uuid,
  occurred_at      timestamptz not null default now(),
  foreign key (organization_id, invitation_id) references public.preaching_invitations (organization_id, id)
);
create index preaching_invitation_events_invitation_idx on public.preaching_invitation_events (invitation_id, occurred_at);
create index preaching_invitation_events_org_idx on public.preaching_invitation_events (organization_id);

create table public.sermon_drafts (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  owner_profile_id uuid not null default auth.uid() references public.profiles (id),
  title            text not null check (char_length(btrim(title)) between 1 and 200),
  passage          text check (passage is null or char_length(passage) <= 300),
  theme            text check (theme is null or char_length(theme) <= 300),
  series           text check (series is null or char_length(series) <= 200),
  language         text not null default 'fr' check (language in ('fr', 'en')),
  body             text not null default '' check (char_length(body) <= 60000),
  status           text not null default 'draft' check (status in ('draft', 'final')),
  preach_on        date,
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id)
);
create index sermon_drafts_owner_idx on public.sermon_drafts (owner_profile_id, updated_at desc);
create index sermon_drafts_org_idx on public.sermon_drafts (organization_id);

create table public.sermon_draft_versions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  draft_id        uuid not null,
  title           text not null,
  body            text not null,
  saved_at        timestamptz not null default now(),
  foreign key (organization_id, draft_id) references public.sermon_drafts (organization_id, id)
);
create index sermon_draft_versions_draft_idx on public.sermon_draft_versions (draft_id, saved_at desc);
create index sermon_draft_versions_org_idx on public.sermon_draft_versions (organization_id);

-- ---------------------------------------------------------------------------
-- Helpers and guards
-- ---------------------------------------------------------------------------
create function app.is_calendar_delegate(p_org uuid, p_owner uuid, p_need_book boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active() and p_org = any (app.org_ids()) and exists (
    select 1 from public.pastor_calendar_delegates d
    where d.organization_id = p_org and d.owner_profile_id = p_owner and d.delegate_profile_id = (select auth.uid())
      and d.revoked_at is null and (not p_need_book or d.can_book))
$$;
grant execute on function app.is_calendar_delegate(uuid, uuid, boolean) to authenticated;

create function app.guard_calendar_entry() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_api_user() then
    if tg_op = 'UPDATE' and (new.owner_profile_id, new.invitation_id) is distinct from (old.owner_profile_id, old.invitation_id) then
      raise exception 'an entry stays in its calendar' using errcode = '42501';
    end if;
    if tg_op = 'INSERT' then new.invitation_id := null; end if;
  end if;
  return new;
end $$;
create trigger pastor_calendar_entries_guard before insert or update on public.pastor_calendar_entries
  for each row execute function app.guard_calendar_entry();

create function app.guard_year_plan() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if app.is_api_user() then new.status := 'draft'; new.approved_by := null; new.approved_at := null; end if;
  elsif new.status is distinct from old.status then
    new.approved_by := case when new.status = 'approved' then (select auth.uid()) end;
    new.approved_at := case when new.status = 'approved' then now() end;
  end if;
  return new;
end $$;
create trigger ministry_year_plans_guard before insert or update on public.ministry_year_plans
  for each row execute function app.guard_year_plan();

-- History of an invitation, and the pastor's date blocked while an incoming one stands.
create function app.track_invitation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_tz text := (select o.timezone from public.organizations o where o.id = new.organization_id);
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.preaching_invitation_events (organization_id, invitation_id, from_status, to_status, actor_profile_id)
    values (new.organization_id, new.id, case when tg_op = 'UPDATE' then old.status end, new.status, (select auth.uid()));
  end if;
  if new.direction = 'incoming' and new.pastor_profile_id is not null and new.status in ('accepted', 'confirmed') then
    insert into public.pastor_calendar_entries (organization_id, owner_profile_id, kind, title, starts_at, ends_at, place, invitation_id)
    values (new.organization_id, new.pastor_profile_id, 'preaching', left(new.counterpart, 160),
            new.event_date::timestamp at time zone v_tz, (coalesce(new.end_date, new.event_date) + 1)::timestamp at time zone v_tz, new.place, new.id)
    on conflict (invitation_id) where invitation_id is not null do update
      set owner_profile_id = excluded.owner_profile_id, title = excluded.title, starts_at = excluded.starts_at, ends_at = excluded.ends_at, place = excluded.place;
  else
    delete from public.pastor_calendar_entries e where e.invitation_id = new.id;
  end if;
  return null;
end $$;
create trigger preaching_invitations_track after insert or update on public.preaching_invitations
  for each row execute function app.track_invitation();
create function app.guard_invitation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_api_user() and tg_op = 'UPDATE' and new.direction is distinct from old.direction then
    raise exception 'an invitation keeps its direction' using errcode = '42501';
  end if;
  if app.is_api_user() and tg_op = 'INSERT' then
    new.status := case when new.direction = 'incoming' then 'received' else 'draft' end;
  end if;
  return new;
end $$;
create trigger preaching_invitations_guard before insert or update on public.preaching_invitations
  for each row execute function app.guard_invitation();
create trigger preaching_invitation_events_append_only before update or delete on public.preaching_invitation_events
  for each row execute function app.append_only();

-- Each saved change of a draft keeps the previous text (the 30 latest).
create function app.version_sermon_draft() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if app.is_api_user() and new.owner_profile_id is distinct from old.owner_profile_id then
    raise exception 'a draft stays with its author' using errcode = '42501';
  end if;
  if (new.body, new.title) is distinct from (old.body, old.title) and old.body <> '' then
    insert into public.sermon_draft_versions (organization_id, draft_id, title, body) values (old.organization_id, old.id, old.title, old.body);
    delete from public.sermon_draft_versions v
    where v.draft_id = old.id and v.id not in (select k.id from public.sermon_draft_versions k where k.draft_id = old.id order by k.saved_at desc limit 30);
  end if;
  return new;
end $$;
create trigger sermon_drafts_version before update on public.sermon_drafts for each row execute function app.version_sermon_draft();

do $$
declare t text;
begin
  foreach t in array array['pastor_calendar_entries', 'pastor_calendar_delegates', 'ministry_year_plans', 'ministry_year_plan_items',
                           'guest_speakers', 'preaching_schedule', 'preaching_invitations', 'sermon_drafts'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
  end loop;
  foreach t in array array['preaching_invitation_events', 'sermon_draft_versions'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
  end loop;
  foreach t in array array['pastor_calendar_entries', 'pastor_calendar_delegates', 'ministry_year_plans', 'ministry_year_plan_items', 'guest_speakers',
                           'preaching_schedule', 'preaching_invitations', 'preaching_invitation_events', 'sermon_drafts', 'sermon_draft_versions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
create trigger audit after insert or update or delete on public.ministry_year_plans for each row execute function app.audit();
create trigger audit after insert or update or delete on public.preaching_schedule for each row execute function app.audit();
create trigger audit after insert or update or delete on public.pastor_calendar_delegates for each row execute function app.audit();

grant select, insert, update, delete on public.pastor_calendar_entries, public.ministry_year_plan_items, public.preaching_schedule, public.sermon_drafts to authenticated;
grant select, insert, update on public.pastor_calendar_delegates, public.ministry_year_plans, public.guest_speakers, public.preaching_invitations to authenticated;
grant select on public.preaching_invitation_events, public.sermon_draft_versions to authenticated;

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------
-- Calendar: the owner only, with planning.calendar. Delegates go through pastor_agenda().
create policy pastor_calendar_entries_owner on public.pastor_calendar_entries for all to authenticated
  using (owner_profile_id = (select auth.uid())
         and exists (select 1 from public.branches b where b.organization_id = pastor_calendar_entries.organization_id and b.id = any ((select app.branch_ids('planning.calendar'))::uuid[])))
  with check (owner_profile_id = (select auth.uid())
              and exists (select 1 from public.branches b where b.organization_id = pastor_calendar_entries.organization_id and b.id = any ((select app.branch_ids('planning.calendar'))::uuid[])));
create policy pastor_calendar_delegates_select on public.pastor_calendar_delegates for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and (owner_profile_id = (select auth.uid()) or delegate_profile_id = (select auth.uid())));
create policy pastor_calendar_delegates_insert on public.pastor_calendar_delegates for insert to authenticated
  with check (owner_profile_id = (select auth.uid())
              and exists (select 1 from public.branches b where b.organization_id = pastor_calendar_delegates.organization_id and b.id = any ((select app.branch_ids('planning.calendar'))::uuid[]))
              and exists (select 1 from public.role_assignments ra where ra.profile_id = delegate_profile_id and ra.organization_id = pastor_calendar_delegates.organization_id and ra.revoked_at is null));
create policy pastor_calendar_delegates_update on public.pastor_calendar_delegates for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and owner_profile_id = (select auth.uid()))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and owner_profile_id = (select auth.uid()));

-- Year plan: read with planning.view anywhere in the church; written at organisation level.
create policy ministry_year_plans_select on public.ministry_year_plans for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.branches b where b.organization_id = ministry_year_plans.organization_id and b.id = any ((select app.branch_ids('planning.view'))::uuid[])));
create policy ministry_year_plans_insert on public.ministry_year_plans for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('planning.manage'))::uuid[]));
create policy ministry_year_plans_update on public.ministry_year_plans for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('planning.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('planning.manage'))::uuid[]));
create policy ministry_year_plan_items_select on public.ministry_year_plan_items for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.branches b where b.organization_id = ministry_year_plan_items.organization_id and b.id = any ((select app.branch_ids('planning.view'))::uuid[])));
create policy ministry_year_plan_items_write on public.ministry_year_plan_items for all to authenticated
  using (organization_id = any ((select app.permission_org_ids('planning.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('planning.manage'))::uuid[]));

create policy preaching_schedule_select on public.preaching_schedule for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('planning.view'))::uuid[]));
create policy preaching_schedule_write on public.preaching_schedule for all to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('planning.manage'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('planning.manage'))::uuid[]));

create policy guest_speakers_select on public.guest_speakers for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.branches b where b.organization_id = guest_speakers.organization_id and b.id = any ((select app.branch_ids('planning.manage'))::uuid[])));
create policy guest_speakers_insert on public.guest_speakers for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.branches b where b.organization_id = guest_speakers.organization_id and b.id = any ((select app.branch_ids('planning.manage'))::uuid[])));
create policy guest_speakers_update on public.guest_speakers for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.branches b where b.organization_id = guest_speakers.organization_id and b.id = any ((select app.branch_ids('planning.manage'))::uuid[])))
  with check (organization_id = any ((select app.org_ids())::uuid[]));

-- Invitations: organisation-level planners, and the pastor an incoming one is addressed to.
create policy preaching_invitations_select on public.preaching_invitations for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (organization_id = any ((select app.permission_org_ids('planning.manage'))::uuid[]) or pastor_profile_id = (select auth.uid())));
create policy preaching_invitations_insert on public.preaching_invitations for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('planning.manage'))::uuid[]));
create policy preaching_invitations_update on public.preaching_invitations for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (organization_id = any ((select app.permission_org_ids('planning.manage'))::uuid[]) or pastor_profile_id = (select auth.uid())))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and (organization_id = any ((select app.permission_org_ids('planning.manage'))::uuid[]) or pastor_profile_id = (select auth.uid())));
create policy preaching_invitation_events_select on public.preaching_invitation_events for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.preaching_invitations i where i.id = invitation_id));

-- Sermon drafts: the author alone, while they hold sermons.draft.
create policy sermon_drafts_owner on public.sermon_drafts for all to authenticated
  using (owner_profile_id = (select auth.uid())
         and exists (select 1 from public.branches b where b.organization_id = sermon_drafts.organization_id and b.id = any ((select app.branch_ids('sermons.draft'))::uuid[])))
  with check (owner_profile_id = (select auth.uid())
         and exists (select 1 from public.branches b where b.organization_id = sermon_drafts.organization_id and b.id = any ((select app.branch_ids('sermons.draft'))::uuid[])));
create policy sermon_draft_versions_select on public.sermon_draft_versions for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and exists (select 1 from public.sermon_drafts d where d.id = draft_id));

-- ---------------------------------------------------------------------------
-- Functions for the screens
-- ---------------------------------------------------------------------------
-- A pastor's agenda for its owner and delegates. Private entries and
-- counselling appointments come out as busy blocks without a word.
create function public.pastor_agenda(p_organization_id uuid, p_owner uuid, p_from timestamptz, p_to timestamptz)
returns table (entry_id uuid, kind text, title text, starts_at timestamptz, ends_at timestamptz, place text, is_private boolean, source text, conflict boolean)
language sql stable security definer set search_path = '' as $$
  with allowed as (
    select (p_owner = (select auth.uid()) and app.is_active() and p_organization_id = any (app.org_ids())) as owner,
           app.is_calendar_delegate(p_organization_id, p_owner) as delegate
  ),
  rows as (
    select e.id, e.kind, e.title, e.starts_at, e.ends_at, e.place, e.visibility = 'private' as is_private, 'entry'::text as source
    from public.pastor_calendar_entries e
    where e.organization_id = p_organization_id and e.owner_profile_id = p_owner and e.starts_at < p_to and e.ends_at > p_from
    union all
    select a.id, 'counselling', null, a.starts_at, a.ends_at, null, true, 'counselling'
    from public.counseling_appointments a
    where a.organization_id = p_organization_id and a.counselor_profile_id = p_owner and a.status = 'confirmed' and a.starts_at < p_to and a.ends_at > p_from
  )
  select r.id, r.kind,
         case when r.source = 'counselling' or (r.is_private and not allowed.owner) then null else r.title end,
         r.starts_at, r.ends_at,
         case when r.source = 'counselling' or (r.is_private and not allowed.owner) then null else r.place end,
         r.is_private, r.source,
         exists (select 1 from rows o where o.id <> r.id and o.starts_at < r.ends_at and o.ends_at > r.starts_at)
  from rows r, allowed
  where allowed.owner or allowed.delegate
  order by r.starts_at
$$;

-- A delegate books in the pastor's calendar (never a private entry).
create function public.delegate_book(p_organization_id uuid, p_owner uuid, p_kind text, p_title text, p_starts_at timestamptz, p_ends_at timestamptz, p_place text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not app.is_calendar_delegate(p_organization_id, p_owner, true) then
    raise exception 'calendar not found or not allowed' using errcode = '42501';
  end if;
  insert into public.pastor_calendar_entries (organization_id, owner_profile_id, kind, title, starts_at, ends_at, place, visibility, created_by)
  values (p_organization_id, p_owner, p_kind, p_title, p_starts_at, p_ends_at, nullif(btrim(p_place), ''), 'delegates', (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

-- The calendars I may open: mine (if I keep one) and those I am a delegate of. Names only.
create function public.my_calendars(p_organization_id uuid)
returns table (owner_profile_id uuid, display_name text, mine boolean, can_book boolean)
language sql stable security definer set search_path = '' as $$
  select pr.id,
         coalesce(nullif(btrim(pr.display_name), ''),
                  (select p.first_name || ' ' || p.last_name from public.persons p where p.profile_id = pr.id and p.organization_id = p_organization_id and p.archived_at is null limit 1), '—'),
         pr.id = (select auth.uid()),
         pr.id = (select auth.uid()) or d.can_book
  from public.profiles pr
  left join public.pastor_calendar_delegates d
    on d.owner_profile_id = pr.id and d.organization_id = p_organization_id and d.delegate_profile_id = (select auth.uid()) and d.revoked_at is null
  where app.is_active() and p_organization_id = any (app.org_ids())
    and ((pr.id = (select auth.uid()) and exists (select 1 from public.branches b where b.organization_id = p_organization_id and b.id = any (app.branch_ids('planning.calendar'))))
         or d.id is not null)
  order by 3 desc, 2
$$;

-- People with a login in this church, for choosing a delegate or the pastor of an invitation. Names only.
create function public.staff_directory(p_organization_id uuid)
returns table (profile_id uuid, display_name text)
language sql stable security definer set search_path = '' as $$
  select pr.id,
         coalesce(nullif(btrim(pr.display_name), ''),
                  (select p.first_name || ' ' || p.last_name from public.persons p where p.profile_id = pr.id and p.organization_id = p_organization_id and p.archived_at is null limit 1), '—')
  from public.profiles pr
  where app.is_active() and p_organization_id = any (app.org_ids())
    and exists (select 1 from public.branches b where b.organization_id = p_organization_id
                and (b.id = any (app.branch_ids('planning.calendar')) or b.id = any (app.branch_ids('planning.manage'))))
    and exists (select 1 from public.role_assignments ra join public.roles r on r.id = ra.role_id
                where ra.profile_id = pr.id and ra.organization_id = p_organization_id and ra.revoked_at is null and r.code <> 'member')
  order by 2
$$;

-- Dates on which an invitation's pastor is already on the preaching schedule.
create function public.invitation_clashes(p_invitation_id uuid)
returns table (service_date date, service_label text, branch_id uuid)
language sql stable set search_path = '' as $$
  select s.service_date, s.service_label, s.branch_id
  from public.preaching_invitations i
  join public.persons p on p.profile_id = i.pastor_profile_id and p.organization_id = i.organization_id
  join public.preaching_schedule s on s.preacher_person_id = p.id and s.status <> 'cancelled'
    and s.service_date between i.event_date and coalesce(i.end_date, i.event_date)
  where i.id = p_invitation_id and i.direction = 'incoming'
$$;

revoke all on function public.pastor_agenda(uuid, uuid, timestamptz, timestamptz), public.delegate_book(uuid, uuid, text, text, timestamptz, timestamptz, text),
  public.my_calendars(uuid), public.staff_directory(uuid), public.invitation_clashes(uuid) from public, anon;
grant execute on function public.pastor_agenda(uuid, uuid, timestamptz, timestamptz), public.delegate_book(uuid, uuid, text, text, timestamptz, timestamptz, text),
  public.my_calendars(uuid), public.staff_directory(uuid), public.invitation_clashes(uuid) to authenticated;
