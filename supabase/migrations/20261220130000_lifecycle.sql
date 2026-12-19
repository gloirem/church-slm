-- CHURCH OS · Division 01 · increment D · membership lifecycle extras.
--   1. restoration as a named step of the membership history;
--   2. membership applications, decided by staff (approval makes the member);
--   3. baptism records.
-- CHOSEN BY ENGINEERS, AWAITING OWNER CONFIRMATION: an application is pending,
-- approved, rejected or withdrawn; one baptism record per person; a member is
-- "restored" from inactive or moved back to active.

-- ---------------------------------------------------------------------------
-- 1. Restoration
-- ---------------------------------------------------------------------------
alter table public.member_status_history drop constraint member_status_history_change_type_check;
alter table public.member_status_history add constraint member_status_history_change_type_check
  check (change_type in ('registered', 'status', 'transfer', 'restoration'));

create or replace function app.record_member_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := nullif(btrim(current_setting('app.member_change_reason', true)), '');
  v_on     date := coalesce(nullif(current_setting('app.member_change_on', true), '')::date, current_date);
  v_kind   text := nullif(current_setting('app.member_change_kind', true), '');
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
       case when new.branch_id is distinct from old.branch_id then 'transfer'
            when v_kind = 'restoration' and new.status = 'active' and old.status in ('inactive', 'moved') then 'restoration'
            else 'status' end,
       old.status, new.status,
       case when new.branch_id is distinct from old.branch_id then old.branch_id end,
       v_reason, v_on, (select auth.uid()));
  end if;
  return null;
end $$;

-- Same rights as set_member_status (which it calls): persons.edit in the member's branch.
create function public.restore_member(p_member_id uuid, p_reason text default null, p_effective_on date default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select m.status into v_status from public.members m
  where m.id = p_member_id and app.has_permission('persons.view', m.organization_id, m.branch_id);
  if v_status is null then
    raise exception 'member not found or not allowed' using errcode = '42501';
  end if;
  if v_status not in ('inactive', 'moved') then
    raise exception 'only an inactive or moved member can be restored' using errcode = '23514';
  end if;
  perform set_config('app.member_change_kind', 'restoration', true);
  perform public.set_member_status(p_member_id, 'active', p_reason, p_effective_on);
  perform set_config('app.member_change_kind', '', true);
  return 'active';
end $$;
grant execute on function public.restore_member(uuid, text, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Membership applications
-- ---------------------------------------------------------------------------
create table public.membership_applications (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  person_id       uuid not null,
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  applied_on      date not null default current_date,
  note            text check (note is null or char_length(note) <= 500),
  decided_at      timestamptz,
  decided_by      uuid,
  decision_note   text check (decision_note is null or char_length(decision_note) <= 500),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  check ((status in ('approved', 'rejected')) = (decided_at is not null))
);
create unique index membership_applications_one_pending_idx on public.membership_applications (person_id) where status = 'pending';
create index membership_applications_branch_idx on public.membership_applications (branch_id, status);
create index membership_applications_org_branch_idx on public.membership_applications (organization_id, branch_id);
create index membership_applications_person_idx on public.membership_applications (person_id);

-- Through the API an application is created pending, in its person's branch,
-- for somebody who is not already an active member; afterwards it can only be
-- withdrawn. Decisions go through decide_membership_application().
create function app.guard_membership_application() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not app.is_api_user() then return new; end if;
  if tg_op = 'INSERT' then
    new.branch_id := app.person_branch(new.person_id);
    if new.branch_id is null then
      raise exception 'unknown person' using errcode = '23503';
    end if;
    if new.status <> 'pending' or new.decided_at is not null or new.decided_by is not null or new.decision_note is not null then
      raise exception 'an application starts pending' using errcode = '42501';
    end if;
    if exists (select 1 from public.members m
               where m.person_id = new.person_id and m.status = 'active' and m.archived_at is null) then
      raise exception 'this person is already an active member' using errcode = '23514';
    end if;
    return new;
  end if;
  if not (old.status = 'pending' and new.status = 'withdrawn'
          and (to_jsonb(new) - array['status', 'updated_at', 'updated_by'])
            = (to_jsonb(old) - array['status', 'updated_at', 'updated_by'])) then
    raise exception 'an application can only be withdrawn while pending' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger membership_applications_guard before insert or update on public.membership_applications
  for each row execute function app.guard_membership_application();

create trigger membership_applications_lock_tenant before update on public.membership_applications
  for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.membership_applications
  for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.membership_applications
  for each row execute function app.audit();

grant all on public.membership_applications to service_role;
grant select, insert, update on public.membership_applications to authenticated;
alter table public.membership_applications enable row level security;

-- Staff in scope, or the person themself (who may apply and withdraw).
create policy membership_applications_select on public.membership_applications for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('persons.view'))::uuid[])
              or person_id = any ((select app.my_person_ids())::uuid[])));
create policy membership_applications_insert on public.membership_applications for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and (branch_id = any ((select app.branch_ids('persons.create'))::uuid[])
                   or person_id = any ((select app.my_person_ids())::uuid[])));
create policy membership_applications_update on public.membership_applications for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('persons.edit'))::uuid[])
              or person_id = any ((select app.my_person_ids())::uuid[])))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('persons.edit'))::uuid[])
              or person_id = any ((select app.my_person_ids())::uuid[])));

-- Approve or reject. Approval makes the person an active member (a new member
-- record with its number, or the existing record set to active) and writes the
-- membership history. Needs persons.edit in the person's CURRENT branch.
create function public.decide_membership_application(p_application_id uuid, p_approve boolean, p_note text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_app    public.membership_applications;
  v_branch uuid;
  v_member uuid;
  v_status text;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  if p_approve is null then
    raise exception 'approve or reject' using errcode = '22023';
  end if;
  select * into v_app from public.membership_applications a where a.id = p_application_id for update;
  v_branch := app.person_branch(v_app.person_id);
  if v_app.id is null or v_branch is null or not app.has_permission('persons.view', v_app.organization_id, v_branch) then
    raise exception 'application not found or not allowed' using errcode = '42501';
  end if;
  if not app.has_permission('persons.edit', v_app.organization_id, v_branch) then
    raise exception 'missing permission to decide an application' using errcode = '42501';
  end if;
  if v_app.status <> 'pending' then
    raise exception 'this application is already %', v_app.status using errcode = '23514';
  end if;

  if p_approve then
    perform set_config('app.member_change_reason', coalesce(nullif(btrim(p_note), ''), 'membership application approved'), true);
    select m.id, m.status into v_member, v_status from public.members m where m.person_id = v_app.person_id for update;
    if v_member is null then
      insert into public.members (organization_id, person_id, branch_id, status, joined_on)
      values (v_app.organization_id, v_app.person_id, v_branch, 'active', current_date);
    elsif v_status <> 'active' then
      update public.members set status = 'active', joined_on = coalesce(joined_on, current_date) where id = v_member;
    end if;
    update public.persons set person_type = 'member' where id = v_app.person_id and person_type <> 'member';
    perform set_config('app.member_change_reason', '', true);
  end if;

  update public.membership_applications
  set status = case when p_approve then 'approved' else 'rejected' end,
      branch_id = v_branch, decided_at = now(), decided_by = (select auth.uid()),
      decision_note = nullif(btrim(p_note), '')
  where id = v_app.id;
  return case when p_approve then 'approved' else 'rejected' end;
end $$;
grant execute on function public.decide_membership_application(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Baptisms
-- ---------------------------------------------------------------------------
create table public.baptisms (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id),
  branch_id          uuid not null,
  person_id          uuid not null,
  baptized_on        date not null,
  place              text check (place is null or char_length(place) <= 160),
  officiant          text check (officiant is null or char_length(officiant) <= 160),
  certificate_number text check (certificate_number is null or char_length(certificate_number) <= 60),
  note               text check (note is null or char_length(note) <= 300),
  archived_at        timestamptz,
  archived_by        uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create unique index baptisms_one_per_person_idx on public.baptisms (person_id) where archived_at is null;
create index baptisms_branch_idx on public.baptisms (branch_id, baptized_on);
create index baptisms_org_branch_idx on public.baptisms (organization_id, branch_id);

create function app.guard_baptism() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and app.is_api_user() and new.person_id is distinct from old.person_id then
    raise exception 'a baptism record stays with its person' using errcode = '42501';
  end if;
  new.branch_id := app.person_branch(new.person_id);
  if new.branch_id is null then
    raise exception 'unknown person' using errcode = '23503';
  end if;
  if new.baptized_on > current_date + 1 then
    raise exception 'a baptism date cannot be in the future' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and (new.archived_at, new.archived_by) is distinct from (old.archived_at, old.archived_by) then
    new.archived_by := case when new.archived_at is null then null else (select auth.uid()) end;
  end if;
  return new;
end $$;
create trigger baptisms_guard before insert or update on public.baptisms
  for each row execute function app.guard_baptism();

-- Applications still pending and baptism records follow their person to a new branch.
create function app.lifecycle_follow_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.baptisms set branch_id = new.primary_branch_id
  where person_id = new.id and branch_id <> new.primary_branch_id;
  update public.membership_applications set branch_id = new.primary_branch_id
  where person_id = new.id and status = 'pending' and branch_id <> new.primary_branch_id;
  return null;
end $$;
create trigger persons_lifecycle_branch after update of primary_branch_id on public.persons
  for each row execute function app.lifecycle_follow_person();

create trigger baptisms_lock_tenant before update on public.baptisms
  for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.baptisms
  for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.baptisms
  for each row execute function app.audit();

grant all on public.baptisms to service_role;
grant select, insert, update on public.baptisms to authenticated;
alter table public.baptisms enable row level security;

create policy baptisms_select on public.baptisms for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('persons.view'))::uuid[])
              or person_id = any ((select app.my_person_ids())::uuid[])));
create policy baptisms_insert on public.baptisms for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and branch_id = any ((select app.branch_ids('persons.edit'))::uuid[]));
create policy baptisms_update on public.baptisms for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('persons.edit'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('persons.edit'))::uuid[]));
