-- CHURCH OS · Appointments with a pastor and the waiting list of the day
-- (owner, 22 Dec 2026: "les fiches d'entretien doivent se ranger
-- automatiquement selon l'heure d'arrivée"). An appointment is booked on the
-- church's website, by a member from their space, or by the office. On the day
-- the person's arrival is stamped and the list orders itself. "Commencer"
-- opens the interview sheet (pastoral_interviews) of that person.
--
-- Confidentiality: pastors (care.appointments.manage, care.interviews.all) see
-- the list with the reason of the visit. The reception desk (care.reception)
-- sees names, telephone and times, never the reason nor the sheet.
-- Administrators see nothing.

create table public.interview_bookings (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  person_id       uuid,
  external_name   text check (external_name is null or char_length(btrim(external_name)) between 2 and 160),
  phone           text check (phone is null or char_length(phone) <= 40),
  email           text check (email is null or char_length(email) <= 200),
  occupation      text check (occupation is null or char_length(occupation) <= 160),
  district        text check (district is null or char_length(district) <= 160),
  home_church     text check (home_church is null or char_length(home_church) <= 160),
  wants_to_join   boolean not null default false,
  booked_on       date not null,
  booked_time     time,
  counselor_name  text check (counselor_name is null or char_length(counselor_name) <= 120),
  topic           text check (topic is null or char_length(topic) <= 1200),
  source          text not null check (source in ('website', 'member', 'office')),
  status          text not null default 'booked' check (status in ('booked', 'arrived', 'in_progress', 'done', 'missed', 'cancelled')),
  arrived_at      timestamptz,
  started_at      timestamptz,
  started_by      uuid,
  finished_at     timestamptz,
  interview_id    uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, interview_id) references public.pastoral_interviews (organization_id, id),
  check (person_id is not null or external_name is not null),
  check (status <> 'arrived' or arrived_at is not null),
  check (status <> 'in_progress' or started_at is not null)
);
create index interview_bookings_day_idx on public.interview_bookings (organization_id, booked_on);
create index interview_bookings_branch_idx on public.interview_bookings (branch_id, booked_on);
create index interview_bookings_org_branch_idx on public.interview_bookings (organization_id, branch_id);
create index interview_bookings_person_idx on public.interview_bookings (person_id) where person_id is not null;
create index interview_bookings_interview_idx on public.interview_bookings (interview_id) where interview_id is not null;
create trigger interview_bookings_lock_tenant before update on public.interview_bookings for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.interview_bookings for each row execute function app.stamp();
-- No general audit log: who visits a pastor is not for administrators.

revoke all on public.interview_bookings from anon, authenticated;
grant all on public.interview_bookings to service_role;
grant select on public.interview_bookings to authenticated;
alter table public.interview_bookings enable row level security;
create policy interview_bookings_select on public.interview_bookings for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('care.appointments.manage'))::uuid[])
              or branch_id = any ((select app.branch_ids('care.interviews.all'))::uuid[])));
-- Every change goes through the functions below.

create function app.interview_pastor_branches() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.branch_ids('care.appointments.manage') || app.branch_ids('care.interviews.all')
$$;
create function app.interview_desk_branches() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.interview_pastor_branches() || app.branch_ids('care.reception')
$$;

create function app.org_today(p_org uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone o.timezone)::date from public.organizations o where o.id = p_org
$$;

-- Is this pastor's time already taken? ('' = any pastor)
create function app.interview_time_taken(p_org uuid, p_on date, p_time time, p_counselor text, p_except uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.interview_bookings b
                  where b.organization_id = p_org and b.booked_on = p_on and b.booked_time = p_time
                    and b.status <> 'cancelled' and b.id is distinct from p_except
                    and lower(btrim(coalesce(b.counselor_name, ''))) = lower(btrim(coalesce(p_counselor, ''))))
$$;

-- ---------------------------------------------------------------------------
-- The church's website: the times already taken (no names), and booking one.
-- ---------------------------------------------------------------------------
create function public.interview_times_taken(p_organization_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('on', b.booked_on, 'time', to_char(b.booked_time, 'HH24:MI'), 'with', b.counselor_name) order by b.booked_on, b.booked_time), '[]'::jsonb)
    from public.interview_bookings b join public.organizations o on o.id = b.organization_id
   where o.slug = p_organization_slug and o.status = 'active' and b.booked_time is not null and b.status <> 'cancelled'
     and b.booked_on between app.org_today(o.id) and app.org_today(o.id) + 70
$$;
revoke all on function public.interview_times_taken(text) from public;
grant execute on function public.interview_times_taken(text) to anon, authenticated;

create function public.book_interview_public(p_organization_slug text, p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  o        public.organizations%rowtype;
  v_branch uuid;
  v_person uuid;
  v_name   text := nullif(btrim(regexp_replace(coalesce(p ->> 'name', ''), '[[:space:]]+', ' ', 'g')), '');
  v_phone  text := nullif(btrim(coalesce(p ->> 'phone', '')), '');
  v_email  text := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
  v_with   text := nullif(btrim(coalesce(p ->> 'with', '')), '');
  v_on     date;
  v_time   time;
  v_today  date;
begin
  select * into o from public.organizations where slug = lower(btrim(coalesce(p_organization_slug, ''))) and status = 'active';
  if o.id is null or not app._module_enabled(o.id, 'pastoral') then raise exception 'unknown_organization' using errcode = '22023'; end if;
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 8000 then raise exception 'invalid' using errcode = '22023'; end if;
  if v_name is null or char_length(v_name) not between 3 and 120 or v_name ~ '[[:cntrl:]<>]' then raise exception 'invalid_name' using errcode = '22023'; end if;
  if v_phone is null or v_phone !~ '^\+?[0-9][0-9 ().-]{7,24}$' then raise exception 'invalid_phone' using errcode = '22023'; end if;
  if v_email is not null and (char_length(v_email) > 200 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then raise exception 'invalid_email' using errcode = '22023'; end if;
  if v_with is not null and (char_length(v_with) > 120 or v_with ~ '[[:cntrl:]<>]') then raise exception 'invalid' using errcode = '22023'; end if;
  if coalesce(p ->> 'on', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or coalesce(p ->> 'time', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'invalid_time' using errcode = '22023'; end if;
  begin
    v_on := (p ->> 'on')::date; v_time := (p ->> 'time')::time;
  exception when others then raise exception 'invalid_time' using errcode = '22023';
  end;
  v_today := app.org_today(o.id);
  if v_on > v_today + 70 or (v_on + v_time) < (now() at time zone o.timezone) then raise exception 'invalid_time' using errcode = '22023'; end if;

  -- One at a time per church, so that two people never get the same time.
  perform pg_advisory_xact_lock(hashtextextended('interview_bookings:' || o.id::text, 0));
  if (select count(*) from public.interview_bookings b where b.organization_id = o.id and b.source = 'website' and b.created_at > now() - interval '10 minutes') >= 15 then
    raise exception 'too_many' using errcode = '54000';
  end if;
  if (select count(*) from public.interview_bookings b where b.organization_id = o.id and b.status = 'booked' and b.booked_on >= v_today
        and right(regexp_replace(b.phone, '[^0-9]', '', 'g'), 9) = right(regexp_replace(v_phone, '[^0-9]', '', 'g'), 9)) >= 2 then
    raise exception 'too_many' using errcode = '54000';
  end if;
  if app.interview_time_taken(o.id, v_on, v_time, v_with, null) then raise exception 'time_taken' using errcode = '23505'; end if;

  select b.id into v_branch from public.branches b where b.organization_id = o.id and b.archived_at is null order by b.is_headquarters desc, b.created_at limit 1;
  -- A member is recognised only when both the telephone and a name agree, and only one person fits.
  select case when count(*) = 1 then (array_agg(q.id))[1] end into v_person
    from public.persons q
   where q.organization_id = o.id and q.archived_at is null
     and char_length(regexp_replace(coalesce(q.phone, ''), '[^0-9]', '', 'g')) >= 9
     and right(regexp_replace(q.phone, '[^0-9]', '', 'g'), 9) = right(regexp_replace(v_phone, '[^0-9]', '', 'g'), 9)
     and exists (select 1 from regexp_split_to_table(v_name, '[[:space:]-]+') w
                   join regexp_split_to_table(concat_ws(' ', q.first_name, q.last_name, q.other_names), '[[:space:]-]+') k on app.plain_name(k) = app.plain_name(w)
                  where char_length(app.plain_name(w)) >= 3);

  insert into public.interview_bookings (organization_id, branch_id, person_id, external_name, phone, email, occupation, district, home_church, wants_to_join,
                                         booked_on, booked_time, counselor_name, topic, source)
  values (o.id, v_branch, v_person, v_name, v_phone, v_email, left(nullif(btrim(p ->> 'occupation'), ''), 160), left(nullif(btrim(p ->> 'district'), ''), 160),
          left(nullif(btrim(p ->> 'church'), ''), 160), coalesce(p ->> 'join', '') = 'true',
          v_on, v_time, v_with, left(nullif(btrim(p ->> 'topic'), ''), 1200), 'website');
  return 'booked';
end $$;
revoke all on function public.book_interview_public(text, jsonb) from public;
grant execute on function public.book_interview_public(text, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- The member's own space.
-- ---------------------------------------------------------------------------
create function public.book_my_interview(p_organization_id uuid, p_on date, p_time time default null, p_counselor text default null, p_topic text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_person uuid; v_phone text; v_branch uuid; v_id uuid; v_today date; v_tz text;
begin
  select q.id, q.phone into v_person, v_phone from public.persons q
   where q.organization_id = p_organization_id and q.id = any (app.my_person_ids()) limit 1;
  if v_person is null or not app.is_active() then raise exception 'members only' using errcode = '42501'; end if;
  select timezone into v_tz from public.organizations where id = p_organization_id;
  v_today := app.org_today(p_organization_id);
  if p_on is null or p_on not between v_today and v_today + 70 or (p_time is not null and p_on + p_time < (now() at time zone v_tz)) then
    raise exception 'choose a day and a time to come' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('interview_bookings:' || p_organization_id::text, 0));
  if (select count(*) from public.interview_bookings b where b.person_id = v_person and b.status = 'booked' and b.booked_on >= v_today) >= 2 then
    raise exception 'two appointments already wait' using errcode = '23514';
  end if;
  if p_time is not null and app.interview_time_taken(p_organization_id, p_on, p_time, p_counselor, null) then raise exception 'time_taken' using errcode = '23505'; end if;
  select b.id into v_branch from public.branches b where b.organization_id = p_organization_id and b.archived_at is null order by b.is_headquarters desc, b.created_at limit 1;
  insert into public.interview_bookings (organization_id, branch_id, person_id, phone, booked_on, booked_time, counselor_name, topic, source)
  values (p_organization_id, v_branch, v_person, v_phone, p_on, p_time, nullif(btrim(p_counselor), ''), left(nullif(btrim(p_topic), ''), 1200), 'member')
  returning id into v_id;
  return v_id;
end $$;

create function public.my_interview_bookings(p_organization_id uuid)
returns table (id uuid, booked_on date, booked_time time, counselor_name text, status text, arrived_at timestamptz, is_today boolean)
language sql stable security definer set search_path = '' as $$
  select b.id, b.booked_on, b.booked_time, b.counselor_name, b.status, b.arrived_at, b.booked_on = app.org_today(p_organization_id)
    from public.interview_bookings b
   where b.organization_id = p_organization_id and b.person_id = any (app.my_person_ids())
     and b.booked_on >= app.org_today(p_organization_id) and b.status in ('booked', 'arrived', 'in_progress')
   order by b.booked_on, b.booked_time
$$;

-- "Je suis arrivé" (on the day) or cancelling.
create function public.act_my_interview_booking(p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.interview_bookings%rowtype;
begin
  select * into b from public.interview_bookings x where x.id = p_id and x.person_id = any (app.my_person_ids()) for update;
  if b.id is null or not app.is_active() then raise exception 'not allowed' using errcode = '42501'; end if;
  if b.status <> 'booked' then raise exception 'already handled' using errcode = '23514'; end if;
  if p_action = 'arrive' and b.booked_on = app.org_today(b.organization_id) then
    update public.interview_bookings set status = 'arrived', arrived_at = now() where id = b.id;
  elsif p_action = 'cancel' then
    update public.interview_bookings set status = 'cancelled' where id = b.id;
  else
    raise exception 'only on the day of the appointment' using errcode = '23514';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- The desk: the day's list, booking for someone, and each step.
-- ---------------------------------------------------------------------------
-- Order: in progress, then those present by time of arrival, then those
-- expected by time of appointment, then the rest.
create function public.interview_queue(p_organization_id uuid, p_on date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_on date := coalesce(p_on, app.org_today(p_organization_id)); v_desk uuid[] := app.interview_desk_branches(); v_pastor uuid[] := app.interview_pastor_branches();
begin
  if not app.is_active() or not p_organization_id = any (app.org_ids()) or cardinality(v_desk) = 0 then raise exception 'not allowed' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'branch_id', b.branch_id, 'person_id', b.person_id,
      'name', case when q.id is null then b.external_name else concat_ws(' ', q.last_name, q.other_names, q.first_name) end,
      'phone', coalesce(b.phone, q.phone), 'booked_on', b.booked_on, 'booked_time', to_char(b.booked_time, 'HH24:MI'), 'counselor_name', b.counselor_name,
      'source', b.source, 'status', b.status, 'arrived_at', b.arrived_at, 'started_at', b.started_at, 'finished_at', b.finished_at, 'booked_at', b.created_at)
      || case when b.branch_id = any (v_pastor) then jsonb_build_object('pastoral', true, 'topic', b.topic, 'interview_id', b.interview_id, 'email', b.email,
              'occupation', b.occupation, 'district', b.district, 'home_church', b.home_church, 'wants_to_join', b.wants_to_join)
              else jsonb_build_object('pastoral', false) end
      order by case b.status when 'in_progress' then 0 when 'arrived' then 1 when 'booked' then 2 when 'done' then 3 else 4 end,
               case when b.status = 'arrived' then b.arrived_at end, case when b.status = 'done' then b.finished_at end,
               b.booked_time nulls last, b.created_at), '[]'::jsonb)
    from public.interview_bookings b left join public.persons q on q.id = b.person_id
   where b.organization_id = p_organization_id and b.booked_on = v_on and b.branch_id = any (v_desk));
end $$;

-- How many are booked on each of the coming days.
create function public.interview_queue_days(p_organization_id uuid) returns table (booked_on date, total bigint)
language sql stable security definer set search_path = '' as $$
  select b.booked_on, count(*) from public.interview_bookings b
   where b.organization_id = p_organization_id and p_organization_id = any (app.org_ids()) and b.branch_id = any (app.interview_desk_branches())
     and b.status <> 'cancelled' and b.booked_on >= app.org_today(p_organization_id)
   group by b.booked_on order by b.booked_on limit 12
$$;

create function public.book_interview(p_organization_id uuid, p_branch_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_person uuid := nullif(p ->> 'person_id', '')::uuid;
  v_here   boolean := coalesce(p ->> 'arrived', '') = 'true';
  v_on     date := nullif(p ->> 'on', '')::date;
  v_time   time := nullif(p ->> 'time', '')::time;
  v_id     uuid;
begin
  if not app.is_active() or not p_branch_id = any (app.interview_desk_branches())
     or not exists (select 1 from public.branches b where b.id = p_branch_id and b.organization_id = p_organization_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_person is not null and not exists (select 1 from public.persons q where q.id = v_person and q.organization_id = p_organization_id and q.archived_at is null) then
    raise exception 'unknown person' using errcode = '23503';
  end if;
  if v_here then v_on := app.org_today(p_organization_id); end if;
  if v_on is null or v_on < app.org_today(p_organization_id) then raise exception 'choose a day to come' using errcode = '23514'; end if;
  insert into public.interview_bookings (organization_id, branch_id, person_id, external_name, phone, occupation, booked_on, booked_time, counselor_name, topic, source, status, arrived_at)
  values (p_organization_id, p_branch_id, v_person, case when v_person is null then nullif(btrim(p ->> 'name'), '') end, left(nullif(btrim(p ->> 'phone'), ''), 40),
          left(nullif(btrim(p ->> 'occupation'), ''), 160), v_on, v_time, left(nullif(btrim(p ->> 'with'), ''), 120),
          -- The desk does not handle the reason; a pastor may note it.
          case when p_branch_id = any (app.interview_pastor_branches()) then left(nullif(btrim(p ->> 'topic'), ''), 1200) end,
          'office', case when v_here then 'arrived' else 'booked' end, case when v_here then now() end)
  returning id into v_id;
  return v_id;
end $$;

-- arrive, undo (back to expected), missed, cancel, move (another day or time),
-- start (opens the sheet; pastors only) and finish.
create function public.act_interview_booking(p_id uuid, p_action text, p_on date default null, p_time time default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare b public.interview_bookings%rowtype; v_pastor boolean; v_today date; v_interview uuid; v_tz text; v_name text;
begin
  select * into b from public.interview_bookings x where x.id = p_id for update;
  if b.id is null or not app.is_active() or not b.branch_id = any (app.interview_desk_branches()) then raise exception 'not allowed' using errcode = '42501'; end if;
  v_pastor := b.branch_id = any (app.interview_pastor_branches());
  v_today := app.org_today(b.organization_id);

  if p_action = 'arrive' and b.status in ('booked', 'missed') then
    if b.booked_on <> v_today then raise exception 'only on the day of the appointment' using errcode = '23514'; end if;
    update public.interview_bookings set status = 'arrived', arrived_at = now() where id = b.id;
  elsif p_action = 'undo' and b.status in ('arrived', 'missed', 'cancelled') then
    update public.interview_bookings set status = 'booked', arrived_at = null where id = b.id;
  elsif p_action = 'missed' and b.status = 'booked' then
    if b.booked_on > v_today then raise exception 'the day has not come' using errcode = '23514'; end if;
    update public.interview_bookings set status = 'missed' where id = b.id;
  elsif p_action = 'cancel' and b.status in ('booked', 'arrived', 'missed') then
    update public.interview_bookings set status = 'cancelled', arrived_at = null where id = b.id;
  elsif p_action = 'move' and b.status in ('booked', 'arrived', 'missed', 'cancelled') then
    if p_on is null or p_on < v_today then raise exception 'choose a day to come' using errcode = '23514'; end if;
    if p_time is not null and app.interview_time_taken(b.organization_id, p_on, p_time, b.counselor_name, b.id) then raise exception 'time_taken' using errcode = '23505'; end if;
    update public.interview_bookings set status = 'booked', arrived_at = null, booked_on = p_on, booked_time = p_time where id = b.id;
  elsif p_action = 'start' then
    if not v_pastor then raise exception 'for the pastors' using errcode = '42501'; end if;
    if b.interview_id is not null then return b.interview_id; end if;
    if b.status not in ('booked', 'arrived') then raise exception 'already handled' using errcode = '23514'; end if;
    select timezone into v_tz from public.organizations where id = b.organization_id;
    select display_name into v_name from public.profiles where id = (select auth.uid());
    -- Whoever this pastor was receiving is finished.
    update public.interview_bookings set status = 'done', finished_at = now()
     where organization_id = b.organization_id and status = 'in_progress' and started_by = (select auth.uid());
    insert into public.pastoral_interviews (organization_id, branch_id, person_id, external_name, interview_on, interview_time, counselor_name, counselor_profile_id, created_by, topic, sheet)
    values (b.organization_id, b.branch_id, b.person_id, case when b.person_id is null then b.external_name end, v_today, date_trunc('minute', now() at time zone v_tz)::time,
            coalesce(b.counselor_name, left(v_name, 120)), (select auth.uid()), (select auth.uid()), left(split_part(b.topic, E'\n', 1), 120),
            -- What the person wrote when booking opens the sheet's first box.
            case when position(E'\n' in coalesce(b.topic, '')) > 0 or char_length(b.topic) > 120 then jsonb_build_object('demande', b.topic) else '{}'::jsonb end)
    returning id into v_interview;
    update public.interview_bookings set status = 'in_progress', started_at = now(), started_by = (select auth.uid()), booked_on = v_today,
           arrived_at = coalesce(arrived_at, now()), interview_id = v_interview where id = b.id;
    return v_interview;
  elsif p_action = 'finish' and b.status = 'in_progress' then
    if not v_pastor then raise exception 'for the pastors' using errcode = '42501'; end if;
    update public.interview_bookings set status = 'done', finished_at = now() where id = b.id;
  else
    raise exception 'already handled' using errcode = '23514';
  end if;
  return b.id;
end $$;

revoke all on function public.book_my_interview(uuid, date, time, text, text), public.my_interview_bookings(uuid), public.act_my_interview_booking(uuid, text),
  public.interview_queue(uuid, date), public.interview_queue_days(uuid), public.book_interview(uuid, uuid, jsonb), public.act_interview_booking(uuid, text, date, time) from public, anon;
grant execute on function public.book_my_interview(uuid, date, time, text, text), public.my_interview_bookings(uuid), public.act_my_interview_booking(uuid, text),
  public.interview_queue(uuid, date), public.interview_queue_days(uuid), public.book_interview(uuid, uuid, jsonb), public.act_interview_booking(uuid, text, date, time) to authenticated;
revoke all on function app.interview_pastor_branches(), app.interview_desk_branches(), app.org_today(uuid), app.interview_time_taken(uuid, date, time, text, uuid) from public, anon;
grant execute on function app.interview_pastor_branches(), app.interview_desk_branches() to authenticated;
