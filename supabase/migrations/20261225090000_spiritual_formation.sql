-- CHURCH OS · Division 04 · Spiritual growth and formation, the rest of the
-- division: plan kinds, branch plans, daily question / prayer / devotional,
-- automatic encouragement with configurable messages, pastoral follow-up,
-- preferences, devotional library, formation programmes, monitoring, totals.
--
-- Rules of this file:
--  * a reading is complete only when the reader says so (unchanged);
--  * staff see the progress of readers who share it, and nobody else's: that
--    now also covers the automatic messages a reader receives;
--  * an automatic message is at most one per reader per day and never twice
--    the same for a plan; a reader can switch them off;
--  * formation check-ins and their notes are the participant's own. Staff get
--    counts.

-- ---------------------------------------------------------------------------
-- Plans and days: more to say
-- ---------------------------------------------------------------------------
alter table public.reading_plans
  add column kind text not null default 'custom' check (kind in ('full_bible', 'new_testament', 'old_testament', 'psalms_proverbs', 'days_90', 'custom')),
  add column branch_id uuid,
  add column translation text check (translation is null or char_length(translation) <= 80),
  add constraint reading_plans_branch_fk foreign key (organization_id, branch_id) references public.branches (organization_id, id);
create index reading_plans_branch_idx on public.reading_plans (branch_id) where branch_id is not null;

alter table public.reading_plan_days
  add column reflection_question text check (reflection_question is null or char_length(reflection_question) <= 600),
  add column prayer_point text check (prayer_point is null or char_length(prayer_point) <= 600),
  add column devotional text check (devotional is null or char_length(devotional) <= 4000);

alter table public.reading_encouragements
  add column body_en text check (body_en is null or char_length(body_en) <= 500);

-- A plan of one local church is joined by its own people only.
create function app.guard_reading_plan_branch() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_branch uuid;
begin
  select p.branch_id into v_branch from public.reading_plans p where p.id = new.plan_id;
  if v_branch is not null and v_branch <> new.branch_id and current_setting('role', true) in ('authenticated', 'anon') then
    raise exception 'this plan is for another local church' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger reading_enrollments_plan_branch before insert on public.reading_enrollments
  for each row execute function app.guard_reading_plan_branch();
alter trigger reading_enrollments_plan_branch on public.reading_enrollments rename to zy_plan_branch;

-- ---------------------------------------------------------------------------
-- New tables
-- ---------------------------------------------------------------------------
create table public.reading_triggers (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  code            text not null check (code in ('first', 'd7', 'd30', 'p25', 'p50', 'p75', 'p100', 'i3', 'i7', 'i14')),
  enabled         boolean not null default true,
  message_fr      text not null check (char_length(btrim(message_fr)) between 1 and 500),
  message_en      text not null check (char_length(btrim(message_en)) between 1 and 500),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, code)
);

create table public.reading_preferences (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  person_id        uuid not null,
  auto_messages    boolean not null default true,
  reminder_time    time,
  channel_email    boolean not null default false,
  channel_whatsapp boolean not null default false,
  channel_push     boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (person_id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index reading_preferences_org_idx on public.reading_preferences (organization_id);

create table public.reading_followups (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  plan_id         uuid not null,
  person_id       uuid not null,
  due_on          date not null,
  note            text check (note is null or char_length(note) <= 300),
  status          text not null default 'open' check (status in ('open', 'done')),
  done_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, plan_id) references public.reading_plans (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index reading_followups_branch_idx on public.reading_followups (branch_id, status, due_on);
create index reading_followups_person_idx on public.reading_followups (person_id);
create index reading_followups_plan_idx on public.reading_followups (plan_id);
create index reading_followups_org_branch_idx on public.reading_followups (organization_id, branch_id);

create table public.devotionals (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id),
  kind                 text not null default 'daily' check (kind in ('daily', 'weekly', 'monthly_theme', 'study')),
  language             text not null default 'fr' check (language in ('fr', 'en')),
  title                text not null check (char_length(btrim(title)) between 1 and 200),
  scripture_ref        text check (scripture_ref is null or char_length(scripture_ref) <= 200),
  body                 text not null default '' check (char_length(body) <= 20000),
  reflection_questions text check (reflection_questions is null or char_length(reflection_questions) <= 2000),
  audio_url            text check (audio_url is null or (audio_url ~ '^https://[^[:space:]]+$' and char_length(audio_url) <= 1000)),
  video_url            text check (video_url is null or (video_url ~ '^https://[^[:space:]]+$' and char_length(video_url) <= 1000)),
  publish_on           date not null default current_date,
  status               text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid,
  updated_by           uuid,
  unique (organization_id, id)
);
create index devotionals_org_idx on public.devotionals (organization_id, status, publish_on desc);

create table public.formation_programmes (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  kind            text not null default 'prayer' check (kind in ('prayer', 'fasting', 'bible_study', 'discipleship', 'reflection', 'memorization', 'leadership')),
  title           text not null check (char_length(btrim(title)) between 1 and 200),
  description     text check (description is null or char_length(description) <= 2000),
  starts_on       date,
  ends_on         date,
  status          text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create index formation_programmes_org_idx on public.formation_programmes (organization_id, status);

create table public.formation_steps (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  programme_id    uuid not null,
  sort_order      integer not null default 10 check (sort_order between 1 and 9999),
  title           text not null check (char_length(btrim(title)) between 1 and 200),
  instructions    text check (instructions is null or char_length(instructions) <= 3000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, programme_id) references public.formation_programmes (organization_id, id)
);
create index formation_steps_programme_idx on public.formation_steps (programme_id, sort_order);
create index formation_steps_org_idx on public.formation_steps (organization_id);

create table public.formation_participants (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  programme_id    uuid not null,
  person_id       uuid not null,
  joined_on       date not null default current_date,
  left_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (programme_id, person_id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, programme_id) references public.formation_programmes (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index formation_participants_person_idx on public.formation_participants (person_id);
create index formation_participants_org_branch_idx on public.formation_participants (organization_id, branch_id);

create table public.formation_checkins (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  participant_id  uuid not null,
  step_id         uuid not null,
  note            text check (note is null or char_length(note) <= 1000),
  done_at         timestamptz not null default now(),
  unique (participant_id, step_id),
  foreign key (organization_id, participant_id) references public.formation_participants (organization_id, id),
  foreign key (organization_id, step_id) references public.formation_steps (organization_id, id)
);
create index formation_checkins_step_idx on public.formation_checkins (step_id);
create index formation_checkins_org_idx on public.formation_checkins (organization_id);

-- ---------------------------------------------------------------------------
-- Automatic encouragement
-- ---------------------------------------------------------------------------
-- The message of a trigger: the church's own wording, or the built-in one.
-- Milestones are on unless the church switched them off; the three
-- "inactive" messages are off until the church switches them on.
create function app.reading_trigger(p_org uuid, p_code text, out enabled boolean, out fr text, out en text)
language sql stable security definer set search_path = '' as $$
  select coalesce(t.enabled, d.code not like 'i%'), coalesce(t.message_fr, d.fr), coalesce(t.message_en, d.en)
  from (values
    ('first', 'Première lecture terminée. Bon départ : un jour après l’autre.', 'First reading completed. A good start: one day at a time.'),
    ('d7',    'Sept jours de suite. La régularité porte du fruit.', 'Seven days in a row. Consistency bears fruit.'),
    ('d30',   'Trente lectures. Merci pour votre fidélité.', 'Thirty readings. Thank you for your faithfulness.'),
    ('p25',   'Un quart du programme est derrière vous. Continuez.', 'A quarter of the programme is behind you. Keep going.'),
    ('p50',   'Vous êtes à la moitié du programme.', 'You are halfway through the programme.'),
    ('p75',   'Les trois quarts du programme sont lus. La fin approche.', 'Three quarters of the programme are read. The end is near.'),
    ('p100',  'Programme terminé. Que cette Parole demeure en vous.', 'Programme completed. May this Word remain in you.'),
    ('i3',    'Votre lecture vous attend. Reprenez simplement à la lecture du jour.', 'Your reading is waiting. Simply pick up at today’s reading.'),
    ('i7',    'Une semaine sans lecture : rien n’est perdu. Reprenez aujourd’hui, sans rattraper.', 'A week without reading: nothing is lost. Start again today, no need to catch up.'),
    ('i14',   'Nous pensons à vous. Reprenez quand vous voulez ; votre pasteur est disponible.', 'We are thinking of you. Start again whenever you wish; your pastor is available.')
  ) as d (code, fr, en)
  left join public.reading_triggers t on t.organization_id = p_org and t.code = d.code
  where d.code = p_code
$$;
revoke all on function app.reading_trigger(uuid, text) from public;

-- One automatic message, if the trigger is on, the reader accepts them, this
-- one was never sent for this plan, and no other went out today.
create function app.reading_auto_message(p_enrollment public.reading_enrollments, p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  select * into v from app.reading_trigger(p_enrollment.organization_id, p_code);
  if v.enabled is not true then return false; end if;
  if exists (select 1 from public.reading_preferences f where f.person_id = p_enrollment.person_id and not f.auto_messages) then return false; end if;
  if exists (select 1 from public.reading_encouragements x
             where x.person_id = p_enrollment.person_id and x.sender_profile_id is null and x.created_at >= date_trunc('day', now())) then
    return false;
  end if;
  insert into public.reading_encouragements (organization_id, branch_id, plan_id, person_id, kind, milestone, body, body_en)
  values (p_enrollment.organization_id, p_enrollment.branch_id, p_enrollment.plan_id, p_enrollment.person_id, 'milestone', p_code, v.fr, v.en)
  on conflict (plan_id, person_id, milestone) where milestone is not null do nothing;
  return found;
end $$;
revoke all on function app.reading_auto_message(public.reading_enrollments, text) from public;

-- After each completed reading: the most significant milestone just reached.
create function app.reading_milestones() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_enrollment public.reading_enrollments;
  v_done integer; v_total integer; v_run integer := 1; v_day integer; v_code text;
begin
  select * into v_enrollment from public.reading_enrollments e where e.id = new.enrollment_id;
  select count(*) into v_done from public.reading_completions c where c.enrollment_id = new.enrollment_id;
  select count(*) into v_total from public.reading_plan_days d where d.plan_id = v_enrollment.plan_id;
  v_day := new.day_number - 1;
  while exists (select 1 from public.reading_completions c where c.enrollment_id = new.enrollment_id and c.day_number = v_day) loop
    v_run := v_run + 1; v_day := v_day - 1;
  end loop;
  v_day := new.day_number + 1;
  while exists (select 1 from public.reading_completions c where c.enrollment_id = new.enrollment_id and c.day_number = v_day) loop
    v_run := v_run + 1; v_day := v_day + 1;
  end loop;
  foreach v_code in array array['p100', 'p75', 'p50', 'p25', 'd30', 'd7', 'first'] loop
    if (v_code = 'first' and v_done >= 1) or (v_code = 'd7' and v_run >= 7) or (v_code = 'd30' and v_done >= 30)
       or (v_code like 'p%' and v_total > 0 and v_done * 100 >= v_total * substr(v_code, 2)::integer) then
      if not exists (select 1 from public.reading_encouragements x
                     where x.plan_id = v_enrollment.plan_id and x.person_id = v_enrollment.person_id and x.milestone = v_code) then
        perform app.reading_auto_message(v_enrollment, v_code);
        exit;
      end if;
    end if;
  end loop;
  return null;
end $$;
create trigger reading_completions_milestones after insert on public.reading_completions
  for each row execute function app.reading_milestones();

-- Readers who stopped: one gentle message at 3, 7 and 14 days, for a plan that
-- is running. There is no clock in the platform yet: this runs when reading
-- staff ask for it. It returns how many messages went out, never to whom.
create function public.run_reading_nudges(p_plan_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_plan public.reading_plans; v_e public.reading_enrollments; v_quiet integer; v_sent integer := 0; v_code text; v_last date; v_days integer;
begin
  select * into v_plan from public.reading_plans p where p.id = p_plan_id;
  if v_plan.id is null or not app.is_active()
     or not exists (select 1 from public.branches b where b.organization_id = v_plan.organization_id and b.id = any (app.branch_ids('reading.encourage'))) then
    raise exception 'plan not found or not allowed' using errcode = '42501';
  end if;
  select count(*) into v_days from public.reading_plan_days d where d.plan_id = p_plan_id;
  if v_plan.status <> 'published' or current_date < v_plan.starts_on or current_date > v_plan.starts_on + v_days then return 0; end if;
  for v_e in select * from public.reading_enrollments e
             where e.plan_id = p_plan_id and e.left_at is null and e.branch_id = any (app.branch_ids('reading.encourage')) loop
    select max(c.completed_at)::date into v_last from public.reading_completions c where c.enrollment_id = v_e.id;
    v_quiet := current_date - greatest(coalesce(v_last, v_e.enrolled_on), v_plan.starts_on, v_e.enrolled_on);
    v_code := case when v_quiet >= 14 then 'i14' when v_quiet >= 7 then 'i7' when v_quiet >= 3 then 'i3' end;
    if v_code is not null
       and not exists (select 1 from public.reading_encouragements x where x.plan_id = p_plan_id and x.person_id = v_e.person_id and x.milestone = v_code
                         and x.created_at::date > coalesce(v_last, v_e.enrolled_on))
       and not exists (select 1 from public.reading_encouragements x where x.plan_id = p_plan_id and x.person_id = v_e.person_id and x.milestone = v_code) then
      if app.reading_auto_message(v_e, v_code) then v_sent := v_sent + 1; end if;
    end if;
  end loop;
  return v_sent;
end $$;

-- Staff no longer see a message addressed to a reader who does not share
-- their progress (an automatic message says how far the reader is).
drop policy reading_encouragements_select on public.reading_encouragements;
create policy reading_encouragements_select on public.reading_encouragements for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (person_id = any ((select app.my_person_ids())::uuid[])
              or (branch_id = any ((select app.branch_ids('reading.view'))::uuid[])
                  and exists (select 1 from public.reading_enrollments e
                              where e.person_id = reading_encouragements.person_id and e.share_progress and e.left_at is null
                                and (reading_encouragements.plan_id is null or e.plan_id = reading_encouragements.plan_id)))));

-- ---------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------
create function app.guard_reading_followup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.branch_id := app.person_branch(new.person_id);
    if new.branch_id is null then raise exception 'unknown person' using errcode = '23503'; end if;
    if not exists (select 1 from public.reading_enrollments e
                   where e.plan_id = new.plan_id and e.person_id = new.person_id and e.share_progress and e.left_at is null) then
      raise exception 'this reader does not share their progress' using errcode = '42501';
    end if;
    new.status := 'open'; new.done_at := null;
  else
    if (new.person_id, new.plan_id, new.branch_id) is distinct from (old.person_id, old.plan_id, old.branch_id) then
      raise exception 'a follow-up keeps its reader' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then new.done_at := case when new.status = 'done' then now() end; end if;
  end if;
  return new;
end $$;
create trigger reading_followups_guard before insert or update on public.reading_followups
  for each row execute function app.guard_reading_followup();

create function app.guard_formation_participant() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.branch_id := app.person_branch(new.person_id);
    if new.branch_id is null then raise exception 'unknown person' using errcode = '23503'; end if;
    if current_setting('role', true) in ('authenticated', 'anon') then
      new.joined_on := current_date; new.left_at := null;
      if not exists (select 1 from public.formation_programmes p where p.id = new.programme_id and p.status = 'published') then
        raise exception 'this programme is not open' using errcode = '23514';
      end if;
    end if;
  elsif (to_jsonb(new) - array['left_at', 'updated_at', 'updated_by']) <> (to_jsonb(old) - array['left_at', 'updated_at', 'updated_by'])
        and current_setting('role', true) in ('authenticated', 'anon') then
    raise exception 'a participant can only leave the programme' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger formation_participants_guard before insert or update on public.formation_participants
  for each row execute function app.guard_formation_participant();

create function app.guard_formation_checkin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.formation_participants p join public.formation_steps s on s.programme_id = p.programme_id
                 where p.id = new.participant_id and s.id = new.step_id and p.left_at is null) then
    raise exception 'this step belongs to another programme' using errcode = '23514';
  end if;
  if current_setting('role', true) in ('authenticated', 'anon') then new.done_at := now(); end if;
  return new;
end $$;
create trigger formation_checkins_guard before insert on public.formation_checkins
  for each row execute function app.guard_formation_checkin();

create function app.guard_publishable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' and app.is_api_user() then new.status := 'draft'; end if;
  return new;
end $$;
create trigger devotionals_guard before insert on public.devotionals for each row execute function app.guard_publishable();
create trigger formation_programmes_guard before insert on public.formation_programmes for each row execute function app.guard_publishable();

do $$
declare t text;
begin
  foreach t in array array['reading_triggers', 'reading_preferences', 'reading_followups', 'devotionals', 'formation_programmes', 'formation_steps', 'formation_participants'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
  end loop;
  execute 'create trigger formation_checkins_lock_tenant before update on public.formation_checkins for each row execute function app.lock_tenant_key()';
  foreach t in array array['reading_triggers', 'reading_preferences', 'reading_followups', 'devotionals', 'formation_programmes', 'formation_steps', 'formation_participants', 'formation_checkins'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
create trigger audit after insert or update or delete on public.reading_triggers for each row execute function app.audit();
create trigger audit after insert or update or delete on public.devotionals for each row execute function app.audit('body');
create trigger audit after insert or update or delete on public.formation_programmes for each row execute function app.audit();

grant select, insert, update on public.reading_triggers, public.reading_preferences, public.reading_followups, public.devotionals,
  public.formation_programmes, public.formation_participants to authenticated;
grant select, insert, update, delete on public.formation_steps to authenticated;
grant select, insert, update, delete on public.formation_checkins to authenticated;

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------
create policy reading_triggers_select on public.reading_triggers for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]));
create policy reading_triggers_insert on public.reading_triggers for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]));
create policy reading_triggers_update on public.reading_triggers for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]));

create policy reading_preferences_own on public.reading_preferences for all to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and person_id = any ((select app.my_person_ids())::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and person_id = any ((select app.my_person_ids())::uuid[]));

create policy reading_followups_select on public.reading_followups for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('reading.encourage'))::uuid[]));
create policy reading_followups_insert on public.reading_followups for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('reading.encourage'))::uuid[]));
create policy reading_followups_update on public.reading_followups for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('reading.encourage'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('reading.encourage'))::uuid[]));

create policy devotionals_select on public.devotionals for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and ((status = 'published' and publish_on <= current_date + 1) or organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[])));
create policy devotionals_insert on public.devotionals for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]));
create policy devotionals_update on public.devotionals for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]));

create policy formation_programmes_select on public.formation_programmes for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (status <> 'draft' or organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[])));
create policy formation_programmes_insert on public.formation_programmes for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]));
create policy formation_programmes_update on public.formation_programmes for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]));
create policy formation_steps_select on public.formation_steps for select to authenticated
  using (exists (select 1 from public.formation_programmes p where p.id = formation_steps.programme_id));
create policy formation_steps_write on public.formation_steps for all to authenticated
  using (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('reading.manage'))::uuid[]));

create policy formation_participants_own on public.formation_participants for all to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and person_id = any ((select app.my_person_ids())::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and person_id = any ((select app.my_person_ids())::uuid[]));
create policy formation_checkins_own on public.formation_checkins for all to authenticated
  using (exists (select 1 from public.formation_participants p where p.id = formation_checkins.participant_id))
  with check (exists (select 1 from public.formation_participants p where p.id = formation_checkins.participant_id and p.organization_id = formation_checkins.organization_id));

-- ---------------------------------------------------------------------------
-- Functions for the screens
-- ---------------------------------------------------------------------------
-- Readers who share their progress, with participation over a week and a
-- month, optionally for one local church or one small group.
create function public.reading_monitor(p_plan_id uuid, p_branch_id uuid default null, p_group_id uuid default null)
returns table (person_id uuid, first_name text, last_name text, branch_id uuid, enrolled_on date, completed bigint, done_7d bigint, done_30d bigint, last_read_on date)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name, p.last_name, e.branch_id, e.enrolled_on,
         (select count(*) from public.reading_completions c where c.enrollment_id = e.id),
         (select count(*) from public.reading_completions c where c.enrollment_id = e.id and c.completed_at >= now() - interval '7 days'),
         (select count(*) from public.reading_completions c where c.enrollment_id = e.id and c.completed_at >= now() - interval '30 days'),
         (select max(c.completed_at)::date from public.reading_completions c where c.enrollment_id = e.id)
  from public.reading_enrollments e
  join public.persons p on p.id = e.person_id
  where e.plan_id = p_plan_id and e.share_progress and e.left_at is null and app.is_active()
    and e.branch_id = any (app.branch_ids('reading.view'))
    and (p_branch_id is null or e.branch_id = p_branch_id)
    and (p_group_id is null or exists (select 1 from public.small_group_members m where m.group_id = p_group_id and m.person_id = e.person_id and m.left_on is null))
  order by lower(p.last_name), lower(p.first_name), p.id
  limit 500
$$;

-- Totals of the division, for the branches where the caller may see reading: numbers only.
create function public.reading_dashboard(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with scope as (select unnest(app.branch_ids('reading.view')) as id where app.is_active() and p_organization_id = any (app.org_ids())),
       e as (select e.* from public.reading_enrollments e where e.organization_id = p_organization_id and e.left_at is null and e.branch_id in (select id from scope)),
       weeks as (select date_trunc('week', current_date) - (n || ' weeks')::interval as week from generate_series(7, 0, -1) n)
  select jsonb_build_object(
    'enrolled', (select count(*) from e),
    'sharing', (select count(*) from e where share_progress),
    'active_7d', (select count(*) from e where exists (select 1 from public.reading_completions c where c.enrollment_id = e.id and c.completed_at >= now() - interval '7 days')),
    'completed_plans', (select count(*) from e where (select count(*) from public.reading_completions c where c.enrollment_id = e.id) > 0
                          and (select count(*) from public.reading_completions c where c.enrollment_id = e.id) >= (select count(*) from public.reading_plan_days d where d.plan_id = e.plan_id)),
    'readings_30d', (select count(*) from public.reading_completions c join e on e.id = c.enrollment_id where c.completed_at >= now() - interval '30 days'),
    'messages_personal_30d', (select count(*) from public.reading_encouragements x where x.organization_id = p_organization_id and x.branch_id in (select id from scope) and x.sender_profile_id is not null and x.created_at >= now() - interval '30 days'),
    'messages_automatic_30d', (select count(*) from public.reading_encouragements x where x.organization_id = p_organization_id and x.branch_id in (select id from scope) and x.sender_profile_id is null and x.created_at >= now() - interval '30 days'),
    'followups_open', (select count(*) from public.reading_followups f where f.organization_id = p_organization_id and f.status = 'open' and f.branch_id = any (app.branch_ids('reading.encourage'))),
    'formation_participants', (select count(*) from public.formation_participants f where f.organization_id = p_organization_id and f.left_at is null and f.branch_id in (select id from scope)),
    'plans', (select coalesce(jsonb_agg(jsonb_build_object('plan_id', p.id, 'title', p.title, 'enrolled', (select count(*) from e where e.plan_id = p.id),
                                                           'active_7d', (select count(*) from e where e.plan_id = p.id and exists (select 1 from public.reading_completions c where c.enrollment_id = e.id and c.completed_at >= now() - interval '7 days')))
                                        order by p.starts_on desc), '[]'::jsonb)
              from public.reading_plans p where p.organization_id = p_organization_id and p.status = 'published' and exists (select 1 from scope)),
    'branches', (select coalesce(jsonb_agg(jsonb_build_object('branch_id', s.id, 'enrolled', (select count(*) from e where e.branch_id = s.id),
                                                             'active_7d', (select count(*) from e where e.branch_id = s.id and exists (select 1 from public.reading_completions c where c.enrollment_id = e.id and c.completed_at >= now() - interval '7 days')))), '[]'::jsonb)
                 from scope s),
    'trend', (select coalesce(jsonb_agg(jsonb_build_object('week', to_char(w.week, 'YYYY-MM-DD'),
                                                          'readings', (select count(*) from public.reading_completions c join e on e.id = c.enrollment_id where date_trunc('week', c.completed_at) = w.week),
                                                          'readers', (select count(distinct c.enrollment_id) from public.reading_completions c join e on e.id = c.enrollment_id where date_trunc('week', c.completed_at) = w.week))
                                        order by w.week), '[]'::jsonb) from weeks w)
  )
$$;

-- Participation in a formation programme: counts per step. No names.
create function public.formation_overview(p_programme_id uuid)
returns table (participants bigint, step_id uuid, step_title text, sort_order integer, done bigint)
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.formation_participants f where f.programme_id = p.id and f.left_at is null),
         s.id, s.title, s.sort_order,
         (select count(*) from public.formation_checkins c join public.formation_participants f on f.id = c.participant_id where c.step_id = s.id and f.left_at is null)
  from public.formation_programmes p
  left join public.formation_steps s on s.programme_id = p.id
  where p.id = p_programme_id and app.is_active() and p.organization_id = any (app.permission_org_ids('reading.manage'))
  order by s.sort_order
$$;

revoke all on function public.run_reading_nudges(uuid), public.reading_monitor(uuid, uuid, uuid), public.reading_dashboard(uuid), public.formation_overview(uuid) from public, anon;
grant execute on function public.run_reading_nudges(uuid), public.reading_monitor(uuid, uuid, uuid), public.reading_dashboard(uuid), public.formation_overview(uuid) to authenticated;
