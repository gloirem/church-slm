-- Phase 3 membership · 02 · grants, row level security and functions.
-- Design 02 §6.2 (tier T2 personal: branch scope OR own record), §8 tests 1–5.
--
-- Permissions: membership reuses the Phase 1 `persons.*` codes (module
-- `people`), so a church without that module has no membership screens:
--   persons.view     see members, households and history in scope
--   persons.create   register members, add households
--   persons.edit     edit a member, change status; transfer needs it in BOTH branches
--   persons.archive  archive and restore
-- Scope is always the branch (organization and region assignments expand to
-- their branches in app.branch_ids()).

-- ---------------------------------------------------------------------------
-- 1. Privileges
-- ---------------------------------------------------------------------------
grant all on public.households, public.members, public.member_status_history to service_role;
grant select on public.households, public.members, public.member_status_history to authenticated;
grant insert, update on public.households, public.members to authenticated;
-- member_status_history: written only by app.record_member_history().
-- No DELETE anywhere: people data is archived or anonymised (design §7.4).

alter table public.households            enable row level security;
alter table public.members               enable row level security;
alter table public.member_status_history enable row level security;
alter table app.member_counters          enable row level security;   -- no policy: nobody through the API

-- ---------------------------------------------------------------------------
-- 2. Policies
-- ---------------------------------------------------------------------------

-- == Households (T2)
create policy households_select on public.households for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('persons.view'))::uuid[])
              -- a person sees the household they belong to
              or exists (select 1 from public.persons p
                         where p.household_id = households.id
                           and p.id = any ((select app.my_person_ids())::uuid[]))));
create policy households_insert on public.households for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and branch_id = any ((select app.branch_ids('persons.create'))::uuid[]));
create policy households_update on public.households for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('persons.edit'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('persons.edit'))::uuid[]));

-- == Members (T2): staff in scope, or the member themself (read only).
create policy members_select on public.members for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('persons.view'))::uuid[])
              or person_id = any ((select app.my_person_ids())::uuid[])));
create policy members_insert on public.members for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and branch_id = any ((select app.branch_ids('persons.create'))::uuid[]));
create policy members_update on public.members for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('persons.edit'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('persons.edit'))::uuid[]));

-- == History (T2, read-only): staff of the member's branch after the change or
-- of the branch they left, and the member themself.
create policy member_status_history_select on public.member_status_history for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('persons.view'))::uuid[])
              or from_branch_id = any ((select app.branch_ids('persons.view'))::uuid[])
              or person_id = any ((select app.my_person_ids())::uuid[])));

-- ---------------------------------------------------------------------------
-- 3. Functions
-- ---------------------------------------------------------------------------

-- Register a member in ONE transaction: the person record (new, or an existing
-- visitor / contact given by p_person_id) and its member facet.
-- SECURITY INVOKER: every statement runs under the caller's own policies —
-- persons.create in the branch for a new person, persons.edit to convert an
-- existing one. The number is issued by the database; the registration is
-- written to the history by trigger.
-- Errors: 42501 not allowed / person not visible; 23505 already a member;
--         23514 branch mismatch; 22023 unknown status.
create function public.register_member(
  p_organization_id  uuid,
  p_branch_id        uuid,
  p_first_name       text default null,
  p_last_name        text default null,
  p_other_names      text default null,
  p_gender           text default null,
  p_date_of_birth    date default null,
  p_phone            text default null,
  p_email            text default null,
  p_address          text default null,
  p_preferred_locale text default null,
  p_status           text default 'active',
  p_joined_on        date default null,
  p_first_visit_on   date default null,
  p_household_id     uuid default null,
  p_person_id        uuid default null
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_person uuid := p_person_id;
  v_branch uuid;
  v_member uuid;
begin
  if p_status is null or p_status not in ('candidate', 'active', 'inactive', 'moved', 'deceased') then
    raise exception 'unknown member status' using errcode = '22023';
  end if;

  if v_person is null then
    insert into public.persons
      (organization_id, primary_branch_id, person_type, first_name, last_name, other_names, gender,
       date_of_birth, phone, email, address, preferred_locale, household_id)
    values
      (p_organization_id, p_branch_id, 'member', btrim(p_first_name), btrim(p_last_name),
       nullif(btrim(p_other_names), ''), p_gender, p_date_of_birth, nullif(btrim(p_phone), ''),
       nullif(btrim(p_email), ''), nullif(btrim(p_address), ''), p_preferred_locale, p_household_id)
    returning id into v_person;
  else
    select p.primary_branch_id into v_branch
    from public.persons p
    where p.id = v_person and p.organization_id = p_organization_id and p.archived_at is null;
    if v_branch is null then
      raise exception 'person not found or not allowed' using errcode = '42501';
    end if;
    if v_branch <> p_branch_id then
      raise exception 'this person belongs to another branch' using errcode = '23514';
    end if;
    update public.persons set person_type = 'member' where id = v_person and person_type <> 'member';
  end if;

  insert into public.members (organization_id, person_id, branch_id, status, joined_on, first_visit_on)
  values (p_organization_id, v_person, p_branch_id, p_status, p_joined_on, p_first_visit_on)
  returning id into v_member;
  return v_member;
end $$;

-- Change a member's status. The only way to do it through the API.
-- Needs persons.edit covering the member's branch.
-- Errors: 42501 sign-in / not found or not allowed / permission missing;
--         22023 unknown status; 23514 already in that status.
create function public.set_member_status(
  p_member_id    uuid,
  p_status       text,
  p_reason       text default null,
  p_effective_on date default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid; v_branch uuid; v_from text;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('candidate', 'active', 'inactive', 'moved', 'deceased') then
    raise exception 'unknown member status' using errcode = '22023';
  end if;

  select m.organization_id, m.branch_id, m.status into v_org, v_branch, v_from
  from public.members m where m.id = p_member_id for update;
  -- Not there or not in your scope: one answer.
  if v_org is null or not app.has_permission('persons.view', v_org, v_branch) then
    raise exception 'member not found or not allowed' using errcode = '42501';
  end if;
  if not app.has_permission('persons.edit', v_org, v_branch) then
    raise exception 'missing permission to change a member''s status' using errcode = '42501';
  end if;
  if v_from = p_status then
    raise exception 'the member is already %', p_status using errcode = '23514';
  end if;

  perform set_config('app.member_change_reason', coalesce(p_reason, ''), true);
  perform set_config('app.member_change_on', coalesce(p_effective_on::text, ''), true);
  update public.members set status = p_status where id = p_member_id;
  perform set_config('app.member_change_reason', '', true);
  perform set_config('app.member_change_on', '', true);
  return p_status;
end $$;

-- Transfer a member to another branch of the same church: the person record and
-- the member facet move together. Needs persons.edit covering BOTH branches, so
-- a branch administrator can neither push a member out nor pull one in alone.
-- Errors: 42501 as above; 23514 same branch, or target branch not active.
create function public.transfer_member(
  p_member_id    uuid,
  p_branch_id    uuid,
  p_reason       text default null,
  p_effective_on date default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid; v_branch uuid; v_person uuid;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;

  select m.organization_id, m.branch_id, m.person_id into v_org, v_branch, v_person
  from public.members m where m.id = p_member_id for update;
  if v_org is null or not app.has_permission('persons.view', v_org, v_branch) then
    raise exception 'member not found or not allowed' using errcode = '42501';
  end if;
  if p_branch_id is null
     or not app.has_permission('persons.edit', v_org, v_branch)
     or not app.has_permission('persons.edit', v_org, p_branch_id) then
    raise exception 'a transfer needs the permission to edit members in both branches' using errcode = '42501';
  end if;
  if p_branch_id = v_branch then
    raise exception 'the member is already in this branch' using errcode = '23514';
  end if;
  if not exists (select 1 from public.branches b
                 where b.id = p_branch_id and b.organization_id = v_org
                   and b.status = 'active' and b.archived_at is null) then
    raise exception 'the target branch is not active' using errcode = '23514';
  end if;

  perform set_config('app.member_change_reason', coalesce(p_reason, ''), true);
  perform set_config('app.member_change_on', coalesce(p_effective_on::text, ''), true);
  update public.persons set primary_branch_id = p_branch_id where id = v_person;
  update public.members set branch_id = p_branch_id where id = p_member_id;
  perform set_config('app.member_change_reason', '', true);
  perform set_config('app.member_change_on', '', true);
  return p_branch_id;
end $$;

-- Directory: one page of members with their person fields, alphabetical (no
-- ranking), plus the total for the pager. SECURITY INVOKER: the caller's own
-- policies on members, persons and branches decide what comes back.
create function public.search_members(
  p_organization_id  uuid,
  p_search           text default null,
  p_branch_id        uuid default null,
  p_status           text default null,
  p_include_archived boolean default false,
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

-- Counts per status for the tiles of the members screen (non-archived).
create function public.member_counts(p_organization_id uuid, p_branch_id uuid default null)
returns table (status text, total bigint)
language sql stable set search_path = '' as $$
  select m.status, count(*)
  from public.members m
  where m.organization_id = p_organization_id
    and (p_branch_id is null or m.branch_id = p_branch_id)
    and m.archived_at is null
  group by m.status
$$;

-- Possible duplicates before a registration (design §4 persons: normalised
-- phone and email; same names). Returns only persons the caller may see.
create function public.person_duplicates(
  p_organization_id uuid,
  p_first_name text default null,
  p_last_name  text default null,
  p_phone      text default null,
  p_email      text default null
) returns table (
  person_id uuid, first_name text, last_name text, other_names text, phone text, email text,
  person_type text, branch_id uuid, is_member boolean, matched_on text
)
language sql stable set search_path = '' as $$
  with q as (
    select nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '') as digits,
           nullif(lower(btrim(p_email)), '') as email,
           nullif(lower(btrim(p_first_name)), '') as fn,
           nullif(lower(btrim(p_last_name)), '') as ln
  )
  select p.id, p.first_name, p.last_name, p.other_names, p.phone, p.email, p.person_type,
         p.primary_branch_id,
         exists (select 1 from public.members m where m.person_id = p.id),
         case when q.digits is not null and regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') = q.digits then 'phone'
              when q.email is not null and lower(p.email) = q.email then 'email'
              else 'name' end
  from public.persons p
  cross join q
  where p.organization_id = p_organization_id
    and p.archived_at is null
    and ((q.digits is not null and length(q.digits) >= 6
          and regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') = q.digits)
         or (q.email is not null and lower(p.email) = q.email)
         or (q.fn is not null and q.ln is not null
             and lower(btrim(p.first_name)) = q.fn and lower(btrim(p.last_name)) = q.ln))
  order by lower(p.last_name), lower(p.first_name)
  limit 10
$$;

grant execute on function
  public.register_member(uuid, uuid, text, text, text, text, date, text, text, text, text, text, date, date, uuid, uuid),
  public.set_member_status(uuid, text, text, date),
  public.transfer_member(uuid, uuid, text, date),
  public.search_members(uuid, text, uuid, text, boolean, integer, integer),
  public.member_counts(uuid, uuid),
  public.person_duplicates(uuid, text, text, text, text)
to authenticated;
