-- EYANO Church OS · the home dashboard in one call. Each figure is limited to the
-- local churches where the caller holds the matching permission; without it the
-- figure is null (shown as "no access"), never a guess. Numbers only, no names.
create function public.home_dashboard(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with ok as (select app.is_active() and p_organization_id = any (app.org_ids()) as yes),
       people as (select unnest(app.branch_ids('persons.view')) as id from ok where yes),
       att as (select unnest(app.branch_ids('attendance.view')) as id from ok where yes),
       reading as (select unnest(app.branch_ids('reading.view')) as id from ok where yes),
       care as (select unnest(app.branch_ids('care.dashboard')) as id from ok where yes),
       fin as (select unnest(app.branch_ids('finance.view')) as id from ok where yes),
       sundays as (select s.held_on, sum(s.count_men + s.count_women) as adults, sum(s.count_children) as children, sum(s.count_first_time) as first_time
                   from public.attendance_sessions s
                   where s.organization_id = p_organization_id and s.kind = 'service' and s.status = 'closed' and s.branch_id in (select id from att)
                   group by s.held_on order by s.held_on desc limit 12)
  select jsonb_build_object(
    'members', case when exists (select 1 from people) then (select count(*) from public.members m where m.organization_id = p_organization_id and m.status = 'active' and m.archived_at is null and m.branch_id in (select id from people)) end,
    'members_new_30d', case when exists (select 1 from people) then (select count(*) from public.members m where m.organization_id = p_organization_id and m.archived_at is null and m.joined_on >= current_date - 30 and m.branch_id in (select id from people)) end,
    'followups_open', case when exists (select 1 from people) then (select count(*) from public.followups f where f.organization_id = p_organization_id and f.status = 'open' and f.branch_id in (select id from people)) end,
    'followups_late', case when exists (select 1 from people) then (select count(*) from public.followups f where f.organization_id = p_organization_id and f.status = 'open' and f.due_on < current_date and f.branch_id in (select id from people)) end,
    'by_branch', (select coalesce(jsonb_agg(jsonb_build_object('branch_id', b.id, 'name', b.name,
                    'members', (select count(*) from public.members m where m.branch_id = b.id and m.status = 'active' and m.archived_at is null),
                    'last_attendance', (select s.count_men + s.count_women + s.count_children from public.attendance_sessions s
                                        where s.branch_id = b.id and s.kind = 'service' and s.status = 'closed' and b.id in (select id from att) order by s.held_on desc limit 1)) order by b.is_headquarters desc, b.name), '[]'::jsonb)
                  from public.branches b where b.organization_id = p_organization_id and b.archived_at is null and b.id in (select id from people)),
    'attendance', case when exists (select 1 from att) then (select coalesce(jsonb_agg(jsonb_build_object('date', to_char(s.held_on, 'YYYY-MM-DD'), 'adults', s.adults, 'children', s.children, 'first_time', s.first_time) order by s.held_on), '[]'::jsonb) from sundays s) end,
    'upcoming', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'title', u.title, 'date', to_char(u.held_on, 'YYYY-MM-DD')) order by u.held_on), '[]'::jsonb)
                 from (select s.id, s.title, s.held_on from public.attendance_sessions s
                       where s.organization_id = p_organization_id and s.status = 'open' and s.held_on >= current_date and s.branch_id in (select id from att) order by s.held_on limit 5) u),
    'readers_enrolled', case when exists (select 1 from reading) then (select count(*) from public.reading_enrollments e where e.organization_id = p_organization_id and e.left_at is null and e.branch_id in (select id from reading)) end,
    'readers_active_7d', case when exists (select 1 from reading) then (select count(*) from public.reading_enrollments e where e.organization_id = p_organization_id and e.left_at is null and e.branch_id in (select id from reading)
                                and exists (select 1 from public.reading_completions c where c.enrollment_id = e.id and c.completed_at >= now() - interval '7 days')) end,
    'prayer_open', case when exists (select 1 from care) then (select count(*) from public.prayer_requests r where r.organization_id = p_organization_id and r.status not in ('resolved', 'closed') and r.branch_id in (select id from care)) end,
    'finance_pending', case when exists (select 1 from fin) then (select count(*) from public.fin_entries x where x.organization_id = p_organization_id and x.status = 'pending' and x.branch_id in (select id from fin)) end,
    'finance_months', case when exists (select 1 from fin) then (
        select jsonb_agg(jsonb_build_object('month', to_char(m.m, 'YYYY-MM'),
          'income', (select coalesce(round(sum(app.fin_usd(x.organization_id, x.amount, x.currency, x.entry_date))), 0) from public.fin_entries x
                     where x.organization_id = p_organization_id and x.status = 'validated' and x.direction = 'in' and x.transfer_group is null
                       and x.category not in ('Solde d''ouverture', 'Change entrant', 'Transfert entrant') and x.branch_id in (select id from fin) and date_trunc('month', x.entry_date) = m.m),
          'expense', (select coalesce(round(sum(app.fin_usd(x.organization_id, x.amount, x.currency, x.entry_date))), 0) from public.fin_entries x
                      where x.organization_id = p_organization_id and x.status = 'validated' and x.direction = 'out' and x.transfer_group is null
                        and x.category not in ('Change sortant', 'Transfert sortant') and x.branch_id in (select id from fin) and date_trunc('month', x.entry_date) = m.m)) order by m.m)
        from (select (date_trunc('month', current_date) - (n || ' months')::interval)::date as m from generate_series(5, 0, -1) n) m) end
  )
$$;
revoke all on function public.home_dashboard(uuid) from public, anon;
grant execute on function public.home_dashboard(uuid) to authenticated;
