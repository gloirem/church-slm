-- Phase 3 membership · 01 · households, the member facet and its history.
-- Design 02 §2.3 and §4 (members), §1.5 (history is kept, not overwritten).
--
--   persons (Phase 1)  one row per human
--   households         family unit a person may belong to
--   members            membership facet of a person: number, status, branch, dates
--   member_status_history   append-only: registration, status changes, transfers
--
-- Rules carried by this file (RLS and the functions are in the next one):
--   * a member row lives in its person's branch — always (invariant triggers);
--   * status and branch never change by a plain UPDATE through the API: only
--     through set_member_status() / transfer_member(), and EVERY such change,
--     whoever makes it, writes a history row (trigger, not convention);
--   * member numbers are issued by the database, unique per organization.
--
-- CHOSEN BY ENGINEERS, AWAITING OWNER CONFIRMATION:
--   * the status list (candidate, active, inactive, moved, deceased);
--   * the default member number format: M + five digits (M00001), per
--     organization. OWNER RULING (19 Dec 2026): each church sets its own prefix;
--     SLM uses "SLM-" (SLM-00001).

-- ---------------------------------------------------------------------------
-- Households
-- ---------------------------------------------------------------------------
create table public.households (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  name            text not null check (btrim(name) <> ''),
  address         text,
  archived_at     timestamptz,
  archived_by     uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id)
);
create index households_org_branch_idx on public.households (organization_id, branch_id);
create index households_branch_idx     on public.households (branch_id);

-- The composite key stops a person pointing at another church's household.
alter table public.persons add column household_id uuid;
alter table public.persons
  add constraint persons_household_fk
  foreign key (organization_id, household_id) references public.households (organization_id, id);
create index persons_household_idx on public.persons (household_id) where household_id is not null;

-- ---------------------------------------------------------------------------
-- Members
-- ---------------------------------------------------------------------------
create table public.members (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  person_id       uuid not null unique,
  branch_id       uuid not null,
  member_number   text not null default '',   -- issued by app.assign_member_number()
  status          text not null default 'active'
                  check (status in ('candidate', 'active', 'inactive', 'moved', 'deceased')),
  first_visit_on  date,
  joined_on       date,
  assigned_pastor_profile_id uuid references public.profiles (id),
  archived_at     timestamptz,
  archived_by     uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, member_number),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  check (first_visit_on is null or joined_on is null or first_visit_on <= joined_on)
);
create index members_org_branch_status_idx on public.members (organization_id, branch_id, status);
create index members_branch_idx            on public.members (branch_id);
create index members_pastor_idx            on public.members (assigned_pastor_profile_id)
  where assigned_pastor_profile_id is not null;

-- ---------------------------------------------------------------------------
-- History (append-only). branch_id = the member's branch AFTER the change.
-- ---------------------------------------------------------------------------
create table public.member_status_history (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid not null,
  member_id        uuid not null,
  person_id        uuid not null,
  change_type      text not null check (change_type in ('registered', 'status', 'transfer')),
  from_status      text,
  to_status        text not null,
  from_branch_id   uuid,
  reason           text,
  effective_on     date not null default current_date,
  actor_profile_id uuid,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, member_id) references public.members (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, from_branch_id) references public.branches (organization_id, id)
);
create index member_history_member_idx on public.member_status_history (member_id, created_at desc);
create index member_history_branch_idx on public.member_status_history (branch_id);
create index member_history_from_branch_idx on public.member_status_history (from_branch_id)
  where from_branch_id is not null;
create index member_history_person_idx on public.member_status_history (person_id);

create trigger member_status_history_append_only
  before update or delete on public.member_status_history
  for each row execute function app.append_only();
create trigger member_status_history_no_truncate
  before truncate on public.member_status_history
  for each statement execute function app.append_only();

-- ---------------------------------------------------------------------------
-- Member numbers. The counter lives in `app` (not exposed through the API);
-- the upsert takes a row lock, so two registrations never get the same number.
-- ---------------------------------------------------------------------------
create table app.member_counters (
  organization_id uuid primary key references public.organizations (id),
  last_number     integer not null default 0 check (last_number >= 0)
);

-- Internal (the `app` schema is not exposed through the API).
-- The prefix is the church's own: organization-wide setting
-- `membership.number_prefix` (a JSON string of 1 to 8 letters or digits, with an
-- optional closing dash, e.g. "SLM-"); `M` when the church has set none.
create function app.next_member_number(p_organization_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_next integer; v_number text; v_prefix text;
begin
  select s.value #>> '{}' into v_prefix
  from public.settings s
  where s.organization_id = p_organization_id and s.branch_id is null
    and s.key = 'membership.number_prefix' and jsonb_typeof(s.value) = 'string';
  if v_prefix is null or v_prefix !~ '^[A-Za-z0-9]{1,8}-?$' then v_prefix := 'M'; end if;
  loop
    insert into app.member_counters as c (organization_id, last_number)
    values (p_organization_id, 1)
    on conflict (organization_id) do update set last_number = c.last_number + 1
    returning c.last_number into v_next;
    v_number := v_prefix || lpad(v_next::text, 5, '0');
    -- Skip numbers a back-office import already used.
    exit when not exists (select 1 from public.members m
                          where m.organization_id = p_organization_id and m.member_number = v_number);
  end loop;
  return v_number;
end $$;

-- SECURITY INVOKER so that app.is_api_user() sees the real caller: through the
-- API the number is always issued here; a back-office import may bring the
-- church's existing numbers.
create function app.assign_member_number() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_api_user() or new.member_number is null or btrim(new.member_number) = '' then
    new.member_number := app.next_member_number(new.organization_id);
  end if;
  return new;
end $$;

grant execute on function app.next_member_number(uuid) to authenticated;

create trigger members_number before insert on public.members
  for each row execute function app.assign_member_number();

-- ---------------------------------------------------------------------------
-- Invariants (every role, service_role included)
-- ---------------------------------------------------------------------------

-- A member row sits in its person's branch.
create function app.check_member_branch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.persons p
                 where p.id = new.person_id and p.primary_branch_id = new.branch_id) then
    raise exception 'a member belongs to the branch of its person record' using errcode = '23514';
  end if;
  return new;
end $$;

-- Named to fire after members_guard (triggers run in name order), so an API
-- user is told "use the function" rather than shown the invariant.
create trigger members_invariant_branch before insert or update of branch_id, person_id on public.members
  for each row execute function app.check_member_branch();

-- … and stays there when the person moves: checked at commit, so that
-- transfer_member() can move the person and the member in one transaction.
create function app.check_person_member_branch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.members m
             join public.persons p on p.id = m.person_id
             where m.person_id = new.id and m.branch_id <> p.primary_branch_id) then
    raise exception 'this person is a member: change the branch with transfer_member()' using errcode = '23514';
  end if;
  return null;
end $$;

create constraint trigger persons_member_branch
  after update of primary_branch_id on public.persons
  deferrable initially deferred
  for each row execute function app.check_person_member_branch();

-- ---------------------------------------------------------------------------
-- Column guards (API users only)
-- ---------------------------------------------------------------------------

-- members: number and person are fixed; status and branch change only through
-- the functions; archiving needs persons.archive.
create function app.guard_member_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not app.is_api_user() then return new; end if;
  if (new.person_id, new.member_number) is distinct from (old.person_id, old.member_number) then
    raise exception 'member number and person are fixed' using errcode = '42501';
  end if;
  if (new.status, new.branch_id) is distinct from (old.status, old.branch_id) then
    raise exception 'use set_member_status() or transfer_member()' using errcode = '42501';
  end if;
  if (new.archived_at, new.archived_by) is distinct from (old.archived_at, old.archived_by) then
    if not app.has_permission('persons.archive', old.organization_id, old.branch_id) then
      raise exception 'archiving needs persons.archive' using errcode = '42501';
    end if;
    new.archived_by := case when new.archived_at is null then null else (select auth.uid()) end;
  end if;
  return new;
end $$;

create trigger members_guard before update on public.members
  for each row execute function app.guard_member_update();

-- households: archiving needs persons.archive; moving a household to another
-- branch needs persons.edit there too (WITH CHECK of the policy).
create function app.guard_household_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not app.is_api_user() then return new; end if;
  if (new.archived_at, new.archived_by) is distinct from (old.archived_at, old.archived_by) then
    if not app.has_permission('persons.archive', old.organization_id, old.branch_id) then
      raise exception 'archiving needs persons.archive' using errcode = '42501';
    end if;
    new.archived_by := case when new.archived_at is null then null else (select auth.uid()) end;
  end if;
  return new;
end $$;

create trigger households_guard before update on public.households
  for each row execute function app.guard_household_update();

-- persons (replaces the Phase 1 guard): the same rules, plus the household.
-- A person may edit their own contact details but not put themself in a household.
create or replace function app.guard_person_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not app.is_api_user() then return new; end if;
  if (new.primary_branch_id, new.profile_id, new.person_type, new.household_id)
       is distinct from (old.primary_branch_id, old.profile_id, old.person_type, old.household_id)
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

-- ---------------------------------------------------------------------------
-- History writer: one row for the registration and for every change of status
-- or branch, whoever makes it. Reason and effective date are handed over by
-- the functions through transaction-local settings.
-- ---------------------------------------------------------------------------
create function app.record_member_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := nullif(btrim(current_setting('app.member_change_reason', true)), '');
  v_on     date := coalesce(nullif(current_setting('app.member_change_on', true), '')::date, current_date);
begin
  if tg_op = 'INSERT' then
    insert into public.member_status_history
      (organization_id, branch_id, member_id, person_id, change_type, to_status, reason, effective_on, actor_profile_id)
    values
      (new.organization_id, new.branch_id, new.id, new.person_id, 'registered', new.status,
       v_reason, coalesce(new.joined_on, v_on), (select auth.uid()));
  elsif (new.status, new.branch_id) is distinct from (old.status, old.branch_id) then
    insert into public.member_status_history
      (organization_id, branch_id, member_id, person_id, change_type, from_status, to_status,
       from_branch_id, reason, effective_on, actor_profile_id)
    values
      (new.organization_id, new.branch_id, new.id, new.person_id,
       case when new.branch_id is distinct from old.branch_id then 'transfer' else 'status' end,
       old.status, new.status,
       case when new.branch_id is distinct from old.branch_id then old.branch_id end,
       v_reason, v_on, (select auth.uid()));
  end if;
  return null;
end $$;

create trigger members_history after insert or update of status, branch_id on public.members
  for each row execute function app.record_member_history();

-- ---------------------------------------------------------------------------
-- Tenant lock, stamps, audit
-- ---------------------------------------------------------------------------
create trigger households_lock_tenant before update on public.households
  for each row execute function app.lock_tenant_key();
create trigger members_lock_tenant before update on public.members
  for each row execute function app.lock_tenant_key();
create trigger member_status_history_lock_tenant before update on public.member_status_history
  for each row execute function app.lock_tenant_key();

create trigger zz_stamp before insert or update on public.households
  for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.members
  for each row execute function app.stamp();

create trigger audit after insert or update or delete on public.households
  for each row execute function app.audit();
create trigger audit after insert or update or delete on public.members
  for each row execute function app.audit();
-- member_status_history is itself the trail of what it records.
