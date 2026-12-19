-- CHURCH OS · Division 01 · increment A: visitors and the newcomer journey.
-- Design 02 §2.3 (followups, followup_contacts); owner's Division 01 brief,
-- modules 3 and 4.
--
--   followup_stages    the church's journey: ordered stages with a target delay
--   followups          one journey per person: stage, leader, source, due date
--   followup_contacts  append-only log: registration, contacts, stage changes,
--                      assignments, closing
--
-- Every write goes through the functions below (the API has SELECT only), so a
-- journey can never change without a line in its log.
--
-- Permissions (module `people`): persons.view to see journeys in a branch,
-- persons.create to register a visitor, persons.edit to assign, move, close.
-- The assigned leader may log contacts and move the stage of their own journeys.
-- A leader must be someone who can see people in that branch.
--
-- CHOSEN BY ENGINEERS, AWAITING OWNER CONFIRMATION: the eight default stages and
-- their delays (the stages are the owner's brief; the delays are ours); the
-- closing outcomes; stages are read-only through the API for now (no screen to
-- edit them yet).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.followup_stages (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  sort_order        integer not null check (sort_order > 0),
  code            text not null check (code ~ '^[a-z][a-z0-9_]*$'),
  name            jsonb not null check (jsonb_typeof(name) = 'object'),
  -- Target number of days after the previous stage was reached.
  due_days        integer not null default 7 check (due_days between 0 and 365),
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, code),
  unique (organization_id, sort_order)
);

create table public.followups (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id),
  branch_id           uuid not null,
  person_id           uuid not null,
  status              text not null default 'open' check (status in ('open', 'completed', 'closed')),
  stage_id            uuid not null,
  assigned_profile_id uuid references public.profiles (id),
  source              text check (source is null or char_length(source) <= 120),
  first_visit_on      date not null default current_date,
  stage_since         date not null default current_date,
  due_on              date,
  outcome             text check (outcome in ('integrated', 'declined', 'unreachable', 'moved', 'other')),
  closed_at           timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid,
  updated_by          uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, stage_id) references public.followup_stages (organization_id, id),
  check ((status = 'open') = (closed_at is null)),
  check (status <> 'closed' or outcome is not null)
);
-- One open journey per person.
create unique index followups_one_open_idx on public.followups (person_id) where status = 'open';
create index followups_org_branch_status_idx on public.followups (organization_id, branch_id, status);
create index followups_branch_idx   on public.followups (branch_id);
create index followups_stage_idx    on public.followups (stage_id);
create index followups_assigned_idx on public.followups (assigned_profile_id) where assigned_profile_id is not null;

create table public.followup_contacts (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid not null,
  followup_id      uuid not null,
  kind             text not null check (kind in ('registered', 'call', 'message', 'visit', 'meeting', 'note',
                                                 'stage', 'assignment', 'member', 'closed')),
  from_stage_id    uuid,
  to_stage_id      uuid,
  note             text check (note is null or char_length(note) <= 1000),
  contacted_on     date not null default current_date,
  actor_profile_id uuid,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, followup_id) references public.followups (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id)
);
create index followup_contacts_followup_idx on public.followup_contacts (followup_id, created_at desc);
create index followup_contacts_branch_idx   on public.followup_contacts (branch_id);

create trigger followup_contacts_append_only before update or delete on public.followup_contacts
  for each row execute function app.append_only();
create trigger followup_contacts_no_truncate before truncate on public.followup_contacts
  for each statement execute function app.append_only();

create trigger followup_stages_lock_tenant before update on public.followup_stages
  for each row execute function app.lock_tenant_key();
create trigger followups_lock_tenant before update on public.followups
  for each row execute function app.lock_tenant_key();
create trigger followup_contacts_lock_tenant before update on public.followup_contacts
  for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.followup_stages
  for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.followups
  for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.followups
  for each row execute function app.audit();

-- ---------------------------------------------------------------------------
-- Default journey: the eight stages of the owner's brief. Idempotent.
-- ---------------------------------------------------------------------------
create function app.seed_followup_stages(p_organization_id uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.followup_stages (organization_id, sort_order, code, name, due_days)
  select p_organization_id, s.sort_order, s.code, s.name::jsonb, s.due_days
  from (values
    (1, 'first_visit',             '{"fr": "Première visite", "en": "First visit"}', 0),
    (2, 'welcome_contact',         '{"fr": "Contact de bienvenue", "en": "Welcome contact"}', 2),
    (3, 'introduction_meeting',    '{"fr": "Rencontre de présentation", "en": "Introduction meeting"}', 7),
    (4, 'new_believer_pathway',    '{"fr": "Parcours du nouveau croyant", "en": "New believer pathway"}', 14),
    (5, 'discipleship_invitation', '{"fr": "Invitation au discipulat", "en": "Discipleship invitation"}', 14),
    (6, 'membership_orientation',  '{"fr": "Orientation des membres", "en": "Membership orientation"}', 30),
    (7, 'membership_registration', '{"fr": "Inscription comme membre", "en": "Membership registration"}', 14),
    (8, 'ministry_integration',    '{"fr": "Intégration dans un ministère", "en": "Ministry integration"}', 30)
  ) as s (sort_order, code, name, due_days)
  where not exists (select 1 from public.followup_stages f where f.organization_id = p_organization_id)
$$;

select app.seed_followup_stages(o.id) from public.organizations o;

-- … and every church created from now on starts with it.
create function app.seed_followup_stages_for_new_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.seed_followup_stages(new.id);
  return null;
end $$;

create trigger organizations_followup_stages after insert on public.organizations
  for each row execute function app.seed_followup_stages_for_new_org();

-- ---------------------------------------------------------------------------
-- Internal helpers (schema `app`, not exposed)
-- ---------------------------------------------------------------------------

-- Can this OTHER user see people in the branch? Used to accept a leader.
-- Reads the assignments directly; plan modules are checked by the caller's own
-- permission, which every function below requires first.
create function app.profile_sees_branch(p_profile_id uuid, p_organization_id uuid, p_branch_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.role_assignments ra
    join public.profiles pr on pr.id = ra.profile_id and pr.status = 'active'
    join public.role_permissions rp on rp.role_id = ra.role_id and rp.permission_code = 'persons.view'
    join public.branches b on b.id = p_branch_id and b.organization_id = p_organization_id
    where ra.profile_id = p_profile_id
      and ra.organization_id = p_organization_id
      and ra.revoked_at is null
      and ra.valid_from <= now() and (ra.valid_to is null or ra.valid_to > now())
      and (ra.scope_type = 'organization'
           or (ra.scope_type = 'branch' and ra.branch_id = b.id)
           or (ra.scope_type = 'region' and ra.region_id is not null and ra.region_id = b.region_id)))
$$;

-- The date the next stage is due, counted from the day the current one was reached.
create function app.followup_due(p_organization_id uuid, p_stage_id uuid, p_from date default current_date) returns date
language sql stable security definer set search_path = '' as $$
  select coalesce(p_from, current_date) + n.due_days
  from public.followup_stages c
  join public.followup_stages n on n.organization_id = c.organization_id and n.archived_at is null
                               and n.sort_order > c.sort_order
  where c.id = p_stage_id and c.organization_id = p_organization_id
  order by n.sort_order limit 1
$$;

-- Loads a journey for a write and checks the caller: persons.edit in its
-- branch, or (when p_leader_too) being its assigned leader. One answer for
-- "not there" and "not yours".
create function app.followup_for_write(p_followup_id uuid, p_leader_too boolean) returns public.followups
language plpgsql security definer set search_path = '' as $$
declare f public.followups;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select * into f from public.followups where id = p_followup_id for update;
  if f.id is null or not app.has_permission('persons.view', f.organization_id, f.branch_id) then
    raise exception 'follow-up not found or not allowed' using errcode = '42501';
  end if;
  if not (app.has_permission('persons.edit', f.organization_id, f.branch_id)
          or (p_leader_too and f.assigned_profile_id = (select auth.uid()))) then
    raise exception 'missing permission for this follow-up' using errcode = '42501';
  end if;
  return f;
end $$;

-- When a person in an open journey becomes a member, the journey says so and
-- moves to the "membership registration" stage if the church has one ahead.
create function app.followup_on_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare f public.followups; v_stage public.followup_stages; v_pos integer;
begin
  select * into f from public.followups where person_id = new.person_id and status = 'open' for update;
  if f.id is null then return null; end if;
  select sort_order into v_pos from public.followup_stages where id = f.stage_id;
  select * into v_stage from public.followup_stages
  where organization_id = f.organization_id and code = 'membership_registration'
    and archived_at is null and sort_order > v_pos;
  if v_stage.id is not null then
    update public.followups
    set stage_id = v_stage.id, stage_since = current_date, due_on = app.followup_due(f.organization_id, v_stage.id)
    where id = f.id;
  end if;
  insert into public.followup_contacts (organization_id, branch_id, followup_id, kind, from_stage_id, to_stage_id, actor_profile_id)
  values (f.organization_id, f.branch_id, f.id, 'member', f.stage_id, coalesce(v_stage.id, f.stage_id), (select auth.uid()));
  return null;
end $$;

create trigger members_followup after insert on public.members
  for each row execute function app.followup_on_member();

-- A journey follows its person to another branch (transfer_member()).
create function app.followup_follow_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.followups set branch_id = new.primary_branch_id
  where person_id = new.id and status = 'open' and branch_id <> new.primary_branch_id;
  return null;
end $$;

create trigger persons_followup_branch after update of primary_branch_id on public.persons
  for each row execute function app.followup_follow_person();

-- ---------------------------------------------------------------------------
-- Privileges and row level security: read-only through the API
-- ---------------------------------------------------------------------------
grant all on public.followup_stages, public.followups, public.followup_contacts to service_role;
grant select on public.followup_stages, public.followups, public.followup_contacts to authenticated;

alter table public.followup_stages   enable row level security;
alter table public.followups         enable row level security;
alter table public.followup_contacts enable row level security;

-- Stage names are not personal data: any active member of the church's staff or
-- membership who can see the church reads them.
create policy followup_stages_select on public.followup_stages for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]));

create policy followups_select on public.followups for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('persons.view'))::uuid[]));

create policy followup_contacts_select on public.followup_contacts for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('persons.view'))::uuid[]));

-- ---------------------------------------------------------------------------
-- Functions (the only way to write)
-- ---------------------------------------------------------------------------

-- Register a first-time visitor: the person record (new, or an existing person
-- given by p_person_id) and their journey at the first stage, in one transaction.
-- Needs persons.create in the branch. Returns the journey id.
-- Errors: 42501 not allowed; 23505 the person already has an open journey;
--         23514 no stage configured, branch mismatch, leader cannot see the branch.
create function public.register_visitor(
  p_organization_id     uuid,
  p_branch_id           uuid,
  p_first_name          text default null,
  p_last_name           text default null,
  p_other_names         text default null,
  p_gender              text default null,
  p_phone               text default null,
  p_email               text default null,
  p_address             text default null,
  p_preferred_locale    text default null,
  p_first_visit_on      date default null,
  p_source              text default null,
  p_assigned_profile_id uuid default null,
  p_person_id           uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_person uuid := p_person_id; v_branch uuid; v_stage uuid; v_followup uuid;
  v_on date := coalesce(p_first_visit_on, current_date);
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  if p_branch_id is null or not app.has_permission('persons.create', p_organization_id, p_branch_id) then
    raise exception 'missing permission to register a visitor in this branch' using errcode = '42501';
  end if;
  if p_assigned_profile_id is not null
     and not app.profile_sees_branch(p_assigned_profile_id, p_organization_id, p_branch_id) then
    raise exception 'the follow-up leader must be able to see people in this branch' using errcode = '23514';
  end if;
  select id into v_stage from public.followup_stages
  where organization_id = p_organization_id and archived_at is null order by sort_order limit 1;
  if v_stage is null then
    raise exception 'no follow-up stage is configured for this church' using errcode = '23514';
  end if;

  if v_person is null then
    insert into public.persons
      (organization_id, primary_branch_id, person_type, first_name, last_name, other_names, gender,
       phone, email, address, preferred_locale)
    values
      (p_organization_id, p_branch_id, 'visitor', btrim(p_first_name), btrim(p_last_name),
       nullif(btrim(p_other_names), ''), p_gender, nullif(btrim(p_phone), ''), nullif(btrim(p_email), ''),
       nullif(btrim(p_address), ''), p_preferred_locale)
    returning id into v_person;
  else
    select p.primary_branch_id into v_branch from public.persons p
    where p.id = v_person and p.organization_id = p_organization_id and p.archived_at is null;
    if v_branch is null or not app.has_permission('persons.view', p_organization_id, v_branch) then
      raise exception 'person not found or not allowed' using errcode = '42501';
    end if;
    if v_branch <> p_branch_id then
      raise exception 'this person belongs to another branch' using errcode = '23514';
    end if;
  end if;

  insert into public.followups
    (organization_id, branch_id, person_id, stage_id, assigned_profile_id, source, first_visit_on, stage_since, due_on)
  values
    (p_organization_id, p_branch_id, v_person, v_stage, p_assigned_profile_id, nullif(btrim(p_source), ''),
     v_on, v_on, app.followup_due(p_organization_id, v_stage, v_on))
  returning id into v_followup;
  insert into public.followup_contacts (organization_id, branch_id, followup_id, kind, to_stage_id, contacted_on, actor_profile_id)
  values (p_organization_id, p_branch_id, v_followup, 'registered', v_stage, v_on, (select auth.uid()));
  return v_followup;
end $$;

-- Give the journey to a leader (or to nobody with null). Needs persons.edit.
create function public.assign_followup(p_followup_id uuid, p_profile_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare f public.followups := app.followup_for_write(p_followup_id, false);
begin
  if f.status <> 'open' then
    raise exception 'this follow-up is closed' using errcode = '23514';
  end if;
  if p_profile_id is not null and not app.profile_sees_branch(p_profile_id, f.organization_id, f.branch_id) then
    raise exception 'the follow-up leader must be able to see people in this branch' using errcode = '23514';
  end if;
  if f.assigned_profile_id is distinct from p_profile_id then
    update public.followups set assigned_profile_id = p_profile_id where id = f.id;
    insert into public.followup_contacts (organization_id, branch_id, followup_id, kind, actor_profile_id)
    values (f.organization_id, f.branch_id, f.id, 'assignment', (select auth.uid()));
  end if;
  return p_profile_id;
end $$;

-- Move the journey to a stage (forward or back). persons.edit or the leader.
-- Reaching the last stage completes the journey with the outcome "integrated".
create function public.advance_followup(p_followup_id uuid, p_stage_id uuid, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  f public.followups := app.followup_for_write(p_followup_id, true);
  v_last boolean;
begin
  if f.status <> 'open' then
    raise exception 'this follow-up is closed' using errcode = '23514';
  end if;
  if p_stage_id is null or p_stage_id = f.stage_id
     or not exists (select 1 from public.followup_stages s
                    where s.id = p_stage_id and s.organization_id = f.organization_id and s.archived_at is null) then
    raise exception 'choose another stage of this church' using errcode = '23514';
  end if;
  select not exists (select 1 from public.followup_stages n
                     join public.followup_stages c on c.id = p_stage_id
                     where n.organization_id = c.organization_id and n.archived_at is null and n.sort_order > c.sort_order)
  into v_last;
  update public.followups
  set stage_id = p_stage_id, stage_since = current_date,
      due_on = app.followup_due(f.organization_id, p_stage_id),
      status = case when v_last then 'completed' else 'open' end,
      outcome = case when v_last then 'integrated' else null end,
      closed_at = case when v_last then now() else null end
  where id = f.id;
  insert into public.followup_contacts (organization_id, branch_id, followup_id, kind, from_stage_id, to_stage_id, note, actor_profile_id)
  values (f.organization_id, f.branch_id, f.id, 'stage', f.stage_id, p_stage_id, nullif(btrim(p_note), ''), (select auth.uid()));
  return p_stage_id;
end $$;

-- Log a contact attempt or a note. persons.edit or the leader.
create function public.log_followup_contact(
  p_followup_id uuid, p_kind text, p_note text default null, p_contacted_on date default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare f public.followups := app.followup_for_write(p_followup_id, true); v_id uuid;
begin
  if p_kind is null or p_kind not in ('call', 'message', 'visit', 'meeting', 'note') then
    raise exception 'unknown kind of contact' using errcode = '22023';
  end if;
  if p_contacted_on > current_date + 1 then
    raise exception 'a contact cannot be dated in the future' using errcode = '23514';
  end if;
  insert into public.followup_contacts (organization_id, branch_id, followup_id, kind, note, contacted_on, actor_profile_id)
  values (f.organization_id, f.branch_id, f.id, p_kind, nullif(btrim(p_note), ''), coalesce(p_contacted_on, current_date), (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

-- Close a journey that will not go further. Needs persons.edit.
create function public.close_followup(p_followup_id uuid, p_outcome text, p_note text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare f public.followups := app.followup_for_write(p_followup_id, false);
begin
  if f.status <> 'open' then
    raise exception 'this follow-up is already closed' using errcode = '23514';
  end if;
  if p_outcome is null or p_outcome not in ('integrated', 'declined', 'unreachable', 'moved', 'other') then
    raise exception 'unknown outcome' using errcode = '22023';
  end if;
  update public.followups
  set status = case when p_outcome = 'integrated' then 'completed' else 'closed' end,
      outcome = p_outcome, closed_at = now(), due_on = null
  where id = f.id;
  insert into public.followup_contacts (organization_id, branch_id, followup_id, kind, note, actor_profile_id)
  values (f.organization_id, f.branch_id, f.id, 'closed', nullif(btrim(p_note), ''), (select auth.uid()));
  return p_outcome;
end $$;

-- Who can be chosen as leader in a branch: users who can see people there.
-- Needs persons.create or persons.edit in the branch. Names only.
create function public.followup_leaders(p_organization_id uuid, p_branch_id uuid)
returns table (profile_id uuid, display_name text)
language sql stable security definer set search_path = '' as $$
  select pr.id, coalesce(nullif(btrim(pr.display_name), ''), split_part(u.email, '@', 1))
  from public.profiles pr
  join auth.users u on u.id = pr.id
  where (select app.is_active())
    and (app.has_permission('persons.create', p_organization_id, p_branch_id)
         or app.has_permission('persons.edit', p_organization_id, p_branch_id))
    and app.profile_sees_branch(pr.id, p_organization_id, p_branch_id)
  order by 2
$$;

-- The follow-up list: one page, the most overdue first, with the total.
-- SECURITY INVOKER: the caller's own policies decide what comes back.
create function public.search_followups(
  p_organization_id uuid,
  p_search          text default null,
  p_branch_id       uuid default null,
  p_stage_id        uuid default null,
  p_status          text default 'open',
  p_mine            boolean default false,
  p_limit           integer default 25,
  p_offset          integer default 0
) returns table (
  followup_id uuid, person_id uuid, first_name text, last_name text, other_names text, phone text,
  branch_id uuid, branch_name text, status text, outcome text, stage_id uuid, stage_order integer,
  assigned_profile_id uuid, source text, first_visit_on date, stage_since date, due_on date,
  is_member boolean, total_count bigint
)
language sql stable set search_path = '' as $$
  select f.id, p.id, p.first_name, p.last_name, p.other_names, p.phone, f.branch_id, b.name,
         f.status, f.outcome, f.stage_id, s.sort_order, f.assigned_profile_id, f.source,
         f.first_visit_on, f.stage_since, f.due_on,
         exists (select 1 from public.members m where m.person_id = p.id),
         count(*) over ()
  from public.followups f
  join public.persons p on p.id = f.person_id
  join public.branches b on b.id = f.branch_id
  join public.followup_stages s on s.id = f.stage_id
  where f.organization_id = p_organization_id
    and (p_branch_id is null or f.branch_id = p_branch_id)
    and (p_stage_id is null or f.stage_id = p_stage_id)
    and (p_status is null or f.status = p_status)
    and (not coalesce(p_mine, false) or f.assigned_profile_id = (select auth.uid()))
    and (nullif(btrim(p_search), '') is null
         or (p.first_name || ' ' || p.last_name) ilike '%' || btrim(p_search) || '%'
         or (p.last_name || ' ' || p.first_name) ilike '%' || btrim(p_search) || '%'
         or p.phone ilike '%' || btrim(p_search) || '%')
  order by f.due_on nulls last, lower(p.last_name), lower(p.first_name)
  limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

-- Figures for the head of the screen: open journeys per stage, overdue ones,
-- and what became of the closed ones (conversion and integration report).
create function public.followup_summary(p_organization_id uuid, p_branch_id uuid default null)
returns table (kind text, key text, total bigint)
language sql stable set search_path = '' as $$
  select 'stage', f.stage_id::text, count(*) from public.followups f
  where f.organization_id = p_organization_id and (p_branch_id is null or f.branch_id = p_branch_id) and f.status = 'open'
  group by f.stage_id
  union all
  select 'overdue', 'open', count(*) from public.followups f
  where f.organization_id = p_organization_id and (p_branch_id is null or f.branch_id = p_branch_id)
    and f.status = 'open' and f.due_on < current_date
  union all
  select 'outcome', f.outcome, count(*) from public.followups f
  where f.organization_id = p_organization_id and (p_branch_id is null or f.branch_id = p_branch_id) and f.status <> 'open'
  group by f.outcome
  union all
  select 'became_member', 'all', count(*) from public.followups f
  where f.organization_id = p_organization_id and (p_branch_id is null or f.branch_id = p_branch_id)
    and exists (select 1 from public.members m where m.person_id = f.person_id)
$$;

grant execute on function
  public.register_visitor(uuid, uuid, text, text, text, text, text, text, text, text, date, text, uuid, uuid),
  public.assign_followup(uuid, uuid),
  public.advance_followup(uuid, uuid, text),
  public.log_followup_contact(uuid, text, text, date),
  public.close_followup(uuid, text, text),
  public.followup_leaders(uuid, uuid),
  public.search_followups(uuid, text, uuid, uuid, text, boolean, integer, integer),
  public.followup_summary(uuid, uuid)
to authenticated;
