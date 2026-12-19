-- CHURCH OS · Division 02 · increment A · services, programme, templates, volunteer rota.
--   attendance_sessions   gains what makes it a planned service: type, end time, venue, leader, expected attendance
--   service_items         the programme of a service, in order
--   service_assignments   a person serving in a role at a service (the rota); the person confirms, declines or asks for a substitute
--   service_templates     reusable programme and team roles, per church
--   volunteer_profiles    skills, availability and an optional monthly limit
-- Rules carried here:
--   * planning needs services.plan in the service's branch;
--   * nobody is assigned to two services whose times overlap, nor beyond their monthly limit;
--   * a volunteer changes only their own answer.
-- CHOSEN BY ENGINEERS, AWAITING OWNER CONFIRMATION: the lists of service types,
-- programme items and roles (taken from the Division 02 brief); a service without
-- an end time is taken to last two hours when looking for conflicts.

alter table public.attendance_sessions
  add column service_type text check (service_type in ('sunday', 'midweek', 'prayer', 'special', 'communion', 'baptism', 'conference', 'worship')),
  add column ends_at time,
  add column venue text check (venue is null or char_length(venue) <= 160),
  add column leader_person_id uuid,
  add column expected_attendance integer check (expected_attendance between 0 and 100000),
  add constraint attendance_sessions_leader_fk foreign key (organization_id, leader_person_id) references public.persons (organization_id, id),
  add constraint attendance_sessions_times check (ends_at is null or starts_at is null or ends_at > starts_at);

create table public.service_items (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid not null,
  session_id       uuid not null,
  sort_order       integer not null default 100 check (sort_order between 1 and 9999),
  item_type        text not null check (item_type in ('opening_prayer', 'praise_worship', 'announcements', 'scripture_reading',
                                                      'testimonies', 'sermon', 'offering', 'communion', 'closing_prayer', 'other')),
  title            text check (title is null or char_length(title) <= 160),
  duration_minutes integer check (duration_minutes between 0 and 600),
  person_id        uuid,
  note             text check (note is null or char_length(note) <= 300),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, session_id) references public.attendance_sessions (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index service_items_session_idx on public.service_items (session_id, sort_order);
create index service_items_branch_idx on public.service_items (branch_id);
create index service_items_org_branch_idx on public.service_items (organization_id, branch_id);

create table public.service_assignments (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  session_id      uuid not null,
  role            text not null check (role in ('preacher', 'worship_leader', 'musician', 'usher', 'prayer_leader',
                                                'media', 'coordinator', 'children', 'hospitality', 'security', 'other')),
  person_id       uuid not null,
  status          text not null default 'assigned' check (status in ('assigned', 'confirmed', 'declined', 'substitute_requested')),
  response_note   text check (response_note is null or char_length(response_note) <= 300),
  responded_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (session_id, role, person_id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, session_id) references public.attendance_sessions (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index service_assignments_person_idx on public.service_assignments (person_id);
create index service_assignments_branch_idx on public.service_assignments (branch_id);
create index service_assignments_org_branch_idx on public.service_assignments (organization_id, branch_id);

create table public.service_templates (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name            text not null check (char_length(btrim(name)) between 1 and 120),
  items           jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 60),
  roles           jsonb not null default '[]' check (jsonb_typeof(roles) = 'array' and jsonb_array_length(roles) <= 60),
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, name)
);

create table public.volunteer_profiles (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  person_id       uuid not null,
  skills          text check (skills is null or char_length(skills) <= 300),
  availability    text check (availability is null or char_length(availability) <= 300),
  max_per_month   integer check (max_per_month between 1 and 60),
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (person_id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index volunteer_profiles_branch_idx on public.volunteer_profiles (branch_id);
create index volunteer_profiles_org_branch_idx on public.volunteer_profiles (organization_id, branch_id);

-- Items and assignments are filed in their service's branch.
create function app.service_child_branch() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_branch uuid;
begin
  select s.branch_id into v_branch from public.attendance_sessions s where s.id = new.session_id;
  if v_branch is null then
    raise exception 'unknown service' using errcode = '23503';
  end if;
  if tg_op = 'UPDATE' and new.session_id is distinct from old.session_id then
    raise exception 'a line stays with its service' using errcode = '42501';
  end if;
  new.branch_id := v_branch;
  return new;
end $$;
create trigger service_items_branch before insert or update on public.service_items
  for each row execute function app.service_child_branch();

-- Assignments: branch from the service; no overlapping service for the same
-- person; not beyond the person's monthly limit; a volunteer changes only their answer.
create function app.guard_service_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.attendance_sessions;
  v_api boolean := current_setting('role', true) in ('authenticated', 'anon');
  v_start time; v_end time; v_other text; v_max integer; v_count integer;
begin
  select * into v_session from public.attendance_sessions s where s.id = new.session_id;
  if v_session.id is null then
    raise exception 'unknown service' using errcode = '23503';
  end if;
  new.branch_id := v_session.branch_id;
  if tg_op = 'UPDATE' then
    if (new.session_id, new.person_id) is distinct from (old.session_id, old.person_id) then
      raise exception 'an assignment stays with its service and its person' using errcode = '42501';
    end if;
    if v_api and not app.has_permission('services.plan', old.organization_id, old.branch_id) then
      if (to_jsonb(new) - array['status', 'response_note', 'responded_at', 'updated_at', 'updated_by'])
           <> (to_jsonb(old) - array['status', 'response_note', 'responded_at', 'updated_at', 'updated_by'])
         or new.status not in ('confirmed', 'declined', 'substitute_requested') then
        raise exception 'a volunteer only answers: confirm, decline or ask for a substitute' using errcode = '42501';
      end if;
    end if;
    if new.status is distinct from old.status then new.responded_at := now(); end if;
  elsif v_api then
    new.status := 'assigned'; new.response_note := null; new.responded_at := null;
  end if;
  if new.status = 'declined' or (tg_op = 'UPDATE' and old.status <> 'declined') then
    return new;
  end if;

  -- Conflict: another service on the same day whose time overlaps (two hours when no end time is given).
  if v_session.starts_at is not null then
    v_start := v_session.starts_at;
    v_end := coalesce(v_session.ends_at, least(v_session.starts_at + interval '2 hours', time '23:59'));
    select s.title into v_other
    from public.service_assignments a
    join public.attendance_sessions s on s.id = a.session_id
    where a.person_id = new.person_id and a.status <> 'declined' and a.session_id <> new.session_id
      and s.held_on = v_session.held_on and s.starts_at is not null
      and s.starts_at < v_end
      and coalesce(s.ends_at, least(s.starts_at + interval '2 hours', time '23:59')) > v_start
    limit 1;
    if v_other is not null then
      raise exception 'already serving at "%" at that time', v_other using errcode = '23P01';
    end if;
  end if;

  -- Monthly limit from the volunteer's profile.
  select p.max_per_month into v_max from public.volunteer_profiles p where p.person_id = new.person_id and p.archived_at is null;
  if v_max is not null then
    select count(distinct a.session_id) into v_count
    from public.service_assignments a
    join public.attendance_sessions s on s.id = a.session_id
    where a.person_id = new.person_id and a.status <> 'declined' and a.session_id <> new.session_id
      and date_trunc('month', s.held_on) = date_trunc('month', v_session.held_on);
    if v_count >= v_max then
      raise exception 'this volunteer already serves % times this month (their limit)', v_count using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger service_assignments_guard before insert or update on public.service_assignments
  for each row execute function app.guard_service_assignment();

create function app.guard_volunteer_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.person_id is distinct from old.person_id then
    raise exception 'a volunteer profile stays with its person' using errcode = '42501';
  end if;
  new.branch_id := app.person_branch(new.person_id);
  if new.branch_id is null then
    raise exception 'unknown person' using errcode = '23503';
  end if;
  return new;
end $$;
create trigger volunteer_profiles_guard before insert or update on public.volunteer_profiles
  for each row execute function app.guard_volunteer_profile();

create function app.volunteer_follow_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.volunteer_profiles set branch_id = new.primary_branch_id
  where person_id = new.id and branch_id <> new.primary_branch_id;
  return null;
end $$;
create trigger persons_volunteer_branch after update of primary_branch_id on public.persons
  for each row execute function app.volunteer_follow_person();

create trigger service_items_lock_tenant before update on public.service_items for each row execute function app.lock_tenant_key();
create trigger service_assignments_lock_tenant before update on public.service_assignments for each row execute function app.lock_tenant_key();
create trigger service_templates_lock_tenant before update on public.service_templates for each row execute function app.lock_tenant_key();
create trigger volunteer_profiles_lock_tenant before update on public.volunteer_profiles for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.service_items for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.service_assignments for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.service_templates for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.volunteer_profiles for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.service_assignments for each row execute function app.audit();
create trigger audit after insert or update or delete on public.service_templates for each row execute function app.audit();
create trigger audit after insert or update or delete on public.volunteer_profiles for each row execute function app.audit();

grant all on public.service_items, public.service_assignments, public.service_templates, public.volunteer_profiles to service_role;
grant select, insert, update, delete on public.service_items, public.service_assignments to authenticated;
grant select, insert, update on public.service_templates, public.volunteer_profiles to authenticated;
alter table public.service_items enable row level security;
alter table public.service_assignments enable row level security;
alter table public.service_templates enable row level security;
alter table public.volunteer_profiles enable row level security;

create policy service_items_select on public.service_items for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('attendance.view'))::uuid[]));
create policy service_items_write on public.service_items for all to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('services.plan'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('services.plan'))::uuid[]));

-- Assignments: staff in scope, and the person assigned (who may answer).
create policy service_assignments_select on public.service_assignments for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('attendance.view'))::uuid[])
              or person_id = any ((select app.my_person_ids())::uuid[])));
create policy service_assignments_insert on public.service_assignments for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and branch_id = any ((select app.branch_ids('services.plan'))::uuid[]));
create policy service_assignments_update on public.service_assignments for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('services.plan'))::uuid[])
              or person_id = any ((select app.my_person_ids())::uuid[])))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('services.plan'))::uuid[])
              or person_id = any ((select app.my_person_ids())::uuid[])));
create policy service_assignments_delete on public.service_assignments for delete to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('services.plan'))::uuid[]));

-- Templates belong to the whole church: readable with attendance.view, managed with services.plan, in any branch of it.
create policy service_templates_select on public.service_templates for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.branches b where b.organization_id = service_templates.organization_id
                       and b.id = any ((select app.branch_ids('attendance.view'))::uuid[])));
create policy service_templates_insert on public.service_templates for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and exists (select 1 from public.branches b where b.organization_id = service_templates.organization_id
                            and b.id = any ((select app.branch_ids('services.plan'))::uuid[])));
create policy service_templates_update on public.service_templates for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.branches b where b.organization_id = service_templates.organization_id
                       and b.id = any ((select app.branch_ids('services.plan'))::uuid[])))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.branches b where b.organization_id = service_templates.organization_id
                       and b.id = any ((select app.branch_ids('services.plan'))::uuid[])));

create policy volunteer_profiles_select on public.volunteer_profiles for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('attendance.view'))::uuid[])
              or person_id = any ((select app.my_person_ids())::uuid[])));
create policy volunteer_profiles_insert on public.volunteer_profiles for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and branch_id = any ((select app.branch_ids('services.plan'))::uuid[]));
create policy volunteer_profiles_update on public.volunteer_profiles for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('services.plan'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('services.plan'))::uuid[]));

-- Copy a template's programme (and nothing else) into a service. Runs with the
-- caller's rights: the insert policy of service_items decides.
create function public.apply_service_template(p_session_id uuid, p_template_id uuid) returns integer
language plpgsql set search_path = '' as $$
declare v_org uuid; v_count integer;
begin
  select s.organization_id into v_org from public.attendance_sessions s where s.id = p_session_id;
  if v_org is null then
    raise exception 'service not found or not allowed' using errcode = '42501';
  end if;
  insert into public.service_items (organization_id, session_id, sort_order, item_type, title, duration_minutes)
  select v_org, p_session_id, (row_number() over ()) * 10 + coalesce((select max(i.sort_order) from public.service_items i where i.session_id = p_session_id), 0),
         x ->> 'item_type', nullif(x ->> 'title', ''), nullif(x ->> 'duration_minutes', '')::integer
  from public.service_templates t, jsonb_array_elements(t.items) x
  where t.id = p_template_id and t.organization_id = v_org and t.archived_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- The signed-in person's own coming services: what, when, where, in which role.
create function public.my_assignments(p_organization_id uuid)
returns table (assignment_id uuid, role text, status text, title text, held_on date, starts_at time, venue text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.role, a.status, s.title, s.held_on, s.starts_at, s.venue
  from public.service_assignments a
  join public.attendance_sessions s on s.id = a.session_id
  where a.person_id = any (app.my_person_ids()) and a.organization_id = p_organization_id
    and s.held_on >= current_date - 1
  order by s.held_on, s.starts_at nulls last
  limit 30
$$;

grant execute on function public.apply_service_template(uuid, uuid), public.my_assignments(uuid) to authenticated;
