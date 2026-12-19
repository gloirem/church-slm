-- CHURCH OS · Division 04 · Bible reading with pastoral encouragement.
--   reading_plans           a plan of daily readings with a start date
--   reading_plan_days       day N → a Bible reference and an optional word (no Bible text is stored)
--   reading_enrollments     a person follows a plan; they choose whether pastors see their progress
--   reading_completions     "I have finished this reading", one per day, explicit, never undone through the API
--   reading_reflections     private notes: readable by their author ONLY, no staff policy exists
--   reading_encouragements  words sent to a reader by an authorised leader (in-app)
-- Rules carried here (design documents 01 §14-16 and 03 §5.2-5.3):
--   * completion is an explicit act; "missed" is never stored;
--   * leaders with reading.view see progress only of readers who share it, in
--     their branches; totals count everybody, without names;
--   * nothing ranks readers: functions return people in alphabetical order.
-- CHOSEN BY ENGINEERS, AWAITING OWNER CONFIRMATION: sharing is on by default and
-- the reader can switch it off; who holds reading.* permissions (seed, PROPOSED);
-- "assigned members" is read as "members of the leader's branches" until
-- shepherding assignments exist.

create table public.reading_plans (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  title           text not null check (char_length(btrim(title)) between 1 and 120),
  description     text check (description is null or char_length(description) <= 600),
  starts_on       date not null,
  status          text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id)
);
create index reading_plans_org_idx on public.reading_plans (organization_id, status);

create table public.reading_plan_days (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  plan_id         uuid not null,
  day_number      integer not null check (day_number between 1 and 400),
  reference       text not null check (char_length(btrim(reference)) between 1 and 160),
  note            text check (note is null or char_length(note) <= 600),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (plan_id, day_number),
  foreign key (organization_id, plan_id) references public.reading_plans (organization_id, id)
);
create index reading_plan_days_org_idx on public.reading_plan_days (organization_id);

create table public.reading_enrollments (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  plan_id         uuid not null,
  person_id       uuid not null,
  share_progress  boolean not null default true,
  enrolled_on     date not null default current_date,
  left_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (plan_id, person_id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, plan_id) references public.reading_plans (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index reading_enrollments_person_idx on public.reading_enrollments (person_id);
create index reading_enrollments_branch_idx on public.reading_enrollments (branch_id, plan_id);
create index reading_enrollments_org_branch_idx on public.reading_enrollments (organization_id, branch_id);

create table public.reading_completions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  enrollment_id   uuid not null,
  day_number      integer not null,
  completed_at    timestamptz not null default now(),
  unique (enrollment_id, day_number),
  foreign key (organization_id, enrollment_id) references public.reading_enrollments (organization_id, id)
);
create index reading_completions_org_idx on public.reading_completions (organization_id);
create index reading_completions_when_idx on public.reading_completions (enrollment_id, completed_at desc);

create table public.reading_reflections (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  enrollment_id   uuid not null,
  day_number      integer not null,
  body            text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (enrollment_id, day_number),
  foreign key (organization_id, enrollment_id) references public.reading_enrollments (organization_id, id)
);
create index reading_reflections_org_idx on public.reading_reflections (organization_id);

create table public.reading_encouragements (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  branch_id         uuid not null,
  plan_id           uuid,
  person_id         uuid not null,
  sender_profile_id uuid,
  kind              text not null default 'encouragement' check (kind in ('encouragement', 'milestone')),
  milestone         text check (milestone is null or milestone ~ '^[a-z0-9_]{1,20}$'),
  body              text not null check (char_length(btrim(body)) between 1 and 500),
  read_at           timestamptz,
  created_at        timestamptz not null default now(),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, plan_id) references public.reading_plans (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  check ((kind = 'milestone') = (milestone is not null))
);
create unique index reading_encouragements_milestone_idx on public.reading_encouragements (plan_id, person_id, milestone) where milestone is not null;
create index reading_encouragements_person_idx on public.reading_encouragements (person_id, created_at desc);
create index reading_encouragements_branch_idx on public.reading_encouragements (branch_id, created_at desc);
create index reading_encouragements_org_branch_idx on public.reading_encouragements (organization_id, branch_id);

-- Guards -------------------------------------------------------------------
create function app.guard_reading_plan() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if app.is_api_user() then new.status := 'draft'; new.published_at := null; end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    if old.status = 'archived' and new.status = 'draft' then
      raise exception 'an archived plan does not go back to draft' using errcode = '23514';
    end if;
    if new.status = 'published' then
      if not exists (select 1 from public.reading_plan_days d where d.plan_id = new.id) then
        raise exception 'a plan needs at least one day before it is published' using errcode = '23514';
      end if;
      new.published_at := coalesce(old.published_at, now());
    end if;
  end if;
  if app.is_api_user() and old.status <> 'draft' and new.starts_on is distinct from old.starts_on then
    raise exception 'the start date is fixed once the plan is published' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger reading_plans_guard before insert or update on public.reading_plans
  for each row execute function app.guard_reading_plan();

-- Days can be removed or renumbered only while the plan is a draft: readers' completions point at day numbers.
create function app.guard_reading_plan_day() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if current_setting('role', true) not in ('authenticated', 'anon') then return coalesce(new, old); end if;
  select p.status into v_status from public.reading_plans p where p.id = coalesce(old.plan_id, new.plan_id);
  if tg_op = 'DELETE' and v_status <> 'draft' then
    raise exception 'days are removed only while the plan is a draft' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.plan_id, new.day_number) is distinct from (old.plan_id, old.day_number) then
    raise exception 'a day keeps its plan and its number' using errcode = '42501';
  end if;
  if v_status = 'archived' then
    raise exception 'an archived plan is not edited' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
create trigger reading_plan_days_guard before insert or update or delete on public.reading_plan_days
  for each row execute function app.guard_reading_plan_day();

create function app.guard_reading_enrollment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_api boolean := current_setting('role', true) in ('authenticated', 'anon');
begin
  if tg_op = 'INSERT' then
    new.branch_id := app.person_branch(new.person_id);
    if new.branch_id is null then
      raise exception 'unknown person' using errcode = '23503';
    end if;
    if v_api then
      new.enrolled_on := current_date; new.left_at := null;
      if not exists (select 1 from public.reading_plans p where p.id = new.plan_id and p.status = 'published') then
        raise exception 'this plan is not open' using errcode = '23514';
      end if;
    end if;
    return new;
  end if;
  if v_api and (to_jsonb(new) - array['share_progress', 'left_at', 'updated_at', 'updated_by'])
            <> (to_jsonb(old) - array['share_progress', 'left_at', 'updated_at', 'updated_by']) then
    raise exception 'a reader changes only their sharing choice, or leaves the plan' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger reading_enrollments_guard before insert or update on public.reading_enrollments
  for each row execute function app.guard_reading_enrollment();

-- A completion: a day that exists in the plan, not in the future, for a reader still in the plan.
create function app.guard_reading_completion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_plan uuid; v_starts date; v_left timestamptz;
begin
  select e.plan_id, p.starts_on, e.left_at into v_plan, v_starts, v_left
  from public.reading_enrollments e join public.reading_plans p on p.id = e.plan_id
  where e.id = new.enrollment_id;
  if v_plan is null or v_left is not null then
    raise exception 'not following this plan' using errcode = '23514';
  end if;
  if not exists (select 1 from public.reading_plan_days d where d.plan_id = v_plan and d.day_number = new.day_number) then
    raise exception 'this day is not in the plan' using errcode = '23514';
  end if;
  if v_starts + (new.day_number - 1) > current_date + 1 then
    raise exception 'this reading is not open yet' using errcode = '23514';
  end if;
  if current_setting('role', true) in ('authenticated', 'anon') then new.completed_at := now(); end if;
  return new;
end $$;
create trigger reading_completions_guard before insert on public.reading_completions
  for each row execute function app.guard_reading_completion();
create trigger reading_completions_append_only before update or delete on public.reading_completions
  for each row execute function app.append_only();

-- The recipient may only mark a word as read.
create function app.guard_reading_encouragement() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_api_user() and (to_jsonb(new) - 'read_at') <> (to_jsonb(old) - 'read_at') then
    raise exception 'a word of encouragement is not edited' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger reading_encouragements_guard before update on public.reading_encouragements
  for each row execute function app.guard_reading_encouragement();

create function app.reading_follow_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.reading_enrollments set branch_id = new.primary_branch_id
  where person_id = new.id and branch_id <> new.primary_branch_id;
  return null;
end $$;
create trigger persons_reading_branch after update of primary_branch_id on public.persons
  for each row execute function app.reading_follow_person();

create trigger reading_plans_lock_tenant before update on public.reading_plans for each row execute function app.lock_tenant_key();
create trigger reading_plan_days_lock_tenant before update on public.reading_plan_days for each row execute function app.lock_tenant_key();
create trigger reading_enrollments_lock_tenant before update on public.reading_enrollments for each row execute function app.lock_tenant_key();
create trigger reading_completions_lock_tenant before update on public.reading_completions for each row execute function app.lock_tenant_key();
create trigger reading_reflections_lock_tenant before update on public.reading_reflections for each row execute function app.lock_tenant_key();
create trigger reading_encouragements_lock_tenant before update on public.reading_encouragements for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.reading_plans for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.reading_plan_days for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.reading_enrollments for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.reading_reflections for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.reading_plans for each row execute function app.audit();
create trigger audit after insert or update or delete on public.reading_plan_days for each row execute function app.audit();
-- No audit trigger on reflections (their text must not be copied anywhere), completions or enrollments (personal activity).

grant all on public.reading_plans, public.reading_plan_days, public.reading_enrollments, public.reading_completions,
             public.reading_reflections, public.reading_encouragements to service_role;
grant select, insert, update on public.reading_plans to authenticated;
grant select, insert, update, delete on public.reading_plan_days to authenticated;
grant select, insert, update on public.reading_enrollments to authenticated;
grant select, insert on public.reading_completions to authenticated;
grant select, insert, update, delete on public.reading_reflections to authenticated;
grant select, update on public.reading_encouragements to authenticated;
alter table public.reading_plans enable row level security;
alter table public.reading_plan_days enable row level security;
alter table public.reading_enrollments enable row level security;
alter table public.reading_completions enable row level security;
alter table public.reading_reflections enable row level security;
alter table public.reading_encouragements enable row level security;

-- Plans: everybody of the church reads published and archived plans; drafts are for those who manage them.
create policy reading_plans_select on public.reading_plans for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (status <> 'draft' or organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[])));
create policy reading_plans_insert on public.reading_plans for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]));
create policy reading_plans_update on public.reading_plans for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]));

-- Days follow their plan (the sub-select runs under the caller's own plan policy).
create policy reading_plan_days_select on public.reading_plan_days for select to authenticated
  using (exists (select 1 from public.reading_plans p where p.id = reading_plan_days.plan_id));
create policy reading_plan_days_insert on public.reading_plan_days for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]));
create policy reading_plan_days_update on public.reading_plan_days for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]));
create policy reading_plan_days_delete on public.reading_plan_days for delete to authenticated
  using (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]));

-- Enrollments: the reader; leaders with reading.view in the branch, only if the reader shares.
create policy reading_enrollments_select on public.reading_enrollments for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (person_id = any ((select app.my_person_ids())::uuid[])
              or (share_progress and left_at is null
                  and branch_id = any ((select app.branch_ids('reading.view'))::uuid[]))));
create policy reading_enrollments_insert on public.reading_enrollments for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and person_id = any ((select app.my_person_ids())::uuid[]));
create policy reading_enrollments_update on public.reading_enrollments for update to authenticated
  using (person_id = any ((select app.my_person_ids())::uuid[]))
  with check (person_id = any ((select app.my_person_ids())::uuid[]));

-- Completions follow their enrollment for reading; only the reader adds one.
create policy reading_completions_select on public.reading_completions for select to authenticated
  using (exists (select 1 from public.reading_enrollments e where e.id = reading_completions.enrollment_id));
create policy reading_completions_insert on public.reading_completions for insert to authenticated
  with check (exists (select 1 from public.reading_enrollments e
                      where e.id = reading_completions.enrollment_id and e.organization_id = reading_completions.organization_id
                        and e.person_id = any ((select app.my_person_ids())::uuid[])));

-- Reflections: the author only. There is deliberately no policy for staff.
create policy reading_reflections_own on public.reading_reflections for all to authenticated
  using (exists (select 1 from public.reading_enrollments e
                 where e.id = reading_reflections.enrollment_id and e.person_id = any ((select app.my_person_ids())::uuid[])))
  with check (exists (select 1 from public.reading_enrollments e
                      where e.id = reading_reflections.enrollment_id and e.organization_id = reading_reflections.organization_id
                        and e.person_id = any ((select app.my_person_ids())::uuid[])));

-- Words of encouragement: the recipient, and leaders with reading.view in the branch (the log).
create policy reading_encouragements_select on public.reading_encouragements for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (person_id = any ((select app.my_person_ids())::uuid[])
              or branch_id = any ((select app.branch_ids('reading.view'))::uuid[])));
create policy reading_encouragements_update on public.reading_encouragements for update to authenticated
  using (person_id = any ((select app.my_person_ids())::uuid[]))
  with check (person_id = any ((select app.my_person_ids())::uuid[]));

-- Functions ----------------------------------------------------------------
-- Send a word to a reader. Needs reading.encourage in the reader's branch, and
-- a reader who shares their progress: a leader cannot write to somebody whose
-- reading they are not allowed to know about.
create function public.send_encouragement(p_person_id uuid, p_body text, p_plan_id uuid default null, p_milestone text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_branch uuid; v_org uuid; v_id uuid;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select p.primary_branch_id, p.organization_id into v_branch, v_org from public.persons p where p.id = p_person_id;
  if v_branch is null or not app.has_permission('reading.encourage', v_org, v_branch)
     or not exists (select 1 from public.reading_enrollments e
                    where e.person_id = p_person_id and e.share_progress and e.left_at is null
                      and (p_plan_id is null or e.plan_id = p_plan_id)) then
    raise exception 'reader not found or not allowed' using errcode = '42501';
  end if;
  insert into public.reading_encouragements (organization_id, branch_id, plan_id, person_id, sender_profile_id, kind, milestone, body)
  values (v_org, v_branch, p_plan_id, p_person_id, (select auth.uid()),
          case when p_milestone is null then 'encouragement' else 'milestone' end, p_milestone, btrim(p_body))
  returning id into v_id;
  return v_id;
end $$;

-- Totals for a plan in the caller's branches: everybody counts, nobody is named.
create function public.reading_overview(p_plan_id uuid)
returns table (enrolled bigint, sharing bigint, active_7d bigint, read_today bigint)
language sql stable security definer set search_path = '' as $$
  select count(*), count(*) filter (where e.share_progress),
         count(*) filter (where exists (select 1 from public.reading_completions c
                                        where c.enrollment_id = e.id and c.completed_at >= now() - interval '7 days')),
         count(*) filter (where exists (select 1 from public.reading_completions c
                                        where c.enrollment_id = e.id and c.completed_at::date = current_date))
  from public.reading_enrollments e
  where e.plan_id = p_plan_id and e.left_at is null
    and app.is_active()
    and e.branch_id = any (app.branch_ids('reading.view'))
$$;

-- Readers who share their progress, in the caller's branches, in alphabetical order.
create function public.reading_progress(p_plan_id uuid)
returns table (person_id uuid, first_name text, last_name text, enrolled_on date, completed bigint, last_read_on date)
language sql stable set search_path = '' as $$
  select p.id, p.first_name, p.last_name, e.enrolled_on,
         (select count(*) from public.reading_completions c where c.enrollment_id = e.id),
         (select max(c.completed_at)::date from public.reading_completions c where c.enrollment_id = e.id)
  from public.reading_enrollments e
  join public.persons p on p.id = e.person_id
  where e.plan_id = p_plan_id and e.share_progress and e.left_at is null
    and e.branch_id = any (app.branch_ids('reading.view'))
  order by lower(p.last_name), lower(p.first_name), p.id
  limit 500
$$;

grant execute on function
  public.send_encouragement(uuid, text, uuid, text),
  public.reading_overview(uuid),
  public.reading_progress(uuid)
to authenticated;
