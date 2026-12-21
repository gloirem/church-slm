-- Division 12 · Church Intelligence & Governance · 07 · analytics and the report builder.
-- Every figure comes from one documented source (the catalogue below: table and
-- counting rule) and is limited to the local churches where the reader holds the
-- matching view permission. Pastoral care, social and HR are left out of analytics:
-- their small numbers could identify people; their own desks hold their totals.
-- Saved reports keep their definition only; running one always reads the figures
-- with the permissions of the person who opens it.

create function app.gov_metric_permission(p_metric text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_metric in ('members_joined', 'visitors', 'baptisms') then 'persons.view'
    when p_metric in ('attendance_avg', 'first_time') then 'attendance.view'
    when p_metric = 'volunteer_assignments' then 'services.plan'
    when p_metric = 'reading_days' then 'reading.view'
    when p_metric in ('income_usd', 'expense_usd') then 'finance.view'
    when p_metric = 'event_checkins' then 'events.view'
    when p_metric = 'academy_completions' then 'academy.view'
    when p_metric = 'ministry_reports' then 'ministries.view'
    when p_metric = 'gospel_responses' then 'evangelism.view'
    else 'none.none' end
$$;
revoke all on function app.gov_metric_permission(text) from public;

-- One row per fact of a metric: date, local church, ministry and value.
create function app.gov_facts(p_org uuid, p_metric text, p_from date, p_to date) returns table (on_date date, branch_id uuid, ministry_id uuid, value numeric)
language plpgsql stable security definer set search_path = '' as $$
declare v_scope uuid[];
begin
  v_scope := app.gov_scope(app.gov_metric_permission(p_metric), p_org, null);
  if cardinality(v_scope) = 0 then return; end if;
  case p_metric
    when 'members_joined' then
      return query select m.joined_on, m.branch_id, null::uuid, 1::numeric from public.members m
        where m.organization_id = p_org and m.archived_at is null and m.joined_on between p_from and p_to and m.branch_id = any (v_scope);
    when 'visitors' then
      return query select f.first_visit_on, f.branch_id, null::uuid, 1::numeric from public.followups f
        where f.organization_id = p_org and f.first_visit_on between p_from and p_to and f.branch_id = any (v_scope);
    when 'baptisms' then
      return query select x.baptized_on, x.branch_id, null::uuid, 1::numeric from public.baptisms x
        where x.organization_id = p_org and x.archived_at is null and x.baptized_on between p_from and p_to and x.branch_id = any (v_scope);
    when 'attendance_avg' then
      return query select s.held_on, s.branch_id, null::uuid, (s.count_men + s.count_women + s.count_children)::numeric from public.attendance_sessions s
        where s.organization_id = p_org and s.kind = 'service' and s.status = 'closed' and s.held_on between p_from and p_to and s.branch_id = any (v_scope);
    when 'first_time' then
      return query select s.held_on, s.branch_id, null::uuid, s.count_first_time::numeric from public.attendance_sessions s
        where s.organization_id = p_org and s.kind = 'service' and s.status = 'closed' and s.held_on between p_from and p_to and s.branch_id = any (v_scope);
    when 'volunteer_assignments' then
      return query select s.held_on, a.branch_id, null::uuid, 1::numeric from public.service_assignments a join public.attendance_sessions s on s.id = a.session_id
        where a.organization_id = p_org and a.status in ('assigned', 'confirmed') and s.held_on between p_from and p_to and a.branch_id = any (v_scope);
    when 'reading_days' then
      return query select c.completed_at::date, e.branch_id, null::uuid, 1::numeric from public.reading_completions c join public.reading_enrollments e on e.id = c.enrollment_id
        where e.organization_id = p_org and c.completed_at::date between p_from and p_to and e.branch_id = any (v_scope);
    when 'income_usd', 'expense_usd' then
      return query select e.entry_date, e.branch_id, null::uuid, app.fin_usd(e.organization_id, e.amount, e.currency, e.entry_date) from public.fin_entries e
        where e.organization_id = p_org and e.status = 'validated' and e.transfer_group is null and e.entry_date between p_from and p_to and e.branch_id = any (v_scope)
          and e.direction = case when p_metric = 'income_usd' then 'in' else 'out' end
          and e.category not in ('Solde d''ouverture', 'Change entrant', 'Transfert entrant', 'Change sortant', 'Transfert sortant');
    when 'event_checkins' then
      return query select r.checked_in_at::date, r.branch_id, null::uuid, 1::numeric from public.ev_registrations r
        where r.organization_id = p_org and r.checked_in_at::date between p_from and p_to and r.branch_id = any (v_scope);
    when 'academy_completions' then
      return query select e.completed_on, s.branch_id, null::uuid, 1::numeric from public.academy_enrolments e join public.academy_students s on s.id = e.student_id
        where e.organization_id = p_org and e.status = 'completed' and e.completed_on between p_from and p_to and s.branch_id = any (v_scope);
    when 'ministry_reports' then
      return query select r.submitted_at::date, m.branch_id, m.id, 1::numeric from public.ministry_reports r join public.ministries m on m.id = r.ministry_id
        where m.organization_id = p_org and r.submitted_at::date between p_from and p_to and m.branch_id = any (v_scope);
    when 'gospel_responses' then
      return query select g.responded_on, g.branch_id, null::uuid, 1::numeric from public.gospel_responses g
        where g.organization_id = p_org and g.responded_on between p_from and p_to and g.branch_id = any (v_scope);
    else
      return;
  end case;
end $$;
revoke all on function app.gov_facts(uuid, text, date, date) from public;

create function app.gov_metric_avg(p_metric text) returns boolean
language sql immutable set search_path = '' as $$ select p_metric = 'attendance_avg' $$;
revoke all on function app.gov_metric_avg(text) from public;

-- A metric for a period, by day, week, month, quarter or year, optionally by local
-- church or by ministry, with the totals of the previous period and of the same period a year earlier.
create function public.gov_analytics(p_organization_id uuid, p_metric text, p_grain text, p_from date, p_to date, p_group text, p_branch_id uuid, p_ministry_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o uuid := p_organization_id; v_len integer; v_avg boolean := app.gov_metric_avg(p_metric); v_rows jsonb; v_total numeric; v_prev numeric; v_year numeric; v_access boolean;
begin
  if not (app.is_active() and o = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_metric not in ('members_joined', 'visitors', 'baptisms', 'attendance_avg', 'first_time', 'volunteer_assignments', 'reading_days', 'income_usd', 'expense_usd',
                      'event_checkins', 'academy_completions', 'ministry_reports', 'gospel_responses') then raise exception 'unknown metric' using errcode = '22023'; end if;
  if p_grain not in ('day', 'week', 'month', 'quarter', 'year') or coalesce(p_group, 'none') not in ('none', 'branch', 'ministry') then raise exception 'invalid' using errcode = '22023'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 1830 or (p_grain = 'day' and p_to - p_from > 92) then raise exception 'invalid period' using errcode = '22023'; end if;
  v_len := p_to - p_from + 1;
  v_access := cardinality(app.gov_scope(app.gov_metric_permission(p_metric), o, null)) > 0;
  if not v_access then return jsonb_build_object('metric', p_metric, 'access', false); end if;

  with f as (select * from app.gov_facts(o, p_metric, p_from, p_to) x
             where (p_branch_id is null or x.branch_id = p_branch_id) and (p_ministry_id is null or x.ministry_id = p_ministry_id)),
       g as (select date_trunc(p_grain, f.on_date)::date as period,
                    case coalesce(p_group, 'none') when 'branch' then f.branch_id when 'ministry' then f.ministry_id end as group_id,
                    case when v_avg then round(avg(f.value)) else round(sum(f.value), 2) end as value, count(*) as facts
             from f group by 1, 2)
  select coalesce(jsonb_agg(jsonb_build_object('period', g.period, 'group_id', g.group_id,
           'group_name', case coalesce(p_group, 'none') when 'branch' then (select b.name from public.branches b where b.id = g.group_id)
                                                        when 'ministry' then (select m.name from public.ministries m where m.id = g.group_id) end,
           'value', g.value, 'facts', g.facts) order by g.period, g.group_id), '[]'::jsonb)
  into v_rows from g;

  select case when v_avg then round(avg(x.value)) else round(sum(x.value), 2) end into v_total
  from app.gov_facts(o, p_metric, p_from, p_to) x where (p_branch_id is null or x.branch_id = p_branch_id) and (p_ministry_id is null or x.ministry_id = p_ministry_id);
  select case when v_avg then round(avg(x.value)) else round(sum(x.value), 2) end into v_prev
  from app.gov_facts(o, p_metric, p_from - v_len, p_from - 1) x where (p_branch_id is null or x.branch_id = p_branch_id) and (p_ministry_id is null or x.ministry_id = p_ministry_id);
  select case when v_avg then round(avg(x.value)) else round(sum(x.value), 2) end into v_year
  from app.gov_facts(o, p_metric, (p_from - interval '1 year')::date, (p_to - interval '1 year')::date) x
  where (p_branch_id is null or x.branch_id = p_branch_id) and (p_ministry_id is null or x.ministry_id = p_ministry_id);

  return jsonb_build_object('metric', p_metric, 'access', true, 'grain', p_grain, 'from', p_from, 'to', p_to, 'group', coalesce(p_group, 'none'),
    'average', v_avg, 'rows', v_rows, 'total', coalesce(v_total, 0), 'previous_total', coalesce(v_prev, 0), 'last_year_total', coalesce(v_year, 0),
    'previous', jsonb_build_object('from', p_from - v_len, 'to', p_from - 1),
    'last_year', jsonb_build_object('from', (p_from - interval '1 year')::date, 'to', (p_to - interval '1 year')::date));
end $$;
revoke all on function public.gov_analytics(uuid, text, text, date, date, text, uuid, uuid) from public, anon;
grant execute on function public.gov_analytics(uuid, text, text, date, date, text, uuid, uuid) to authenticated;

-- More of the executive dashboard: branch performance, volunteers, strategic objectives.
create function public.gov_dashboard_more(p_organization_id uuid, p_branch_id uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o uuid := p_organization_id; v_people uuid[]; v_att uuid[]; v_fin uuid[]; v_vol uuid[]; v_min uuid[]; v_all uuid[]; v_result jsonb := '{}'::jsonb; v_year integer := extract(year from p_to)::integer;
begin
  if not (app.is_active() and o = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then raise exception 'invalid period' using errcode = '22023'; end if;
  v_people := app.gov_scope('persons.view', o, p_branch_id);
  v_att := app.gov_scope('attendance.view', o, p_branch_id);
  v_fin := app.gov_scope('finance.view', o, p_branch_id);
  v_vol := app.gov_scope('services.plan', o, p_branch_id);
  v_min := app.gov_scope('ministries.view', o, p_branch_id);
  v_all := v_people || v_att || v_fin;
  if cardinality(v_all) > 0 then
    v_result := v_result || jsonb_build_object('branches', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name,
        'members', case when b.id = any (v_people) then (select count(*) from public.members m where m.branch_id = b.id and m.status = 'active' and m.archived_at is null) end,
        'members_new', case when b.id = any (v_people) then (select count(*) from public.members m where m.branch_id = b.id and m.archived_at is null and m.joined_on between p_from and p_to) end,
        'visitors', case when b.id = any (v_people) then (select count(*) from public.followups f where f.branch_id = b.id and f.first_visit_on between p_from and p_to) end,
        'attendance', case when b.id = any (v_att) then (select round(avg(s.count_men + s.count_women + s.count_children)) from public.attendance_sessions s
                                                         where s.branch_id = b.id and s.kind = 'service' and s.status = 'closed' and s.held_on between p_from and p_to) end,
        'income_usd', case when b.id = any (v_fin) then (select coalesce(round(sum(app.fin_usd(e.organization_id, e.amount, e.currency, e.entry_date))), 0) from public.fin_entries e
                                                          where e.branch_id = b.id and e.status = 'validated' and e.direction = 'in' and e.transfer_group is null and e.entry_date between p_from and p_to
                                                            and e.category not in ('Solde d''ouverture', 'Change entrant', 'Transfert entrant')) end)
        order by b.is_headquarters desc, lower(b.name)), '[]'::jsonb)
      from public.branches b where b.organization_id = o and b.archived_at is null and b.id = any (v_all)));
  end if;
  if cardinality(v_vol) > 0 then
    v_result := v_result || jsonb_build_object('volunteers', (
      select jsonb_build_object('assignments', count(*) filter (where a.status in ('assigned', 'confirmed')), 'people', count(distinct a.person_id) filter (where a.status in ('assigned', 'confirmed')),
                                'declined', count(*) filter (where a.status = 'declined'), 'profiles', (select count(*) from public.volunteer_profiles v where v.organization_id = o and v.archived_at is null and v.branch_id = any (v_vol)))
      from public.service_assignments a join public.attendance_sessions s on s.id = a.session_id
      where a.organization_id = o and a.branch_id = any (v_vol) and s.held_on between p_from and p_to));
  end if;
  if cardinality(v_min) > 0 or o = any (app.permission_org_ids('planning.view')) then
    v_result := v_result || jsonb_build_object('objectives', (
      with x as (select ob.*, m.name as ministry,
                        case when ob.period = 'year' then make_date(ob.year, 12, 31)
                             when ob.period like 'q%' then (make_date(ob.year, substr(ob.period, 2)::integer * 3, 1) + interval '1 month - 1 day')::date
                             else (make_date(ob.year, substr(ob.period, 2)::integer, 1) + interval '1 month - 1 day')::date end as ends_on
                 from public.ministry_objectives ob join public.ministries m on m.id = ob.ministry_id
                 where ob.organization_id = o and m.branch_id = any (v_min) and ob.year = v_year)
      select jsonb_build_object('year', v_year,
        'theme', case when o = any (app.permission_org_ids('planning.view')) then (select p.theme from public.ministry_year_plans p where p.organization_id = o and p.year = v_year and p.status = 'approved') end,
        'total', (select count(*) from x where x.status <> 'cancelled'),
        'achieved', (select count(*) from x where x.status = 'achieved'),
        'in_progress', (select count(*) from x where x.status = 'in_progress'),
        'not_achieved', (select count(*) from x where x.status = 'not_achieved'),
        'delayed', (select count(*) from x where x.status in ('planned', 'in_progress') and x.ends_on < current_date),
        'delayed_list', (select coalesce(jsonb_agg(jsonb_build_object('title', x.title, 'ministry', x.ministry, 'ends_on', x.ends_on, 'progress', x.progress) order by x.ends_on), '[]'::jsonb)
                         from (select * from x where x.status in ('planned', 'in_progress') and x.ends_on < current_date order by x.ends_on limit 10) x),
        'progress', (select round(avg(x.progress)) from x where x.status <> 'cancelled'))));
  end if;
  return v_result;
end $$;
revoke all on function public.gov_dashboard_more(uuid, uuid, date, date) from public, anon;
grant execute on function public.gov_dashboard_more(uuid, uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Saved reports

create table public.gov_reports (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  name             text not null check (char_length(btrim(name)) between 2 and 120),
  description      text check (description is null or char_length(description) <= 1000),
  metrics          text[] not null check (cardinality(metrics) between 1 and 8 and metrics <@ array['members_joined', 'visitors', 'baptisms', 'attendance_avg', 'first_time',
                     'volunteer_assignments', 'reading_days', 'income_usd', 'expense_usd', 'event_checkins', 'academy_completions', 'ministry_reports', 'gospel_responses']),
  grain            text not null check (grain in ('day', 'week', 'month', 'quarter', 'year')),
  period           text not null check (period in ('month', 'last_month', 'quarter', 'year', 'last_year', '12m', 'custom')),
  date_from        date,
  date_to          date,
  group_by         text not null default 'none' check (group_by in ('none', 'branch', 'ministry')),
  branch_id        uuid,
  ministry_id      uuid,
  shared           boolean not null default false,
  schedule         text not null default 'none' check (schedule in ('none', 'weekly', 'monthly')),
  last_sent_at     timestamptz,
  owner_profile_id uuid not null references public.profiles (id),
  owner_name       text not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  check ((period = 'custom') = (date_from is not null and date_to is not null)),
  check (date_to is null or date_to >= date_from),
  check (group_by <> 'ministry' or metrics = array['ministry_reports'])
);
create index gov_reports_org_idx on public.gov_reports (organization_id, owner_profile_id);
alter table public.gov_reports enable row level security;
grant all on public.gov_reports to service_role;
grant select on public.gov_reports to authenticated;
create trigger gov_reports_lock_tenant before update on public.gov_reports for each row execute function app.lock_tenant_key();
create trigger gov_reports_guard before insert or update or delete on public.gov_reports for each row execute function app.gov_flow_guard();
create trigger zz_stamp before insert or update on public.gov_reports for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.gov_reports for each row execute function app.audit();
create policy gov_reports_select on public.gov_reports for select to authenticated
  using ((select app.is_active()) and (owner_profile_id = (select auth.uid()) or (shared and app.gov_reader(organization_id))));

create function public.gov_report_save(p_report uuid, p_organization_id uuid, p_name text, p_description text, p_metrics text[], p_grain text, p_period text,
  p_date_from date, p_date_to date, p_group_by text, p_branch_id uuid, p_ministry_id uuid, p_shared boolean, p_schedule text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.gov_reports; v_id uuid;
begin
  if not app.gov_reader(p_organization_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_branch_id is not null and not exists (select 1 from public.branches b where b.id = p_branch_id and b.organization_id = p_organization_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_ministry_id is not null and not exists (select 1 from public.ministries m where m.id = p_ministry_id and m.organization_id = p_organization_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.gov_flow(true);
  if p_report is null then
    insert into public.gov_reports (organization_id, name, description, metrics, grain, period, date_from, date_to, group_by, branch_id, ministry_id, shared, schedule, owner_profile_id, owner_name)
    values (p_organization_id, btrim(p_name), nullif(btrim(coalesce(p_description, '')), ''), p_metrics, p_grain, p_period, p_date_from, p_date_to, coalesce(p_group_by, 'none'),
            p_branch_id, p_ministry_id, coalesce(p_shared, false), coalesce(p_schedule, 'none'), (select auth.uid()), app.my_name())
    returning id into v_id;
    return v_id;
  end if;
  select * into r from public.gov_reports where id = p_report for update;
  if not found or r.owner_profile_id <> (select auth.uid()) or r.organization_id <> p_organization_id then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.gov_reports set name = btrim(p_name), description = nullif(btrim(coalesce(p_description, '')), ''), metrics = p_metrics, grain = p_grain, period = p_period,
    date_from = p_date_from, date_to = p_date_to, group_by = coalesce(p_group_by, 'none'), branch_id = p_branch_id, ministry_id = p_ministry_id,
    shared = coalesce(p_shared, false), schedule = coalesce(p_schedule, 'none')
  where id = r.id;
  return r.id;
end $$;

create function public.gov_report_remove(p_report uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.gov_reports;
begin
  select * into r from public.gov_reports where id = p_report;
  if not found or r.owner_profile_id <> (select auth.uid()) or not app.is_active() then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.gov_flow(true);
  delete from public.gov_reports where id = r.id;
end $$;
revoke all on function public.gov_report_save(uuid, uuid, text, text, text[], text, text, date, date, text, uuid, uuid, boolean, text) from public, anon;
grant execute on function public.gov_report_save(uuid, uuid, text, text, text[], text, text, date, date, text, uuid, uuid, boolean, text) to authenticated;
revoke all on function public.gov_report_remove(uuid) from public, anon;
grant execute on function public.gov_report_remove(uuid) to authenticated;

-- Scheduled reports: each Monday (weekly) or on the 1st (monthly) the owner is told
-- in the app that the report is ready; it is read with their own permissions when opened.
create function app.gov_report_schedule() returns integer
language plpgsql security definer set search_path = '' as $$
declare r public.gov_reports; n integer := 0;
begin
  for r in select * from public.gov_reports
           where (schedule = 'weekly' and extract(isodow from current_date) = 1 and (last_sent_at is null or last_sent_at::date < current_date))
              or (schedule = 'monthly' and extract(day from current_date) = 1 and (last_sent_at is null or last_sent_at::date < current_date))
  loop
    perform app.comm_notice(r.organization_id, null, null, r.owner_profile_id, 'service', 'report',
      'Rapport prêt : ' || r.name, 'Report ready: ' || r.name,
      'Votre rapport programmé peut être ouvert, exporté en Excel ou imprimé.', 'Your scheduled report can be opened, exported to Excel or printed.',
      '/app/reports?tab=builder&report=' || r.id, false);
    perform app.gov_flow(true);
    update public.gov_reports set last_sent_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app.gov_report_schedule() from public;
