-- CHURCH OS · Division 03 · increment A: prayer requests, confidential pastoral
-- cases, counselling appointments.
--
-- The rule of this file: holding a permission never shows a case. A case is
-- visible to its lead and to the people the lead names, nobody else: not the
-- branch administrator, not the organisation administrator, not the senior
-- pastor. Notes are not readable from the table at all; they are read through
-- read_pastoral_case(), which writes the access log. None of these tables is
-- attached to the general audit log (its readers are administrators): the
-- trail of this division is pastoral_events, written only by the database.

-- ---------------------------------------------------------------------------
-- Does this OTHER profile hold the permission at that branch?
-- ---------------------------------------------------------------------------
create function app.profile_has_permission(p_profile_id uuid, p_permission text, p_organization_id uuid, p_branch_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.role_assignments ra
    join public.profiles pr         on pr.id = ra.profile_id and pr.status = 'active'
    join public.roles r             on r.id = ra.role_id and r.archived_at is null
    join public.role_permissions rp on rp.role_id = ra.role_id and rp.permission_code = p_permission
    join public.permissions pm      on pm.code = rp.permission_code and pm.scope_kind = 'tenant'
    join public.organizations o     on o.id = ra.organization_id and o.status = 'active'
    where ra.profile_id = p_profile_id and ra.organization_id = p_organization_id
      and ra.revoked_at is null and ra.valid_from <= now() and (ra.valid_to is null or ra.valid_to > now())
      and (rp.scope_ceiling is null or app.scope_rank(ra.scope_type) <= app.scope_rank(rp.scope_ceiling))
      and app._module_enabled(ra.organization_id, pm.module_code)
      and (ra.scope_type = 'organization'
           or (ra.scope_type = 'branch' and ra.branch_id = p_branch_id)
           or (ra.scope_type = 'region' and exists (select 1 from public.branches b where b.id = p_branch_id and b.region_id = ra.region_id)))
  )
$$;
revoke all on function app.profile_has_permission(uuid, text, uuid, uuid) from public;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.prayer_requests (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id),
  branch_id           uuid not null,
  person_id           uuid,
  requester_name      text check (requester_name is null or char_length(requester_name) <= 160),
  source              text not null default 'portal' check (source in ('portal', 'staff', 'external')),
  title               text not null check (char_length(btrim(title)) between 1 and 160),
  description         text check (description is null or char_length(description) <= 4000),
  category            text not null default 'other' check (category in ('health', 'family', 'work', 'finances', 'spiritual', 'grief', 'thanksgiving', 'other')),
  confidentiality     text not null default 'pastoral' check (confidentiality in ('shared', 'pastoral', 'private')),
  preferred_follow_up text not null default 'prayer_only' check (preferred_follow_up in ('prayer_only', 'call', 'visit', 'appointment', 'none')),
  status              text not null default 'submitted' check (status in ('submitted', 'under_review', 'assigned', 'in_progress', 'follow_up_required', 'resolved', 'closed')),
  assigned_profile_id uuid references public.profiles (id),
  assigned_at         timestamptz,
  follow_up_on        date,
  outcome_note        text check (outcome_note is null or char_length(outcome_note) <= 2000),
  submitted_by        uuid,
  closed_at           timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid,
  updated_by          uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  check (person_id is not null or requester_name is not null)
);
create index prayer_requests_branch_idx on public.prayer_requests (branch_id, status);
create index prayer_requests_person_idx on public.prayer_requests (person_id);
create index prayer_requests_assigned_idx on public.prayer_requests (assigned_profile_id) where assigned_profile_id is not null;
create index prayer_requests_org_branch_idx on public.prayer_requests (organization_id, branch_id);

create table public.pastoral_cases (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  branch_id         uuid not null,
  reference         text not null check (reference ~ '^PC-[0-9]{5,}$'),
  person_id         uuid not null,
  lead_profile_id   uuid not null references public.profiles (id),
  category          text not null default 'other' check (category in ('marriage_family', 'grief', 'addiction', 'spiritual', 'conflict', 'health', 'financial', 'youth', 'other')),
  classification    text not null default 'confidential' check (classification in ('confidential', 'highly_confidential')),
  status            text not null default 'open' check (status in ('open', 'in_progress', 'follow_up', 'resolved', 'closed')),
  summary           text check (summary is null or char_length(summary) <= 300),
  next_follow_up_on date,
  prayer_request_id uuid,
  opened_at         timestamptz not null default now(),
  closed_at         timestamptz,
  updated_at        timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, reference),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, prayer_request_id) references public.prayer_requests (organization_id, id)
);
create index pastoral_cases_lead_idx on public.pastoral_cases (lead_profile_id, status);
create index pastoral_cases_person_idx on public.pastoral_cases (person_id);
create index pastoral_cases_branch_idx on public.pastoral_cases (branch_id);
create index pastoral_cases_org_branch_idx on public.pastoral_cases (organization_id, branch_id);
create index pastoral_cases_prayer_idx on public.pastoral_cases (prayer_request_id) where prayer_request_id is not null;

create table public.pastoral_case_access (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  case_id         uuid not null,
  profile_id      uuid not null references public.profiles (id),
  granted_by      uuid not null,
  granted_at      timestamptz not null default now(),
  revoked_at      timestamptz,
  revoked_by      uuid,
  foreign key (organization_id, case_id) references public.pastoral_cases (organization_id, id)
);
create unique index pastoral_case_access_active_idx on public.pastoral_case_access (case_id, profile_id) where revoked_at is null;
create index pastoral_case_access_profile_idx on public.pastoral_case_access (profile_id);
create index pastoral_case_access_org_idx on public.pastoral_case_access (organization_id);

create table public.pastoral_case_notes (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  case_id         uuid not null,
  kind            text not null default 'note' check (kind in ('consultation', 'follow_up', 'note', 'action')),
  body            text not null check (char_length(btrim(body)) between 1 and 8000),
  author_id       uuid not null,
  created_at      timestamptz not null default now(),
  foreign key (organization_id, case_id) references public.pastoral_cases (organization_id, id)
);
create index pastoral_case_notes_case_idx on public.pastoral_case_notes (case_id, created_at);
create index pastoral_case_notes_org_idx on public.pastoral_case_notes (organization_id);

create table public.pastoral_events (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  subject_type     text not null check (subject_type in ('case', 'prayer', 'appointment')),
  subject_id       uuid not null,
  action           text not null check (char_length(action) between 1 and 40),
  detail           text check (detail is null or char_length(detail) <= 300),
  actor_profile_id uuid,
  occurred_at      timestamptz not null default now()
);
create index pastoral_events_subject_idx on public.pastoral_events (subject_type, subject_id, occurred_at);
create index pastoral_events_org_idx on public.pastoral_events (organization_id);

create table public.counseling_appointments (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id),
  branch_id            uuid not null,
  person_id            uuid not null,
  counselor_profile_id uuid references public.profiles (id),
  case_id              uuid,
  mode                 text not null default 'in_person' check (mode in ('in_person', 'online')),
  topic                text check (topic is null or char_length(topic) <= 200),
  preferred_times      text check (preferred_times is null or char_length(preferred_times) <= 300),
  starts_at            timestamptz,
  ends_at              timestamptz,
  location             text check (location is null or char_length(location) <= 200),
  meeting_link         text check (meeting_link is null or (meeting_link ~ '^https://[^[:space:]]+$' and char_length(meeting_link) <= 500)),
  status               text not null default 'requested' check (status in ('requested', 'confirmed', 'cancelled', 'completed', 'missed')),
  cancel_reason        text check (cancel_reason is null or char_length(cancel_reason) <= 300),
  rescheduled_count    integer not null default 0,
  requested_by         uuid,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid,
  updated_by           uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, case_id) references public.pastoral_cases (organization_id, id),
  check (ends_at is null or starts_at is null or (ends_at > starts_at and ends_at <= starts_at + interval '8 hours')),
  check (status in ('requested', 'cancelled') or (starts_at is not null and ends_at is not null and counselor_profile_id is not null))
);
create index counseling_appointments_counselor_idx on public.counseling_appointments (counselor_profile_id, starts_at);
create index counseling_appointments_person_idx on public.counseling_appointments (person_id);
create index counseling_appointments_branch_idx on public.counseling_appointments (branch_id, status);
create index counseling_appointments_org_branch_idx on public.counseling_appointments (organization_id, branch_id);
create index counseling_appointments_case_idx on public.counseling_appointments (case_id) where case_id is not null;

create table public.counseling_appointment_notes (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  appointment_id  uuid not null,
  body            text not null check (char_length(btrim(body)) between 1 and 8000),
  author_id       uuid not null default auth.uid(),
  created_at      timestamptz not null default now(),
  foreign key (organization_id, appointment_id) references public.counseling_appointments (organization_id, id)
);
create index counseling_appointment_notes_appointment_idx on public.counseling_appointment_notes (appointment_id, created_at);
create index counseling_appointment_notes_org_idx on public.counseling_appointment_notes (organization_id);

create table public.counselor_availability (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  profile_id      uuid not null references public.profiles (id),
  weekday         integer not null check (weekday between 0 and 6),
  starts          time not null,
  ends            time not null,
  mode            text not null default 'in_person' check (mode in ('in_person', 'online', 'both')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  check (ends > starts)
);
create index counselor_availability_profile_idx on public.counselor_availability (profile_id, weekday);
create index counselor_availability_org_branch_idx on public.counselor_availability (organization_id, branch_id);

-- ---------------------------------------------------------------------------
-- The trail. Written by the database only; nobody edits or deletes it.
-- ---------------------------------------------------------------------------
create trigger pastoral_events_append_only before update or delete on public.pastoral_events
  for each row execute function app.append_only();
create trigger pastoral_events_no_truncate before truncate on public.pastoral_events
  for each statement execute function app.append_only();
create trigger pastoral_case_notes_append_only before update or delete on public.pastoral_case_notes
  for each row execute function app.append_only();
create trigger counseling_appointment_notes_append_only before update or delete on public.counseling_appointment_notes
  for each row execute function app.append_only();

create function app.care_event(p_org uuid, p_type text, p_id uuid, p_action text, p_detail text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.pastoral_events (organization_id, subject_type, subject_id, action, detail, actor_profile_id)
  values (p_org, p_type, p_id, p_action, left(p_detail, 300), (select auth.uid()))
$$;
revoke all on function app.care_event(uuid, text, uuid, text, text) from public;

-- ---------------------------------------------------------------------------
-- Who may see a case: its lead and the people the lead named, while they still
-- hold the counsellor's permission at that branch. Nothing else.
-- ---------------------------------------------------------------------------
create function app.can_access_case(p_case_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pastoral_cases c
    where c.id = p_case_id
      and app.is_active()
      and app.has_permission('care.cases.open', c.organization_id, c.branch_id)
      and (c.lead_profile_id = (select auth.uid())
           or exists (select 1 from public.pastoral_case_access a
                      where a.case_id = c.id and a.profile_id = (select auth.uid()) and a.revoked_at is null))
  )
$$;
grant execute on function app.can_access_case(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Prayer requests: guard
-- ---------------------------------------------------------------------------
create function app.guard_prayer_request() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_api boolean := current_setting('role', true) in ('authenticated', 'anon');
  v_fn boolean := coalesce(current_setting('app.care_fn', true), '') = 'on';
  v_uid uuid := (select auth.uid());
  v_staff boolean;
begin
  if tg_op = 'INSERT' then
    if v_api and not app._module_enabled(new.organization_id, 'pastoral') then
      raise exception 'pastoral care is not part of this church''s plan' using errcode = '42501';
    end if;
    if new.person_id is not null then
      new.branch_id := app.person_branch(new.person_id);
      if new.branch_id is null then raise exception 'unknown person' using errcode = '23503'; end if;
    end if;
    if v_api then
      new.submitted_by := v_uid;
      new.status := 'submitted'; new.assigned_profile_id := null; new.assigned_at := null;
      new.outcome_note := null; new.closed_at := null; new.follow_up_on := null;
      if new.person_id = any (app.my_person_ids()) then
        new.source := 'portal'; new.requester_name := null;
      else
        if new.source = 'portal' then new.source := 'staff'; end if;
      end if;
    end if;
    return new;
  end if;

  if v_api and (new.person_id, new.branch_id, new.submitted_by, new.source, new.created_at)
       is distinct from (old.person_id, old.branch_id, old.submitted_by, old.source, old.created_at) then
    raise exception 'a prayer request keeps its author and its branch' using errcode = '42501';
  end if;
  if v_api and not v_fn and new.assigned_profile_id is distinct from old.assigned_profile_id then
    raise exception 'a request is assigned through assign_prayer_request' using errcode = '42501';
  end if;
  if v_api and not v_fn then
    v_staff := old.assigned_profile_id = v_uid
               or (old.confidentiality <> 'private' and app.has_permission('care.prayer.manage', old.organization_id, old.branch_id));
    if not coalesce(v_staff, false) then
      -- the author: may withdraw (close) their request, nothing else
      if new.status <> 'closed'
         or (to_jsonb(new) - array['status', 'closed_at', 'updated_at', 'updated_by'])
              <> (to_jsonb(old) - array['status', 'closed_at', 'updated_at', 'updated_by']) then
        raise exception 'the author of a request can only withdraw it' using errcode = '42501';
      end if;
    elsif (new.title, new.description, new.requester_name) is distinct from (old.title, old.description, old.requester_name) then
      raise exception 'the words of a request belong to its author' using errcode = '42501';
    end if;
  end if;
  if new.status is distinct from old.status then
    new.closed_at := case when new.status in ('resolved', 'closed') then now() end;
    perform app.care_event(new.organization_id, 'prayer', new.id, 'status', old.status || ' -> ' || new.status);
  end if;
  return new;
end $$;
create trigger prayer_requests_guard before insert or update on public.prayer_requests
  for each row execute function app.guard_prayer_request();
create function app.log_prayer_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.care_event(new.organization_id, 'prayer', new.id, 'submitted', new.source);
  return null;
end $$;
create trigger prayer_requests_created after insert on public.prayer_requests
  for each row execute function app.log_prayer_created();

-- ---------------------------------------------------------------------------
-- Appointments: guard
-- ---------------------------------------------------------------------------
create function app.guard_appointment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_api boolean := current_setting('role', true) in ('authenticated', 'anon');
  v_uid uuid := (select auth.uid());
  v_counselor boolean;
begin
  if tg_op = 'INSERT' then
    new.branch_id := app.person_branch(new.person_id);
    if new.branch_id is null then raise exception 'unknown person' using errcode = '23503'; end if;
    if v_api and not app._module_enabled(new.organization_id, 'pastoral') then
      raise exception 'pastoral care is not part of this church''s plan' using errcode = '42501';
    end if;
    if v_api then
      new.requested_by := v_uid; new.rescheduled_count := 0; new.cancel_reason := null;
      v_counselor := app.has_permission('care.appointments.manage', new.organization_id, new.branch_id);
      if not v_counselor then
        -- a member's request: no time is binding until a counsellor confirms
        new.status := 'requested'; new.case_id := null; new.location := null; new.meeting_link := null;
      else
        new.counselor_profile_id := coalesce(new.counselor_profile_id, v_uid);
        if new.counselor_profile_id <> v_uid then
          raise exception 'a counsellor books in their own name' using errcode = '42501';
        end if;
        if new.status not in ('requested', 'confirmed') then new.status := 'confirmed'; end if;
      end if;
    end if;
  else
    if v_api and (new.person_id, new.branch_id, new.requested_by) is distinct from (old.person_id, old.branch_id, old.requested_by) then
      raise exception 'an appointment keeps its person' using errcode = '42501';
    end if;
    if v_api then
      v_counselor := app.has_permission('care.appointments.manage', old.organization_id, old.branch_id)
                     and (old.counselor_profile_id = v_uid or old.counselor_profile_id is null);
      if v_counselor then
        if new.counselor_profile_id is distinct from old.counselor_profile_id and new.counselor_profile_id is distinct from v_uid then
          raise exception 'a counsellor takes a request in their own name' using errcode = '42501';
        end if;
      else
        -- the member: may cancel, nothing else
        if new.status <> 'cancelled' or old.status not in ('requested', 'confirmed')
           or (to_jsonb(new) - array['status', 'cancel_reason', 'updated_at', 'updated_by'])
                <> (to_jsonb(old) - array['status', 'cancel_reason', 'updated_at', 'updated_by']) then
          raise exception 'a member can only cancel their appointment' using errcode = '42501';
        end if;
      end if;
    end if;
    if new.status = 'confirmed' and old.status = 'confirmed' and (new.starts_at, new.ends_at) is distinct from (old.starts_at, old.ends_at) then
      new.rescheduled_count := old.rescheduled_count + 1;
      perform app.care_event(new.organization_id, 'appointment', new.id, 'rescheduled');
    end if;
    if new.status is distinct from old.status then
      perform app.care_event(new.organization_id, 'appointment', new.id, 'status', old.status || ' -> ' || new.status);
    end if;
  end if;
  if new.case_id is not null and (tg_op = 'INSERT' or new.case_id is distinct from old.case_id) then
    if v_api and not app.can_access_case(new.case_id) then
      raise exception 'case not found or not allowed' using errcode = '42501';
    end if;
    if not exists (select 1 from public.pastoral_cases c where c.id = new.case_id and c.person_id = new.person_id) then
      raise exception 'this case belongs to someone else' using errcode = '23514';
    end if;
  end if;
  if new.status = 'confirmed' then
    perform pg_advisory_xact_lock(hashtextextended(new.counselor_profile_id::text, 0));
    if exists (select 1 from public.counseling_appointments a
               where a.counselor_profile_id = new.counselor_profile_id and a.status = 'confirmed' and a.id <> new.id
                 and a.starts_at < new.ends_at and a.ends_at > new.starts_at) then
      raise exception 'this counsellor already has an appointment at that time' using errcode = '23P01';
    end if;
  end if;
  return new;
end $$;
create trigger counseling_appointments_guard before insert or update on public.counseling_appointments
  for each row execute function app.guard_appointment();
create function app.log_appointment_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.care_event(new.organization_id, 'appointment', new.id, 'created', new.status);
  return null;
end $$;
create trigger counseling_appointments_created after insert on public.counseling_appointments
  for each row execute function app.log_appointment_created();

create trigger pastoral_cases_lock_tenant before update on public.pastoral_cases for each row execute function app.lock_tenant_key();
create trigger pastoral_case_access_lock_tenant before update on public.pastoral_case_access for each row execute function app.lock_tenant_key();
create trigger pastoral_case_notes_lock_tenant before update on public.pastoral_case_notes for each row execute function app.lock_tenant_key();
create trigger pastoral_events_lock_tenant before update on public.pastoral_events for each row execute function app.lock_tenant_key();
create trigger counseling_appointment_notes_lock_tenant before update on public.counseling_appointment_notes for each row execute function app.lock_tenant_key();
create trigger prayer_requests_lock_tenant before update on public.prayer_requests for each row execute function app.lock_tenant_key();
create trigger counseling_appointments_lock_tenant before update on public.counseling_appointments for each row execute function app.lock_tenant_key();
create trigger counselor_availability_lock_tenant before update on public.counselor_availability for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.prayer_requests for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.counseling_appointments for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.counselor_availability for each row execute function app.stamp();

-- ---------------------------------------------------------------------------
-- Grants and row-level security
-- ---------------------------------------------------------------------------
grant all on public.prayer_requests, public.pastoral_cases, public.pastoral_case_access, public.pastoral_case_notes,
  public.pastoral_events, public.counseling_appointments, public.counseling_appointment_notes, public.counselor_availability to service_role;
grant select, insert, update on public.prayer_requests, public.counseling_appointments to authenticated;
grant select on public.pastoral_cases, public.pastoral_case_access to authenticated;
grant select, insert on public.counseling_appointment_notes to authenticated;
grant select, insert, update, delete on public.counselor_availability to authenticated;
-- pastoral_case_notes and pastoral_events: no grant at all. They are read through read_pastoral_case().

alter table public.prayer_requests enable row level security;
alter table public.pastoral_cases enable row level security;
alter table public.pastoral_case_access enable row level security;
alter table public.pastoral_case_notes enable row level security;
alter table public.pastoral_events enable row level security;
alter table public.counseling_appointments enable row level security;
alter table public.counseling_appointment_notes enable row level security;
alter table public.counselor_availability enable row level security;

create policy prayer_requests_select on public.prayer_requests for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (person_id = any ((select app.my_person_ids())::uuid[])
              or assigned_profile_id = (select auth.uid())
              or (confidentiality <> 'private' and branch_id = any ((select app.branch_ids('care.prayer.manage'))::uuid[]))));
create policy prayer_requests_insert on public.prayer_requests for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and (person_id = any ((select app.my_person_ids())::uuid[])
                   or branch_id = any ((select app.branch_ids('care.prayer.manage'))::uuid[])));
create policy prayer_requests_update on public.prayer_requests for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (person_id = any ((select app.my_person_ids())::uuid[])
              or assigned_profile_id = (select auth.uid())
              or (confidentiality <> 'private' and branch_id = any ((select app.branch_ids('care.prayer.manage'))::uuid[]))))
  with check (organization_id = any ((select app.org_ids())::uuid[]));

create policy pastoral_cases_select on public.pastoral_cases for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and app.can_access_case(id));
create policy pastoral_case_access_select on public.pastoral_case_access for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and app.can_access_case(case_id));

-- Closed doors, stated as policies so that nobody opens them by a stray grant.
create policy pastoral_case_notes_closed on public.pastoral_case_notes for select to authenticated using (false);
create policy pastoral_events_closed on public.pastoral_events for select to authenticated using (false);

create policy counseling_appointments_select on public.counseling_appointments for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (person_id = any ((select app.my_person_ids())::uuid[])
              or counselor_profile_id = (select auth.uid())
              or (counselor_profile_id is null and branch_id = any ((select app.branch_ids('care.appointments.manage'))::uuid[]))));
create policy counseling_appointments_insert on public.counseling_appointments for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and (person_id = any ((select app.my_person_ids())::uuid[])
                   or branch_id = any ((select app.branch_ids('care.appointments.manage'))::uuid[])));
create policy counseling_appointments_update on public.counseling_appointments for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (person_id = any ((select app.my_person_ids())::uuid[])
              or counselor_profile_id = (select auth.uid())
              or (counselor_profile_id is null and branch_id = any ((select app.branch_ids('care.appointments.manage'))::uuid[]))))
  with check (organization_id = any ((select app.org_ids())::uuid[]));

create policy counseling_appointment_notes_select on public.counseling_appointment_notes for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.counseling_appointments a
                     where a.id = appointment_id and a.counselor_profile_id = (select auth.uid())
                       and a.branch_id = any ((select app.branch_ids('care.appointments.manage'))::uuid[])));
create policy counseling_appointment_notes_insert on public.counseling_appointment_notes for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and author_id = (select auth.uid())
              and exists (select 1 from public.counseling_appointments a
                          where a.id = appointment_id and a.counselor_profile_id = (select auth.uid())
                            and a.branch_id = any ((select app.branch_ids('care.appointments.manage'))::uuid[])));

create policy counselor_availability_select on public.counselor_availability for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]));
create policy counselor_availability_write on public.counselor_availability for all to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and profile_id = (select auth.uid())
         and branch_id = any ((select app.branch_ids('care.appointments.manage'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and profile_id = (select auth.uid())
         and branch_id = any ((select app.branch_ids('care.appointments.manage'))::uuid[]));

-- ---------------------------------------------------------------------------
-- Prayer request routing
-- ---------------------------------------------------------------------------
-- Private requests waiting for a pastor: the triage team sees THAT one exists
-- (branch, category, date), never who wrote it nor what it says.
create function public.prayer_triage(p_organization_id uuid)
returns table (request_id uuid, branch_id uuid, category text, preferred_follow_up text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.branch_id, r.category, r.preferred_follow_up, r.created_at
  from public.prayer_requests r
  where r.organization_id = p_organization_id and app.is_active()
    and r.confidentiality = 'private' and r.assigned_profile_id is null and r.status in ('submitted', 'under_review')
    and r.branch_id = any (app.branch_ids('care.prayer.manage'))
  order by r.created_at
$$;

create function public.assign_prayer_request(p_request_id uuid, p_profile_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_request public.prayer_requests;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select * into v_request from public.prayer_requests r where r.id = p_request_id for update;
  if v_request.id is null or not app.has_permission('care.prayer.manage', v_request.organization_id, v_request.branch_id) then
    raise exception 'request not found or not allowed' using errcode = '42501';
  end if;
  if v_request.status in ('resolved', 'closed') then
    raise exception 'this request is closed' using errcode = '23514';
  end if;
  if v_request.confidentiality = 'private' and v_request.assigned_profile_id is not null
     and v_request.assigned_profile_id <> (select auth.uid()) then
    raise exception 'a private request is passed on by the pastor who holds it' using errcode = '42501';
  end if;
  if not app.profile_has_permission(p_profile_id, 'care.prayer.manage', v_request.organization_id, v_request.branch_id) then
    raise exception 'this person does not serve in pastoral care at that branch' using errcode = '23514';
  end if;
  perform set_config('app.care_fn', 'on', true);
  update public.prayer_requests
  set assigned_profile_id = p_profile_id, assigned_at = now(),
      status = case when status in ('submitted', 'under_review') then 'assigned' else status end
  where id = p_request_id;
  perform set_config('app.care_fn', '', true);
  perform app.care_event(v_request.organization_id, 'prayer', p_request_id, 'assigned');
end $$;

-- ---------------------------------------------------------------------------
-- Cases: every write goes through these functions
-- ---------------------------------------------------------------------------
create function public.open_pastoral_case(
  p_person_id uuid, p_category text default 'other', p_summary text default null,
  p_classification text default 'confidential', p_prayer_request_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_person public.persons; v_id uuid := gen_random_uuid(); v_n integer;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select * into v_person from public.persons p where p.id = p_person_id and p.archived_at is null;
  if v_person.id is null or not app.has_permission('care.cases.open', v_person.organization_id, v_person.primary_branch_id) then
    raise exception 'person not found or not allowed' using errcode = '42501';
  end if;
  if p_prayer_request_id is not null and not exists (
       select 1 from public.prayer_requests r
       where r.id = p_prayer_request_id and r.person_id = p_person_id and r.assigned_profile_id = (select auth.uid())) then
    raise exception 'a case is opened from a request assigned to you, for the same person' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pastoral_case:' || v_person.organization_id::text, 0));
  select count(*) + 1 into v_n from public.pastoral_cases c where c.organization_id = v_person.organization_id;
  insert into public.pastoral_cases (id, organization_id, branch_id, reference, person_id, lead_profile_id, category, classification, summary, prayer_request_id)
  values (v_id, v_person.organization_id, v_person.primary_branch_id, 'PC-' || lpad(v_n::text, 5, '0'), p_person_id, (select auth.uid()),
          p_category, p_classification, nullif(btrim(p_summary), ''), p_prayer_request_id);
  perform app.care_event(v_person.organization_id, 'case', v_id, 'opened');
  return v_id;
end $$;

-- Reading a case writes the access log (once per reader and per hour).
create function public.read_pastoral_case(p_case_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_case public.pastoral_cases; v_notes boolean; v_result jsonb;
begin
  if not app.can_access_case(p_case_id) then
    raise exception 'case not found or not allowed' using errcode = '42501';
  end if;
  select * into v_case from public.pastoral_cases c where c.id = p_case_id;
  -- highly confidential: the notes are for the lead alone
  v_notes := v_case.classification = 'confidential' or v_case.lead_profile_id = (select auth.uid());
  if not exists (select 1 from public.pastoral_events e
                 where e.subject_type = 'case' and e.subject_id = p_case_id and e.action = 'viewed'
                   and e.actor_profile_id = (select auth.uid()) and e.occurred_at > now() - interval '1 hour') then
    perform app.care_event(v_case.organization_id, 'case', p_case_id, 'viewed');
  end if;
  select jsonb_build_object(
    'case', to_jsonb(v_case),
    'person', (select jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name) from public.persons p where p.id = v_case.person_id),
    'is_lead', v_case.lead_profile_id = (select auth.uid()),
    'notes_visible', v_notes,
    'notes', case when v_notes then coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'body', n.body, 'author_id', n.author_id, 'created_at', n.created_at) order by n.created_at desc)
                                              from public.pastoral_case_notes n where n.case_id = p_case_id), '[]'::jsonb) else '[]'::jsonb end,
    'access', coalesce((select jsonb_agg(jsonb_build_object('profile_id', a.profile_id, 'granted_at', a.granted_at) order by a.granted_at)
                        from public.pastoral_case_access a where a.case_id = p_case_id and a.revoked_at is null), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('action', e.action, 'detail', e.detail, 'actor_profile_id', e.actor_profile_id, 'occurred_at', e.occurred_at) order by e.occurred_at desc)
                        from (select * from public.pastoral_events e where e.subject_type = 'case' and e.subject_id = p_case_id order by e.occurred_at desc limit 100) e), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;

create function public.add_case_note(p_case_id uuid, p_kind text, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_case public.pastoral_cases; v_id uuid;
begin
  if not app.can_access_case(p_case_id) then
    raise exception 'case not found or not allowed' using errcode = '42501';
  end if;
  select * into v_case from public.pastoral_cases c where c.id = p_case_id;
  if v_case.classification = 'highly_confidential' and v_case.lead_profile_id <> (select auth.uid()) then
    raise exception 'only the lead writes in a highly confidential case' using errcode = '42501';
  end if;
  if v_case.status = 'closed' then
    raise exception 'this case is closed' using errcode = '23514';
  end if;
  insert into public.pastoral_case_notes (organization_id, case_id, kind, body, author_id)
  values (v_case.organization_id, p_case_id, p_kind, p_body, (select auth.uid())) returning id into v_id;
  perform app.care_event(v_case.organization_id, 'case', p_case_id, 'note_added', p_kind);
  return v_id;
end $$;

create function public.update_pastoral_case(p_case_id uuid, p_status text, p_next_follow_up_on date default null, p_summary text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_case public.pastoral_cases;
begin
  if not app.can_access_case(p_case_id) then
    raise exception 'case not found or not allowed' using errcode = '42501';
  end if;
  select * into v_case from public.pastoral_cases c where c.id = p_case_id for update;
  if v_case.lead_profile_id <> (select auth.uid()) then
    raise exception 'only the lead changes the state of a case' using errcode = '42501';
  end if;
  update public.pastoral_cases
  set status = p_status, next_follow_up_on = p_next_follow_up_on,
      summary = coalesce(nullif(btrim(p_summary), ''), summary),
      closed_at = case when p_status in ('resolved', 'closed') then coalesce(closed_at, now()) end,
      updated_at = now()
  where id = p_case_id;
  if p_status is distinct from v_case.status then
    perform app.care_event(v_case.organization_id, 'case', p_case_id, 'status', v_case.status || ' -> ' || p_status);
  end if;
end $$;

create function public.set_case_access(p_case_id uuid, p_profile_id uuid, p_grant boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_case public.pastoral_cases;
begin
  select * into v_case from public.pastoral_cases c where c.id = p_case_id for update;
  if v_case.id is null or not app.can_access_case(p_case_id) or v_case.lead_profile_id <> (select auth.uid()) then
    raise exception 'only the lead of a case decides who else reads it' using errcode = '42501';
  end if;
  if p_grant then
    if p_profile_id = v_case.lead_profile_id then return; end if;
    if not app.profile_has_permission(p_profile_id, 'care.cases.open', v_case.organization_id, v_case.branch_id) then
      raise exception 'this person is not a pastor or counsellor at that branch' using errcode = '23514';
    end if;
    insert into public.pastoral_case_access (organization_id, case_id, profile_id, granted_by)
    values (v_case.organization_id, p_case_id, p_profile_id, (select auth.uid()))
    on conflict do nothing;
    perform app.care_event(v_case.organization_id, 'case', p_case_id, 'access_granted', p_profile_id::text);
  else
    update public.pastoral_case_access set revoked_at = now(), revoked_by = (select auth.uid())
    where case_id = p_case_id and profile_id = p_profile_id and revoked_at is null;
    perform app.care_event(v_case.organization_id, 'case', p_case_id, 'access_revoked', p_profile_id::text);
  end if;
end $$;

-- Handing a case over: by its lead, or — when the lead has left — by someone
-- holding care.cases.reassign, who gains no access by doing so and sees
-- nothing but the reference they were given.
create function public.reassign_pastoral_case(p_case_id uuid, p_new_lead uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_case public.pastoral_cases;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select * into v_case from public.pastoral_cases c where c.id = p_case_id for update;
  if v_case.id is null
     or not ((v_case.lead_profile_id = (select auth.uid()) and app.can_access_case(p_case_id))
             or app.has_permission('care.cases.reassign', v_case.organization_id, v_case.branch_id)) then
    raise exception 'case not found or not allowed' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'a reason is required' using errcode = '23514';
  end if;
  if not app.profile_has_permission(p_new_lead, 'care.cases.open', v_case.organization_id, v_case.branch_id) then
    raise exception 'this person is not a pastor or counsellor at that branch' using errcode = '23514';
  end if;
  update public.pastoral_cases set lead_profile_id = p_new_lead, updated_at = now() where id = p_case_id;
  update public.pastoral_case_access set revoked_at = now(), revoked_by = (select auth.uid())
  where case_id = p_case_id and profile_id = p_new_lead and revoked_at is null;
  perform app.care_event(v_case.organization_id, 'case', p_case_id, 'reassigned', btrim(p_reason));
end $$;

-- For care.cases.reassign: the cases of a branch as references only (no person,
-- no category, no summary), so a case whose lead has left can be handed over.
create function public.case_register(p_organization_id uuid)
returns table (case_id uuid, reference text, branch_id uuid, lead_profile_id uuid, status text, opened_at timestamptz, lead_active boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.reference, c.branch_id, c.lead_profile_id, c.status, c.opened_at,
         app.profile_has_permission(c.lead_profile_id, 'care.cases.open', c.organization_id, c.branch_id)
  from public.pastoral_cases c
  where c.organization_id = p_organization_id and app.is_active()
    and c.branch_id = any (app.branch_ids('care.cases.reassign'))
  order by c.opened_at desc
$$;

-- Pastors and counsellors of a branch, for the pickers (name only).
create function public.care_team(p_organization_id uuid, p_branch_id uuid)
returns table (profile_id uuid, display_name text, cases boolean, prayer boolean, appointments boolean)
language sql stable security definer set search_path = '' as $$
  select pr.id,
         coalesce(nullif(btrim(pr.display_name), ''),
                  (select p.first_name || ' ' || p.last_name from public.persons p
                   where p.profile_id = pr.id and p.organization_id = p_organization_id and p.archived_at is null limit 1),
                  '—'),
         app.profile_has_permission(pr.id, 'care.cases.open', p_organization_id, p_branch_id),
         app.profile_has_permission(pr.id, 'care.prayer.manage', p_organization_id, p_branch_id),
         app.profile_has_permission(pr.id, 'care.appointments.manage', p_organization_id, p_branch_id)
  from public.profiles pr
  where p_organization_id = any (app.org_ids()) and app.is_active()
    and exists (select 1 from public.role_assignments ra where ra.profile_id = pr.id and ra.organization_id = p_organization_id and ra.revoked_at is null)
    and (app.profile_has_permission(pr.id, 'care.cases.open', p_organization_id, p_branch_id)
         or app.profile_has_permission(pr.id, 'care.prayer.manage', p_organization_id, p_branch_id)
         or app.profile_has_permission(pr.id, 'care.appointments.manage', p_organization_id, p_branch_id))
  order by 2
$$;

revoke all on function public.prayer_triage(uuid), public.assign_prayer_request(uuid, uuid),
  public.open_pastoral_case(uuid, text, text, text, uuid), public.read_pastoral_case(uuid), public.add_case_note(uuid, text, text),
  public.update_pastoral_case(uuid, text, date, text), public.set_case_access(uuid, uuid, boolean),
  public.reassign_pastoral_case(uuid, uuid, text), public.case_register(uuid), public.care_team(uuid, uuid) from public, anon;
grant execute on function public.prayer_triage(uuid), public.assign_prayer_request(uuid, uuid),
  public.open_pastoral_case(uuid, text, text, text, uuid), public.read_pastoral_case(uuid), public.add_case_note(uuid, text, text),
  public.update_pastoral_case(uuid, text, date, text), public.set_case_access(uuid, uuid, boolean),
  public.reassign_pastoral_case(uuid, uuid, text), public.case_register(uuid), public.care_team(uuid, uuid) to authenticated;
