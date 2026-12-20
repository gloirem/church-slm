-- EYANO Church OS · Division 06, Ministries & Departments.
-- Every ministry gets its own workspace: members and leadership (with history),
-- plan and objectives, calendar of activities and meetings (agenda, minutes,
-- decisions, actions, attendance), tasks, announcements, reports and a yearly
-- budget that is spent through the finance disbursement circuit.
-- Rights inside a ministry come from the person's role in it; the church's
-- leadership oversees every ministry through ministries.view / ministries.manage.

create table public.ministries (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid,
  code            text not null check (code ~ '^[a-z0-9_]{2,40}$'),
  name            text not null check (char_length(btrim(name)) between 1 and 120),
  kind            text not null default 'ministry' check (kind in ('ministry', 'department')),
  purpose         text check (purpose is null or char_length(purpose) <= 1000),
  status          text not null default 'active' check (status in ('active', 'archived')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, code),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id)
);

create table public.ministry_members (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null,
  person_id       uuid not null,
  role            text not null default 'member' check (role in ('leader', 'assistant', 'secretary', 'treasurer', 'coordinator', 'member', 'volunteer')),
  joined_on       date not null default current_date,
  left_on         date,
  left_reason     text check (left_reason is null or char_length(left_reason) <= 200),
  skills          text check (skills is null or char_length(skills) <= 300),
  availability    text check (availability is null or char_length(availability) <= 300),
  appointed_by    uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  check (left_on is null or left_on >= joined_on)
);
-- One current role per person and ministry; past rows are the appointment history.
create unique index ministry_members_current_idx on public.ministry_members (ministry_id, person_id) where left_on is null;
create index ministry_members_person_idx on public.ministry_members (person_id) where left_on is null;
create index ministry_members_org_idx on public.ministry_members (organization_id);

create table public.ministry_objectives (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  ministry_id      uuid not null,
  year             integer not null check (year between 2020 and 2100),
  period           text not null default 'year' check (period ~ '^(year|q[1-4]|m([1-9]|1[0-2]))$'),
  title            text not null check (char_length(btrim(title)) between 1 and 200),
  expected_outcome text check (expected_outcome is null or char_length(expected_outcome) <= 600),
  owner_person_id  uuid,
  progress         integer not null default 0 check (progress between 0 and 100),
  status           text not null default 'planned' check (status in ('planned', 'in_progress', 'achieved', 'not_achieved', 'cancelled')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (organization_id, owner_person_id) references public.persons (organization_id, id)
);
create index ministry_objectives_ministry_idx on public.ministry_objectives (ministry_id, year);
create index ministry_objectives_org_idx on public.ministry_objectives (organization_id);

create table public.ministry_activities (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null,
  kind            text not null default 'activity' check (kind in ('activity', 'meeting', 'project')),
  title           text not null check (char_length(btrim(title)) between 1 and 160),
  description     text check (description is null or char_length(description) <= 2000),
  starts_on       date not null,
  starts_at       time,
  ends_on         date,
  location        text check (location is null or char_length(location) <= 160),
  status          text not null default 'planned' check (status in ('planned', 'done', 'cancelled')),
  participants    integer check (participants between 0 and 100000),
  outcome         text check (outcome is null or char_length(outcome) <= 2000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  check (ends_on is null or ends_on >= starts_on)
);
create index ministry_activities_ministry_idx on public.ministry_activities (ministry_id, starts_on);
create index ministry_activities_org_idx on public.ministry_activities (organization_id, starts_on);

-- Agenda points, minutes, decisions and assigned actions of a meeting.
create table public.ministry_meeting_items (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  activity_id     uuid not null,
  kind            text not null check (kind in ('agenda', 'minute', 'decision', 'action')),
  body            text not null check (char_length(btrim(body)) between 1 and 2000),
  owner_person_id uuid,
  due_on          date,
  done            boolean not null default false,
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, activity_id) references public.ministry_activities (organization_id, id),
  foreign key (organization_id, owner_person_id) references public.persons (organization_id, id)
);
create index ministry_meeting_items_activity_idx on public.ministry_meeting_items (activity_id, kind, sort_order);
create index ministry_meeting_items_org_idx on public.ministry_meeting_items (organization_id);

create table public.ministry_attendance (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  activity_id     uuid not null,
  person_id       uuid not null,
  present         boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (activity_id, person_id),
  foreign key (organization_id, activity_id) references public.ministry_activities (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index ministry_attendance_org_idx on public.ministry_attendance (organization_id);

create table public.ministry_tasks (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id),
  ministry_id        uuid not null,
  activity_id        uuid,
  title              text not null check (char_length(btrim(title)) between 1 and 200),
  description        text check (description is null or char_length(description) <= 2000),
  assignee_person_id uuid,
  due_on             date,
  priority           text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  depends_on         uuid,
  progress           integer not null default 0 check (progress between 0 and 100),
  status             text not null default 'todo' check (status in ('todo', 'in_progress', 'awaiting_approval', 'done', 'cancelled')),
  approved_by        uuid,
  approved_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  unique (organization_id, id),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (organization_id, activity_id) references public.ministry_activities (organization_id, id),
  foreign key (organization_id, assignee_person_id) references public.persons (organization_id, id),
  foreign key (organization_id, depends_on) references public.ministry_tasks (organization_id, id),
  check (depends_on is null or depends_on <> id),
  check ((status = 'done') = (approved_at is not null))
);
create index ministry_tasks_ministry_idx on public.ministry_tasks (ministry_id, status, due_on);
create index ministry_tasks_assignee_idx on public.ministry_tasks (assignee_person_id) where assignee_person_id is not null;
create index ministry_tasks_org_idx on public.ministry_tasks (organization_id);

create table public.ministry_task_comments (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  task_id         uuid not null,
  author          uuid,
  author_name     text,
  body            text not null check (char_length(btrim(body)) between 1 and 1000),
  link            text check (link is null or (link ~ '^https://' and char_length(link) <= 500)),
  created_at      timestamptz not null default now(),
  foreign key (organization_id, task_id) references public.ministry_tasks (organization_id, id)
);
create index ministry_task_comments_task_idx on public.ministry_task_comments (task_id, created_at);
create index ministry_task_comments_org_idx on public.ministry_task_comments (organization_id);

create table public.ministry_announcements (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null,
  title           text not null check (char_length(btrim(title)) between 1 and 160),
  body            text not null check (char_length(btrim(body)) between 1 and 3000),
  link            text check (link is null or (link ~ '^https://' and char_length(link) <= 500)),
  pinned          boolean not null default false,
  author_name     text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id)
);
create index ministry_announcements_ministry_idx on public.ministry_announcements (ministry_id, created_at desc);
create index ministry_announcements_org_idx on public.ministry_announcements (organization_id);

create table public.ministry_reports (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  ministry_id      uuid not null,
  period_kind      text not null check (period_kind in ('week', 'month', 'quarter', 'year')),
  period_start     date not null,
  activities       text check (activities is null or char_length(activities) <= 4000),
  participation    integer check (participation between 0 and 100000),
  achievements     text check (achievements is null or char_length(achievements) <= 4000),
  challenges       text check (challenges is null or char_length(challenges) <= 4000),
  expenditure_usd  numeric(14, 2) check (expenditure_usd >= 0),
  recommendations  text check (recommendations is null or char_length(recommendations) <= 4000),
  status           text not null default 'draft' check (status in ('draft', 'submitted', 'acknowledged')),
  submitted_by     uuid,
  submitted_at     timestamptz,
  acknowledged_by  uuid,
  acknowledged_at  timestamptz,
  feedback         text check (feedback is null or char_length(feedback) <= 1000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (ministry_id, period_kind, period_start),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id)
);
create index ministry_reports_org_idx on public.ministry_reports (organization_id, period_start desc);

-- Yearly budget of a ministry, in dollars, by line. Proposed by the ministry,
-- approved by finance; spending then goes through finance requests.
create table public.ministry_budgets (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  ministry_id      uuid not null,
  year             integer not null check (year between 2020 and 2100),
  status           text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'returned')),
  note             text check (note is null or char_length(note) <= 1000),
  submitted_by     uuid,
  submitted_at     timestamptz,
  decided_by       uuid,
  decided_by_name  text,
  decided_at       timestamptz,
  decision_note    text check (decision_note is null or char_length(decision_note) <= 600),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (ministry_id, year),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id)
);
create index ministry_budgets_org_idx on public.ministry_budgets (organization_id, year);

create table public.ministry_budget_lines (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  budget_id       uuid not null,
  label           text not null check (char_length(btrim(label)) between 1 and 160),
  rubric          text not null default 'prog' check (rubric in ('fixes', 'dimes', 'dpast', 'social', 'culte', 'logis', 'admin', 'prog', 'constr', 'autres')),
  amount_usd      numeric(14, 2) not null check (amount_usd >= 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, budget_id) references public.ministry_budgets (organization_id, id)
);
create index ministry_budget_lines_budget_idx on public.ministry_budget_lines (budget_id);
create index ministry_budget_lines_org_idx on public.ministry_budget_lines (organization_id);

-- A disbursement request can be made on behalf of a ministry.
alter table public.fin_requests
  add column ministry_id uuid,
  add foreign key (organization_id, ministry_id) references public.ministries (organization_id, id);
create index fin_requests_ministry_idx on public.fin_requests (ministry_id) where ministry_id is not null;

-- ---------------------------------------------------------------------------
-- Who may do what in a ministry
-- ---------------------------------------------------------------------------
-- Ministries where the caller currently holds one of the given roles.
create function app.my_ministry_ids(p_roles text[]) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct mm.ministry_id), '{}')
  from public.ministry_members mm
  where mm.left_on is null and mm.role = any (p_roles) and mm.person_id = any (app.my_person_ids())
$$;
-- Ministries the caller oversees through a church-level permission (whole church, or their branches).
create function app.overseen_ministry_ids(p_permission text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.id), '{}')
  from public.ministries m
  where (m.branch_id is null and m.organization_id = any (app.permission_org_ids(p_permission)))
     or m.branch_id = any (app.branch_ids(p_permission))
$$;
-- Readable: any current member, or overseen. Staff (leader, assistant, secretary, treasurer) or managers write.
create function app.ministry_read_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.my_ministry_ids(array['leader', 'assistant', 'secretary', 'treasurer', 'coordinator', 'member', 'volunteer']) || app.overseen_ministry_ids('ministries.view')
$$;
create function app.ministry_staff_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.my_ministry_ids(array['leader', 'assistant', 'secretary', 'treasurer']) || app.overseen_ministry_ids('ministries.manage')
$$;
create function app.ministry_lead_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.my_ministry_ids(array['leader', 'assistant']) || app.overseen_ministry_ids('ministries.manage')
$$;
revoke all on function app.my_ministry_ids(text[]), app.overseen_ministry_ids(text), app.ministry_read_ids(), app.ministry_staff_ids(), app.ministry_lead_ids() from public;
grant execute on function app.my_ministry_ids(text[]), app.overseen_ministry_ids(text), app.ministry_read_ids(), app.ministry_staff_ids(), app.ministry_lead_ids() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['ministries', 'ministry_members', 'ministry_objectives', 'ministry_activities', 'ministry_meeting_items', 'ministry_attendance',
                           'ministry_tasks', 'ministry_announcements', 'ministry_reports', 'ministry_budgets', 'ministry_budget_lines'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
create trigger ministry_task_comments_lock_tenant before update on public.ministry_task_comments for each row execute function app.lock_tenant_key();
create trigger ministry_task_comments_append_only before update or delete on public.ministry_task_comments for each row execute function app.append_only();
create trigger audit after insert or update or delete on public.ministry_task_comments for each row execute function app.audit();
alter table public.ministry_task_comments enable row level security;
grant all on public.ministry_task_comments to service_role;
grant select, insert on public.ministry_task_comments to authenticated;
grant insert, update on public.ministries, public.ministry_objectives, public.ministry_activities, public.ministry_meeting_items, public.ministry_attendance,
  public.ministry_tasks, public.ministry_announcements, public.ministry_reports, public.ministry_budgets, public.ministry_budget_lines to authenticated;
grant delete on public.ministry_meeting_items, public.ministry_attendance, public.ministry_budget_lines to authenticated;

-- Registry: every person of the church may see which ministries exist (to join one).
create policy ministries_select on public.ministries for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]));
create policy ministries_insert on public.ministries for insert to authenticated
  with check ((branch_id is null and organization_id = any ((select app.permission_org_ids('ministries.manage'))::uuid[]))
              or branch_id = any ((select app.branch_ids('ministries.manage'))::uuid[]));
create policy ministries_update on public.ministries for update to authenticated
  using (id = any ((select app.overseen_ministry_ids('ministries.manage'))::uuid[]))
  with check ((branch_id is null and organization_id = any ((select app.permission_org_ids('ministries.manage'))::uuid[]))
              or branch_id = any ((select app.branch_ids('ministries.manage'))::uuid[]));

create policy ministry_members_select on public.ministry_members for select to authenticated
  using (ministry_id = any ((select app.ministry_read_ids())::uuid[]) or person_id = any ((select app.my_person_ids())::uuid[]));

do $$
declare t text;
begin
  -- Plan, calendar, announcements and reports: read by the ministry, written by its staff.
  foreach t in array array['ministry_objectives', 'ministry_activities', 'ministry_announcements', 'ministry_reports', 'ministry_budgets'] loop
    execute format('create policy %I on public.%I for select to authenticated using (ministry_id = any ((select app.ministry_read_ids())::uuid[]))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (ministry_id = any ((select app.ministry_staff_ids())::uuid[]))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (ministry_id = any ((select app.ministry_staff_ids())::uuid[])) with check (ministry_id = any ((select app.ministry_staff_ids())::uuid[]))', t || '_update', t);
  end loop;
end $$;
-- Finance roles read every ministry's budget, to approve it.
create policy ministry_budgets_select_finance on public.ministry_budgets for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]));
create policy ministry_budget_lines_select on public.ministry_budget_lines for select to authenticated
  using (exists (select 1 from public.ministry_budgets b where b.id = budget_id));
create policy ministry_budget_lines_insert on public.ministry_budget_lines for insert to authenticated
  with check (exists (select 1 from public.ministry_budgets b where b.id = budget_id and b.status in ('draft', 'returned')
                      and b.ministry_id = any ((select app.ministry_staff_ids())::uuid[])));
create policy ministry_budget_lines_update on public.ministry_budget_lines for update to authenticated
  using (exists (select 1 from public.ministry_budgets b where b.id = budget_id and b.status in ('draft', 'returned')
                 and b.ministry_id = any ((select app.ministry_staff_ids())::uuid[])));
create policy ministry_budget_lines_delete on public.ministry_budget_lines for delete to authenticated
  using (exists (select 1 from public.ministry_budgets b where b.id = budget_id and b.status in ('draft', 'returned')
                 and b.ministry_id = any ((select app.ministry_staff_ids())::uuid[])));

create policy ministry_meeting_items_select on public.ministry_meeting_items for select to authenticated
  using (exists (select 1 from public.ministry_activities a where a.id = activity_id));
create policy ministry_meeting_items_insert on public.ministry_meeting_items for insert to authenticated
  with check (exists (select 1 from public.ministry_activities a where a.id = activity_id and a.ministry_id = any ((select app.ministry_staff_ids())::uuid[])));
create policy ministry_meeting_items_update on public.ministry_meeting_items for update to authenticated
  using (exists (select 1 from public.ministry_activities a where a.id = activity_id and a.ministry_id = any ((select app.ministry_staff_ids())::uuid[])));
create policy ministry_meeting_items_delete on public.ministry_meeting_items for delete to authenticated
  using (exists (select 1 from public.ministry_activities a where a.id = activity_id and a.ministry_id = any ((select app.ministry_staff_ids())::uuid[])));
create policy ministry_attendance_select on public.ministry_attendance for select to authenticated
  using (exists (select 1 from public.ministry_activities a where a.id = activity_id));
create policy ministry_attendance_insert on public.ministry_attendance for insert to authenticated
  with check (exists (select 1 from public.ministry_activities a where a.id = activity_id and a.ministry_id = any ((select app.ministry_staff_ids())::uuid[])));
create policy ministry_attendance_update on public.ministry_attendance for update to authenticated
  using (exists (select 1 from public.ministry_activities a where a.id = activity_id and a.ministry_id = any ((select app.ministry_staff_ids())::uuid[])));
create policy ministry_attendance_delete on public.ministry_attendance for delete to authenticated
  using (exists (select 1 from public.ministry_activities a where a.id = activity_id and a.ministry_id = any ((select app.ministry_staff_ids())::uuid[])));

create policy ministry_tasks_select on public.ministry_tasks for select to authenticated
  using (ministry_id = any ((select app.ministry_read_ids())::uuid[]));
create policy ministry_tasks_insert on public.ministry_tasks for insert to authenticated
  with check (ministry_id = any ((select app.ministry_staff_ids())::uuid[]));
create policy ministry_tasks_update on public.ministry_tasks for update to authenticated
  using (ministry_id = any ((select app.ministry_staff_ids())::uuid[]))
  with check (ministry_id = any ((select app.ministry_staff_ids())::uuid[]));
create policy ministry_task_comments_select on public.ministry_task_comments for select to authenticated
  using (exists (select 1 from public.ministry_tasks t where t.id = task_id));
create policy ministry_task_comments_insert on public.ministry_task_comments for insert to authenticated
  with check (author = (select auth.uid()) and exists (select 1 from public.ministry_tasks t where t.id = task_id));

-- A task is marked done only by the ministry's leader or assistant (completion approval);
-- a task cannot be done while the task it depends on is not.
create function app.guard_ministry_task() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_api boolean := current_setting('role', true) in ('authenticated', 'anon');
begin
  if new.depends_on is not null and not exists (select 1 from public.ministry_tasks d where d.id = new.depends_on and d.ministry_id = new.ministry_id) then
    raise exception 'a task depends only on a task of the same ministry' using errcode = '23514';
  end if;
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then
    if v_api and not (new.ministry_id = any (app.ministry_lead_ids())) then
      raise exception 'only the ministry leader approves a completed task' using errcode = '42501';
    end if;
    if new.depends_on is not null and exists (select 1 from public.ministry_tasks d where d.id = new.depends_on and d.status <> 'done') then
      raise exception 'the task it depends on is not done' using errcode = '23514';
    end if;
    new.approved_by := (select auth.uid()); new.approved_at := now(); new.progress := 100;
  elsif new.status <> 'done' then
    new.approved_by := null; new.approved_at := null;
  end if;
  return new;
end $$;
create trigger ministry_tasks_guard before insert or update on public.ministry_tasks for each row execute function app.guard_ministry_task();

-- Reports: once submitted only the church's leadership acknowledges them.
create function app.guard_ministry_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_api boolean := current_setting('role', true) in ('authenticated', 'anon');
begin
  if not v_api then return new; end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then raise exception 'a report starts as a draft' using errcode = '23514'; end if;
    new.submitted_by := null; new.submitted_at := null; new.acknowledged_by := null; new.acknowledged_at := null; new.feedback := null;
    return new;
  end if;
  if old.status = 'draft' and new.status = 'submitted' then
    new.submitted_by := (select auth.uid()); new.submitted_at := now();
  elsif old.status = 'submitted' and new.status = 'acknowledged' then
    if not (new.ministry_id = any (app.overseen_ministry_ids('ministries.manage'))) then
      raise exception 'only the church leadership acknowledges a report' using errcode = '42501';
    end if;
    if (to_jsonb(new) - array['status', 'feedback', 'acknowledged_by', 'acknowledged_at', 'updated_at', 'updated_by'])
       <> (to_jsonb(old) - array['status', 'feedback', 'acknowledged_by', 'acknowledged_at', 'updated_at', 'updated_by']) then
      raise exception 'a submitted report is not changed' using errcode = '42501';
    end if;
    new.acknowledged_by := (select auth.uid()); new.acknowledged_at := now();
  elsif old.status <> 'draft' then
    raise exception 'a submitted report is not changed' using errcode = '42501';
  elsif new.status <> 'draft' then
    raise exception 'invalid report status' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger ministry_reports_guard before insert or update on public.ministry_reports for each row execute function app.guard_ministry_report();

-- Budgets: the ministry drafts and submits; finance approves or returns it.
create function app.guard_ministry_budget() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_api boolean := current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.budget_decision', true), '') <> 'on';
begin
  if not v_api then return new; end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then raise exception 'a budget starts as a draft' using errcode = '23514'; end if;
    new.decided_by := null; new.decided_by_name := null; new.decided_at := null; new.decision_note := null; new.submitted_by := null; new.submitted_at := null;
    return new;
  end if;
  if old.status in ('draft', 'returned') and new.status = 'submitted' then
    new.submitted_by := (select auth.uid()); new.submitted_at := now();
  elsif old.status = 'submitted' and new.status in ('approved', 'returned') then
    raise exception 'finance decides on a budget through fin_decide_ministry_budget' using errcode = '42501';
  elsif old.status in ('draft', 'returned') and new.status = old.status then
    null;
  else
    raise exception 'this budget can no longer be changed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger ministry_budgets_guard before insert or update on public.ministry_budgets for each row execute function app.guard_ministry_budget();

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------
-- The ministries the church offers at set-up; creating them twice does nothing.
create function public.ministries_create_defaults(p_organization_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not (p_organization_id = any (app.permission_org_ids('ministries.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.ministries (organization_id, code, name, kind)
  select p_organization_id, d.code, d.name, 'ministry' from (values
    ('worship', 'Louange et adoration'), ('youth', 'Jeunesse'), ('children', 'Enfants'), ('men', 'Hommes'), ('women', 'Femmes'),
    ('evangelism', 'Évangélisation'), ('intercession', 'Intercession'), ('media', 'Médias'), ('hospitality', 'Accueil'), ('ushering', 'Protocole'),
    ('missions', 'Missions'), ('discipleship', 'Discipolat'), ('education', 'Enseignement'), ('outreach', 'Action sociale et communautaire')) d(code, name)
  on conflict (organization_id, code) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Appoint, change role or enrol: the current row is closed and a new one opened, so history is kept.
-- Leader and assistant are appointed by the church leadership; the ministry's leader enrols everyone else.
create function public.ministry_set_member(p_ministry uuid, p_person uuid, p_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.ministries; cur public.ministry_members; v_id uuid;
begin
  select * into m from public.ministries where id = p_ministry and status = 'active';
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_role in ('leader', 'assistant') then
    if not (m.id = any (app.overseen_ministry_ids('ministries.manage'))) then raise exception 'only the church leadership appoints a leader' using errcode = '42501'; end if;
  elsif not (m.id = any (app.ministry_lead_ids())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.persons p where p.id = p_person and p.organization_id = m.organization_id and p.archived_at is null) then
    raise exception 'unknown person' using errcode = '23503';
  end if;
  select * into cur from public.ministry_members where ministry_id = m.id and person_id = p_person and left_on is null for update;
  if found then
    if cur.role = p_role then return cur.id; end if;
    if cur.role in ('leader', 'assistant') and not (m.id = any (app.overseen_ministry_ids('ministries.manage'))) then
      raise exception 'only the church leadership changes a leader''s role' using errcode = '42501';
    end if;
    update public.ministry_members set left_on = current_date, left_reason = 'Changement de rôle' where id = cur.id;
  end if;
  insert into public.ministry_members (organization_id, ministry_id, person_id, role, appointed_by) values (m.organization_id, m.id, p_person, p_role, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

create function public.ministry_remove_member(p_ministry uuid, p_person uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare cur public.ministry_members;
begin
  select * into cur from public.ministry_members where ministry_id = p_ministry and person_id = p_person and left_on is null for update;
  if not found then raise exception 'not a current member' using errcode = '23514'; end if;
  if cur.role in ('leader', 'assistant') then
    if not (p_ministry = any (app.overseen_ministry_ids('ministries.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  elsif not (p_ministry = any (app.ministry_lead_ids()) or cur.person_id = any (app.my_person_ids())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.ministry_members set left_on = current_date, left_reason = nullif(left(btrim(coalesce(p_reason, '')), 200), '') where id = cur.id;
end $$;

-- Skills and availability of a current member, kept by the ministry's leaders or by the member.
create function public.ministry_member_details(p_ministry uuid, p_person uuid, p_skills text, p_availability text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (p_ministry = any (app.ministry_lead_ids()) or p_person = any (app.my_person_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.ministry_members set skills = nullif(left(btrim(coalesce(p_skills, '')), 300), ''), availability = nullif(left(btrim(coalesce(p_availability, '')), 300), '')
  where ministry_id = p_ministry and person_id = p_person and left_on is null;
  if not found then raise exception 'not a current member' using errcode = '23514'; end if;
end $$;

-- People of the church a ministry's leaders may enrol (name or member number; 20 at most).
create function public.ministry_find_people(p_ministry uuid, p_query text)
returns table (id uuid, first_name text, last_name text, other_names text, member_number text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name, p.last_name, p.other_names, nullif(mb.member_number, '')
  from public.ministries m
  join public.persons p on p.organization_id = m.organization_id and p.archived_at is null
  left join public.members mb on mb.person_id = p.id
  where m.id = p_ministry and m.id = any (app.ministry_lead_ids()) and char_length(btrim(coalesce(p_query, ''))) >= 2
    and (concat_ws(' ', p.first_name, p.other_names, p.last_name) ilike '%' || btrim(p_query) || '%' or mb.member_number ilike btrim(p_query) || '%')
  order by p.last_name, p.first_name
  limit 20
$$;

-- The people of a ministry, for those who may open it: names, roles, skills and availability only
-- (no contact details). With p_history, former roles and members too.
create function public.ministry_roster(p_ministry uuid, p_history boolean default false)
returns table (person_id uuid, name text, role text, joined_on date, left_on date, left_reason text, skills text, availability text, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select mm.person_id, concat_ws(' ', p.first_name, p.other_names, p.last_name), mm.role, mm.joined_on, mm.left_on, mm.left_reason, mm.skills, mm.availability,
         mm.person_id = any (app.my_person_ids())
  from public.ministry_members mm
  join public.persons p on p.id = mm.person_id
  where mm.ministry_id = p_ministry and p_ministry = any (app.ministry_read_ids()) and (p_history or mm.left_on is null)
  order by mm.left_on nulls first, array_position(array['leader', 'assistant', 'secretary', 'treasurer', 'coordinator', 'member', 'volunteer'], mm.role), p.last_name, p.first_name
$$;

-- The ministries the caller serves in, with their current roles.
create function public.ministries_mine(p_organization_id uuid)
returns table (id uuid, name text, kind text, branch_id uuid, roles text[])
language sql stable security definer set search_path = '' as $$
  select m.id, m.name, m.kind, m.branch_id, array_agg(mm.role order by array_position(array['leader', 'assistant', 'secretary', 'treasurer', 'coordinator', 'member', 'volunteer'], mm.role))
  from public.ministry_members mm join public.ministries m on m.id = mm.ministry_id
  where m.organization_id = p_organization_id and mm.left_on is null and mm.person_id = any (app.my_person_ids())
  group by m.id
  order by m.name
$$;

-- Moving a person from one ministry to another keeps both histories.
create function public.ministry_transfer_member(p_from uuid, p_to uuid, p_person uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cur public.ministry_members;
begin
  if p_from = p_to then raise exception 'choose another ministry' using errcode = '23514'; end if;
  select * into cur from public.ministry_members where ministry_id = p_from and person_id = p_person and left_on is null;
  if not found then raise exception 'not a current member' using errcode = '23514'; end if;
  if cur.role in ('leader', 'assistant') then raise exception 'a leader is replaced before being transferred' using errcode = '23514'; end if;
  perform public.ministry_remove_member(p_from, p_person, 'Transfert');
  return public.ministry_set_member(p_to, p_person, case when cur.role = 'volunteer' then 'volunteer' else 'member' end);
end $$;

-- A member updates the progress of their own task, or asks for its completion to be approved.
create function public.ministry_update_my_task(p_task uuid, p_progress integer, p_ask_approval boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.ministry_tasks;
begin
  select * into t from public.ministry_tasks where id = p_task for update;
  if not found or not (t.assignee_person_id = any (app.my_person_ids()) or t.ministry_id = any (app.ministry_staff_ids())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if t.status in ('done', 'cancelled') then raise exception 'this task is closed' using errcode = '23514'; end if;
  update public.ministry_tasks
     set progress = least(100, greatest(0, coalesce(p_progress, t.progress))),
         status = case when p_ask_approval then 'awaiting_approval' when p_progress > 0 then 'in_progress' else t.status end
   where id = t.id;
end $$;

-- The finance team approves or returns a ministry's budget.
create function public.fin_decide_ministry_budget(p_budget uuid, p_decision text, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare b public.ministry_budgets;
begin
  select * into b from public.ministry_budgets where id = p_budget for update;
  if not found or not (b.organization_id = any (app.permission_org_ids('finance.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if b.status <> 'submitted' or p_decision not in ('approved', 'returned') then raise exception 'this budget is not waiting for a decision' using errcode = '23514'; end if;
  if p_decision = 'returned' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'say why the budget is returned' using errcode = '23514'; end if;
  perform set_config('app.budget_decision', 'on', true);
  update public.ministry_budgets set status = p_decision, decided_by = (select auth.uid()), decided_by_name = app.my_name(), decided_at = now(),
         decision_note = nullif(left(btrim(coalesce(p_note, '')), 600), '') where id = b.id;
  perform set_config('app.budget_decision', 'off', true);
  return p_decision;
end $$;

-- A ministry asks finance for money: the request enters the finance circuit
-- under the ministry's name, from the church's main account of its branch.
create function public.ministry_submit_request(p_ministry uuid, p_rubric text, p_subject text, p_beneficiary text, p_currency text, p_amount numeric, p_due_on date, p_justification text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare m public.ministries; a public.fin_accounts; v_id uuid;
begin
  select * into m from public.ministries where id = p_ministry and status = 'active';
  if not found or not (m.id = any (app.my_ministry_ids(array['leader', 'assistant', 'treasurer'])) or m.id = any (app.overseen_ministry_ids('ministries.manage'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_rubric = 'autres' and char_length(btrim(coalesce(p_justification, ''))) < 30 then
    raise exception 'other expenses need a fuller justification' using errcode = '23514';
  end if;
  select x.* into a from public.fin_accounts x
  where x.organization_id = m.organization_id and x.archived_at is null and x.kind <> 'project'
    and (m.branch_id is null or x.branch_id = m.branch_id)
  order by (x.kind = 'cash') desc, x.created_at limit 1;
  if not found then raise exception 'finance has no account yet' using errcode = '23514'; end if;
  v_id := app.fin_open_request(a, 'ponctuelle', p_rubric, '[' || m.name || '] ' || p_subject, p_beneficiary, p_currency, p_amount, p_due_on, p_justification, null, false);
  update public.fin_requests set ministry_id = m.id where id = v_id;
  return v_id;
end $$;

-- What a ministry spent and has committed, in dollars, per year.
create function app.ministry_spending(p_ministry uuid, p_year integer) returns table (committed numeric, paid numeric)
language sql stable security definer set search_path = '' as $$
  select coalesce(round(sum(app.fin_usd(r.organization_id, r.amount, r.currency, coalesce(r.paid_on, r.created_at::date))) filter (where r.status in ('in_progress', 'authorized')), 2), 0),
         coalesce(round(sum(app.fin_usd(r.organization_id, r.amount, r.currency, coalesce(r.paid_on, r.created_at::date))) filter (where r.status = 'paid'), 2), 0)
  from public.fin_requests r
  where r.ministry_id = p_ministry and extract(year from coalesce(r.paid_on, r.created_at::date)) = p_year
$$;
revoke all on function app.ministry_spending(uuid, integer) from public;

-- One ministry's dashboard, for its members and the church leadership.
create function public.ministry_dashboard(p_ministry uuid, p_year integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with m as (select * from public.ministries where id = p_ministry and id = any (app.ministry_read_ids())),
       s as (select * from app.ministry_spending(p_ministry, p_year))
  select case when not exists (select 1 from m) then null else jsonb_build_object(
    'my_roles', (select coalesce(jsonb_agg(distinct mm.role), '[]'::jsonb) from public.ministry_members mm where mm.ministry_id = p_ministry and mm.left_on is null and mm.person_id = any (app.my_person_ids())),
    'can_manage', p_ministry = any (app.ministry_staff_ids()),
    'can_lead', p_ministry = any (app.ministry_lead_ids()),
    'can_appoint', p_ministry = any (app.overseen_ministry_ids('ministries.manage')),
    'can_request', p_ministry = any (app.my_ministry_ids(array['leader', 'assistant', 'treasurer'])) or p_ministry = any (app.overseen_ministry_ids('ministries.manage')),
    'members', (select count(*) from public.ministry_members mm where mm.ministry_id = p_ministry and mm.left_on is null and mm.role <> 'volunteer'),
    'volunteers', (select count(*) from public.ministry_members mm where mm.ministry_id = p_ministry and mm.left_on is null and mm.role = 'volunteer'),
    'activities_planned', (select count(*) from public.ministry_activities a where a.ministry_id = p_ministry and extract(year from a.starts_on) = p_year and a.status <> 'cancelled'),
    'activities_done', (select count(*) from public.ministry_activities a where a.ministry_id = p_ministry and extract(year from a.starts_on) = p_year and a.status = 'done'),
    'tasks_open', (select count(*) from public.ministry_tasks t where t.ministry_id = p_ministry and t.status in ('todo', 'in_progress', 'awaiting_approval')),
    'tasks_late', (select count(*) from public.ministry_tasks t where t.ministry_id = p_ministry and t.status in ('todo', 'in_progress') and t.due_on < current_date),
    'tasks_awaiting', (select count(*) from public.ministry_tasks t where t.ministry_id = p_ministry and t.status = 'awaiting_approval'),
    'objectives', (select coalesce(round(avg(o.progress)), 0) from public.ministry_objectives o where o.ministry_id = p_ministry and o.year = p_year and o.status <> 'cancelled'),
    'budget_status', (select b.status from public.ministry_budgets b where b.ministry_id = p_ministry and b.year = p_year),
    'budget_usd', (select coalesce(sum(l.amount_usd), 0) from public.ministry_budgets b join public.ministry_budget_lines l on l.budget_id = b.id where b.ministry_id = p_ministry and b.year = p_year),
    'budget_approved', exists (select 1 from public.ministry_budgets b where b.ministry_id = p_ministry and b.year = p_year and b.status = 'approved'),
    'committed_usd', (select committed from s),
    'paid_usd', (select paid from s),
    'reports_submitted', (select count(*) from public.ministry_reports r where r.ministry_id = p_ministry and r.period_kind = 'month' and extract(year from r.period_start) = p_year and r.status <> 'draft'),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'reference', r.reference, 'subject', r.subject, 'currency', r.currency, 'amount', r.amount, 'status', r.status, 'created_at', r.created_at) order by r.created_at desc), '[]'::jsonb)
                 from (select * from public.fin_requests r where r.ministry_id = p_ministry order by r.created_at desc limit 15) r
                 where p_ministry = any (app.my_ministry_ids(array['leader', 'assistant', 'treasurer'])) or p_ministry = any (app.overseen_ministry_ids('ministries.view'))
                    or r.organization_id = any (app.permission_org_ids('finance.view')))
  ) end
$$;

-- Headquarters: every ministry the caller oversees, side by side.
create function public.ministries_overview(p_organization_id uuid, p_year integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with m as (select * from public.ministries x where x.organization_id = p_organization_id and x.status = 'active'
               and x.id = any (app.overseen_ministry_ids('ministries.view'))),
       months as (select greatest(1, least(12, case when p_year < extract(year from current_date) then 12 when p_year > extract(year from current_date) then 0
                                                    else extract(month from current_date)::int - 1 end)) as due)
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'name', m.name, 'kind', m.kind, 'branch_id', m.branch_id,
      'leader', (select concat_ws(' ', p.first_name, p.last_name) from public.ministry_members mm join public.persons p on p.id = mm.person_id
                 where mm.ministry_id = m.id and mm.left_on is null and mm.role = 'leader' order by mm.joined_on limit 1),
      'members', (select count(*) from public.ministry_members mm where mm.ministry_id = m.id and mm.left_on is null and mm.role <> 'volunteer'),
      'volunteers', (select count(*) from public.ministry_members mm where mm.ministry_id = m.id and mm.left_on is null and mm.role = 'volunteer'),
      'activities_planned', (select count(*) from public.ministry_activities a where a.ministry_id = m.id and extract(year from a.starts_on) = p_year and a.status <> 'cancelled' and a.starts_on <= current_date),
      'activities_done', (select count(*) from public.ministry_activities a where a.ministry_id = m.id and extract(year from a.starts_on) = p_year and a.status = 'done'),
      'participation', (select coalesce(sum(a.participants), 0) from public.ministry_activities a where a.ministry_id = m.id and extract(year from a.starts_on) = p_year and a.status = 'done'),
      'tasks_late', (select count(*) from public.ministry_tasks t where t.ministry_id = m.id and t.status in ('todo', 'in_progress') and t.due_on < current_date),
      'objectives', (select coalesce(round(avg(o.progress)), 0) from public.ministry_objectives o where o.ministry_id = m.id and o.year = p_year and o.status <> 'cancelled'),
      'objectives_count', (select count(*) from public.ministry_objectives o where o.ministry_id = m.id and o.year = p_year and o.status <> 'cancelled'),
      'budget_usd', (select coalesce(sum(l.amount_usd), 0) from public.ministry_budgets b join public.ministry_budget_lines l on l.budget_id = b.id where b.ministry_id = m.id and b.year = p_year and b.status = 'approved'),
      'budget_status', (select b.status from public.ministry_budgets b where b.ministry_id = m.id and b.year = p_year),
      'paid_usd', (select paid from app.ministry_spending(m.id, p_year)),
      'committed_usd', (select committed from app.ministry_spending(m.id, p_year)),
      'reports_due', (select due from months),
      'reports_submitted', (select count(distinct r.period_start) from public.ministry_reports r where r.ministry_id = m.id and r.period_kind = 'month' and r.status <> 'draft'
                              and extract(year from r.period_start) = p_year and extract(month from r.period_start) <= (select due from months)),
      'reports_waiting', (select count(*) from public.ministry_reports r where r.ministry_id = m.id and r.status = 'submitted')
    ) order by m.name), '[]'::jsonb)
  from m
$$;

revoke all on function public.ministry_roster(uuid, boolean), public.ministries_mine(uuid), public.ministry_member_details(uuid, uuid, text, text), public.ministry_find_people(uuid, text), public.ministries_create_defaults(uuid), public.ministry_set_member(uuid, uuid, text), public.ministry_remove_member(uuid, uuid, text),
  public.ministry_transfer_member(uuid, uuid, uuid), public.ministry_update_my_task(uuid, integer, boolean), public.fin_decide_ministry_budget(uuid, text, text),
  public.ministry_submit_request(uuid, text, text, text, text, numeric, date, text), public.ministry_dashboard(uuid, integer), public.ministries_overview(uuid, integer) from public, anon;
grant execute on function public.ministry_roster(uuid, boolean), public.ministries_mine(uuid), public.ministry_member_details(uuid, uuid, text, text), public.ministry_find_people(uuid, text), public.ministries_create_defaults(uuid), public.ministry_set_member(uuid, uuid, text), public.ministry_remove_member(uuid, uuid, text),
  public.ministry_transfer_member(uuid, uuid, uuid), public.ministry_update_my_task(uuid, integer, boolean), public.fin_decide_ministry_budget(uuid, text, text),
  public.ministry_submit_request(uuid, text, text, text, text, numeric, date, text), public.ministry_dashboard(uuid, integer), public.ministries_overview(uuid, integer) to authenticated;
-- The name shown beside a comment or an announcement is the writer's own, never typed.
create function app.ministry_author() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.author_name := app.my_name();
  return new;
end $$;
create trigger ministry_task_comments_author before insert on public.ministry_task_comments for each row execute function app.ministry_author();
create trigger ministry_announcements_author before insert on public.ministry_announcements for each row execute function app.ministry_author();
revoke all on function app.ministry_author() from public;
revoke all on function app.guard_ministry_task(), app.guard_ministry_report(), app.guard_ministry_budget() from public;
