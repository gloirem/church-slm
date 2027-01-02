-- EYANO Church OS · Worship department (owner, 2 Jan 2027): rehearsal times and
-- presence list, songs with lyrics, notes and scores, the songs chosen for each
-- service, approved by the head of the department before the choir sees them.
--
-- Who: the department's staff (leader, assistant, secretary, treasurer) and those who
-- manage every department prepare; the members of the department read what is
-- approved, or put on the list to learn. Nobody else opens anything here.

create function app.worship_read_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.my_ministry_ids(array['leader', 'assistant', 'secretary', 'treasurer', 'coordinator', 'member', 'volunteer']) || app.overseen_ministry_ids('ministries.manage')
$$;

-- Who approves the songs of a service: the department's leader, the pastors, or either.
create table public.worship_settings (
  ministry_id     uuid primary key,
  organization_id uuid not null references public.organizations (id),
  approver        text not null default 'leader' check (approver in ('leader', 'pastor', 'either')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id)
);
create index worship_settings_org_idx on public.worship_settings (organization_id);

-- Every week, same day and time. The dates are worked out when the page is read.
create table public.worship_slots (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null,
  weekday         smallint not null check (weekday between 0 and 6),   -- 0 = Sunday
  starts_at       time not null,
  ends_at         time,
  location        text check (location is null or char_length(location) <= 160),
  label           text check (label is null or char_length(label) <= 120),
  from_on         date not null default current_date,
  until_on        date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (ministry_id, id),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  check (ends_at is null or ends_at > starts_at)
);
create index worship_slots_org_idx on public.worship_slots (organization_id);

-- A rehearsal exists here once something is known about that date: a special one, a presence list, a cancellation.
create table public.worship_rehearsals (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null,
  slot_id         uuid,
  held_on         date not null,
  starts_at       time,
  ends_at         time,
  location        text check (location is null or char_length(location) <= 160),
  label           text check (label is null or char_length(label) <= 120),
  note            text check (note is null or char_length(note) <= 1000),
  cancelled       boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (ministry_id, id),
  unique (slot_id, held_on),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (ministry_id, slot_id) references public.worship_slots (ministry_id, id),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index worship_rehearsals_day_idx on public.worship_rehearsals (ministry_id, held_on desc);
create index worship_rehearsals_org_idx on public.worship_rehearsals (organization_id);

create table public.worship_attendance (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null,
  rehearsal_id    uuid not null,
  person_id       uuid not null,
  state           text not null check (state in ('present', 'absent', 'excused')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (rehearsal_id, person_id),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (ministry_id, rehearsal_id) references public.worship_rehearsals (ministry_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index worship_attendance_ministry_idx on public.worship_attendance (ministry_id);
create index worship_attendance_person_idx on public.worship_attendance (person_id);
create index worship_attendance_org_idx on public.worship_attendance (organization_id);

create table public.worship_songs (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null,
  title           text not null check (char_length(btrim(title)) between 1 and 160),
  author          text check (author is null or char_length(author) <= 160),
  language        text check (language is null or char_length(language) <= 40),
  song_key        text check (song_key is null or char_length(song_key) <= 12),
  tempo           integer check (tempo between 20 and 300),
  link            text check (link is null or (link ~ '^https://' and char_length(link) <= 500)),
  lyrics          text check (lyrics is null or char_length(lyrics) <= 20000),
  chords          text check (chords is null or char_length(chords) <= 20000),
  note            text check (note is null or char_length(note) <= 1000),
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (ministry_id, id),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id)
);
create index worship_songs_org_idx on public.worship_songs (organization_id);

-- Scores and sheets, one per voice or instrument where needed. Private files.
create table public.worship_song_files (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null,
  song_id         uuid not null,
  part            text not null default 'all' check (part in ('all', 'soprano', 'alto', 'tenor', 'bass', 'piano', 'guitar', 'bass_guitar', 'drums', 'brass', 'strings', 'other')),
  title           text not null check (char_length(btrim(title)) between 1 and 160),
  storage_path    text not null unique,
  mime            text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (ministry_id, song_id) references public.worship_songs (ministry_id, id) on delete cascade,
  check (storage_path = organization_id::text || '/' || song_id::text || '/' || id::text || case mime when 'application/pdf' then '.pdf' when 'image/png' then '.png' else '.jpg' end)
);
create index worship_song_files_song_idx on public.worship_song_files (ministry_id, song_id);
create index worship_song_files_org_idx on public.worship_song_files (organization_id);

-- Songs to learn that no service has chosen yet.
create table public.worship_practice (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null,
  song_id         uuid not null,
  note            text check (note is null or char_length(note) <= 300),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (ministry_id, song_id),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (ministry_id, song_id) references public.worship_songs (ministry_id, id) on delete cascade
);
create index worship_practice_org_idx on public.worship_practice (organization_id);

-- The songs of one service or special programme.
create table public.worship_programmes (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null,
  kind            text not null default 'service' check (kind in ('service', 'special')),
  title           text not null check (char_length(btrim(title)) between 1 and 160),
  held_on         date not null,
  starts_at       time,
  note            text check (note is null or char_length(note) <= 1000),
  status          text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'returned')),
  submitted_by    uuid,
  submitted_at    timestamptz,
  decided_by      uuid,
  decided_by_name text,
  decided_at      timestamptz,
  decision_note   text check (decision_note is null or char_length(decision_note) <= 600),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (ministry_id, id),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id)
);
create index worship_programmes_day_idx on public.worship_programmes (ministry_id, held_on desc);
create index worship_programmes_org_idx on public.worship_programmes (organization_id);

create table public.worship_programme_songs (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null,
  programme_id    uuid not null,
  song_id         uuid not null,
  sort_order      integer not null default 100 check (sort_order between 1 and 9999),
  moment          text not null default 'worship' check (moment in ('opening', 'praise', 'worship', 'offering', 'communion', 'closing', 'other')),
  song_key        text check (song_key is null or char_length(song_key) <= 12),
  lead_person_id  uuid,
  note            text check (note is null or char_length(note) <= 300),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (ministry_id, programme_id) references public.worship_programmes (ministry_id, id) on delete cascade,
  foreign key (ministry_id, song_id) references public.worship_songs (ministry_id, id),
  foreign key (organization_id, lead_person_id) references public.persons (organization_id, id)
);
create index worship_programme_songs_programme_idx on public.worship_programme_songs (programme_id, sort_order);
create index worship_programme_songs_song_idx on public.worship_programme_songs (ministry_id, song_id);
create index worship_programme_songs_org_idx on public.worship_programme_songs (organization_id);

-- Who leads, sings and plays that day. May change after the approval: the songs do not.
create table public.worship_programme_team (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null,
  programme_id    uuid not null,
  person_id       uuid not null,
  part            text not null check (part in ('leader', 'soprano', 'alto', 'tenor', 'bass', 'piano', 'guitar', 'bass_guitar', 'drums', 'brass', 'strings', 'sound', 'other')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (programme_id, person_id, part),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (ministry_id, programme_id) references public.worship_programmes (ministry_id, id) on delete cascade,
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index worship_programme_team_person_idx on public.worship_programme_team (person_id);
create index worship_programme_team_org_idx on public.worship_programme_team (organization_id);

-- A song opens to the choir once an approved service uses it, or it is on the list to learn.
create function app.worship_song_open(p_ministry uuid, p_song uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.worship_practice p where p.ministry_id = p_ministry and p.song_id = p_song)
      or exists (select 1 from public.worship_programme_songs s join public.worship_programmes g on g.id = s.programme_id
                  where s.ministry_id = p_ministry and s.song_id = p_song and g.status = 'approved')
$$;

do $$
declare t text;
begin
  foreach t in array array['worship_settings', 'worship_slots', 'worship_rehearsals', 'worship_attendance', 'worship_songs', 'worship_song_files', 'worship_practice',
                           'worship_programmes', 'worship_programme_songs', 'worship_programme_team'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    if t <> 'worship_settings' then
      execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit(%s)', t, case when t = 'worship_songs' then '''lyrics'', ''chords''' else '' end);
      execute format('create policy %I on public.%I for insert to authenticated with check (ministry_id = any ((select app.ministry_staff_ids())::uuid[]))', t || '_insert', t);
      execute format('create policy %I on public.%I for update to authenticated using (ministry_id = any ((select app.ministry_staff_ids())::uuid[])) with check (ministry_id = any ((select app.ministry_staff_ids())::uuid[]))', t || '_update', t);
      execute format('create policy %I on public.%I for delete to authenticated using (ministry_id = any ((select app.ministry_staff_ids())::uuid[]))', t || '_delete', t);
    end if;
  end loop;
  foreach t in array array['worship_settings', 'worship_slots', 'worship_rehearsals', 'worship_practice'] loop
    execute format('create policy %I on public.%I for select to authenticated using (ministry_id = any ((select app.worship_read_ids())::uuid[]))', t || '_select', t);
  end loop;
end $$;
-- Only those who manage the departments say who approves.
create policy worship_settings_insert on public.worship_settings for insert to authenticated with check (ministry_id = any ((select app.overseen_ministry_ids('ministries.manage'))::uuid[]));
create policy worship_settings_update on public.worship_settings for update to authenticated
  using (ministry_id = any ((select app.overseen_ministry_ids('ministries.manage'))::uuid[])) with check (ministry_id = any ((select app.overseen_ministry_ids('ministries.manage'))::uuid[]));

-- Presence: the staff sees everyone's, a member their own.
create policy worship_attendance_select on public.worship_attendance for select to authenticated
  using (ministry_id = any ((select app.ministry_staff_ids())::uuid[])
         or (ministry_id = any ((select app.worship_read_ids())::uuid[]) and person_id = any ((select app.my_person_ids())::uuid[])));
create policy worship_songs_select on public.worship_songs for select to authenticated
  using (ministry_id = any ((select app.ministry_staff_ids())::uuid[])
         or (ministry_id = any ((select app.worship_read_ids())::uuid[]) and app.worship_song_open(ministry_id, id)));
create policy worship_song_files_select on public.worship_song_files for select to authenticated
  using (ministry_id = any ((select app.ministry_staff_ids())::uuid[])
         or (ministry_id = any ((select app.worship_read_ids())::uuid[]) and app.worship_song_open(ministry_id, song_id)));
create policy worship_programmes_select on public.worship_programmes for select to authenticated
  using (ministry_id = any ((select app.ministry_staff_ids())::uuid[])
         or (status = 'approved' and ministry_id = any ((select app.worship_read_ids())::uuid[])));
create policy worship_programme_songs_select on public.worship_programme_songs for select to authenticated
  using (exists (select 1 from public.worship_programmes g where g.id = programme_id));
create policy worship_programme_team_select on public.worship_programme_team for select to authenticated
  using (exists (select 1 from public.worship_programmes g where g.id = programme_id));

-- ---------------------------------------------------------------------------
-- Approval
-- ---------------------------------------------------------------------------
create function app.worship_can_approve(p_ministry uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  with s as (select coalesce((select w.approver from public.worship_settings w where w.ministry_id = p_ministry), 'leader') as who,
                    p_ministry = any (app.my_ministry_ids(array['leader'])) as leads,
                    p_ministry = any (app.overseen_ministry_ids('ministries.manage')) as manages,
                    exists (select 1 from public.ministry_members m where m.ministry_id = p_ministry and m.role = 'leader' and m.left_on is null) as has_leader)
  -- While no leader is appointed, those who manage the departments stand in.
  select case who when 'leader' then leads or (manages and not has_leader) when 'pastor' then manages else leads or manages end from s
$$;

-- The decision is never written directly, and an approved list is not changed: it is reopened first.
create function app.guard_worship_programme() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_flow boolean := coalesce(current_setting('app.worship_flow', true), '') = 'on';
begin
  if current_setting('role', true) not in ('authenticated', 'anon') or v_flow then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then
    new.status := 'draft'; new.submitted_by := null; new.submitted_at := null; new.decided_by := null; new.decided_by_name := null; new.decided_at := null; new.decision_note := null;
    return new;
  end if;
  if old.status not in ('draft', 'returned') then raise exception 'reopen the programme first' using errcode = '23514'; end if;
  if tg_op = 'DELETE' then return old; end if;
  if (new.status, new.submitted_by, new.submitted_at, new.decided_by, new.decided_by_name, new.decided_at, new.decision_note)
     is distinct from (old.status, old.submitted_by, old.submitted_at, old.decided_by, old.decided_by_name, old.decided_at, old.decision_note) then
    raise exception 'the decision is not written directly' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger worship_programmes_guard before insert or update or delete on public.worship_programmes for each row execute function app.guard_worship_programme();

create function app.guard_worship_programme_songs() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon')
     and exists (select 1 from public.worship_programmes g where g.id = coalesce(new.programme_id, old.programme_id) and g.status not in ('draft', 'returned')) then
    raise exception 'reopen the programme first' using errcode = '23514';
  end if;
  return coalesce(new, old);
end $$;
create trigger worship_programme_songs_guard before insert or update or delete on public.worship_programme_songs for each row execute function app.guard_worship_programme_songs();

create function app.worship_tell(p_programme public.worship_programmes, p_to uuid[], p_title text, p_body text, p_link text) returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  foreach v in array coalesce(p_to, '{}') loop
    perform app.tell(p_programme.organization_id, v, 'ministries', p_title, p_body, p_link);
  end loop;
end $$;

-- submit (staff), approve / return (the approver), reopen (staff).
create function public.worship_programme_act(p_programme uuid, p_act text, p_note text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  g       public.worship_programmes%rowtype;
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
  v_name  text;
  v_label text;
  v_state text;
begin
  select * into g from public.worship_programmes where id = p_programme for update;
  if g.id is null or not app.is_active() or not (g.ministry_id = any (app.ministry_staff_ids()) or app.worship_can_approve(g.ministry_id)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_act is null or p_act not in ('submit', 'approve', 'return', 'reopen') then raise exception 'unknown act' using errcode = '22023'; end if;
  if p_act in ('approve', 'return') and not app.worship_can_approve(g.ministry_id) then raise exception 'not the approver' using errcode = '42501'; end if;
  if p_act in ('submit', 'approve') and not exists (select 1 from public.worship_programme_songs s where s.programme_id = g.id) then raise exception 'no song' using errcode = '23514'; end if;
  if (p_act = 'submit' and g.status not in ('draft', 'returned')) or (p_act = 'approve' and g.status = 'approved') or (p_act = 'return' and g.status <> 'submitted')
     or (p_act = 'reopen' and g.status not in ('submitted', 'approved')) then raise exception 'not now' using errcode = '23514'; end if;
  if p_act = 'return' and (v_note is null or char_length(v_note) > 600) then raise exception 'a reason is needed' using errcode = '22023'; end if;
  select coalesce((select x.first_name || ' ' || x.last_name from public.persons x where x.profile_id = pr.id and x.organization_id = g.organization_id and x.archived_at is null limit 1), nullif(btrim(pr.display_name), ''), '—')
    into v_name from public.profiles pr where pr.id = (select auth.uid());
  v_state := case p_act when 'submit' then 'submitted' when 'approve' then 'approved' when 'return' then 'returned' else 'draft' end;
  v_label := g.title || ' · ' || to_char(g.held_on, 'DD/MM/YYYY');

  perform set_config('app.worship_flow', 'on', true);
  update public.worship_programmes p set status = v_state,
         submitted_by    = case when p_act = 'submit' then (select auth.uid()) when p_act = 'reopen' then null else p.submitted_by end,
         submitted_at    = case when p_act = 'submit' then now() when p_act = 'reopen' then null else p.submitted_at end,
         decided_by      = case when p_act in ('approve', 'return') then (select auth.uid()) else null end,
         decided_by_name = case when p_act in ('approve', 'return') then v_name else null end,
         decided_at      = case when p_act in ('approve', 'return') then now() else null end,
         decision_note   = case when p_act = 'return' then v_note when p_act = 'approve' then left(v_note, 600) else null end
   where p.id = g.id;
  perform set_config('app.worship_flow', 'off', true);

  if p_act = 'submit' then
    perform app.worship_tell(g, array(select distinct x.profile_id from public.ministry_members m join public.persons x on x.id = m.person_id
      where m.ministry_id = g.ministry_id and m.role = 'leader' and m.left_on is null and x.profile_id is not null and x.archived_at is null),
      'Chants à approuver', v_label, '/app/ministries/worship?tab=programmes&programme=' || g.id);
  elsif p_act = 'return' and g.submitted_by is not null then
    perform app.worship_tell(g, array[g.submitted_by], 'Liste de chants à revoir', v_label || ' : ' || v_note, '/app/ministries/worship?tab=programmes&programme=' || g.id);
  elsif p_act = 'approve' then
    perform app.worship_tell(g, array(select distinct x.profile_id from public.ministry_members m join public.persons x on x.id = m.person_id
      where m.ministry_id = g.ministry_id and m.left_on is null and x.profile_id is not null and x.archived_at is null),
      'Les chants sont choisis', v_label, '/me/worship?programme=' || g.id);
  end if;
  return v_state;
end $$;

-- What the reader may do in the worship department they belong to or manage. Null when they have no business there.
create function public.worship_access(p_ministry uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when app.is_active() and p_ministry = any (app.worship_read_ids()) then jsonb_build_object(
    'staff', p_ministry = any (app.ministry_staff_ids()),
    'approver', app.worship_can_approve(p_ministry),
    'manages', p_ministry = any (app.overseen_ministry_ids('ministries.manage')),
    'has_leader', exists (select 1 from public.ministry_members m where m.ministry_id = p_ministry and m.role = 'leader' and m.left_on is null),
    'who', coalesce((select w.approver from public.worship_settings w where w.ministry_id = p_ministry), 'leader')) end
$$;

-- The row of a weekly rehearsal on one date, made when first needed.
create function public.worship_rehearsal_open(p_slot uuid, p_on date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.worship_slots%rowtype; v uuid;
begin
  select * into s from public.worship_slots where id = p_slot;
  if s.id is null or not app.is_active() or not (s.ministry_id = any (app.ministry_staff_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_on is null or extract(dow from p_on) <> s.weekday or p_on < s.from_on or p_on > coalesce(s.until_on, p_on) then raise exception 'no rehearsal that day' using errcode = '22023'; end if;
  insert into public.worship_rehearsals (organization_id, ministry_id, slot_id, held_on, starts_at, ends_at, location, label)
  values (s.organization_id, s.ministry_id, s.id, p_on, s.starts_at, s.ends_at, s.location, s.label)
  on conflict (slot_id, held_on) do nothing;
  select id into v from public.worship_rehearsals where slot_id = s.id and held_on = p_on;
  return v;
end $$;

revoke all on function app.worship_read_ids(), app.worship_song_open(uuid, uuid), app.worship_can_approve(uuid), app.worship_tell(public.worship_programmes, uuid[], text, text, text),
  app.guard_worship_programme(), app.guard_worship_programme_songs(),
  public.worship_programme_act(uuid, text, text), public.worship_access(uuid), public.worship_rehearsal_open(uuid, date) from public, anon;
grant execute on function app.worship_read_ids(), app.worship_song_open(uuid, uuid), public.worship_programme_act(uuid, text, text), public.worship_access(uuid), public.worship_rehearsal_open(uuid, date) to authenticated;
revoke all on function app.worship_can_approve(uuid), app.worship_tell(public.worship_programmes, uuid[], text, text, text) from authenticated;

-- ---------------------------------------------------------------------------
-- Private files (owner's agreement, 2 Jan 2027)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('worship-scores', 'worship-scores', false, 4194304, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function app.worship_file_readable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.worship_song_files f where f.storage_path = p_path
                  and (f.ministry_id = any (app.ministry_staff_ids()) or (f.ministry_id = any (app.worship_read_ids()) and app.worship_song_open(f.ministry_id, f.song_id))))
$$;
create function app.worship_file_writable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.worship_song_files f where f.storage_path = p_path and f.ministry_id = any (app.ministry_staff_ids()))
$$;
revoke all on function app.worship_file_readable(text), app.worship_file_writable(text) from public, anon;
grant execute on function app.worship_file_readable(text), app.worship_file_writable(text) to authenticated;
create policy "worship-scores read" on storage.objects for select to authenticated using (bucket_id = 'worship-scores' and (select app.worship_file_readable(name)));
create policy "worship-scores put" on storage.objects for insert to authenticated with check (bucket_id = 'worship-scores' and (select app.worship_file_writable(name)));
create policy "worship-scores remove" on storage.objects for delete to authenticated using (bucket_id = 'worship-scores' and (select app.worship_file_writable(name)));
