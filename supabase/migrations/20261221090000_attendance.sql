-- CHURCH OS · Division 02 · attendance.
--   attendance_sessions     one countable occasion (service, event, ministry meeting, class)
--   attendance_records      a person present at a session, with the method
--   attendance_corrections  append-only: changes made after a session was closed, with the reason
-- Rules carried here:
--   * while a session is open, holders of attendance.record mark and unmark freely;
--   * once closed, nothing changes through the API except by correct_attendance()
--     (attendance.manage, reason required, one correction line each time);
--   * reopening a closed session needs attendance.manage;
--   * a member with a login can check themself in to an open session of the day
--     with the session's code, and reads their own attendance, nobody else's.
-- CHOSEN BY ENGINEERS, AWAITING OWNER CONFIRMATION: the kinds of session, the
-- four head counts (men, women, children, first-time visitors), who holds which
-- attendance permission (seed, PROPOSED).

create table public.attendance_sessions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid not null,
  kind             text not null default 'service' check (kind in ('service', 'event', 'ministry', 'class', 'other')),
  title            text not null check (char_length(btrim(title)) between 1 and 120),
  held_on          date not null default current_date,
  starts_at        time,
  status           text not null default 'open' check (status in ('open', 'closed')),
  checkin_code     text not null default replace(gen_random_uuid()::text, '-', '') check (checkin_code ~ '^[0-9a-f]{32}$'),
  count_men        integer check (count_men between 0 and 100000),
  count_women      integer check (count_women between 0 and 100000),
  count_children   integer check (count_children between 0 and 100000),
  count_first_time integer check (count_first_time between 0 and 100000),
  note             text check (note is null or char_length(note) <= 300),
  closed_at        timestamptz,
  closed_by        uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (checkin_code),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  check ((status = 'closed') = (closed_at is not null))
);
create index attendance_sessions_branch_idx on public.attendance_sessions (branch_id, held_on desc);
create index attendance_sessions_org_branch_idx on public.attendance_sessions (organization_id, branch_id);

create table public.attendance_records (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  session_id      uuid not null,
  person_id       uuid not null,
  method          text not null default 'staff' check (method in ('staff', 'self', 'correction')),
  recorded_at     timestamptz not null default now(),
  recorded_by     uuid,
  created_at      timestamptz not null default now(),
  created_by      uuid,
  unique (session_id, person_id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, session_id) references public.attendance_sessions (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index attendance_records_person_idx on public.attendance_records (person_id, recorded_at desc);
create index attendance_records_branch_idx on public.attendance_records (branch_id);
create index attendance_records_org_branch_idx on public.attendance_records (organization_id, branch_id);

create table public.attendance_corrections (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  session_id      uuid not null,
  person_id       uuid not null,
  action          text not null check (action in ('add', 'remove')),
  reason          text not null check (char_length(btrim(reason)) between 3 and 300),
  actor_profile_id uuid,
  created_at      timestamptz not null default now(),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, session_id) references public.attendance_sessions (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index attendance_corrections_session_idx on public.attendance_corrections (session_id, created_at desc);
create index attendance_corrections_branch_idx on public.attendance_corrections (branch_id);
create index attendance_corrections_org_branch_idx on public.attendance_corrections (organization_id, branch_id);
create trigger attendance_corrections_append_only before update or delete on public.attendance_corrections
  for each row execute function app.append_only();
create trigger attendance_corrections_no_truncate before truncate on public.attendance_corrections
  for each statement execute function app.append_only();

-- Sessions: branch and code are fixed; closing stamps who and when; reopening needs attendance.manage.
create function app.guard_attendance_session() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if app.is_api_user() then
      new.status := 'open'; new.closed_at := null; new.closed_by := null;
      new.checkin_code := replace(gen_random_uuid()::text, '-', '');
    end if;
    return new;
  end if;
  if app.is_api_user() and (new.branch_id, new.checkin_code) is distinct from (old.branch_id, old.checkin_code) then
    raise exception 'the branch and the code of a session are fixed' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    if new.status = 'closed' then
      new.closed_at := now(); new.closed_by := (select auth.uid());
    else
      if app.is_api_user() and not app.has_permission('attendance.manage', old.organization_id, old.branch_id) then
        raise exception 'reopening a closed session needs attendance.manage' using errcode = '42501';
      end if;
      new.closed_at := null; new.closed_by := null;
    end if;
  elsif app.is_api_user() and old.status = 'closed'
        and not app.has_permission('attendance.manage', old.organization_id, old.branch_id) then
    raise exception 'a closed session is changed by somebody holding attendance.manage' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger attendance_sessions_guard before insert or update on public.attendance_sessions
  for each row execute function app.guard_attendance_session();

-- Records: filed in the session's branch; through the API only while the session is open.
create function app.guard_attendance_record() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.attendance_sessions;
  v_api boolean := current_setting('role', true) in ('authenticated', 'anon');
begin
  select * into v_session from public.attendance_sessions s
  where s.id = case when tg_op = 'DELETE' then old.session_id else new.session_id end;
  if v_api and current_setting('app.attendance_correction', true) is distinct from 'on' and v_session.status <> 'open' then
    raise exception 'this session is closed: use a correction' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if v_session.id is null then
    raise exception 'unknown session' using errcode = '23503';
  end if;
  new.branch_id := v_session.branch_id;
  if v_api and current_setting('app.attendance_correction', true) is distinct from 'on' then
    new.method := case when current_setting('app.attendance_self', true) = 'on' then 'self' else 'staff' end;
    new.recorded_at := now();
  end if;
  new.recorded_by := (select auth.uid());
  return new;
end $$;
create trigger attendance_records_guard before insert or delete on public.attendance_records
  for each row execute function app.guard_attendance_record();

create trigger attendance_sessions_lock_tenant before update on public.attendance_sessions
  for each row execute function app.lock_tenant_key();
create trigger attendance_records_lock_tenant before update on public.attendance_records
  for each row execute function app.lock_tenant_key();
create trigger attendance_corrections_lock_tenant before update on public.attendance_corrections
  for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.attendance_sessions
  for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.attendance_records
  for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.attendance_sessions
  for each row execute function app.audit('checkin_code');
-- attendance_records: the correction table is the trail of what matters (changes after closing).

grant all on public.attendance_sessions, public.attendance_records, public.attendance_corrections to service_role;
grant select, insert, update on public.attendance_sessions to authenticated;
grant select, insert, delete on public.attendance_records to authenticated;
grant select on public.attendance_corrections to authenticated;
alter table public.attendance_sessions enable row level security;
alter table public.attendance_records enable row level security;
alter table public.attendance_corrections enable row level security;

create policy attendance_sessions_select on public.attendance_sessions for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('attendance.view'))::uuid[]));
create policy attendance_sessions_insert on public.attendance_sessions for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and branch_id = any ((select app.branch_ids('attendance.record'))::uuid[]));
create policy attendance_sessions_update on public.attendance_sessions for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('attendance.record'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('attendance.record'))::uuid[]));

-- Records: staff in scope, or the person themself (read only).
create policy attendance_records_select on public.attendance_records for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('attendance.view'))::uuid[])
              or person_id = any ((select app.my_person_ids())::uuid[])));
create policy attendance_records_insert on public.attendance_records for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and branch_id = any ((select app.branch_ids('attendance.record'))::uuid[]));
create policy attendance_records_delete on public.attendance_records for delete to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('attendance.record'))::uuid[]));
create policy attendance_corrections_select on public.attendance_corrections for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('attendance.view'))::uuid[]));

-- Correct a CLOSED session: add or remove one person, with a reason. One correction line per call.
create function public.correct_attendance(p_session_id uuid, p_person_id uuid, p_present boolean, p_reason text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.attendance_sessions;
  v_exists boolean;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select * into v_session from public.attendance_sessions s where s.id = p_session_id for update;
  if v_session.id is null or not app.has_permission('attendance.view', v_session.organization_id, v_session.branch_id) then
    raise exception 'session not found or not allowed' using errcode = '42501';
  end if;
  if not app.has_permission('attendance.manage', v_session.organization_id, v_session.branch_id) then
    raise exception 'missing permission to correct attendance' using errcode = '42501';
  end if;
  if v_session.status <> 'closed' then
    raise exception 'the session is open: mark the person directly' using errcode = '23514';
  end if;
  if p_present is null or char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'a correction needs a reason' using errcode = '22023';
  end if;
  if not exists (select 1 from public.persons p where p.id = p_person_id and p.organization_id = v_session.organization_id) then
    raise exception 'unknown person' using errcode = '23503';
  end if;
  v_exists := exists (select 1 from public.attendance_records r where r.session_id = p_session_id and r.person_id = p_person_id);
  if v_exists = p_present then
    raise exception 'nothing to correct' using errcode = '23514';
  end if;
  perform set_config('app.attendance_correction', 'on', true);
  if p_present then
    insert into public.attendance_records (organization_id, branch_id, session_id, person_id, method)
    values (v_session.organization_id, v_session.branch_id, p_session_id, p_person_id, 'correction');
  else
    delete from public.attendance_records where session_id = p_session_id and person_id = p_person_id;
  end if;
  perform set_config('app.attendance_correction', '', true);
  insert into public.attendance_corrections (organization_id, branch_id, session_id, person_id, action, reason, actor_profile_id)
  values (v_session.organization_id, v_session.branch_id, p_session_id, p_person_id,
          case when p_present then 'add' else 'remove' end, btrim(p_reason), (select auth.uid()));
  return case when p_present then 'add' else 'remove' end;
end $$;

-- A member checks themself in with the code shown at church (QR). Open session,
-- held yesterday, today or tomorrow (time zones), in a church they belong to.
create function public.self_check_in(p_code text)
returns table (title text, held_on date, already boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.attendance_sessions;
  v_person uuid;
  v_already boolean;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select * into v_session from public.attendance_sessions s
  where s.checkin_code = lower(btrim(coalesce(p_code, ''))) and s.status = 'open'
    and s.held_on between current_date - 1 and current_date + 1;
  select p.id into v_person from public.persons p
  where p.id = any (app.my_person_ids()) and p.organization_id = v_session.organization_id;
  -- One answer for a wrong code, a closed session and another church's code.
  if v_session.id is null or v_person is null then
    raise exception 'this code is not valid right now' using errcode = '42501';
  end if;
  v_already := exists (select 1 from public.attendance_records r where r.session_id = v_session.id and r.person_id = v_person);
  if not v_already then
    perform set_config('app.attendance_correction', 'on', true);
    insert into public.attendance_records (organization_id, branch_id, session_id, person_id, method)
    values (v_session.organization_id, v_session.branch_id, v_session.id, v_person, 'self');
    perform set_config('app.attendance_correction', '', true);
  end if;
  return query select v_session.title, v_session.held_on, v_already;
end $$;

-- The signed-in person's own attendance, most recent first (title and date only).
create function public.my_attendance(p_organization_id uuid)
returns table (held_on date, title text, kind text)
language sql stable security definer set search_path = '' as $$
  select s.held_on, s.title, s.kind
  from public.attendance_records r
  join public.attendance_sessions s on s.id = r.session_id
  where r.person_id = any (app.my_person_ids()) and r.organization_id = p_organization_id
  order by s.held_on desc, s.created_at desc
  limit 30
$$;

-- Sessions in the caller's scope with their totals, most recent first.
create function public.search_attendance_sessions(
  p_organization_id uuid, p_branch_id uuid default null, p_limit integer default 25, p_offset integer default 0
) returns table (
  session_id uuid, title text, kind text, held_on date, status text, branch_id uuid, branch_name text,
  present bigint, counted integer, first_time integer, total_count bigint
)
language sql stable set search_path = '' as $$
  select s.id, s.title, s.kind, s.held_on, s.status, s.branch_id, b.name,
         (select count(*) from public.attendance_records r where r.session_id = s.id),
         case when coalesce(s.count_men, s.count_women, s.count_children) is null then null
              else coalesce(s.count_men, 0) + coalesce(s.count_women, 0) + coalesce(s.count_children, 0) end,
         s.count_first_time, count(*) over ()
  from public.attendance_sessions s
  join public.branches b on b.id = s.branch_id
  where s.organization_id = p_organization_id and (p_branch_id is null or s.branch_id = p_branch_id)
  order by s.held_on desc, s.created_at desc
  limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

-- The list to tick for one session: people of the session's branch (or, with a
-- search, anybody the caller may see in the church), with whether they are present.
create function public.attendance_roster(p_session_id uuid, p_search text default null, p_limit integer default 200)
returns table (person_id uuid, first_name text, last_name text, other_names text, person_type text, present boolean, method text)
language sql stable set search_path = '' as $$
  select p.id, p.first_name, p.last_name, p.other_names, p.person_type, r.id is not null, r.method
  from public.attendance_sessions s
  join public.persons p on p.organization_id = s.organization_id and p.archived_at is null
  left join public.attendance_records r on r.session_id = s.id and r.person_id = p.id
  where s.id = p_session_id
    and case when nullif(btrim(p_search), '') is null
             then p.primary_branch_id = s.branch_id or r.id is not null
             else (p.first_name || ' ' || p.last_name) ilike '%' || btrim(p_search) || '%'
               or (p.last_name || ' ' || p.first_name) ilike '%' || btrim(p_search) || '%'
               or p.phone ilike '%' || btrim(p_search) || '%' end
  order by lower(p.last_name), lower(p.first_name), p.id
  limit least(greatest(coalesce(p_limit, 200), 1), 500)
$$;

grant execute on function
  public.correct_attendance(uuid, uuid, boolean, text),
  public.self_check_in(text),
  public.my_attendance(uuid),
  public.search_attendance_sessions(uuid, uuid, integer, integer),
  public.attendance_roster(uuid, text, integer)
to authenticated;
