-- EYANO Church OS · Division 12, analytics and report builder: acceptance tests.
-- Facts are inserted by the test owner with known values, then read through the functions as each role.

create function tests.ga(p_sql text) returns text language plpgsql security definer set search_path = '' as $$ declare v text; begin execute p_sql into v; return v; end $$;
grant execute on all functions in schema tests to anon, authenticated;

begin;
insert into public.attendance_sessions (organization_id, branch_id, kind, title, held_on, status, count_men, count_women, count_children, count_first_time, closed_at)
values (tests.org('org1'), tests.branch('B1'), 'service', 'Culte GA1', date '2025-03-02', 'closed', 40, 50, 10, 3, now()),
       (tests.org('org1'), tests.branch('B1'), 'service', 'Culte GA2', date '2025-03-09', 'closed', 60, 70, 20, 5, now()),
       (tests.org('org1'), tests.branch('B2'), 'service', 'Culte GA3', date '2025-03-09', 'closed', 10, 10, 0, 1, now()),
       (tests.org('org1'), tests.branch('B1'), 'service', 'Culte GA4', date '2024-03-03', 'closed', 30, 30, 0, 0, now()),
       (tests.org('org1'), tests.branch('B1'), 'service', 'Culte GA5', date '2025-03-16', 'open', 99, 99, 99, 99, null);
commit;

\echo
\echo == GD-A. Analytics
begin;
select tests.login('org1_admin');
select tests.row_count('GDA01 [+] the average per service counts closed services only, per church and month', $q$
  select 1 from (select public.gov_analytics(tests.org('org1'), 'attendance_avg', 'month', date '2025-03-01', date '2025-03-31', 'branch', null, null) d) x,
    jsonb_array_elements(x.d -> 'rows') r
  where (r ->> 'group_id')::uuid = tests.branch('B1') and (r ->> 'value')::numeric = 125 and (r ->> 'facts')::int = 2 $q$, 1);
select tests.row_count('GDA02 [+] … the total is the average of all services in the period', $q$
  select 1 from (select public.gov_analytics(tests.org('org1'), 'attendance_avg', 'month', date '2025-03-01', date '2025-03-31', 'none', null, null) d) x
  where (x.d ->> 'total')::numeric = 90 and (x.d ->> 'average')::boolean $q$, 1);
select tests.row_count('GDA03 [+] … compared with the same month a year earlier', $q$
  select 1 from (select public.gov_analytics(tests.org('org1'), 'attendance_avg', 'month', date '2025-03-01', date '2025-03-31', 'none', null, null) d) x
  where (x.d ->> 'last_year_total')::numeric = 60 and x.d -> 'last_year' ->> 'from' = '2024-03-01' $q$, 1);
select tests.row_count('GDA04 [+] first-time visitors are summed', $q$
  select 1 from (select public.gov_analytics(tests.org('org1'), 'first_time', 'week', date '2025-03-01', date '2025-03-31', 'none', null, null) d) x where (x.d ->> 'total')::numeric = 9 $q$, 1);
select tests.row_count('GDA05 [+] … filtered to one local church', $q$
  select 1 from (select public.gov_analytics(tests.org('org1'), 'first_time', 'month', date '2025-03-01', date '2025-03-31', 'none', tests.branch('B2'), null) d) x where (x.d ->> 'total')::numeric = 1 $q$, 1);
select tests.rejects('GDA06 [-] an unknown metric is refused (no pastoral, social or HR analytics)', $q$
  select public.gov_analytics(tests.org('org1'), 'prayer_requests', 'month', date '2025-03-01', date '2025-03-31', 'none', null, null) $q$, '22023');
select tests.rejects('GDA07 [-] daily figures are limited to three months', $q$
  select public.gov_analytics(tests.org('org1'), 'visitors', 'day', date '2025-01-01', date '2025-06-30', 'none', null, null) $q$, '22023');
select tests.login('b1_admin');
select tests.row_count('GDA08 [-] a branch administrator counts only his own church', $q$
  select 1 from (select public.gov_analytics(tests.org('org1'), 'first_time', 'month', date '2025-03-01', date '2025-03-31', 'none', null, null) d) x where (x.d ->> 'total')::numeric = 8 $q$, 1);
select tests.row_count('GDA09 [-] … nothing of another church even when asked', $q$
  select 1 from (select public.gov_analytics(tests.org('org1'), 'first_time', 'month', date '2025-03-01', date '2025-03-31', 'none', tests.branch('B2'), null) d) x where (x.d ->> 'total')::numeric = 0 $q$, 1);
select tests.login('member1');
select tests.row_count('GDA10 [-] a member gets no figure, only "no access"', $q$
  select 1 from (select public.gov_analytics(tests.org('org1'), 'income_usd', 'month', date '2025-03-01', date '2025-03-31', 'none', null, null) d) x where not (x.d ->> 'access')::boolean and not x.d ? 'rows' $q$, 1);
select tests.login('org2_admin');
select tests.rejects('GDA11 [-] another church reads nothing', $q$ select public.gov_analytics(tests.org('org1'), 'visitors', 'month', date '2025-03-01', date '2025-03-31', 'none', null, null) $q$);
commit;

\echo
\echo == GD-B. Dashboard additions
begin;
select tests.login('org1_admin');
select tests.row_count('GDB01 [+] branch performance lists each permitted church with its average attendance', $q$
  select 1 from (select public.gov_dashboard_more(tests.org('org1'), null, date '2025-03-01', date '2025-03-31') d) x, jsonb_array_elements(x.d -> 'branches') b
  where (b ->> 'id')::uuid = tests.branch('B1') and (b ->> 'attendance')::numeric = 125 $q$, 1);
select tests.row_count('GDB02 [+] … with volunteers and strategic objectives', $q$
  select 1 from (select public.gov_dashboard_more(tests.org('org1'), null, date '2025-03-01', date '2025-03-31') d) x where x.d ? 'volunteers' and x.d ? 'objectives' $q$, 1);
select tests.login('member1');
select tests.row_count('GDB03 [-] a member gets none of it', $q$ select 1 from (select public.gov_dashboard_more(tests.org('org1'), null, date '2025-03-01', date '2025-03-31') d) x where x.d <> '{}'::jsonb $q$, 0);
commit;

\echo
\echo == GD-C. Report builder
begin;
select tests.login('b1_admin');
select tests.rejects('GDC01 [-] reports are built by people who follow governance', $q$
  select public.gov_report_save(null, tests.org('org1'), 'Rapport test', null, array['visitors'], 'month', 'year', null, null, 'none', null, null, false, 'none') $q$);
select tests.login('gov_board');
select tests.affects('GDC02 [+] a board member saves a monthly report', $q$
  select public.gov_report_save(null, tests.org('org1'), 'Rapport du conseil test', 'Présence et dons', array['attendance_avg', 'income_usd'], 'month', '12m', null, null, 'branch', null, null, false, 'monthly') $q$, 1);
select tests.rejects('GDC03 [-] only approved sources may be used', $q$
  select public.gov_report_save(null, tests.org('org1'), 'Rapport pirate', null, array['hr_salaries'], 'month', 'year', null, null, 'none', null, null, false, 'none') $q$, '23514');
select tests.rejects('GDC04 [-] a custom period gives its dates', $q$
  select public.gov_report_save(null, tests.org('org1'), 'Rapport daté', null, array['visitors'], 'month', 'custom', null, null, 'none', null, null, false, 'none') $q$, '23514');
select tests.rejects('GDC05 [-] reports are not written directly', $q$ update public.gov_reports set shared = true $q$);
commit;
begin;
select tests.login('gov_secretary');
select tests.sees_nothing('GDC06 [-] a private report is seen only by its owner', $q$ select 1 from public.gov_reports where name = 'Rapport du conseil test' $q$);
select tests.rejects('GDC07 [-] … and changed only by its owner', $q$
  select public.gov_report_save(tests.ga('select id from public.gov_reports where name = ''Rapport du conseil test''')::uuid, tests.org('org1'), 'Autre nom', null, array['visitors'], 'month', 'year', null, null, 'none', null, null, true, 'none') $q$);
select tests.login('gov_board');
select tests.affects('GDC08 [+] the owner shares it', $q$
  select public.gov_report_save((select id from public.gov_reports where name = 'Rapport du conseil test'), tests.org('org1'), 'Rapport du conseil test', null, array['attendance_avg', 'income_usd'],
         'month', '12m', null, null, 'branch', null, null, true, 'monthly') $q$, 1);
commit;
begin;
select tests.login('gov_secretary');
select tests.row_count('GDC09 [+] a shared report is seen by the governance team', $q$ select 1 from public.gov_reports where name = 'Rapport du conseil test' and shared $q$, 1);
select tests.login('member1');
select tests.sees_nothing('GDC10 [-] … never by a member', $q$ select 1 from public.gov_reports $q$);
commit;
select tests.row_count('GDC11 [+] the report keeps its monthly schedule', $q$
  select 1 where (select count(*) from public.gov_reports where schedule = 'monthly') = 1 $q$, 1);
begin;
select tests.login('gov_secretary');
select tests.rejects('GDC12 [-] a report is removed only by its owner', $q$ select public.gov_report_remove(tests.ga('select id from public.gov_reports where name = ''Rapport du conseil test''')::uuid) $q$);
commit;
