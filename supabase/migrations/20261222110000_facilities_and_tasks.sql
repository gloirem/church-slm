-- CHURCH OS · Division 02 · increment C · facilities, assets, bookings, maintenance, operational tasks.
-- Rules carried here:
--   * a booking is requested (facilities.book) and approved (facilities.manage);
--   * two approved bookings of the same resource never overlap (checked under a lock, so two approvals at the same moment cannot both pass);
--   * a resource out of service is not booked;
--   * a task is assigned by tasks.manage; its assignee may only mark it done.
-- CHOSEN BY ENGINEERS, AWAITING OWNER CONFIRMATION: the lists of resource kinds,
-- conditions and task categories (from the Division 02 brief); no cost on
-- maintenance until the finance division exists.

create table public.resources (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references public.organizations (id),
  branch_id             uuid not null,
  kind                  text not null check (kind in ('room', 'hall', 'classroom', 'office', 'vehicle', 'sound', 'instrument', 'furniture', 'projector', 'other')),
  name                  text not null check (char_length(btrim(name)) between 1 and 120),
  condition             text not null default 'good' check (condition in ('good', 'fair', 'poor', 'out_of_service')),
  owner_note            text check (owner_note is null or char_length(owner_note) <= 160),
  responsible_person_id uuid,
  note                  text check (note is null or char_length(note) <= 300),
  archived_at           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  created_by            uuid,
  updated_by            uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, responsible_person_id) references public.persons (organization_id, id)
);
create index resources_branch_idx on public.resources (branch_id, kind);
create index resources_org_branch_idx on public.resources (organization_id, branch_id);

create table public.resource_bookings (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  resource_id     uuid not null,
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  purpose         text not null check (char_length(btrim(purpose)) between 1 and 200),
  status          text not null default 'requested' check (status in ('requested', 'approved', 'rejected', 'cancelled')),
  requested_by    uuid,
  decided_by      uuid,
  decided_at      timestamptz,
  decision_note   text check (decision_note is null or char_length(decision_note) <= 300),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, resource_id) references public.resources (organization_id, id),
  check (ends_at > starts_at and ends_at <= starts_at + interval '31 days')
);
create index resource_bookings_resource_idx on public.resource_bookings (resource_id, starts_at);
create index resource_bookings_branch_idx on public.resource_bookings (branch_id, status);
create index resource_bookings_org_branch_idx on public.resource_bookings (organization_id, branch_id);

create table public.maintenance_records (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  resource_id     uuid not null,
  description     text not null check (char_length(btrim(description)) between 1 and 300),
  due_on          date,
  done_on         date,
  condition_after text check (condition_after in ('good', 'fair', 'poor', 'out_of_service')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, resource_id) references public.resources (organization_id, id)
);
create index maintenance_records_resource_idx on public.maintenance_records (resource_id, due_on);
create index maintenance_records_branch_idx on public.maintenance_records (branch_id);
create index maintenance_records_org_branch_idx on public.maintenance_records (organization_id, branch_id);

create table public.operational_tasks (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id),
  branch_id          uuid not null,
  category           text not null default 'other' check (category in ('service_preparation', 'cleaning', 'maintenance', 'security',
                                                                        'technical_setup', 'hospitality', 'logistics', 'other')),
  title              text not null check (char_length(btrim(title)) between 1 and 160),
  details            text check (details is null or char_length(details) <= 600),
  assigned_person_id uuid,
  due_on             date,
  status             text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  completed_at       timestamptz,
  completed_by       uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, assigned_person_id) references public.persons (organization_id, id),
  check ((status = 'done') = (completed_at is not null))
);
create index operational_tasks_branch_idx on public.operational_tasks (branch_id, status, due_on);
create index operational_tasks_person_idx on public.operational_tasks (assigned_person_id) where assigned_person_id is not null;
create index operational_tasks_org_branch_idx on public.operational_tasks (organization_id, branch_id);

create function app.guard_resource() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_api_user() and new.branch_id is distinct from old.branch_id then
    raise exception 'a resource stays in its branch' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger resources_guard before update on public.resources for each row execute function app.guard_resource();

-- Bookings and maintenance are filed in the resource's branch.
create function app.guard_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_resource public.resources;
  v_api boolean := current_setting('role', true) in ('authenticated', 'anon');
  v_manage boolean;
begin
  select * into v_resource from public.resources r where r.id = new.resource_id;
  if v_resource.id is null then
    raise exception 'unknown resource' using errcode = '23503';
  end if;
  new.branch_id := v_resource.branch_id;
  v_manage := app.has_permission('facilities.manage', v_resource.organization_id, v_resource.branch_id);
  if tg_op = 'INSERT' then
    if v_api then
      new.requested_by := (select auth.uid());
      new.status := 'requested'; new.decided_by := null; new.decided_at := null; new.decision_note := null;
    end if;
  else
    if v_api and (new.resource_id, new.requested_by) is distinct from (old.resource_id, old.requested_by) then
      raise exception 'a booking keeps its resource and its requester' using errcode = '42501';
    end if;
    if v_api and not v_manage then
      -- The requester may only cancel their own request.
      if old.requested_by is distinct from (select auth.uid()) or new.status <> 'cancelled'
         or (to_jsonb(new) - array['status', 'updated_at', 'updated_by']) <> (to_jsonb(old) - array['status', 'updated_at', 'updated_by']) then
        raise exception 'a requester can only cancel their own booking' using errcode = '42501';
      end if;
    end if;
    if new.status is distinct from old.status and new.status in ('approved', 'rejected') then
      new.decided_by := (select auth.uid()); new.decided_at := now();
    end if;
  end if;
  if v_resource.archived_at is not null or v_resource.condition = 'out_of_service' then
    if new.status in ('requested', 'approved') and (tg_op = 'INSERT' or new.status is distinct from old.status) then
      raise exception 'this resource is out of service' using errcode = '23514';
    end if;
  end if;
  if new.status = 'approved' then
    -- One approval at a time per resource, then look for an overlap.
    perform pg_advisory_xact_lock(hashtextextended(new.resource_id::text, 0));
    if exists (select 1 from public.resource_bookings b
               where b.resource_id = new.resource_id and b.status = 'approved' and b.id <> new.id
                 and b.starts_at < new.ends_at and b.ends_at > new.starts_at) then
      raise exception 'this resource is already booked at that time' using errcode = '23P01';
    end if;
  end if;
  return new;
end $$;
create trigger resource_bookings_guard before insert or update on public.resource_bookings
  for each row execute function app.guard_booking();

create function app.guard_maintenance() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_branch uuid;
begin
  select r.branch_id into v_branch from public.resources r where r.id = new.resource_id;
  if v_branch is null then
    raise exception 'unknown resource' using errcode = '23503';
  end if;
  new.branch_id := v_branch;
  -- Finished maintenance updates the condition of the resource.
  if new.done_on is not null and new.condition_after is not null
     and (tg_op = 'INSERT' or (new.done_on, new.condition_after) is distinct from (old.done_on, old.condition_after)) then
    update public.resources set condition = new.condition_after where id = new.resource_id;
  end if;
  return new;
end $$;
create trigger maintenance_records_guard before insert or update on public.maintenance_records
  for each row execute function app.guard_maintenance();

-- Tasks: the assignee may only mark their task done; completion is stamped.
create function app.guard_task() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if app.is_api_user() then new.status := 'open'; new.completed_at := null; new.completed_by := null; end if;
    return new;
  end if;
  if app.is_api_user() and not app.has_permission('tasks.manage', old.organization_id, old.branch_id) then
    if new.status <> 'done' or old.status <> 'open'
       or (to_jsonb(new) - array['status', 'completed_at', 'completed_by', 'updated_at', 'updated_by'])
            <> (to_jsonb(old) - array['status', 'completed_at', 'completed_by', 'updated_at', 'updated_by']) then
      raise exception 'an assignee can only mark their task done' using errcode = '42501';
    end if;
  end if;
  if app.is_api_user() and new.branch_id is distinct from old.branch_id then
    raise exception 'a task stays in its branch' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    if new.status = 'done' then
      new.completed_at := now(); new.completed_by := (select auth.uid());
    else
      new.completed_at := null; new.completed_by := null;
    end if;
  end if;
  return new;
end $$;
create trigger operational_tasks_guard before insert or update on public.operational_tasks
  for each row execute function app.guard_task();

create trigger resources_lock_tenant before update on public.resources for each row execute function app.lock_tenant_key();
create trigger resource_bookings_lock_tenant before update on public.resource_bookings for each row execute function app.lock_tenant_key();
create trigger maintenance_records_lock_tenant before update on public.maintenance_records for each row execute function app.lock_tenant_key();
create trigger operational_tasks_lock_tenant before update on public.operational_tasks for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.resources for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.resource_bookings for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.maintenance_records for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.operational_tasks for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.resources for each row execute function app.audit();
create trigger audit after insert or update or delete on public.resource_bookings for each row execute function app.audit();

grant all on public.resources, public.resource_bookings, public.maintenance_records, public.operational_tasks to service_role;
grant select, insert, update on public.resources, public.resource_bookings, public.maintenance_records, public.operational_tasks to authenticated;
alter table public.resources enable row level security;
alter table public.resource_bookings enable row level security;
alter table public.maintenance_records enable row level security;
alter table public.operational_tasks enable row level security;

create policy resources_select on public.resources for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('facilities.view'))::uuid[]));
create policy resources_insert on public.resources for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('facilities.manage'))::uuid[]));
create policy resources_update on public.resources for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('facilities.manage'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('facilities.manage'))::uuid[]));

create policy resource_bookings_select on public.resource_bookings for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('facilities.view'))::uuid[]));
create policy resource_bookings_insert on public.resource_bookings for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('facilities.book'))::uuid[]));
create policy resource_bookings_update on public.resource_bookings for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('facilities.manage'))::uuid[])
              or (requested_by = (select auth.uid()) and branch_id = any ((select app.branch_ids('facilities.book'))::uuid[]))))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('facilities.manage'))::uuid[])
              or (requested_by = (select auth.uid()) and branch_id = any ((select app.branch_ids('facilities.book'))::uuid[]))));

create policy maintenance_records_select on public.maintenance_records for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('facilities.view'))::uuid[]));
create policy maintenance_records_insert on public.maintenance_records for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('facilities.manage'))::uuid[]));
create policy maintenance_records_update on public.maintenance_records for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('facilities.manage'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('facilities.manage'))::uuid[]));

create policy operational_tasks_select on public.operational_tasks for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('tasks.manage'))::uuid[])
              or assigned_person_id = any ((select app.my_person_ids())::uuid[])));
create policy operational_tasks_insert on public.operational_tasks for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('tasks.manage'))::uuid[]));
create policy operational_tasks_update on public.operational_tasks for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('tasks.manage'))::uuid[])
              or assigned_person_id = any ((select app.my_person_ids())::uuid[])))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('tasks.manage'))::uuid[])
              or assigned_person_id = any ((select app.my_person_ids())::uuid[])));
