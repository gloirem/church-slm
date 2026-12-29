-- CHURCH OS · Evangelism, the rest of the church's own tool (file of 28 Dec 2026): more kinds of outings,
-- a postponed outing, reconciliations and literature, testimonies and actual cost, the follow-up timetable,
-- the department's team, a budget in eight lines, and the monthly report.

-- 1. Kinds and states of outings.
alter table public.evangelism_campaigns drop constraint evangelism_campaigns_category_check, drop constraint evangelism_campaigns_status_check;
alter table public.evangelism_campaigns
  add constraint evangelism_campaigns_category_check check (category in ('street', 'door_to_door', 'community', 'workplace', 'university', 'crusade', 'church_planting', 'mission_trip', 'digital', 'seasonal',
                                                                         'hospital', 'prison', 'market', 'media', 'village', 'other')),
  add constraint evangelism_campaigns_status_check check (status in ('draft', 'submitted', 'approved', 'returned', 'postponed', 'completed', 'cancelled'));
alter table public.evangelism_approvals drop constraint evangelism_approvals_decision_check;
alter table public.evangelism_approvals add constraint evangelism_approvals_decision_check check (decision in ('submitted', 'approved', 'returned', 'postponed', 'rescheduled', 'completed', 'cancelled'));

create or replace function app.guard_evangelism_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.evangelism_flow', true), '') <> 'on' then
    if tg_op = 'INSERT' and new.status <> 'draft' then raise exception 'a plan starts as a draft' using errcode = '23514'; end if;
    if tg_op = 'UPDATE' and new.status is distinct from old.status then raise exception 'a plan changes state through its own actions' using errcode = '42501'; end if;
    if tg_op = 'UPDATE' and old.status in ('submitted', 'approved', 'postponed', 'completed', 'cancelled')
       and (to_jsonb(new) - array['evaluation', 'updated_at', 'updated_by']) <> (to_jsonb(old) - array['evaluation', 'updated_at', 'updated_by']) then
      raise exception 'a submitted or approved plan is not changed' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- An approved outing is put off, then given new dates; its approval stands.
create function public.evangelism_postpone(p_campaign uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.evangelism_campaigns;
begin
  select * into c from public.evangelism_campaigns where id = p_campaign for update;
  if not found or not (c.branch_id = any (app.branch_ids('evangelism.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if c.status <> 'approved' then raise exception 'only an approved outing is postponed' using errcode = '23514'; end if;
  if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
  perform app.evangelism_set_status('campaign', c.id, 'postponed');
  insert into public.evangelism_approvals (organization_id, object_type, object_id, decision, note, actor, actor_name)
  values (c.organization_id, 'campaign', c.id, 'postponed', left(btrim(p_note), 1000), (select auth.uid()), app.my_name());
end $$;
create function public.evangelism_reschedule(p_campaign uuid, p_starts_on date, p_ends_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.evangelism_campaigns;
begin
  select * into c from public.evangelism_campaigns where id = p_campaign for update;
  if not found or not (c.branch_id = any (app.branch_ids('evangelism.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if c.status <> 'postponed' then raise exception 'this outing is not postponed' using errcode = '23514'; end if;
  if p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on or p_starts_on < current_date then raise exception 'choose the new dates' using errcode = '23514'; end if;
  perform set_config('app.evangelism_flow', 'on', true);
  update public.evangelism_campaigns set starts_on = p_starts_on, ends_on = p_ends_on where id = c.id;
  perform set_config('app.evangelism_flow', 'off', true);
  perform app.evangelism_set_status('campaign', c.id, 'approved');
  insert into public.evangelism_approvals (organization_id, object_type, object_id, decision, note, actor, actor_name)
  values (c.organization_id, 'campaign', c.id, 'rescheduled', to_char(p_starts_on, 'DD/MM/YYYY') || ' – ' || to_char(p_ends_on, 'DD/MM/YYYY'), (select auth.uid()), app.my_name());
end $$;

-- 2. Results of an outing.
alter table public.outreach_activities
  add column reconciliations integer not null default 0 check (reconciliations between 0 and 1000000),
  add column tracts          integer not null default 0 check (tracts between 0 and 1000000),
  add column bibles          integer not null default 0 check (bibles between 0 and 1000000),
  add column testimony       text check (testimony is null or char_length(testimony) <= 4000),
  add column cost            numeric(14, 2) check (cost is null or cost >= 0),
  add column cost_currency   text not null default 'USD' check (cost_currency in ('USD', 'CDF'));
create function app.outreach_figures() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.decisions > new.people_reached then raise exception 'more decisions than people reached' using errcode = '23514'; end if;
  return new;
end $$;
revoke all on function app.outreach_figures() from public;
create trigger outreach_activities_figures before insert on public.outreach_activities for each row execute function app.outreach_figures();
drop trigger audit on public.outreach_activities;
create trigger audit after insert or update or delete on public.outreach_activities for each row execute function app.audit('notes', 'testimony');

-- 3. People met: what they decided, and what they need.
alter table public.gospel_responses drop constraint gospel_responses_requests_check;
alter table public.gospel_responses
  add constraint gospel_responses_requests_check check (array_length(requests, 1) >= 1 and requests <@ array['prayer', 'information', 'decision', 'reconciliation', 'follow_up', 'churched']),
  add column needs     text check (needs is null or char_length(needs) <= 1000),
  add column sex       text check (sex in ('F', 'M')),
  add column age_group text check (age_group in ('child', 'teen', 'young', 'adult', 'senior'));

drop trigger audit on public.gospel_responses;
create trigger audit after insert or update or delete on public.gospel_responses for each row execute function app.audit('full_name', 'phone', 'email', 'place', 'prayer_request', 'needs', 'sex', 'age_group');
create or replace function app.guard_gospel_response() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.evangelism_flow', true), '') <> 'on'
     and (to_jsonb(new) - array['place', 'prayer_request', 'language', 'needs', 'updated_at', 'updated_by'])
         <> (to_jsonb(old) - array['place', 'prayer_request', 'language', 'needs', 'updated_at', 'updated_by']) then
    raise exception 'a response changes through the follow-up actions' using errcode = '42501';
  end if;
  -- An anonymised response keeps nothing personal.
  if new.anonymised_at is not null then new.needs := null; new.sex := null; new.age_group := null; end if;
  return new;
end $$;

-- 4. The follow-up timetable: call within 2 days, visit 7, class 30, baptism 90, joined 120.
create table public.evangelism_steps (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  response_id     uuid not null,
  step            text not null check (step in ('call', 'visit', 'class', 'baptism', 'joined')),
  done_on         date not null,
  by_profile      uuid,
  by_name         text,
  created_at      timestamptz not null default now(),
  unique (response_id, step),
  foreign key (organization_id, response_id) references public.gospel_responses (organization_id, id)
);
create index evangelism_steps_org_idx on public.evangelism_steps (organization_id, done_on);
create function app.evangelism_next_due(p_response uuid) returns date
language sql stable security definer set search_path = '' as $$
  select r.responded_on + s.days
  from public.gospel_responses r, (values (1, 'call', 2), (2, 'visit', 7), (3, 'class', 30), (4, 'baptism', 90), (5, 'joined', 120)) as s(rank, step, days)
  where r.id = p_response and s.rank > coalesce((select max(case x.step when 'call' then 1 when 'visit' then 2 when 'class' then 3 when 'baptism' then 4 else 5 end) from public.evangelism_steps x where x.response_id = p_response), 0)
  order by s.rank limit 1
$$;
revoke all on function app.evangelism_next_due(uuid) from public;

-- Ticks a step with its date, corrects the date, or clears it (no date).
create function public.evangelism_step(p_response uuid, p_step text, p_done_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.gospel_responses;
begin
  select * into r from public.gospel_responses where id = p_response for update;
  if not found or not (r.branch_id = any (app.branch_ids('evangelism.manage')) or coalesce(r.worker_person_id = any (app.my_person_ids()), false)) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_step not in ('call', 'visit', 'class', 'baptism', 'joined') then raise exception 'unknown step' using errcode = '23514'; end if;
  if not r.consent_follow_up or r.consent_withdrawn_at is not null then raise exception 'no follow-up without consent' using errcode = '23514'; end if;
  if r.follow_up_status in ('declined', 'closed') then raise exception 'this follow-up has ended' using errcode = '23514'; end if;
  if p_done_on is null then
    delete from public.evangelism_steps where response_id = r.id and step = p_step;
  else
    if p_done_on > current_date then raise exception 'a step cannot be dated in the future' using errcode = '23514'; end if;
    if p_done_on < r.responded_on then raise exception 'a step cannot come before the meeting' using errcode = '23514'; end if;
    insert into public.evangelism_steps (organization_id, response_id, step, done_on, by_profile, by_name) values (r.organization_id, r.id, p_step, p_done_on, (select auth.uid()), app.my_name())
    on conflict (response_id, step) do update set done_on = excluded.done_on, by_profile = excluded.by_profile, by_name = excluded.by_name;
  end if;
  perform set_config('app.evangelism_flow', 'on', true);
  update public.gospel_responses set
    follow_up_status = case when p_done_on is null then follow_up_status
                            when p_step in ('call', 'visit') and follow_up_status in ('assigned', 'first_contact_pending') then 'contacted'
                            when p_step = 'class' and follow_up_status in ('assigned', 'first_contact_pending', 'contacted', 'scheduled', 'discipleship_invited') then 'discipleship_started'
                            else follow_up_status end,
    due_on = case when follow_up_status in ('paused', 'connected') then due_on else app.evangelism_next_due(r.id) end
  where id = r.id;
  perform set_config('app.evangelism_flow', 'off', true);
end $$;

-- A recorded call or visit, and joining the church, tick their own step.
create function app.evangelism_auto_step() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'follow_up_interactions' then
    if new.kind in ('call', 'visit') then
      insert into public.evangelism_steps (organization_id, response_id, step, done_on, by_profile, by_name)
      select new.organization_id, new.response_id, new.kind, new.happened_on, new.by_profile, new.by_name from public.gospel_responses r where r.id = new.response_id and new.happened_on >= r.responded_on
      on conflict (response_id, step) do nothing;
    end if;
  elsif new.follow_up_status = 'connected' and old.follow_up_status is distinct from 'connected' then
    insert into public.evangelism_steps (organization_id, response_id, step, done_on, by_profile, by_name)
    values (new.organization_id, new.id, 'joined', greatest(current_date, new.responded_on), (select auth.uid()), app.my_name()) on conflict (response_id, step) do nothing;
  end if;
  return null;
end $$;
revoke all on function app.evangelism_auto_step() from public;
create trigger follow_up_interactions_step after insert on public.follow_up_interactions for each row execute function app.evangelism_auto_step();
create trigger gospel_responses_joined after update on public.gospel_responses for each row execute function app.evangelism_auto_step();

-- 5. The department's team.
create table public.evangelism_team (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  person_id       uuid,
  name            text not null check (char_length(btrim(name)) between 2 and 160),
  role            text not null check (role in ('evangelist', 'team_leader', 'intercessor', 'follow_up', 'logistics', 'singer', 'other')),
  phone           text check (phone is null or char_length(phone) <= 40),
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create unique index evangelism_team_person_once on public.evangelism_team (branch_id, person_id) where person_id is not null;
create index evangelism_team_org_idx on public.evangelism_team (organization_id, branch_id);

-- 6. The year's budget in eight lines, in dollars, and the line each request is taken on.
create table public.evangelism_budget_lines (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  year            integer not null check (year between 2020 and 2100),
  line            text not null check (line in ('transport', 'literature', 'sound', 'media', 'welcome', 'crusade', 'follow_up', 'misc')),
  planned_usd     numeric(12, 2) not null default 0 check (planned_usd >= 0),
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  unique (organization_id, year, line)
);
alter table public.fin_requests add column evangelism_line text check (evangelism_line in ('transport', 'literature', 'sound', 'media', 'welcome', 'crusade', 'follow_up', 'misc'));
create index fin_requests_evangelism_idx on public.fin_requests (organization_id, created_at) where evangelism_line is not null;

do $$ declare t text; begin
  foreach t in array array['evangelism_steps', 'evangelism_team', 'evangelism_budget_lines'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit(%s)', t, case t when 'evangelism_team' then '''phone''' else '' end);
  end loop;
end $$;
create trigger zz_stamp before insert or update on public.evangelism_team for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.evangelism_budget_lines for each row execute function app.stamp();
create policy evangelism_steps_select on public.evangelism_steps for select to authenticated
  using (exists (select 1 from public.gospel_responses r where r.id = response_id));
create policy evangelism_team_select on public.evangelism_team for select to authenticated using (branch_id = any ((select app.branch_ids('evangelism.view'))::uuid[]));
create policy evangelism_team_insert on public.evangelism_team for insert to authenticated with check (branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]));
create policy evangelism_team_update on public.evangelism_team for update to authenticated
  using (branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[])) with check (branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]));
create policy evangelism_team_delete on public.evangelism_team for delete to authenticated using (branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]));
grant insert, update, delete on public.evangelism_team to authenticated;
create policy evangelism_budget_lines_select on public.evangelism_budget_lines for select to authenticated using (organization_id = any ((select app.permission_org_ids('evangelism.view'))::uuid[]));
create policy evangelism_budget_lines_insert on public.evangelism_budget_lines for insert to authenticated with check (organization_id = any ((select app.permission_org_ids('evangelism.manage'))::uuid[]));
create policy evangelism_budget_lines_update on public.evangelism_budget_lines for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('evangelism.manage'))::uuid[])) with check (organization_id = any ((select app.permission_org_ids('evangelism.manage'))::uuid[]));
grant insert, update on public.evangelism_budget_lines to authenticated;

-- A request to finance, for an outing or for the department itself, on one line of the budget.
create function app.evangelism_request(p_org uuid, p_branch uuid, p_campaign uuid, p_title text, p_line text, p_subject text, p_beneficiary text, p_currency text, p_amount numeric, p_due_on date, p_justification text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.fin_accounts; v_id uuid;
begin
  if char_length(btrim(coalesce(p_subject, ''))) < 5 or char_length(btrim(coalesce(p_justification, ''))) < 15 then raise exception 'say what it is for' using errcode = '23514'; end if;
  if p_due_on is not null and p_due_on < current_date then raise exception 'the due date has passed' using errcode = '23514'; end if;
  select x.* into a from public.fin_accounts x
  where x.organization_id = p_org and x.archived_at is null and x.kind <> 'project' and x.branch_id = p_branch
  order by (x.kind = 'cash') desc, x.created_at limit 1;
  if not found then raise exception 'finance has no account for this branch' using errcode = '23514'; end if;
  v_id := app.fin_open_request(a, 'ponctuelle', 'prog', '[' || left(p_title, 60) || '] ' || p_subject, p_beneficiary, p_currency, p_amount, p_due_on, p_justification, null, false);
  update public.fin_requests set campaign_id = p_campaign, evangelism_line = coalesce(p_line, 'misc') where id = v_id;
  return v_id;
end $$;
revoke all on function app.evangelism_request(uuid, uuid, uuid, text, text, text, text, text, numeric, date, text) from public;
drop function public.evangelism_submit_request(uuid, text, text, text, numeric, date, text);
create function public.evangelism_submit_request(p_campaign uuid, p_subject text, p_beneficiary text, p_currency text, p_amount numeric, p_due_on date, p_justification text, p_line text default 'misc')
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.evangelism_campaigns;
begin
  select * into c from public.evangelism_campaigns where id = p_campaign;
  if not found or not (c.branch_id = any (app.branch_ids('evangelism.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if c.status <> 'approved' then raise exception 'the campaign is not approved' using errcode = '23514'; end if;
  return app.evangelism_request(c.organization_id, c.branch_id, c.id, c.title, p_line, p_subject, p_beneficiary, p_currency, p_amount, p_due_on, p_justification);
end $$;
create function public.evangelism_request_funds(p_branch uuid, p_line text, p_subject text, p_beneficiary text, p_currency text, p_amount numeric, p_due_on date, p_justification text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  if not (p_branch = any (app.branch_ids('evangelism.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  select b.organization_id into v_org from public.branches b where b.id = p_branch;
  return app.evangelism_request(v_org, p_branch, null, 'Évangélisation', p_line, p_subject, p_beneficiary, p_currency, p_amount, p_due_on, p_justification);
end $$;

-- Planned, requested and paid by line. Only dollars are added up; requests in francs are listed with the others.
create function public.evangelism_budget(p_organization_id uuid, p_year integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with b as (select x.id from public.branches x where x.organization_id = p_organization_id and x.id = any (app.branch_ids('evangelism.view'))),
       q as (select f.*, coalesce(f.evangelism_line, 'misc') as line from public.fin_requests f
             where f.organization_id = p_organization_id and (f.campaign_id is not null or f.mission_id is not null or f.evangelism_line is not null) and f.branch_id in (select id from b)
               and extract(year from f.created_at) = p_year)
  select case when not exists (select 1 from b) then null else jsonb_build_object(
    'lines', (select jsonb_agg(jsonb_build_object('line', l.line,
        'planned', coalesce((select x.planned_usd from public.evangelism_budget_lines x where x.organization_id = p_organization_id and x.year = p_year and x.line = l.line), 0),
        'requested', coalesce((select sum(q.amount) from q where q.line = l.line and q.currency = 'USD' and q.status <> 'rejected'), 0),
        'paid', coalesce((select sum(q.amount) from q where q.line = l.line and q.currency = 'USD' and q.status = 'paid'), 0)) order by l.rank)
      from (values (1, 'transport'), (2, 'literature'), (3, 'sound'), (4, 'media'), (5, 'welcome'), (6, 'crusade'), (7, 'follow_up'), (8, 'misc')) as l(rank, line)),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('reference', q.reference, 'subject', q.subject, 'line', q.line, 'currency', q.currency, 'amount', q.amount, 'status', q.status, 'on', q.created_at::date) order by q.created_at desc), '[]'::jsonb) from q),
    'without_request', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'starts_on', c.starts_on, 'budget_usd', c.budget_usd) order by c.starts_on), '[]'::jsonb) from public.evangelism_campaigns c
      where c.organization_id = p_organization_id and c.branch_id in (select id from b) and c.status = 'approved' and coalesce(c.budget_usd, 0) > 0 and c.starts_on between current_date and current_date + 14
        and not exists (select 1 from public.fin_requests f where f.campaign_id = c.id and f.status <> 'rejected'))
  ) end
$$;

-- 7. The monthly report: counts and money, never a name.
create function public.evangelism_report(p_organization_id uuid, p_year integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with b as (select x.id from public.branches x where x.organization_id = p_organization_id and x.id = any (app.branch_ids('evangelism.view'))),
       a as (select x.*, c.category from public.outreach_activities x join public.evangelism_campaigns c on c.id = x.campaign_id
             where c.organization_id = p_organization_id and c.branch_id in (select id from b) and extract(year from x.activity_on) = p_year),
       r as (select x.* from public.gospel_responses x where x.organization_id = p_organization_id and x.branch_id in (select id from b)),
       st as (select x.* from public.evangelism_steps x join r on r.id = x.response_id where extract(year from x.done_on) = p_year)
  select case when not exists (select 1 from b) then null else jsonb_build_object(
    'months', (select jsonb_agg(jsonb_build_object('month', m,
        'outings', (select count(distinct (a.campaign_id, a.activity_on)) from a where extract(month from a.activity_on) = m),
        'reached', (select coalesce(sum(a.people_reached), 0) from a where extract(month from a.activity_on) = m),
        'decisions', (select coalesce(sum(a.decisions), 0) from a where extract(month from a.activity_on) = m),
        'reconciliations', (select coalesce(sum(a.reconciliations), 0) from a where extract(month from a.activity_on) = m),
        'literature', (select coalesce(sum(a.tracts + a.bibles), 0) from a where extract(month from a.activity_on) = m),
        'contacts', (select count(*) from r where (r.consent_follow_up or r.consent_withdrawn_at is not null) and extract(year from r.responded_on) = p_year and extract(month from r.responded_on) = m),
        'baptised', (select count(*) from st where st.step = 'baptism' and extract(month from st.done_on) = m),
        'joined', (select count(*) from st where st.step = 'joined' and extract(month from st.done_on) = m),
        'spent_usd', (select coalesce(sum(a.cost), 0) from a where a.cost_currency = 'USD' and extract(month from a.activity_on) = m)) order by m) from generate_series(1, 12) m),
    'by_category', (select coalesce(jsonb_agg(jsonb_build_object('category', x.category, 'outings', x.n, 'reached', x.reached, 'decisions', x.decisions) order by x.n desc, x.category), '[]'::jsonb)
        from (select a.category, count(distinct (a.campaign_id, a.activity_on)) as n, sum(a.people_reached) as reached, sum(a.decisions) as decisions from a group by a.category) x),
    'late_reports', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'ends_on', c.ends_on) order by c.ends_on), '[]'::jsonb) from public.evangelism_campaigns c
      where c.organization_id = p_organization_id and c.branch_id in (select id from b) and c.status = 'approved' and c.ends_on < current_date)
  ) end
$$;

-- 8. Outings made and people followed by each member of the team.
create function public.evangelism_team_numbers(p_organization_id uuid, p_year integer) returns table (id uuid, outings bigint, followed bigint)
language sql stable security definer set search_path = '' as $$
  select t.id,
    (select count(distinct (a.campaign_id, a.activity_on)) from public.outreach_activities a
     where a.organization_id = t.organization_id and extract(year from a.activity_on) = p_year
       and exists (select 1 from public.evangelism_assignments s where s.campaign_id = a.campaign_id and (s.on_date is null or s.on_date = a.activity_on)
                   and (s.person_id = t.person_id or s.ministry_id in (select mm.ministry_id from public.ministry_members mm where mm.left_on is null and mm.person_id = t.person_id)))),
    (select count(*) from public.gospel_responses r where r.organization_id = t.organization_id and r.worker_person_id = t.person_id
       and r.consent_follow_up and r.follow_up_status not in ('connected', 'paused', 'declined', 'closed'))
  from public.evangelism_team t where t.organization_id = p_organization_id and t.branch_id = any (app.branch_ids('evangelism.view'))
$$;

do $$ declare f text; begin
  foreach f in array array['evangelism_postpone(uuid, text)', 'evangelism_reschedule(uuid, date, date)', 'evangelism_step(uuid, text, date)',
    'evangelism_submit_request(uuid, text, text, text, numeric, date, text, text)', 'evangelism_request_funds(uuid, text, text, text, text, numeric, date, text)',
    'evangelism_budget(uuid, integer)', 'evangelism_report(uuid, integer)', 'evangelism_team_numbers(uuid, integer)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
