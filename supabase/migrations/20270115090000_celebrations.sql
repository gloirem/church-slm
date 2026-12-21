-- CHURCH OS · Célébrations (carried over from SLM App v7.5): the birthdays,
-- wedding anniversaries and baptism anniversaries coming up, so that no one
-- is forgotten. Read-only; nothing is ever sent automatically: the screen
-- prepares a message that a person of the church sends from their own phone.

-- 1. Wedding date on the person (v7.5 kept it on the member record). Both
--    spouses may carry it; the list shows a couple once when they are linked.
alter table public.persons add column married_on date
  check (married_on is null or married_on >= date '1900-01-01');

-- Like the date of birth, the wedding date is changed by the church office,
-- not by the person on their own record.
create or replace function app.guard_person_update() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_staff boolean;
begin
  if not app.is_api_user() then return new; end if;
  v_staff := app.has_permission('persons.edit', old.organization_id, old.primary_branch_id);
  if (new.primary_branch_id, new.profile_id, new.person_type, new.household_id, new.household_role)
       is distinct from (old.primary_branch_id, old.profile_id, old.person_type, old.household_id, old.household_role)
     and not v_staff then
    raise exception 'branch, login link, person type and household need persons.edit' using errcode = '42501';
  end if;
  if ((new.first_name, new.last_name, new.other_names, new.date_of_birth, new.gender, new.married_on)
        is distinct from (old.first_name, old.last_name, old.other_names, old.date_of_birth, old.gender, old.married_on)
      or new.custom_fields is distinct from old.custom_fields)
     and not v_staff then
    raise exception 'name, dates of birth and marriage, gender and extra fields are changed by the church office' using errcode = '42501';
  end if;
  if (new.archived_at, new.archived_by) is distinct from (old.archived_at, old.archived_by) then
    if not app.has_permission('persons.archive', old.organization_id, old.primary_branch_id) then
      raise exception 'archiving needs persons.archive' using errcode = '42501';
    end if;
    new.archived_by := case when new.archived_at is null then null else (select auth.uid()) end;
  end if;
  return new;
end $$;

-- 2. Next anniversary of a date, on or after a given day. A 29 February
--    falls on the 28th in other years.
create function app.next_anniversary(p_date date, p_today date) returns date
language sql immutable set search_path = '' as $$
  select case
    when this_year >= p_today then this_year
    else (p_date + make_interval(years => extract(year from p_today)::int + 1 - extract(year from p_date)::int))::date
  end
  from (select (p_date + make_interval(years => extract(year from p_today)::int - extract(year from p_date)::int))::date as this_year) s
$$;

-- 3. The celebrations of the next p_days days (0 = today only, at most 366),
--    in the branches where the caller may view people. Moved and deceased
--    members and archived people are left out. "Today" is the church's own
--    day, in its time zone.
create function public.upcoming_celebrations(p_organization_id uuid, p_days integer default 30)
returns table (
  kind text, person_id uuid, member_id uuid, first_name text, last_name text,
  partner_name text, phone text, occurs_on date, years integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_branches uuid[];
  v_today    date;
  v_days     integer := least(greatest(coalesce(p_days, 30), 0), 366);
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select coalesce(array_agg(b.id), '{}') into v_branches
  from public.branches b
  where b.organization_id = p_organization_id and b.id = any (app.branch_ids('persons.view'));
  if cardinality(v_branches) = 0 then
    raise exception 'missing permission to view people' using errcode = '42501';
  end if;
  select (now() at time zone o.timezone)::date into v_today
  from public.organizations o where o.id = p_organization_id;

  return query
  with people as (
    select p.id, m.id as member_id, p.first_name, p.last_name, p.phone,
           p.date_of_birth, p.married_on, p.primary_branch_id
    from public.persons p
    left join public.members m on m.person_id = p.id and m.archived_at is null
    where p.organization_id = p_organization_id
      and p.archived_at is null
      and p.primary_branch_id = any (v_branches)
      and (m.id is null or m.status not in ('moved', 'deceased'))
  ),
  spouses as (
    -- Each spouse link, read in both directions.
    select r.person_id as a, r.related_person_id as b, r.related_name as outside_name
    from public.person_relationships r
    where r.organization_id = p_organization_id and r.kind = 'spouse' and r.archived_at is null
    union all
    select r.related_person_id, r.person_id, null
    from public.person_relationships r
    where r.organization_id = p_organization_id and r.kind = 'spouse' and r.archived_at is null
      and r.related_person_id is not null
  ),
  dates as (
    select 'birthday'::text as kind, p.id, p.member_id, p.first_name, p.last_name,
           null::text as partner, p.phone, p.date_of_birth as d
    from people p where p.date_of_birth is not null
    union all
    select 'wedding', p.id, p.member_id, p.first_name, p.last_name,
           (select coalesce(sp.outside_name, case when q.primary_branch_id = any (v_branches) then q.first_name || ' ' || q.last_name end)
              from spouses sp left join public.persons q on q.id = sp.b and q.archived_at is null
             where sp.a = p.id order by sp.outside_name nulls first limit 1),
           p.phone, p.married_on
    from people p
    where p.married_on is not null
      -- A linked couple with the same date appears once.
      and not exists (select 1 from spouses sp join people q on q.id = sp.b
                       where sp.a = p.id and q.married_on = p.married_on and q.id < p.id)
    union all
    select 'baptism', p.id, p.member_id, p.first_name, p.last_name, null, p.phone, min(b.baptized_on)
    from people p join public.baptisms b on b.person_id = p.id and b.archived_at is null
    group by p.id, p.member_id, p.first_name, p.last_name, p.phone
  ),
  coming as (
    select dt.*, app.next_anniversary(dt.d, v_today) as n from dates dt where dt.d <= v_today
  )
  select c.kind, c.id, c.member_id, c.first_name, c.last_name, c.partner, c.phone, c.n,
         (extract(year from c.n) - extract(year from c.d))::integer
  from coming c
  where c.n - v_today <= v_days and c.n > c.d
  order by c.n, lower(c.last_name), lower(c.first_name), c.kind
  limit 2000;
end $$;
grant execute on function public.upcoming_celebrations(uuid, integer) to authenticated;
