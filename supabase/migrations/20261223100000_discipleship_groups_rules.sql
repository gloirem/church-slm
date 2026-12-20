-- CHURCH OS · Division 03 · increments B and C: discipleship pathways, small
-- groups and referrals, follow-up rules and reminders, pastoral totals.
--
-- Rules of this file:
--  * a small-group leader sees the people of their own group and nothing else;
--  * a confidential referral is read by pastors and counsellors, not by the
--    group side of the house, and what follows it is a case (increment A);
--  * a follow-up rule only ever creates a REMINDER for a human. No rule
--    changes a status, opens a case, assigns a person or decides anything;
--  * the totals are numbers. No list of people, no ranking.

-- ---------------------------------------------------------------------------
-- Discipleship
-- ---------------------------------------------------------------------------
create table public.discipleship_pathways (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name            text not null check (char_length(btrim(name)) between 1 and 120),
  description     text check (description is null or char_length(description) <= 600),
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, name)
);

create table public.pathway_stages (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  pathway_id      uuid not null,
  sort_order      integer not null default 10 check (sort_order between 1 and 9999),
  title           text not null check (char_length(btrim(title)) between 1 and 160),
  objectives      text check (objectives is null or char_length(objectives) <= 1000),
  activities      text check (activities is null or char_length(activities) <= 1000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, pathway_id) references public.discipleship_pathways (organization_id, id)
);
create index pathway_stages_pathway_idx on public.pathway_stages (pathway_id, sort_order);
create index pathway_stages_org_idx on public.pathway_stages (organization_id);

create table public.pathway_enrollments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid not null,
  pathway_id       uuid not null,
  person_id        uuid not null,
  mentor_person_id uuid,
  status           text not null default 'active' check (status in ('active', 'paused', 'completed', 'withdrawn')),
  started_on       date not null default current_date,
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (pathway_id, person_id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, pathway_id) references public.discipleship_pathways (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, mentor_person_id) references public.persons (organization_id, id),
  check (mentor_person_id is null or mentor_person_id <> person_id)
);
create index pathway_enrollments_person_idx on public.pathway_enrollments (person_id);
create index pathway_enrollments_mentor_idx on public.pathway_enrollments (mentor_person_id) where mentor_person_id is not null;
create index pathway_enrollments_branch_idx on public.pathway_enrollments (branch_id, status);
create index pathway_enrollments_org_branch_idx on public.pathway_enrollments (organization_id, branch_id);

create table public.stage_completions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  enrollment_id   uuid not null,
  stage_id        uuid not null,
  completed_on    date not null default current_date,
  note            text check (note is null or char_length(note) <= 300),
  recorded_by     uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  unique (enrollment_id, stage_id),
  foreign key (organization_id, enrollment_id) references public.pathway_enrollments (organization_id, id),
  foreign key (organization_id, stage_id) references public.pathway_stages (organization_id, id)
);
create index stage_completions_stage_idx on public.stage_completions (stage_id);
create index stage_completions_org_idx on public.stage_completions (organization_id);

-- ---------------------------------------------------------------------------
-- Small groups
-- ---------------------------------------------------------------------------
create table public.small_groups (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid not null,
  name             text not null check (char_length(btrim(name)) between 1 and 120),
  leader_person_id uuid,
  meeting_day      text check (meeting_day is null or char_length(meeting_day) <= 120),
  place            text check (place is null or char_length(place) <= 160),
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, leader_person_id) references public.persons (organization_id, id)
);
create index small_groups_branch_idx on public.small_groups (branch_id);
create index small_groups_leader_idx on public.small_groups (leader_person_id) where leader_person_id is not null;
create index small_groups_org_branch_idx on public.small_groups (organization_id, branch_id);

create table public.small_group_members (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  group_id        uuid not null,
  person_id       uuid not null,
  joined_on       date not null default current_date,
  left_on         date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, group_id) references public.small_groups (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create unique index small_group_members_active_idx on public.small_group_members (group_id, person_id) where left_on is null;
create index small_group_members_person_idx on public.small_group_members (person_id);
create index small_group_members_org_idx on public.small_group_members (organization_id);

create table public.small_group_meetings (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  group_id        uuid not null,
  held_on         date not null,
  starts_at       time,
  topic           text check (topic is null or char_length(topic) <= 200),
  notes           text check (notes is null or char_length(notes) <= 2000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (group_id, held_on),
  foreign key (organization_id, group_id) references public.small_groups (organization_id, id)
);
create index small_group_meetings_org_idx on public.small_group_meetings (organization_id);

create table public.small_group_attendance (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  meeting_id      uuid not null,
  person_id       uuid not null,
  created_at      timestamptz not null default now(),
  unique (meeting_id, person_id),
  foreign key (organization_id, meeting_id) references public.small_group_meetings (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index small_group_attendance_person_idx on public.small_group_attendance (person_id);
create index small_group_attendance_org_idx on public.small_group_attendance (organization_id);

create table public.pastoral_referrals (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  group_id        uuid,
  person_id       uuid not null,
  kind            text not null default 'follow_up' check (kind in ('follow_up', 'confidential')),
  message         text check (message is null or char_length(message) <= 600),
  status          text not null default 'open' check (status in ('open', 'taken', 'closed')),
  raised_by       uuid,
  taken_by        uuid references public.profiles (id),
  taken_at        timestamptz,
  closed_at       timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, group_id) references public.small_groups (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index pastoral_referrals_branch_idx on public.pastoral_referrals (branch_id, status);
create index pastoral_referrals_person_idx on public.pastoral_referrals (person_id);
create index pastoral_referrals_group_idx on public.pastoral_referrals (group_id) where group_id is not null;
create index pastoral_referrals_org_branch_idx on public.pastoral_referrals (organization_id, branch_id);

-- ---------------------------------------------------------------------------
-- Follow-up rules and the reminders they create
-- ---------------------------------------------------------------------------
create table public.care_rules (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  trigger         text not null check (trigger in ('new_member', 'first_time_visitor', 'prayer_request', 'missed_appointment', 'follow_up_deadline', 'discipleship_milestone')),
  enabled         boolean not null default true,
  days_after      integer not null default 3 check (days_after between 0 and 90),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, trigger)
);

create table public.care_reminders (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id),
  branch_id           uuid not null,
  trigger             text not null,
  person_id           uuid not null,
  due_on              date not null,
  status              text not null default 'open' check (status in ('open', 'done', 'dismissed')),
  assigned_profile_id uuid references public.profiles (id),
  restricted          boolean not null default false,
  source_type         text not null,
  source_id           uuid not null,
  closed_by           uuid,
  closed_at           timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (trigger, source_type, source_id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index care_reminders_branch_idx on public.care_reminders (branch_id, status, due_on);
create index care_reminders_person_idx on public.care_reminders (person_id);
create index care_reminders_assigned_idx on public.care_reminders (assigned_profile_id) where assigned_profile_id is not null;
create index care_reminders_org_branch_idx on public.care_reminders (organization_id, branch_id);

-- ---------------------------------------------------------------------------
-- Helpers (definer: they are used inside policies, where reading the other
-- table under its own policy would loop)
-- ---------------------------------------------------------------------------
create function app.led_group_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(g.id), '{}') from public.small_groups g
  where g.leader_person_id = any (app.my_person_ids()) and g.archived_at is null and app.is_active()
$$;
create function app.joined_group_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.group_id), '{}') from public.small_group_members m
  where m.person_id = any (app.my_person_ids()) and m.left_on is null and app.is_active()
$$;
create function app.visible_enrollment_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(e.id), '{}') from public.pathway_enrollments e
  where app.is_active() and e.organization_id = any (app.org_ids())
    and (e.person_id = any (app.my_person_ids()) or e.mentor_person_id = any (app.my_person_ids())
         or e.branch_id = any (app.branch_ids('discipleship.manage')))
$$;
create function app.recordable_enrollment_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(e.id), '{}') from public.pathway_enrollments e
  where app.is_active() and e.organization_id = any (app.org_ids()) and e.status in ('active', 'completed')
    and (e.mentor_person_id = any (app.my_person_ids()) or e.branch_id = any (app.branch_ids('discipleship.manage')))
$$;
grant execute on function app.led_group_ids(), app.joined_group_ids(), app.visible_enrollment_ids(), app.recordable_enrollment_ids() to authenticated;

-- A reminder, if the church switched the rule on. Never anything else.
create function app.care_remind(p_org uuid, p_branch uuid, p_trigger text, p_person uuid, p_source_type text, p_source_id uuid,
                                p_due date default null, p_assigned uuid default null, p_restricted boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare v_rule public.care_rules;
begin
  if not app._module_enabled(p_org, 'pastoral') then return; end if;
  select * into v_rule from public.care_rules r where r.organization_id = p_org and r.trigger = p_trigger and r.enabled;
  if v_rule.id is null then return; end if;
  insert into public.care_reminders (organization_id, branch_id, trigger, person_id, due_on, assigned_profile_id, restricted, source_type, source_id)
  values (p_org, p_branch, p_trigger, p_person, coalesce(p_due, current_date + v_rule.days_after), p_assigned, p_restricted, p_source_type, p_source_id)
  on conflict (trigger, source_type, source_id) do update
    set due_on = excluded.due_on, assigned_profile_id = excluded.assigned_profile_id, status = 'open', closed_at = null, closed_by = null, updated_at = now();
end $$;
revoke all on function app.care_remind(uuid, uuid, text, uuid, text, uuid, date, uuid, boolean) from public;

create function app.remind_on_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'members' then
    perform app.care_remind(new.organization_id, new.branch_id, 'new_member', new.person_id, 'member', new.id);
  elsif tg_table_name = 'followups' then
    perform app.care_remind(new.organization_id, new.branch_id, 'first_time_visitor', new.person_id, 'followup', new.id);
  elsif tg_table_name = 'prayer_requests' then
    if tg_op = 'INSERT' and new.person_id is not null and new.confidentiality <> 'private' then
      perform app.care_remind(new.organization_id, new.branch_id, 'prayer_request', new.person_id, 'prayer', new.id);
    elsif tg_op = 'UPDATE' and new.person_id is not null and new.follow_up_on is not null and new.follow_up_on is distinct from old.follow_up_on then
      -- a private request reminds only the pastor who holds it
      perform app.care_remind(new.organization_id, new.branch_id, 'follow_up_deadline', new.person_id, 'prayer', new.id, new.follow_up_on,
                              new.assigned_profile_id, new.confidentiality = 'private');
    end if;
  elsif tg_table_name = 'pastoral_cases' then
    if new.next_follow_up_on is not null and (tg_op = 'INSERT' or new.next_follow_up_on is distinct from old.next_follow_up_on) then
      -- a case reminds its lead alone
      perform app.care_remind(new.organization_id, new.branch_id, 'follow_up_deadline', new.person_id, 'case', new.id, new.next_follow_up_on, new.lead_profile_id, true);
    end if;
  elsif tg_table_name = 'counseling_appointments' then
    if new.status = 'missed' and old.status is distinct from 'missed' then
      perform app.care_remind(new.organization_id, new.branch_id, 'missed_appointment', new.person_id, 'appointment', new.id, null, new.counselor_profile_id, true);
    end if;
  elsif tg_table_name = 'pathway_enrollments' then
    if new.status = 'completed' and old.status is distinct from 'completed' then
      perform app.care_remind(new.organization_id, new.branch_id, 'discipleship_milestone', new.person_id, 'enrollment', new.id);
    end if;
  end if;
  return null;
end $$;
create trigger care_remind after insert on public.members for each row execute function app.remind_on_event();
create trigger care_remind after insert on public.followups for each row execute function app.remind_on_event();
create trigger care_remind after insert or update on public.prayer_requests for each row execute function app.remind_on_event();
create trigger care_remind after insert or update on public.pastoral_cases for each row execute function app.remind_on_event();
create trigger care_remind after update on public.counseling_appointments for each row execute function app.remind_on_event();
create trigger care_remind after update on public.pathway_enrollments for each row execute function app.remind_on_event();

-- ---------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------
create function app.guard_enrollment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.person_id, new.pathway_id) is distinct from (old.person_id, old.pathway_id) then
    raise exception 'an enrolment keeps its person and its pathway' using errcode = '42501';
  end if;
  new.branch_id := app.person_branch(new.person_id);
  if new.branch_id is null then raise exception 'unknown person' using errcode = '23503'; end if;
  if tg_op = 'INSERT' and exists (select 1 from public.discipleship_pathways p where p.id = new.pathway_id and p.archived_at is not null) then
    raise exception 'this pathway is archived' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    new.completed_at := case when new.status = 'completed' then coalesce(new.completed_at, now()) end;
  end if;
  return new;
end $$;
create trigger pathway_enrollments_guard before insert or update on public.pathway_enrollments
  for each row execute function app.guard_enrollment();

-- The last stage recorded completes the pathway; a stage taken back reopens it.
create function app.sync_enrollment_progress() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_enrollment uuid := coalesce(new.enrollment_id, old.enrollment_id); v_row public.pathway_enrollments; v_left integer;
begin
  select * into v_row from public.pathway_enrollments e where e.id = v_enrollment for update;
  if v_row.id is null or v_row.status not in ('active', 'completed') then return null; end if;
  select count(*) into v_left from public.pathway_stages s
  where s.pathway_id = v_row.pathway_id
    and not exists (select 1 from public.stage_completions c where c.enrollment_id = v_enrollment and c.stage_id = s.id);
  if v_left = 0 and v_row.status = 'active' then
    update public.pathway_enrollments set status = 'completed' where id = v_enrollment;
  elsif v_left > 0 and v_row.status = 'completed' then
    update public.pathway_enrollments set status = 'active' where id = v_enrollment;
  end if;
  return null;
end $$;
create function app.guard_stage_completion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.pathway_enrollments e join public.pathway_stages s on s.pathway_id = e.pathway_id
                 where e.id = new.enrollment_id and s.id = new.stage_id) then
    raise exception 'this stage belongs to another pathway' using errcode = '23514';
  end if;
  if current_setting('role', true) in ('authenticated', 'anon') then new.recorded_by := (select auth.uid()); end if;
  return new;
end $$;
create trigger stage_completions_guard before insert on public.stage_completions for each row execute function app.guard_stage_completion();
create trigger stage_completions_sync after insert or delete on public.stage_completions for each row execute function app.sync_enrollment_progress();

create function app.guard_group_child() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_group uuid;
begin
  if tg_table_name = 'small_group_attendance' then
    select m.group_id into v_group from public.small_group_meetings m where m.id = new.meeting_id;
    if not exists (select 1 from public.small_group_members gm where gm.group_id = v_group and gm.person_id = new.person_id) then
      raise exception 'this person is not in the group' using errcode = '23514';
    end if;
  elsif tg_op = 'UPDATE' and new.group_id is distinct from old.group_id then
    raise exception 'this line stays with its group' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger small_group_members_guard before update on public.small_group_members for each row execute function app.guard_group_child();
create trigger small_group_meetings_guard before update on public.small_group_meetings for each row execute function app.guard_group_child();
create trigger small_group_attendance_guard before insert on public.small_group_attendance for each row execute function app.guard_group_child();

create function app.guard_referral() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_api boolean := current_setting('role', true) in ('authenticated', 'anon'); v_uid uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    new.branch_id := app.person_branch(new.person_id);
    if new.branch_id is null then raise exception 'unknown person' using errcode = '23503'; end if;
    if v_api then
      new.raised_by := v_uid; new.status := 'open'; new.taken_by := null; new.taken_at := null; new.closed_at := null;
      if new.group_id is not null and not exists (
           select 1 from public.small_group_members gm where gm.group_id = new.group_id and gm.person_id = new.person_id and gm.left_on is null) then
        raise exception 'this person is not in that group' using errcode = '23514';
      end if;
    end if;
    return new;
  end if;
  if v_api then
    if (to_jsonb(new) - array['status', 'taken_by', 'taken_at', 'closed_at', 'updated_at', 'updated_by'])
         <> (to_jsonb(old) - array['status', 'taken_by', 'taken_at', 'closed_at', 'updated_at', 'updated_by']) then
      raise exception 'a referral keeps its words' using errcode = '42501';
    end if;
    if new.taken_by is distinct from old.taken_by and new.taken_by is distinct from v_uid then
      raise exception 'a referral is taken in one''s own name' using errcode = '42501';
    end if;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'taken' then new.taken_by := coalesce(new.taken_by, v_uid); new.taken_at := now(); end if;
    new.closed_at := case when new.status = 'closed' then now() end;
  end if;
  return new;
end $$;
create trigger pastoral_referrals_guard before insert or update on public.pastoral_referrals for each row execute function app.guard_referral();

create function app.guard_reminder() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_api_user() then
    if (to_jsonb(new) - array['status', 'closed_by', 'closed_at', 'updated_at']) <> (to_jsonb(old) - array['status', 'closed_by', 'closed_at', 'updated_at']) then
      raise exception 'a reminder can only be marked done or dismissed' using errcode = '42501';
    end if;
  end if;
  if new.status is distinct from old.status then
    new.closed_at := case when new.status <> 'open' then now() end;
    new.closed_by := case when new.status <> 'open' then (select auth.uid()) end;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger care_reminders_guard before update on public.care_reminders for each row execute function app.guard_reminder();

do $$
declare t text;
begin
  foreach t in array array['discipleship_pathways', 'pathway_stages', 'pathway_enrollments', 'small_groups', 'small_group_members',
                           'small_group_meetings', 'pastoral_referrals', 'care_rules'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
  end loop;
  foreach t in array array['stage_completions', 'small_group_attendance', 'care_reminders'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
  end loop;
end $$;
create trigger audit after insert or update or delete on public.discipleship_pathways for each row execute function app.audit();
create trigger audit after insert or update or delete on public.small_groups for each row execute function app.audit();
create trigger audit after insert or update or delete on public.care_rules for each row execute function app.audit();

-- ---------------------------------------------------------------------------
-- Grants and row-level security
-- ---------------------------------------------------------------------------
grant all on public.discipleship_pathways, public.pathway_stages, public.pathway_enrollments, public.stage_completions, public.small_groups,
  public.small_group_members, public.small_group_meetings, public.small_group_attendance, public.pastoral_referrals, public.care_rules, public.care_reminders to service_role;
grant select, insert, update on public.discipleship_pathways, public.pathway_enrollments, public.small_groups, public.small_group_members,
  public.small_group_meetings, public.pastoral_referrals, public.care_rules to authenticated;
grant select, insert, update, delete on public.pathway_stages to authenticated;
grant select, insert, delete on public.stage_completions, public.small_group_attendance to authenticated;
grant select, update on public.care_reminders to authenticated;

do $$
declare t text;
begin
  foreach t in array array['discipleship_pathways', 'pathway_stages', 'pathway_enrollments', 'stage_completions', 'small_groups', 'small_group_members',
                           'small_group_meetings', 'small_group_attendance', 'pastoral_referrals', 'care_rules', 'care_reminders'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Pathways and their stages: everyone in the church reads them; discipleship.manage writes.
create policy discipleship_pathways_select on public.discipleship_pathways for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]));
create policy discipleship_pathways_insert on public.discipleship_pathways for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and exists (select 1 from public.branches b where b.organization_id = discipleship_pathways.organization_id and b.id = any ((select app.branch_ids('discipleship.manage'))::uuid[])));
create policy discipleship_pathways_update on public.discipleship_pathways for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.branches b where b.organization_id = discipleship_pathways.organization_id and b.id = any ((select app.branch_ids('discipleship.manage'))::uuid[])))
  with check (organization_id = any ((select app.org_ids())::uuid[]));
create policy pathway_stages_select on public.pathway_stages for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]));
create policy pathway_stages_write on public.pathway_stages for all to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.branches b where b.organization_id = pathway_stages.organization_id and b.id = any ((select app.branch_ids('discipleship.manage'))::uuid[])))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.branches b where b.organization_id = pathway_stages.organization_id and b.id = any ((select app.branch_ids('discipleship.manage'))::uuid[])));

create policy pathway_enrollments_select on public.pathway_enrollments for select to authenticated
  using (id = any ((select app.visible_enrollment_ids())::uuid[]));
create policy pathway_enrollments_insert on public.pathway_enrollments for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('discipleship.manage'))::uuid[]));
create policy pathway_enrollments_update on public.pathway_enrollments for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('discipleship.manage'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('discipleship.manage'))::uuid[]));

create policy stage_completions_select on public.stage_completions for select to authenticated
  using (enrollment_id = any ((select app.visible_enrollment_ids())::uuid[]));
create policy stage_completions_insert on public.stage_completions for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and enrollment_id = any ((select app.recordable_enrollment_ids())::uuid[]));
create policy stage_completions_delete on public.stage_completions for delete to authenticated
  using (enrollment_id = any ((select app.recordable_enrollment_ids())::uuid[]));

-- Groups
create policy small_groups_select on public.small_groups for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('groups.manage'))::uuid[])
              or id = any ((select app.led_group_ids())::uuid[]) or id = any ((select app.joined_group_ids())::uuid[])));
create policy small_groups_insert on public.small_groups for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('groups.manage'))::uuid[]));
create policy small_groups_update on public.small_groups for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('groups.manage'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('groups.manage'))::uuid[]));

create policy small_group_members_select on public.small_group_members for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (group_id = any ((select app.led_group_ids())::uuid[])
              or person_id = any ((select app.my_person_ids())::uuid[])
              or exists (select 1 from public.small_groups g where g.id = group_id and g.branch_id = any ((select app.branch_ids('groups.manage'))::uuid[]))));
create policy small_group_members_insert on public.small_group_members for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and exists (select 1 from public.small_groups g where g.id = group_id and g.branch_id = any ((select app.branch_ids('groups.manage'))::uuid[])));
create policy small_group_members_update on public.small_group_members for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.small_groups g where g.id = group_id and g.branch_id = any ((select app.branch_ids('groups.manage'))::uuid[])))
  with check (organization_id = any ((select app.org_ids())::uuid[]));

create policy small_group_meetings_select on public.small_group_meetings for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (group_id = any ((select app.led_group_ids())::uuid[]) or group_id = any ((select app.joined_group_ids())::uuid[])
              or exists (select 1 from public.small_groups g where g.id = group_id and g.branch_id = any ((select app.branch_ids('groups.manage'))::uuid[]))));
create policy small_group_meetings_insert on public.small_group_meetings for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and (group_id = any ((select app.led_group_ids())::uuid[])
                   or exists (select 1 from public.small_groups g where g.id = group_id and g.branch_id = any ((select app.branch_ids('groups.manage'))::uuid[]))));
create policy small_group_meetings_update on public.small_group_meetings for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (group_id = any ((select app.led_group_ids())::uuid[])
              or exists (select 1 from public.small_groups g where g.id = group_id and g.branch_id = any ((select app.branch_ids('groups.manage'))::uuid[]))))
  with check (organization_id = any ((select app.org_ids())::uuid[]));

create policy small_group_attendance_select on public.small_group_attendance for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.small_group_meetings m where m.id = meeting_id
                     and (m.group_id = any ((select app.led_group_ids())::uuid[])
                          or exists (select 1 from public.small_groups g where g.id = m.group_id and g.branch_id = any ((select app.branch_ids('groups.manage'))::uuid[])))));
create policy small_group_attendance_insert on public.small_group_attendance for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and exists (select 1 from public.small_group_meetings m where m.id = meeting_id
                          and (m.group_id = any ((select app.led_group_ids())::uuid[])
                               or exists (select 1 from public.small_groups g where g.id = m.group_id and g.branch_id = any ((select app.branch_ids('groups.manage'))::uuid[])))));
create policy small_group_attendance_delete on public.small_group_attendance for delete to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.small_group_meetings m where m.id = meeting_id
                     and (m.group_id = any ((select app.led_group_ids())::uuid[])
                          or exists (select 1 from public.small_groups g where g.id = m.group_id and g.branch_id = any ((select app.branch_ids('groups.manage'))::uuid[])))));

-- Referrals: the leader who raised it follows its state; the follow-up kind goes
-- to the pastoral team, the confidential kind to pastors and counsellors only,
-- and once one of them has taken it, to that one alone.
create policy pastoral_referrals_select on public.pastoral_referrals for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (raised_by = (select auth.uid())
              or (kind = 'follow_up' and branch_id = any ((select app.branch_ids('care.prayer.manage'))::uuid[]))
              or (kind = 'confidential' and branch_id = any ((select app.branch_ids('care.cases.open'))::uuid[])
                  and (taken_by is null or taken_by = (select auth.uid())))));
create policy pastoral_referrals_insert on public.pastoral_referrals for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and (group_id = any ((select app.led_group_ids())::uuid[])
                   or branch_id = any ((select app.branch_ids('care.prayer.manage'))::uuid[])));
create policy pastoral_referrals_update on public.pastoral_referrals for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and ((kind = 'follow_up' and branch_id = any ((select app.branch_ids('care.prayer.manage'))::uuid[]))
              or (kind = 'confidential' and branch_id = any ((select app.branch_ids('care.cases.open'))::uuid[])
                  and (taken_by is null or taken_by = (select auth.uid())))))
  with check (organization_id = any ((select app.org_ids())::uuid[]));

-- Rules: read by the pastoral team, written with care.rules.manage (organisation level).
create policy care_rules_select on public.care_rules for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (organization_id = any ((select app.permission_org_ids('care.rules.manage'))::uuid[])
              or exists (select 1 from public.branches b where b.organization_id = care_rules.organization_id and b.id = any ((select app.branch_ids('care.prayer.manage'))::uuid[]))));
create policy care_rules_insert on public.care_rules for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('care.rules.manage'))::uuid[]));
create policy care_rules_update on public.care_rules for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('care.rules.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('care.rules.manage'))::uuid[]));

create policy care_reminders_select on public.care_reminders for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and case when restricted then assigned_profile_id = (select auth.uid())
                  else branch_id = any ((select app.branch_ids('care.prayer.manage'))::uuid[]) end);
create policy care_reminders_update on public.care_reminders for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and case when restricted then assigned_profile_id = (select auth.uid())
                  else branch_id = any ((select app.branch_ids('care.prayer.manage'))::uuid[]) end)
  with check (organization_id = any ((select app.org_ids())::uuid[]));

-- ---------------------------------------------------------------------------
-- Functions for the screens
-- ---------------------------------------------------------------------------
-- The people of a group, for its leader (who has no access to the register).
create function public.group_roster(p_group_id uuid)
returns table (person_id uuid, first_name text, last_name text, phone text, joined_on date)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name, p.last_name, p.phone, m.joined_on
  from public.small_group_members m
  join public.small_groups g on g.id = m.group_id
  join public.persons p on p.id = m.person_id
  where m.group_id = p_group_id and m.left_on is null and app.is_active()
    and g.organization_id = any (app.org_ids())
    and (g.id = any (app.led_group_ids()) or g.branch_id = any (app.branch_ids('groups.manage')))
  order by lower(p.last_name), lower(p.first_name)
$$;

-- Names for a discipleship list, for the mentor (same reason).
create function public.my_mentees(p_organization_id uuid)
returns table (enrollment_id uuid, person_id uuid, first_name text, last_name text, pathway_id uuid, status text)
language sql stable security definer set search_path = '' as $$
  select e.id, p.id, p.first_name, p.last_name, e.pathway_id, e.status
  from public.pathway_enrollments e join public.persons p on p.id = e.person_id
  where e.organization_id = p_organization_id and app.is_active() and p_organization_id = any (app.org_ids())
    and e.mentor_person_id = any (app.my_person_ids()) and e.status in ('active', 'paused')
  order by lower(p.last_name), lower(p.first_name)
$$;

-- Totals: numbers only, for the branches where the caller holds care.dashboard.
create function public.care_dashboard(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with b as (select unnest(app.branch_ids('care.dashboard')) as id),
       scope as (select id from b where app.is_active() and p_organization_id = any (app.org_ids())),
       months as (select date_trunc('month', current_date) - (n || ' months')::interval as month from generate_series(5, 0, -1) n)
  select jsonb_build_object(
    'branches', (select count(*) from scope),
    'cases_open', (select count(*) from public.pastoral_cases c where c.organization_id = p_organization_id and c.branch_id in (select id from scope) and c.status not in ('resolved', 'closed')),
    'cases_follow_up_due', (select count(*) from public.pastoral_cases c where c.organization_id = p_organization_id and c.branch_id in (select id from scope) and c.status not in ('resolved', 'closed') and c.next_follow_up_on <= current_date),
    'prayer_pending', (select count(*) from public.prayer_requests r where r.organization_id = p_organization_id and r.branch_id in (select id from scope) and r.status in ('submitted', 'under_review')),
    'prayer_in_progress', (select count(*) from public.prayer_requests r where r.organization_id = p_organization_id and r.branch_id in (select id from scope) and r.status in ('assigned', 'in_progress', 'follow_up_required')),
    'appointments_requested', (select count(*) from public.counseling_appointments a where a.organization_id = p_organization_id and a.branch_id in (select id from scope) and a.status = 'requested'),
    'appointments_upcoming', (select count(*) from public.counseling_appointments a where a.organization_id = p_organization_id and a.branch_id in (select id from scope) and a.status = 'confirmed' and a.starts_at >= now()),
    'reminders_open', (select count(*) from public.care_reminders m where m.organization_id = p_organization_id and m.branch_id in (select id from scope) and m.status = 'open'),
    'reminders_overdue', (select count(*) from public.care_reminders m where m.organization_id = p_organization_id and m.branch_id in (select id from scope) and m.status = 'open' and m.due_on < current_date),
    'referrals_open', (select count(*) from public.pastoral_referrals f where f.organization_id = p_organization_id and f.branch_id in (select id from scope) and f.status = 'open'),
    'disciples_active', (select count(*) from public.pathway_enrollments e where e.organization_id = p_organization_id and e.branch_id in (select id from scope) and e.status = 'active'),
    'disciples_completed', (select count(*) from public.pathway_enrollments e where e.organization_id = p_organization_id and e.branch_id in (select id from scope) and e.status = 'completed'),
    'groups', (select count(*) from public.small_groups g where g.organization_id = p_organization_id and g.branch_id in (select id from scope) and g.archived_at is null),
    'trend', (select coalesce(jsonb_agg(jsonb_build_object(
                 'month', to_char(m.month, 'YYYY-MM'),
                 'opened', (select count(*) from public.pastoral_cases c where c.organization_id = p_organization_id and c.branch_id in (select id from scope) and date_trunc('month', c.opened_at) = m.month),
                 'resolved', (select count(*) from public.pastoral_cases c where c.organization_id = p_organization_id and c.branch_id in (select id from scope) and date_trunc('month', c.closed_at) = m.month)
               ) order by m.month), '[]'::jsonb) from months m)
  )
$$;

revoke all on function public.group_roster(uuid), public.my_mentees(uuid), public.care_dashboard(uuid) from public, anon;
grant execute on function public.group_roster(uuid), public.my_mentees(uuid), public.care_dashboard(uuid) to authenticated;
