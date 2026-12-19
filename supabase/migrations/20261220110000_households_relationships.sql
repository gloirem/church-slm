-- CHURCH OS · Division 01 · increment B: households and family relationships.
-- Owner's Division 01 brief, modules 1 (emergency contact) and 2 (households,
-- parents and guardians, spouses, children, authorized guardians).
--
--   persons.household_role   the person's place in their household
--   person_relationships     a link from a person to a relative, a guardian or
--                            an emergency contact: either another person of the
--                            church, or a name and phone for someone outside it
--
-- Rules:
--   * a relationship lives in the branch of the person it belongs to (set and
--     kept by trigger), so branch staff see their own people's family links and
--     nobody else's;
--   * staff can only link to a person they are allowed to see;
--   * a person sees the links they are part of;
--   * nothing is deleted: a link is archived.
--
-- Permissions: persons.view to read, persons.edit to write (module `people`).
-- CHOSEN BY ENGINEERS, AWAITING OWNER CONFIRMATION: the lists of household
-- roles and of kinds of relationship.

alter table public.persons
  add column household_role text
  check (household_role in ('head', 'spouse', 'child', 'relative', 'other'));
alter table public.persons
  add constraint persons_household_role_needs_household
  check (household_role is null or household_id is not null);

create table public.person_relationships (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references public.organizations (id),
  branch_id             uuid not null,
  person_id             uuid not null,
  -- The other party: a person of the church …
  related_person_id     uuid,
  -- … or someone outside it.
  related_name          text check (related_name is null or char_length(btrim(related_name)) between 1 and 160),
  related_phone         text check (related_phone is null or char_length(related_phone) <= 32),
  -- What the other party is TO the person: "X is the person's <kind>".
  kind                  text not null check (kind in ('spouse', 'parent', 'child', 'guardian', 'sibling', 'relative', 'other')),
  is_emergency_contact  boolean not null default false,
  is_authorized_guardian boolean not null default false,
  note                  text check (note is null or char_length(note) <= 300),
  archived_at           timestamptz,
  archived_by           uuid,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  created_by            uuid,
  updated_by            uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, related_person_id) references public.persons (organization_id, id),
  check ((related_person_id is not null) <> (related_name is not null)),
  check (related_person_id is null or related_person_id <> person_id),
  check (related_phone is null or related_person_id is null)
);
create unique index person_relationships_once_idx
  on public.person_relationships (person_id, related_person_id, kind)
  where archived_at is null and related_person_id is not null;
create index person_relationships_person_idx  on public.person_relationships (person_id);
create index person_relationships_related_idx on public.person_relationships (related_person_id) where related_person_id is not null;
create index person_relationships_branch_idx  on public.person_relationships (branch_id);
create index person_relationships_org_branch_idx on public.person_relationships (organization_id, branch_id);

-- The link takes the branch of its person; through the API the parties are
-- fixed once written and the other party must be visible to the caller.
-- SECURITY INVOKER so that app.is_api_user() sees the real caller.
create function app.person_branch(p_person_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select primary_branch_id from public.persons where id = p_person_id $$;
grant execute on function app.person_branch(uuid) to authenticated;

create function app.guard_person_relationship() returns trigger
language plpgsql set search_path = '' as $$
declare v_related_branch uuid;
begin
  if tg_op = 'UPDATE' and app.is_api_user()
     and (new.person_id, new.related_person_id, new.related_name, new.kind)
         is distinct from (old.person_id, old.related_person_id, old.related_name, old.kind) then
    raise exception 'the parties of a relationship are fixed: archive it and add another' using errcode = '42501';
  end if;
  new.branch_id := app.person_branch(new.person_id);
  if new.branch_id is null then
    raise exception 'unknown person' using errcode = '23503';
  end if;
  if tg_op = 'INSERT' and app.is_api_user() and new.related_person_id is not null then
    v_related_branch := app.person_branch(new.related_person_id);
    if v_related_branch is null or not app.has_permission('persons.view', new.organization_id, v_related_branch) then
      raise exception 'related person not found or not allowed' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' and (new.archived_at, new.archived_by) is distinct from (old.archived_at, old.archived_by) then
    new.archived_by := case when new.archived_at is null then null else (select auth.uid()) end;
  end if;
  return new;
end $$;

create trigger person_relationships_guard before insert or update on public.person_relationships
  for each row execute function app.guard_person_relationship();

-- Links follow their person to another branch.
create function app.relationships_follow_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.person_relationships set branch_id = new.primary_branch_id
  where person_id = new.id and branch_id <> new.primary_branch_id;
  return null;
end $$;
create trigger persons_relationships_branch after update of primary_branch_id on public.persons
  for each row execute function app.relationships_follow_person();

-- persons guard (replaces the Phase 3 one): the household role is staff's to set, like the household.
create or replace function app.guard_person_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not app.is_api_user() then return new; end if;
  if (new.primary_branch_id, new.profile_id, new.person_type, new.household_id, new.household_role)
       is distinct from (old.primary_branch_id, old.profile_id, old.person_type, old.household_id, old.household_role)
     and not app.has_permission('persons.edit', old.organization_id, old.primary_branch_id) then
    raise exception 'branch, login link, person type and household need persons.edit' using errcode = '42501';
  end if;
  if (new.archived_at, new.archived_by) is distinct from (old.archived_at, old.archived_by) then
    if not app.has_permission('persons.archive', old.organization_id, old.primary_branch_id) then
      raise exception 'archiving needs persons.archive' using errcode = '42501';
    end if;
    new.archived_by := case when new.archived_at is null then null else (select auth.uid()) end;
  end if;
  return new;
end $$;

create trigger person_relationships_lock_tenant before update on public.person_relationships
  for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.person_relationships
  for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.person_relationships
  for each row execute function app.audit();

grant all on public.person_relationships to service_role;
grant select, insert, update on public.person_relationships to authenticated;
alter table public.person_relationships enable row level security;

create policy person_relationships_select on public.person_relationships for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('persons.view'))::uuid[])
              or person_id = any ((select app.my_person_ids())::uuid[])
              or related_person_id = any ((select app.my_person_ids())::uuid[])));
create policy person_relationships_insert on public.person_relationships for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and branch_id = any ((select app.branch_ids('persons.edit'))::uuid[]));
create policy person_relationships_update on public.person_relationships for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('persons.edit'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('persons.edit'))::uuid[]));

-- Find a person to add to a household or to link (members, visitors, contacts).
-- SECURITY INVOKER: only persons the caller may see.
create function public.search_persons(p_organization_id uuid, p_search text, p_limit integer default 10)
returns table (person_id uuid, first_name text, last_name text, other_names text, phone text,
               person_type text, branch_id uuid, household_id uuid)
language sql stable set search_path = '' as $$
  select p.id, p.first_name, p.last_name, p.other_names, p.phone, p.person_type, p.primary_branch_id, p.household_id
  from public.persons p
  where p.organization_id = p_organization_id and p.archived_at is null
    and char_length(btrim(coalesce(p_search, ''))) >= 2
    and ((p.first_name || ' ' || p.last_name) ilike '%' || btrim(p_search) || '%'
         or (p.last_name || ' ' || p.first_name) ilike '%' || btrim(p_search) || '%'
         or p.phone ilike '%' || btrim(p_search) || '%')
  order by lower(p.last_name), lower(p.first_name)
  limit least(greatest(coalesce(p_limit, 10), 1), 25)
$$;

-- One page of households with their size. SECURITY INVOKER.
create function public.search_households(
  p_organization_id uuid, p_search text default null, p_limit integer default 25, p_offset integer default 0
) returns table (household_id uuid, name text, address text, branch_id uuid, branch_name text,
                 people bigint, archived_at timestamptz, total_count bigint)
language sql stable set search_path = '' as $$
  select h.id, h.name, h.address, h.branch_id, b.name,
         (select count(*) from public.persons p where p.household_id = h.id and p.archived_at is null),
         h.archived_at, count(*) over ()
  from public.households h
  join public.branches b on b.id = h.branch_id
  where h.organization_id = p_organization_id and h.archived_at is null
    and (nullif(btrim(p_search), '') is null or h.name ilike '%' || btrim(p_search) || '%')
  order by lower(h.name)
  limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

grant execute on function
  public.search_persons(uuid, text, integer),
  public.search_households(uuid, text, integer, integer)
to authenticated;
