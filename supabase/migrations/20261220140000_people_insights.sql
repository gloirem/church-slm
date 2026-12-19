-- CHURCH OS · Division 01 · increment E · search by adhesion date, export, dashboard.

-- ---------------------------------------------------------------------------
-- 1. Member search: two more filters (date of adhesion from / to).
-- ---------------------------------------------------------------------------
drop function public.search_members(uuid, text, uuid, text, boolean, integer, integer);
create function public.search_members(
  p_organization_id  uuid,
  p_search           text default null,
  p_branch_id        uuid default null,
  p_status           text default null,
  p_include_archived boolean default false,
  p_joined_from      date default null,
  p_joined_to        date default null,
  p_limit            integer default 25,
  p_offset           integer default 0
) returns table (
  member_id uuid, person_id uuid, member_number text, status text,
  branch_id uuid, branch_name text,
  first_name text, last_name text, other_names text, gender text,
  phone text, email text, joined_on date, archived_at timestamptz, total_count bigint
)
language sql stable set search_path = '' as $$
  with q as (
    select nullif(btrim(p_search), '') as term,
           nullif(regexp_replace(coalesce(p_search, ''), '\D', '', 'g'), '') as digits
  )
  select m.id, p.id, m.member_number, m.status, m.branch_id, b.name,
         p.first_name, p.last_name, p.other_names, p.gender, p.phone, p.email,
         m.joined_on, m.archived_at, count(*) over ()
  from public.members m
  join public.persons p  on p.id = m.person_id
  join public.branches b on b.id = m.branch_id
  cross join q
  where m.organization_id = p_organization_id
    and (p_branch_id is null or m.branch_id = p_branch_id)
    and (p_status is null or m.status = p_status)
    and (p_include_archived or m.archived_at is null)
    and (p_joined_from is null or m.joined_on >= p_joined_from)
    and (p_joined_to is null or m.joined_on <= p_joined_to)
    and (q.term is null
         or (p.first_name || ' ' || p.last_name) ilike '%' || q.term || '%'
         or (p.last_name || ' ' || p.first_name) ilike '%' || q.term || '%'
         or p.other_names ilike '%' || q.term || '%'
         or m.member_number ilike '%' || q.term || '%'
         or p.email ilike '%' || q.term || '%'
         or (length(q.digits) >= 3
             and regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') like '%' || q.digits || '%'))
  order by lower(p.last_name), lower(p.first_name), m.member_number
  limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0)
$$;
grant execute on function public.search_members(uuid, text, uuid, text, boolean, date, date, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Export. A list of members with their contact details leaves the system:
-- it needs its own permission (persons.export), covers only the branches where
-- the caller holds it, never includes archived records, and every call writes
-- one line to the access log (who, when, which filters, how many rows).
-- ---------------------------------------------------------------------------
create function public.export_members(
  p_organization_id uuid,
  p_search          text default null,
  p_branch_id       uuid default null,
  p_status          text default null,
  p_joined_from     date default null,
  p_joined_to       date default null
) returns table (
  member_number text, status text, branch_name text, last_name text, first_name text, other_names text,
  gender text, date_of_birth date, phone text, email text, address text, joined_on date
)
language plpgsql security definer set search_path = '' as $$
declare
  v_branches uuid[];
  v_rows     bigint;
  v_term     text := nullif(btrim(p_search), '');
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select coalesce(array_agg(b.id), '{}') into v_branches
  from public.branches b
  where b.organization_id = p_organization_id and b.id = any (app.branch_ids('persons.export'));
  if cardinality(v_branches) = 0 then
    raise exception 'missing permission to export members' using errcode = '42501';
  end if;

  return query
  select m.member_number, m.status, b.name, p.last_name, p.first_name, p.other_names,
         p.gender, p.date_of_birth, p.phone, p.email, p.address, m.joined_on
  from public.members m
  join public.persons p  on p.id = m.person_id
  join public.branches b on b.id = m.branch_id
  where m.organization_id = p_organization_id
    and m.branch_id = any (v_branches)
    and m.archived_at is null
    and (p_branch_id is null or m.branch_id = p_branch_id)
    and (p_status is null or m.status = p_status)
    and (p_joined_from is null or m.joined_on >= p_joined_from)
    and (p_joined_to is null or m.joined_on <= p_joined_to)
    and (v_term is null
         or (p.first_name || ' ' || p.last_name) ilike '%' || v_term || '%'
         or (p.last_name || ' ' || p.first_name) ilike '%' || v_term || '%'
         or m.member_number ilike '%' || v_term || '%')
  order by lower(p.last_name), lower(p.first_name), m.member_number
  limit 5000;
  get diagnostics v_rows = row_count;

  insert into public.access_logs (organization_id, profile_id, event, detail)
  values (p_organization_id, (select auth.uid()), 'export',
          jsonb_build_object('what', 'members', 'rows', v_rows, 'branch_id', p_branch_id, 'status', p_status,
                             'search', v_term, 'joined_from', p_joined_from, 'joined_to', p_joined_to));
end $$;
grant execute on function public.export_members(uuid, text, uuid, text, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Dashboard: one line per branch the caller may see, for a period.
-- Runs with the caller's own rights: every count is already limited by
-- row-level security.
-- ---------------------------------------------------------------------------
create function public.people_dashboard(p_organization_id uuid, p_from date, p_to date)
returns table (
  branch_id uuid, branch_name text,
  members_active bigint, members_candidate bigint, members_inactive bigint,
  new_members bigint, restorations bigint, transfers_in bigint,
  visitors bigint, journeys_completed bigint, journeys_open bigint, journeys_overdue bigint,
  baptisms bigint, applications_pending bigint
)
language sql stable set search_path = '' as $$
  select b.id, b.name,
    (select count(*) from public.members m where m.branch_id = b.id and m.archived_at is null and m.status = 'active'),
    (select count(*) from public.members m where m.branch_id = b.id and m.archived_at is null and m.status = 'candidate'),
    (select count(*) from public.members m where m.branch_id = b.id and m.archived_at is null and m.status in ('inactive', 'moved')),
    (select count(*) from public.member_status_history h where h.branch_id = b.id and h.change_type = 'registered' and h.effective_on between p_from and p_to),
    (select count(*) from public.member_status_history h where h.branch_id = b.id and h.change_type = 'restoration' and h.effective_on between p_from and p_to),
    (select count(*) from public.member_status_history h where h.branch_id = b.id and h.change_type = 'transfer' and h.effective_on between p_from and p_to),
    (select count(*) from public.followups f where f.branch_id = b.id and f.first_visit_on between p_from and p_to),
    (select count(*) from public.followups f where f.branch_id = b.id and f.status = 'completed' and f.closed_at::date between p_from and p_to),
    (select count(*) from public.followups f where f.branch_id = b.id and f.status = 'open'),
    (select count(*) from public.followups f where f.branch_id = b.id and f.status = 'open' and f.due_on < current_date),
    (select count(*) from public.baptisms x where x.branch_id = b.id and x.archived_at is null and x.baptized_on between p_from and p_to),
    (select count(*) from public.membership_applications a where a.branch_id = b.id and a.status = 'pending')
  from public.branches b
  where b.organization_id = p_organization_id
    and b.id = any (app.branch_ids('persons.view'))
    and p_from is not null and p_to is not null and p_to >= p_from
  order by b.is_headquarters desc, lower(b.name)
$$;
grant execute on function public.people_dashboard(uuid, date, date) to authenticated;
