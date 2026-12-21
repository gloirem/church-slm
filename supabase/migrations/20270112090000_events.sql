-- Division 08 · Events & Experiences · 01 · tables, guards and read rules.
-- The website's events row stays the one event record. Everything the event team
-- needs around it (plan, approval, programme, team, budget, registrations, tickets,
-- check-in, fees, feedback) lives in ev_* tables keyed by that event.
-- Writes go through the functions of 20270112090100 only (flow guard below).

create table public.ev_settings (
  organization_id     uuid primary key references public.organizations (id),
  finance_account_id  uuid,
  public_registration boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid,
  updated_by          uuid,
  foreign key (organization_id, finance_account_id) references public.fin_accounts (organization_id, id)
);

create table public.ev_plans (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id),
  event_id               uuid not null unique,
  branch_id              uuid not null,
  ministry_id            uuid,
  kind                   text not null default 'other' check (kind in ('conference', 'retreat', 'crusade', 'concert', 'seminar', 'youth', 'children',
                                                                         'wedding', 'funeral', 'other')),
  organiser_name         text check (organiser_name is null or char_length(organiser_name) <= 120),
  expected_attendance    integer check (expected_attendance between 0 and 1000000),
  status                 text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'returned', 'cancelled', 'closed')),
  submitted_at           timestamptz,
  decided_by_name        text,
  decided_at             timestamptz,
  return_reason          text check (return_reason is null or char_length(return_reason) <= 500),
  registration_mode      text not null default 'none' check (registration_mode in ('none', 'members', 'open')),
  registration_opens_at  timestamptz,
  registration_closes_at timestamptz,
  capacity               integer check (capacity between 1 and 1000000),
  waitlist               boolean not null default true,
  max_guests             integer not null default 0 check (max_guests between 0 and 10),
  fee_amount             numeric(14, 2) not null default 0 check (fee_amount >= 0 and fee_amount <= 100000000),
  fee_currency           text not null default 'USD' check (fee_currency in ('USD', 'CDF')),
  session_id             uuid,
  fin_project_id         uuid,
  summary                text check (summary is null or char_length(summary) <= 3000),
  closed_at              timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  created_by             uuid,
  updated_by             uuid,
  unique (organization_id, id),
  foreign key (organization_id, event_id) references public.events (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (organization_id, session_id) references public.attendance_sessions (organization_id, id),
  foreign key (organization_id, fin_project_id) references public.fin_projects (organization_id, id),
  check (registration_closes_at is null or registration_opens_at is null or registration_closes_at > registration_opens_at),
  check (status <> 'returned' or return_reason is not null)
);
create index ev_plans_org_idx on public.ev_plans (organization_id, status);
create index ev_plans_branch_idx on public.ev_plans (branch_id);
create index ev_plans_ministry_idx on public.ev_plans (ministry_id) where ministry_id is not null;

create table public.ev_programme (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  plan_id          uuid not null,
  starts_at        timestamptz,
  title            text not null check (char_length(btrim(title)) between 1 and 160),
  speaker          text check (speaker is null or char_length(speaker) <= 120),
  note             text check (note is null or char_length(note) <= 300),
  sort_order       integer not null default 0,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, plan_id) references public.ev_plans (organization_id, id) on delete cascade
);
create index ev_programme_plan_idx on public.ev_programme (plan_id, sort_order);

create table public.ev_team (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  plan_id          uuid not null,
  person_id        uuid not null,
  role             text not null check (char_length(btrim(role)) between 2 and 80),
  status           text not null default 'invited' check (status in ('invited', 'accepted', 'declined')),
  answered_at      timestamptz,
  created_at       timestamptz not null default now(),
  unique (plan_id, person_id, role),
  foreign key (organization_id, plan_id) references public.ev_plans (organization_id, id) on delete cascade,
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index ev_team_person_idx on public.ev_team (person_id);

create table public.ev_budget_lines (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  plan_id          uuid not null,
  direction        text not null check (direction in ('in', 'out')),
  label            text not null check (char_length(btrim(label)) between 2 and 160),
  amount           numeric(14, 2) not null check (amount > 0 and amount <= 100000000),
  currency         text not null default 'USD' check (currency in ('USD', 'CDF')),
  created_at       timestamptz not null default now(),
  foreign key (organization_id, plan_id) references public.ev_plans (organization_id, id) on delete cascade
);
create index ev_budget_lines_plan_idx on public.ev_budget_lines (plan_id);

create table public.ev_registrations (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id),
  plan_id            uuid not null,
  branch_id          uuid not null,
  person_id          uuid,
  profile_id         uuid references public.profiles (id),
  first_name         text not null check (char_length(btrim(first_name)) between 1 and 80),
  last_name          text not null check (char_length(btrim(last_name)) between 1 and 80),
  phone              text check (phone is null or char_length(phone) <= 40),
  email              text check (email is null or char_length(email) <= 200),
  guests             integer not null default 0 check (guests between 0 and 10),
  source             text not null check (source in ('member', 'public', 'staff')),
  status             text not null default 'registered' check (status in ('registered', 'waitlisted', 'cancelled')),
  ticket_code        text not null unique check (ticket_code ~ '^[A-HJ-NP-Z2-9]{12}$'),
  consent_contact    boolean not null default false,
  policy_version     text,
  checked_in_at      timestamptz,
  checked_in_by_name text,
  reminded_at        timestamptz,
  ticket_sent_at     timestamptz,
  cancelled_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  unique (organization_id, id),
  foreign key (organization_id, plan_id) references public.ev_plans (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  check (person_id is not null or email is not null or phone is not null),
  check (checked_in_at is null or status = 'registered'),
  check ((status = 'cancelled') = (cancelled_at is not null))
);
create unique index ev_registrations_person_idx on public.ev_registrations (plan_id, person_id) where person_id is not null and status <> 'cancelled';
create unique index ev_registrations_email_idx on public.ev_registrations (plan_id, lower(email)) where person_id is null and email is not null and status <> 'cancelled';
create unique index ev_registrations_phone_idx on public.ev_registrations (plan_id, regexp_replace(phone, '[^0-9]', '', 'g'))
  where person_id is null and phone is not null and status <> 'cancelled';
create index ev_registrations_plan_idx on public.ev_registrations (plan_id, status, created_at);
create index ev_registrations_profile_idx on public.ev_registrations (profile_id) where profile_id is not null;
create index ev_registrations_branch_idx on public.ev_registrations (organization_id, branch_id);

create table public.ev_payments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  registration_id  uuid not null,
  fin_entry_id     uuid not null unique,
  receipt_number   text not null check (receipt_number ~ '^EVR-[0-9]{4}-[0-9]{5}$'),
  amount           numeric(14, 2) not null check (amount > 0),
  currency         text not null check (currency in ('USD', 'CDF')),
  received_on      date not null,
  method           text not null check (method in ('cash', 'mobile_money', 'bank', 'other')),
  reference        text check (reference is null or char_length(reference) <= 120),
  received_by_name text,
  fin_status       text not null default 'pending' check (fin_status in ('pending', 'validated', 'rejected')),
  created_at       timestamptz not null default now(),
  unique (organization_id, receipt_number),
  foreign key (organization_id, registration_id) references public.ev_registrations (organization_id, id),
  foreign key (organization_id, fin_entry_id) references public.fin_entries (organization_id, id)
);
create index ev_payments_registration_idx on public.ev_payments (registration_id);

create table public.ev_feedback (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  plan_id          uuid not null,
  registration_id  uuid not null unique,
  rating           integer not null check (rating between 1 and 5),
  comment          text check (comment is null or char_length(comment) <= 1000),
  created_at       timestamptz not null default now(),
  foreign key (organization_id, plan_id) references public.ev_plans (organization_id, id),
  foreign key (organization_id, registration_id) references public.ev_registrations (organization_id, id)
);
create index ev_feedback_plan_idx on public.ev_feedback (plan_id);

-- Room bookings and operational tasks (Division 02) made for an event point back to it.
alter table public.resource_bookings add column event_id uuid;
alter table public.resource_bookings add constraint resource_bookings_event_fk
  foreign key (organization_id, event_id) references public.events (organization_id, id);
create index resource_bookings_event_idx on public.resource_bookings (event_id) where event_id is not null;
alter table public.operational_tasks add column event_id uuid;
alter table public.operational_tasks add constraint operational_tasks_event_fk
  foreign key (organization_id, event_id) references public.events (organization_id, id);
create index operational_tasks_event_idx on public.operational_tasks (event_id) where event_id is not null;

alter table public.ev_settings enable row level security;
alter table public.ev_plans enable row level security;
alter table public.ev_programme enable row level security;
alter table public.ev_team enable row level security;
alter table public.ev_budget_lines enable row level security;
alter table public.ev_registrations enable row level security;
alter table public.ev_payments enable row level security;
alter table public.ev_feedback enable row level security;

grant all on public.ev_settings, public.ev_plans, public.ev_programme, public.ev_team, public.ev_budget_lines, public.ev_registrations,
  public.ev_payments, public.ev_feedback to service_role;
grant select on public.ev_settings, public.ev_plans, public.ev_programme, public.ev_team, public.ev_budget_lines, public.ev_registrations,
  public.ev_payments, public.ev_feedback to authenticated;

create trigger ev_settings_lock_tenant before update on public.ev_settings for each row execute function app.lock_tenant_key();
create trigger ev_plans_lock_tenant before update on public.ev_plans for each row execute function app.lock_tenant_key();
create trigger ev_programme_lock_tenant before update on public.ev_programme for each row execute function app.lock_tenant_key();
create trigger ev_team_lock_tenant before update on public.ev_team for each row execute function app.lock_tenant_key();
create trigger ev_budget_lines_lock_tenant before update on public.ev_budget_lines for each row execute function app.lock_tenant_key();
create trigger ev_registrations_lock_tenant before update on public.ev_registrations for each row execute function app.lock_tenant_key();
create trigger ev_payments_lock_tenant before update on public.ev_payments for each row execute function app.lock_tenant_key();
create trigger ev_feedback_lock_tenant before update on public.ev_feedback for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.ev_settings for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.ev_plans for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.ev_registrations for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.ev_settings for each row execute function app.audit();
create trigger audit after insert or update or delete on public.ev_plans for each row execute function app.audit();
create trigger audit after insert or update or delete on public.ev_budget_lines for each row execute function app.audit();
create trigger audit after insert or update or delete on public.ev_registrations for each row execute function app.audit('phone', 'email');
create trigger audit after insert or update or delete on public.ev_payments for each row execute function app.audit();
create trigger ev_payments_append_only before delete on public.ev_payments for each row execute function app.append_only();

-- Every change goes through the functions; a direct API write is refused.
create function app.ev_flow_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.ev_flow', true), '') <> 'on' then
    raise exception 'this record changes through its own actions' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger ev_settings_guard before insert or update or delete on public.ev_settings for each row execute function app.ev_flow_guard();
create trigger ev_plans_guard before insert or update or delete on public.ev_plans for each row execute function app.ev_flow_guard();
create trigger ev_programme_guard before insert or update or delete on public.ev_programme for each row execute function app.ev_flow_guard();
create trigger ev_team_guard before insert or update or delete on public.ev_team for each row execute function app.ev_flow_guard();
create trigger ev_budget_lines_guard before insert or update or delete on public.ev_budget_lines for each row execute function app.ev_flow_guard();
create trigger ev_registrations_guard before insert or update or delete on public.ev_registrations for each row execute function app.ev_flow_guard();
create trigger ev_payments_guard before insert or update or delete on public.ev_payments for each row execute function app.ev_flow_guard();
create trigger ev_feedback_guard before insert or update or delete on public.ev_feedback for each row execute function app.ev_flow_guard();
revoke all on function app.ev_flow_guard() from public;

create function app.ev_flow(p_on boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform set_config('app.ev_flow', case when p_on then 'on' else 'off' end, true);
end $$;
revoke all on function app.ev_flow(boolean) from public;

-- Who sees what.
--   staff: events.view / manage / approve / checkin covering the host branch
--   ministry leaders: plans of the ministries they lead
--   a person: their own registrations and team places
create function app.ev_staff_branch_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array(select unnest(app.branch_ids('events.view')) union select unnest(app.branch_ids('events.manage'))
               union select unnest(app.branch_ids('events.approve')) union select unnest(app.branch_ids('events.checkin')))
$$;
create function app.ev_visible_plan_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array(select p.id from public.ev_plans p
               where p.organization_id = any (app.org_ids()) and app.is_active()
                 and (p.branch_id = any (app.ev_staff_branch_ids()) or p.ministry_id = any (app.ministry_lead_ids())))
$$;
create function app.ev_can_manage(p_branch uuid, p_ministry uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active() and (p_branch = any (app.branch_ids('events.manage')) or (p_ministry is not null and p_ministry = any (app.ministry_lead_ids())))
$$;
-- A church-wide event (its website row has no branch) is approved at church level; a branch event by an approver of that branch.
create function app.ev_can_approve(p_org uuid, p_branch uuid, p_church_wide boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active() and case when p_church_wide then p_org = any (app.permission_org_ids('events.approve'))
                                  else p_branch = any (app.branch_ids('events.approve')) end
$$;
create function app.ev_can_check_in(p_branch uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active() and (p_branch = any (app.branch_ids('events.checkin')) or p_branch = any (app.branch_ids('events.manage')))
$$;
revoke all on function app.ev_staff_branch_ids(), app.ev_visible_plan_ids(), app.ev_can_manage(uuid, uuid), app.ev_can_approve(uuid, uuid, boolean),
  app.ev_can_check_in(uuid) from public;
grant execute on function app.ev_staff_branch_ids(), app.ev_visible_plan_ids(), app.ev_can_manage(uuid, uuid), app.ev_can_approve(uuid, uuid, boolean),
  app.ev_can_check_in(uuid) to authenticated;

create policy ev_settings_select on public.ev_settings for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and cardinality((select app.ev_staff_branch_ids())::uuid[]) > 0);
create policy ev_plans_select on public.ev_plans for select to authenticated
  using (id = any ((select app.ev_visible_plan_ids())::uuid[])
         or exists (select 1 from public.ev_team t where t.plan_id = ev_plans.id and t.person_id = any ((select app.my_person_ids())::uuid[])));
create policy ev_programme_select on public.ev_programme for select to authenticated
  using (plan_id = any ((select app.ev_visible_plan_ids())::uuid[])
         or exists (select 1 from public.ev_team t where t.plan_id = ev_programme.plan_id and t.person_id = any ((select app.my_person_ids())::uuid[])));
create policy ev_team_select on public.ev_team for select to authenticated
  using (plan_id = any ((select app.ev_visible_plan_ids())::uuid[]) or person_id = any ((select app.my_person_ids())::uuid[]));
create policy ev_budget_lines_select on public.ev_budget_lines for select to authenticated
  using (plan_id = any ((select app.ev_visible_plan_ids())::uuid[]));
create policy ev_registrations_select on public.ev_registrations for select to authenticated
  using (plan_id = any ((select app.ev_visible_plan_ids())::uuid[])
         or profile_id = (select auth.uid()) or person_id = any ((select app.my_person_ids())::uuid[]));
create policy ev_payments_select on public.ev_payments for select to authenticated
  using (exists (select 1 from public.ev_registrations r where r.id = ev_payments.registration_id));
create policy ev_feedback_select on public.ev_feedback for select to authenticated
  using (plan_id = any ((select app.ev_visible_plan_ids())::uuid[]));

-- The website row of an event is readable by the people of its plan: event staff, its team, its registrants.
create function app.ev_my_event_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array(select p.event_id from public.ev_plans p
               where p.id = any (app.ev_visible_plan_ids())
                  or exists (select 1 from public.ev_team t where t.plan_id = p.id and t.person_id = any (app.my_person_ids()))
                  or exists (select 1 from public.ev_registrations r where r.plan_id = p.id and r.status <> 'cancelled'
                               and (r.profile_id = (select auth.uid()) or r.person_id = any (app.my_person_ids()))))
$$;
revoke all on function app.ev_my_event_ids() from public;
grant execute on function app.ev_my_event_ids() to authenticated;
create policy events_ev_select on public.events for select to authenticated
  using (id = any ((select app.ev_my_event_ids())::uuid[]));
