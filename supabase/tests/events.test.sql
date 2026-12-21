-- EYANO Church OS · Division 08, Events & Experiences: acceptance tests.
-- org1_admin = organisation administrator (all events permissions); delegate = Events Coordinator (view, manage, check-in, church-wide);
-- overseer = senior pastor (view, approve); b1_admin / b2_admin = branch administrators (view, manage, check-in in their branch);
-- capped = Welcome Team in B1 (check-in only); member1 = member with a login (Member1, B1), also leader of the ministry "ev_test".

create function tests.ev_setup() returns void language plpgsql as $fn$
begin
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by) values
    (tests.org('org1'), tests.uid('delegate'), tests.role('events_coordinator'), 'organization', null, tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('capped'), tests.role('welcome_team'), 'branch', tests.branch('B1'), tests.uid('org1_admin'));
  insert into public.ministries (organization_id, code, name) values (tests.org('org1'), 'ev_test', 'Ministère test événements');
  insert into public.ministry_members (organization_id, ministry_id, person_id, role)
  select tests.org('org1'), m.id, tests.person('Member1'), 'leader' from public.ministries m where m.code = 'ev_test';
  insert into public.resources (organization_id, branch_id, kind, name) values (tests.org('org1'), tests.branch('B1'), 'room', 'Salle événements test');
  insert into public.fin_accounts (organization_id, branch_id, name, kind) values (tests.org('org1'), tests.branch('B1'), 'Caisse événements test', 'cash');
end $fn$;
create function tests.evplan(p_title text) returns uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.ev_plans p join public.events e on e.id = p.event_id where e.title ->> 'fr' = p_title $$;
create function tests.evreg(p_last text) returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.ev_registrations where last_name = p_last and status <> 'cancelled' order by created_at desc limit 1 $$;
create function tests.evcode(p_last text) returns text language sql stable security definer set search_path = '' as $$
  select ticket_code from public.ev_registrations where last_name = p_last order by created_at desc limit 1 $$;
create function tests.evval(p_sql text) returns text language plpgsql security definer set search_path = '' as $$ declare v text; begin execute p_sql into v; return v; end $$;
create function tests.evexec(p_sql text) returns void language plpgsql security definer set search_path = '' as $$
begin perform set_config('app.ev_flow', 'on', true); execute p_sql; perform set_config('app.ev_flow', 'off', true); end $$;
grant execute on all functions in schema tests to anon, authenticated;

begin;
select tests.ev_setup();
commit;

\echo
\echo == EA. Settings
begin;
select tests.login('member1');
select tests.rejects('EA01 [-] a member does not change the events settings', $q$ select public.ev_save_settings(tests.org('org1'), null, true) $q$);
select tests.login('b1_admin');
select tests.rejects('EA02 [-] a branch administrator does not change church-wide settings', $q$ select public.ev_save_settings(tests.org('org1'), null, true) $q$);
select tests.login('delegate');
select tests.affects('EA03 [+] the Events Coordinator chooses the finance account for fees', $q$
  select public.ev_save_settings(tests.org('org1'), tests.evval('select id from public.fin_accounts where name = ''Caisse événements test''')::uuid, true) $q$, 1);
select tests.rejects('EA04 [-] settings are not written directly', $q$ update public.ev_settings set public_registration = false $q$);
select tests.login('org2_admin');
select tests.rejects('EA05 [-] another church cannot use this account', $q$ select public.ev_save_settings(tests.org('org2'), tests.evval('select id from public.fin_accounts where name = ''Caisse événements test''')::uuid, true) $q$);
commit;

\echo
\echo == EB. Planning an event
begin;
select tests.login('member1');
select tests.rejects('EB01 [-] a member who leads nothing in B2 cannot create an event there', $q$
  select public.ev_create_event(tests.org('org1'), tests.branch('B2'), false, 'Hors champ', null, null, now() + interval '20 days', null, true, 'other', null) $q$);
select tests.affects('EB02 [+] a ministry leader plans an event of their own ministry', $q$
  select public.ev_create_event(tests.org('org1'), tests.branch('B1'), false, 'Soirée du ministère', null, 'Salle 1', now() + interval '20 days', null, false, 'youth',
         (select id from public.ministries where code = 'ev_test')) $q$, 1);
select tests.rejects('EB03 [-] … but not a church-wide event', $q$
  select public.ev_create_event(tests.org('org1'), tests.branch('B1'), true, 'Grand rassemblement', null, null, now() + interval '20 days', null, true, 'conference',
         (select id from public.ministries where code = 'ev_test')) $q$);
select tests.login('delegate');
select tests.affects('EB04 [+] the Events Coordinator creates a church-wide conference', $q$
  select public.ev_create_event(tests.org('org1'), tests.branch('B1'), true, 'Conférence test', 'Test conference', 'Grand temple', now() + interval '10 days',
         now() + interval '10 days 4 hours', true, 'conference', null) $q$, 1);
select tests.row_count('EB05 [+] … its website row is a draft, church-wide, with a clean address', $q$
  select 1 from public.events e join public.ev_plans p on p.event_id = e.id where e.title ->> 'fr' = 'Conférence test' and e.status = 'draft'
    and e.branch_id is null and e.slug = 'conference-test' and p.branch_id = tests.branch('B1') and p.status = 'draft' $q$, 1);
select tests.affects('EB06 [+] … sets the registration rules: open to the public, 3 places, waiting list, one guest, fee 10 USD', $q$
  select public.ev_save_plan(tests.evplan('Conférence test'), 'Conférence test', 'Test conference', 'Grand temple', now() + interval '10 days', now() + interval '10 days 4 hours',
         true, 'conference', 'Coordinateur', 120, 'open', null, null, 3, true, 1, 10, 'USD') $q$, 1);
select tests.affects('EB07 [+] … adds a programme item', $q$ select public.ev_add_programme(tests.evplan('Conférence test'), now() + interval '10 days', 'Louange', 'Équipe de louange', null) $q$, 1);
select tests.affects('EB08 [+] … a budget line for costs', $q$ select public.ev_add_budget_line(tests.evplan('Conférence test'), 'out', 'Sonorisation', 150, 'USD') $q$, 1);
select tests.affects('EB09 [+] … a budget line for expected income', $q$ select public.ev_add_budget_line(tests.evplan('Conférence test'), 'in', 'Inscriptions', 300, 'USD') $q$, 1);
select tests.affects('EB10 [+] … puts a member on the team', $q$ select public.ev_add_team(tests.evplan('Conférence test'), tests.person('Member1'), 'Accueil') $q$, 1);
select tests.row_count('EB11 [+] … whose notice is private to them', $q$
  select 1 from public.notifications where source_kind = 'event_team' $q$, 0);
select tests.rejects('EB12 [-] a plan is not written directly', $q$ update public.ev_plans set status = 'approved' $q$);
commit;
begin;
select tests.login('member1');
select tests.row_count('EB14 [+] the team member sees the notice in their inbox', $q$ select 1 from public.notifications where source_kind = 'event_team' $q$, 1);
select tests.row_count('EB15 [+] … sees the plan and its programme through their team place', $q$
  select 1 from public.ev_plans p join public.ev_programme x on x.plan_id = p.id where p.id = tests.evplan('Conférence test') $q$, 1);
select tests.sees_nothing('EB16 [-] … but not its budget', $q$ select 1 from public.ev_budget_lines where plan_id = tests.evplan('Conférence test') $q$);
select tests.affects('EB17 [+] … accepts the team place', $q$
  select public.ev_answer_team((select id from public.ev_team where person_id = tests.person('Member1') and plan_id = tests.evplan('Conférence test')), true) $q$, 1);
select tests.login('b2_admin');
select tests.rejects('EB18 [-] another branch''s administrator does not answer for them', $q$
  select public.ev_answer_team((select id from public.ev_team where person_id = tests.person('Member1') limit 1), false) $q$);
select tests.rejects('EB19 [-] … nor change this plan', $q$ select public.ev_add_programme(tests.evplan('Conférence test'), null, 'Intrusion', null, null) $q$);
select tests.login('member1');
select tests.rejects('EB20 [-] nobody registers before approval', $q$ select public.ev_register_me(tests.evplan('Conférence test'), 0) $q$, '22023');
commit;

\echo
\echo == EC. Approval
begin;
select tests.login('delegate');
select tests.affects('EC01 [+] the coordinator submits the plan', $q$ select public.ev_submit_plan(tests.evplan('Conférence test')) $q$, 1);
select tests.rejects('EC02 [-] … the budget is now fixed', $q$ select public.ev_add_budget_line(tests.evplan('Conférence test'), 'out', 'Extra', 10, 'USD') $q$, '23514');
select tests.rejects('EC03 [-] the coordinator cannot approve (no approval permission)', $q$ select public.ev_decide_plan(tests.evplan('Conférence test'), 'approved', null) $q$);
select tests.login('b1_admin');
select tests.rejects('EC04 [-] a branch administrator cannot approve a church-wide event', $q$ select public.ev_decide_plan(tests.evplan('Conférence test'), 'approved', null) $q$);
select tests.login('overseer');
select tests.rejects('EC05 [-] returning needs a reason', $q$ select public.ev_decide_plan(tests.evplan('Conférence test'), 'returned', '  ') $q$, '23514');
select tests.affects('EC06 [+] the senior pastor returns it with a reason', $q$ select public.ev_decide_plan(tests.evplan('Conférence test'), 'returned', 'Précisez le budget') $q$, 1);
select tests.login('delegate');
select tests.row_count('EC07 [+] the organiser is told in the app', $q$ select 1 from public.notifications where source_kind = 'event_decision' $q$, 1);
select tests.affects('EC08 [+] … corrects and submits again', $q$ select public.ev_submit_plan(tests.evplan('Conférence test')) $q$, 1);
select tests.login('overseer');
select tests.affects('EC09 [+] the senior pastor approves it', $q$ select public.ev_decide_plan(tests.evplan('Conférence test'), 'approved', null) $q$, 1);
select tests.row_count('EC10 [+] … the event is published on the website with registration open', $q$
  select 1 from public.events where title ->> 'fr' = 'Conférence test' and status = 'published' and registration_open and capacity = 3 $q$, 1);
select tests.row_count('EC11 [+] … an "event" attendance session exists for it', $q$
  select 1 from public.ev_plans p join public.attendance_sessions s on s.id = p.session_id where p.id = tests.evplan('Conférence test') and s.kind = 'event' $q$, 1);
select tests.row_count('EC12 [+] … and a finance project carries its cost budget', $q$
  select 1 from public.ev_plans p join public.fin_projects f on f.id = p.fin_project_id where p.id = tests.evplan('Conférence test') and f.target_amount = 150 $q$, 1);
commit;
begin;
select tests.login('member1');
select tests.affects('EC13 [+] the ministry leader submits their own event', $q$ select public.ev_submit_plan(tests.evplan('Soirée du ministère')) $q$, 1);
select tests.login('b1_admin');
select tests.rejects('EC14 [-] a branch administrator holds no approval', $q$ select public.ev_decide_plan(tests.evplan('Soirée du ministère'), 'approved', null) $q$);
select tests.login('org1_admin');
select tests.affects('EC15 [+] the organisation administrator approves the branch event', $q$ select public.ev_decide_plan(tests.evplan('Soirée du ministère'), 'approved', null) $q$, 1);
select tests.row_count('EC16 [+] … a private event stays off the website', $q$ select 1 from public.events where title ->> 'fr' = 'Soirée du ministère' and status = 'draft' $q$, 1);
select tests.affects('EC17 [+] the administrator creates and submits an event of their own', $q$
  select public.ev_submit_plan(public.ev_create_event(tests.org('org1'), tests.branch('B1'), false, 'Retraite admin', null, null, now() + interval '30 days', null, true, 'retreat', null)) $q$, 1);
select tests.rejects('EC18 [-] … but cannot approve it', $q$ select public.ev_decide_plan(tests.evplan('Retraite admin'), 'approved', null) $q$);
commit;

\echo
\echo == ED. Members register
begin;
select tests.login('member1');
select tests.rejects('ED01 [-] a member-only event is not open: the ministry event takes no registration', $q$ select public.ev_register_me(tests.evplan('Soirée du ministère'), 0) $q$, '22023');
select tests.rejects('ED02 [-] guests are limited by the plan', $q$ select public.ev_register_me(tests.evplan('Conférence test'), 3) $q$, '22023');
select tests.affects('ED03 [+] a member registers with one guest', $q$ select public.ev_register_me(tests.evplan('Conférence test'), 1) $q$, 1);
select tests.row_count('ED04 [+] … gets a ticket and a confirmation notice', $q$
  select 1 from public.ev_registrations r join public.notifications n on n.profile_id = r.profile_id and n.source_kind = 'event_registration'
  where r.plan_id = tests.evplan('Conférence test') and r.person_id = tests.person('Member1') and r.status = 'registered' and r.guests = 1 and r.source = 'member' $q$, 1);
select tests.row_count('ED05 [+] … a second click changes nothing', $q$
  select 1 from public.ev_register_me(tests.evplan('Conférence test'), 0) x where x ->> 'status' = 'already' $q$, 1);
select tests.rejects('ED06 [-] registrations are not written directly', $q$ update public.ev_registrations set guests = 5 $q$);
select tests.row_count('ED07 [+] the member sees only their own registration', $q$ select 1 from public.ev_registrations $q$, 1);
commit;

\echo
\echo == EE. The public registers
begin;
select tests.anon();
select tests.row_count('EE01 [+] the website sees registration open with one place left', $q$
  select 1 from public.ev_public_registration('org1', 'conference-test') x where x ->> 'status' = 'open' and (x ->> 'places_left')::int = 1 and (x ->> 'fee')::numeric = 10 $q$, 1);
select tests.rejects('EE02 [-] consent is required', $q$ select public.ev_register_public('org1', 'conference-test', 'Visiteur', 'Un', '+243 990 000 001', null, 0, false) $q$, '22023');
select tests.rejects('EE03 [-] a phone or an e-mail is required', $q$ select public.ev_register_public('org1', 'conference-test', 'Visiteur', 'Un', null, null, 0, true) $q$, '22023');
select tests.rejects('EE04 [-] a broken e-mail is refused', $q$ select public.ev_register_public('org1', 'conference-test', 'Visiteur', 'Un', null, 'pas-un-email', 0, true) $q$, '22023');
select tests.row_count('EE05 [+] a visitor registers and receives a ticket code', $q$
  select 1 from public.ev_register_public('org1', 'conference-test', 'Visiteur', 'Un', '+243 990 000 001', 'visiteur1@example.test', 0, true) x
  where x ->> 'status' = 'registered' and x ->> 'ticket' ~ '^[A-HJ-NP-Z2-9]{12}$' $q$, 1);
select tests.row_count('EE06 [+] the same address again reveals nothing and creates nothing', $q$
  select 1 from public.ev_register_public('org1', 'conference-test', 'Autre', 'Nom', null, 'VISITEUR1@example.test', 0, true) x where x ->> 'status' = 'already' and not x ? 'ticket' $q$, 1);
select tests.row_count('EE07 [+] the same phone written differently is recognised too', $q$
  select 1 from public.ev_register_public('org1', 'conference-test', 'Autre', 'Nom', '+243990000001', null, 0, true) x where x ->> 'status' = 'already' $q$, 1);
select tests.row_count('EE08 [+] the event is now full: the next visitor goes on the waiting list', $q$
  select 1 from public.ev_register_public('org1', 'conference-test', 'Visiteur', 'Deux', null, 'visiteur2@example.test', 0, true) x where x ->> 'status' = 'waitlisted' $q$, 1);
select tests.row_count('EE09 [+] a filled trap field is answered as success and stored nowhere', $q$
  select 1 from public.ev_register_public('org1', 'conference-test', 'Robot', 'Spam', null, 'robot@example.test', 0, true, 'http://spam') x where x ->> 'status' = 'registered' $q$, 1);
select tests.row_count('EE10 [+] a private event cannot be registered for from the website', $q$
  select 1 from public.ev_register_public('org1', (select slug from public.events where title ->> 'fr' = 'Soirée du ministère'), 'A', 'B', null, 'ab@example.test', 0, true) x
  where x ->> 'status' = 'closed' $q$, 1);
select tests.row_count('EE11 [+] an unknown church answers "closed"', $q$
  select 1 from public.ev_register_public('nope', 'conference-test', 'A', 'B', null, 'ab@example.test', 0, true) x where x ->> 'status' = 'closed' $q$, 1);
select tests.rejects('EE12 [-] visitors read no registration', $q$ select 1 from public.ev_registrations $q$);
select tests.rejects('EE13 [-] visitors call no staff function', $q$ select public.ev_register_staff(tests.evplan('Conférence test'), null, 'A', 'B', '123456', null, 0) $q$);
commit;
begin;
select tests.row_count('EE14 [+] the visitor''s ticket was queued by e-mail (e-mail is switched on for this church)', $q$
  select 1 from public.comm_deliveries where kind = 'invitation' and to_email = 'visiteur1@example.test' and link like '/tickets/%' $q$, 1);
select tests.row_count('EE15 [+] the robot''s submission was not stored', $q$ select 1 from public.ev_registrations where email = 'robot@example.test' $q$, 0);
select tests.row_count('EE16 [+] consent and policy version are recorded for visitors', $q$
  select 1 from public.ev_registrations where last_name = 'Un' and consent_contact and policy_version = 'v1' and source = 'public' $q$, 1);
commit;

\echo
\echo == EF. Tickets, cancellation, waiting list
begin;
select tests.anon();
select tests.row_count('EF01 [+] the ticket page shows the holder''s own ticket', $q$
  select 1 from public.ev_ticket(tests.evcode('Un')) x where x ->> 'status' = 'found' and x ->> 'name' = 'Visiteur Un' and (x ->> 'can_cancel')::boolean $q$, 1);
select tests.row_count('EF02 [+] a wrong code finds nothing', $q$ select 1 from public.ev_ticket('AAAAAAAAAAAA') x where x ->> 'status' = 'not_found' $q$, 1);
select tests.row_count('EF03 [+] the visitor cancels from the ticket', $q$ select 1 from public.ev_cancel_ticket(tests.evcode('Un')) x where x = 'done' $q$, 1);
commit;
begin;
select tests.row_count('EF04 [+] the first on the waiting list moves up', $q$
  select 1 from public.ev_registrations where last_name = 'Deux' and status = 'registered' $q$, 1);
select tests.row_count('EF05 [+] … and is told by e-mail', $q$
  select 1 from public.comm_deliveries where kind = 'invitation' and to_email = 'visiteur2@example.test' and subject like 'Une place%' $q$, 1);
select tests.login('b2_admin');
select tests.rejects('EF06 [-] another branch cannot register people for this event', $q$
  select public.ev_register_staff(tests.evplan('Conférence test'), tests.person('Alpha'), null, null, null, null, 0) $q$);
select tests.login('b1_admin');
select tests.affects('EF07 [+] the host branch administrator registers a member at the desk (waiting list: full)', $q$
  select public.ev_register_staff(tests.evplan('Conférence test'), tests.person('Alpha'), null, null, null, null, 0) $q$, 1);
select tests.row_count('EF08 [+] … who waits, the event being full', $q$
  select 1 from public.ev_registrations where person_id = tests.person('Alpha') and status = 'waitlisted' and source = 'staff' $q$, 1);
select tests.rejects('EF09 [-] … a second registration of the same person is refused', $q$
  select public.ev_register_staff(tests.evplan('Conférence test'), tests.person('Alpha'), null, null, null, null, 0) $q$, '23505');
select tests.login('member1');
select tests.affects('EF10 [+] a member cancels their own registration', $q$ select public.ev_cancel_registration(tests.evreg('Member1')) $q$, 1);
commit;
begin;
select tests.row_count('EF11 [+] the two places freed go to the waiting list', $q$
  select 1 from public.ev_registrations where person_id = tests.person('Alpha') and status = 'registered' $q$, 1);
select tests.login('member1');
select tests.affects('EF12 [+] the member registers again, alone this time', $q$ select public.ev_register_me(tests.evplan('Conférence test'), 0) $q$, 1);
select tests.login('b2_admin');
select tests.rejects('EF13 [-] another branch cannot cancel a registration', $q$ select public.ev_cancel_registration(tests.evreg('Deux')) $q$);
commit;

\echo
\echo == EG. Door
begin;
select tests.login('member1');
select tests.rejects('EG01 [-] a member does not check people in', $q$ select public.ev_check_in(tests.evplan('Conférence test'), tests.evcode('Deux'), null) $q$);
select tests.login('capped');
select tests.row_count('EG02 [+] the Welcome Team scans a ticket', $q$
  select 1 from public.ev_check_in(tests.evplan('Conférence test'), lower(tests.evcode('Deux')), null) x where x ->> 'status' = 'checked_in' and x ->> 'name' = 'Visiteur Deux'
    and (x ->> 'due')::numeric = 10 $q$, 1);
select tests.row_count('EG03 [+] the same ticket twice is refused, with when and by whom', $q$
  select 1 from public.ev_check_in(tests.evplan('Conférence test'), tests.evcode('Deux'), null) x where x ->> 'status' = 'already' and x ? 'at' $q$, 1);
select tests.row_count('EG04 [+] a cancelled ticket is refused at the door', $q$
  select 1 from public.ev_check_in(tests.evplan('Conférence test'), tests.evcode('Un'), null) x where x ->> 'status' = 'cancelled' $q$, 1);
select tests.row_count('EG05 [+] an unknown code is refused', $q$
  select 1 from public.ev_check_in(tests.evplan('Conférence test'), 'ZZZZZZZZZZZZ', null) x where x ->> 'status' = 'not_found' $q$, 1);
select tests.row_count('EG06 [+] a member ticked on the list is counted in attendance', $q$
  select 1 from public.ev_check_in(tests.evplan('Conférence test'), null, (select id from public.ev_registrations where person_id = tests.person('Alpha') and status = 'registered')) x
  where x ->> 'status' = 'checked_in' $q$, 1);
select tests.row_count('EG07 [+] … in the event''s attendance session', $q$
  select 1 where tests.evval($s$ select count(*) from public.attendance_records a join public.ev_plans p on p.session_id = a.session_id
                                 where p.id = tests.evplan('Conférence test') and a.person_id = tests.person('Alpha') $s$) = '1' $q$, 1);
select tests.rejects('EG08 [-] the Welcome Team does not undo a check-in', $q$ select public.ev_undo_check_in(tests.evreg('Deux')) $q$);
select tests.login('b2_admin');
select tests.rejects('EG09 [-] another branch''s team does not check in here', $q$ select public.ev_check_in(tests.evplan('Conférence test'), tests.evcode('Member1'), null) $q$);
select tests.login('b1_admin');
select tests.rejects('EG10 [-] a checked-in ticket cannot be cancelled', $q$ select public.ev_cancel_registration(tests.evreg('Deux')) $q$, '23514');
commit;

\echo
\echo == EH. Fees
begin;
select tests.login('capped');
select tests.rejects('EH01 [-] the Welcome Team does not take money', $q$ select public.ev_record_payment(tests.evreg('Deux'), 10, 'USD', current_date, 'cash', null) $q$);
select tests.login('b1_admin');
select tests.rejects('EH02 [-] a payment is not recorded in advance', $q$ select public.ev_record_payment(tests.evreg('Deux'), 10, 'USD', current_date + 2, 'cash', null) $q$, '23514');
select tests.affects('EH03 [+] the branch administrator records a mobile-money payment', $q$
  select public.ev_record_payment(tests.evreg('Deux'), 10, 'USD', current_date, 'mobile_money', 'MP123') $q$, 1);
select tests.row_count('EH04 [+] … with a receipt and a pending income entry tagged to the event''s project', $q$
  select 1 where tests.evval($s$ select count(*) from public.ev_payments x join public.fin_entries f on f.id = x.fin_entry_id join public.ev_plans p on p.fin_project_id = f.project_id
  where p.id = tests.evplan('Conférence test') and x.receipt_number ~ '^EVR-[0-9]{4}-00001$' and f.status = 'pending' and f.direction = 'in' and f.amount = 10 $s$) = '1' $q$, 1);
select tests.sees_nothing('EH04b [-] the branch administrator does not read the finance journal through this', $q$ select 1 from public.fin_entries where category = 'Événements' $q$);
select tests.row_count('EH05 [+] the ticket shows it paid', $q$
  select 1 from public.ev_ticket(tests.evcode('Deux')) x where (x ->> 'paid')::numeric = 10 $q$, 1);
select tests.rejects('EH06 [-] payments are not written directly', $q$ update public.ev_payments set amount = 1 $q$);
select tests.rejects('EH07 [-] payments are never deleted', $q$ select tests.evexec('delete from public.ev_payments') $q$);
select tests.login('org1_admin');
select tests.affects('EH08 [+] finance validates the entry (another person than the one who recorded it)', $q$
  select tests.evexec('update public.fin_entries set status = ''validated'' where id = (select fin_entry_id from public.ev_payments limit 1)') $q$, 1);
select tests.row_count('EH09 [+] … and the receipt follows', $q$ select 1 from public.ev_payments where fin_status = 'validated' $q$, 1);
commit;

\echo
\echo == EI. After the event
begin;
select tests.evexec($q$ update public.events set starts_at = now() - interval '2 hours', ends_at = now() + interval '1 hour' where title ->> 'fr' = 'Conférence test' $q$);
select tests.anon();
select tests.row_count('EI01 [+] once it has started the ticket can no longer be cancelled but can be rated', $q$
  select 1 from public.ev_ticket(tests.evcode('Deux')) x where not (x ->> 'can_cancel')::boolean and (x ->> 'can_rate')::boolean $q$, 1);
select tests.row_count('EI02 [+] the visitor rates it 5', $q$ select 1 from public.ev_rate(tests.evcode('Deux'), 5, 'Très bien') x where x = 'done' $q$, 1);
select tests.row_count('EI03 [+] … only once', $q$ select 1 from public.ev_rate(tests.evcode('Deux'), 1, null) x where x = 'already' $q$, 1);
select tests.rejects('EI04 [-] a rating is between 1 and 5', $q$ select public.ev_rate(tests.evcode('Member1'), 9, null) $q$, '22023');
select tests.row_count('EI05 [+] a cancelled ticket does not rate', $q$ select 1 from public.ev_rate(tests.evcode('Un'), 4, null) x where x = 'not_yet' $q$, 1);
select tests.login('delegate');
select tests.row_count('EI06 [+] the event summary counts places, check-ins, fees and the rating', $q$
  select 1 from public.ev_plan_summary(tests.evplan('Conférence test')) x
  where (x ->> 'checked_in')::int = 2 and (x ->> 'rating')::numeric = 5 and (x -> 'fees_received' ->> 'USD')::numeric = 10 and (x ->> 'session_attendance')::int = 1 $q$, 1);
select tests.row_count('EI07 [+] … and the validated income appears as actual', $q$
  select 1 from public.ev_plan_summary(tests.evplan('Conférence test')) x where (x -> 'actual' ->> 'in:USD')::numeric = 10 $q$, 1);
select tests.affects('EI08 [+] the coordinator closes the event with a short report', $q$ select public.ev_close_plan(tests.evplan('Conférence test'), 'Bonne participation.') $q$, 1);
select tests.row_count('EI09 [+] … registration is shut and the attendance session closed', $q$
  select 1 where tests.evval($s$ select count(*) from public.ev_plans p join public.events e on e.id = p.event_id join public.attendance_sessions s on s.id = p.session_id
  where p.id = tests.evplan('Conférence test') and p.status = 'closed' and not e.registration_open and s.status = 'closed' $s$) = '1' $q$, 1);
select tests.login('capped');
select tests.row_count('EI10 [+] no more check-in after closing', $q$
  select 1 from public.ev_check_in(tests.evplan('Conférence test'), tests.evcode('Member1'), null) x where x ->> 'status' = 'not_open' $q$, 1);
commit;

\echo
\echo == EJ. Rooms, tasks, cancellation, reminders
begin;
select tests.login('member1');
select tests.affects('EJ01 [+] the ministry leader asks for a room for their event', $q$
  select public.ev_request_booking(tests.evplan('Soirée du ministère'), tests.evval('select id from public.resources where name = ''Salle événements test''')::uuid, now() + interval '20 days', now() + interval '20 days 3 hours') $q$, 1);
select tests.row_count('EJ02 [+] … the request waits for the facilities team, linked to the event', $q$
  select 1 where tests.evval($s$ select count(*) from public.resource_bookings b join public.ev_plans p on p.event_id = b.event_id
                                 where p.id = tests.evplan('Soirée du ministère') and b.status = 'requested' $s$) = '1' $q$, 1);
select tests.affects('EJ03 [+] … and adds a task for the event', $q$
  select public.ev_add_task(tests.evplan('Soirée du ministère'), 'logistics', 'Installer les chaises', tests.person('Member1'), current_date + 19) $q$, 1);
select tests.affects('EJ04 [+] … then cancels the event', $q$ select public.ev_cancel_plan(tests.evplan('Soirée du ministère')) $q$, 1);
select tests.rejects('EJ05 [-] a cancelled event takes no more changes', $q$ select public.ev_add_programme(tests.evplan('Soirée du ministère'), null, 'X', null, null) $q$, '23514');
commit;
begin;
select tests.login('delegate');
select tests.affects('EJ06 [+] a short event is created and approved for tomorrow', $q$
  select public.ev_submit_plan(public.ev_create_event(tests.org('org1'), tests.branch('B1'), false, 'Veillée test', null, null, now() + interval '20 hours', null, false, 'other', null)) $q$, 1);
select tests.evexec($q$ update public.ev_plans set registration_mode = 'members' where id = tests.evplan('Veillée test') $q$);
select tests.login('overseer');
select tests.affects('EJ07 [+] … approved', $q$ select public.ev_decide_plan(tests.evplan('Veillée test'), 'approved', null) $q$, 1);
select tests.login('member1');
select tests.affects('EJ08 [+] … a member registers', $q$ select public.ev_register_me(tests.evplan('Veillée test'), 0) $q$, 1);
commit;
begin;
select tests.evexec('select app.ev_remind()');
select tests.row_count('EJ09 [+] the reminder goes out once, the day before', $q$
  select 1 from public.notifications where profile_id = tests.uid('member1') and source_kind = 'event_reminder' $q$, 1);
select tests.evexec('select app.ev_remind()');
select tests.row_count('EJ10 [+] … and not twice', $q$ select 1 from public.notifications where profile_id = tests.uid('member1') and source_kind = 'event_reminder' $q$, 1);
select tests.login('member1');
select tests.row_count('EJ10b [+] the member''s area lists the members'' evening with their ticket', $q$
  select 1 from jsonb_array_elements(public.ev_member_events(tests.org('org1'))) x
  where x -> 'title' ->> 'fr' = 'Veillée test' and x -> 'mine' ->> 'status' = 'registered' and x -> 'mine' ->> 'ticket' is not null $q$, 1);
select tests.row_count('EJ10c [+] … but not the cancelled or unapproved ones', $q$
  select 1 from jsonb_array_elements(public.ev_member_events(tests.org('org1'))) x where x -> 'title' ->> 'fr' in ('Soirée du ministère', 'Retraite admin') $q$, 0);
select tests.login('rolemgr');
select tests.row_count('EJ10d [+] a login with no person in the church gets an empty list', $q$
  select 1 from public.ev_member_events(tests.org('org1')) x where x = '[]'::jsonb $q$, 1);
select tests.login('member1');
select tests.rejects('EJ11 [-] the reminder job is not callable by users', $q$ select app.ev_remind() $q$);
commit;

\echo
\echo == EK. Visibility and isolation
begin;
select tests.login('capped');
select tests.row_count('EK01 [+] the Welcome Team sees the B1 events and their registrations (for the door)', $q$
  select 1 from public.ev_plans where branch_id = tests.branch('B1') $q$, 4);
select tests.login('b2_admin');
select tests.sees_nothing('EK02 [-] the B2 administrator sees no B1 event plan', $q$ select 1 from public.ev_plans $q$);
select tests.sees_nothing('EK03 [-] … nor its registrations', $q$ select 1 from public.ev_registrations $q$);
select tests.login('org2_admin');
select tests.sees_nothing('EK04 [-] another church sees nothing', $q$
  select 1 from public.ev_plans union all select 1 from public.ev_registrations union all select 1 from public.ev_payments union all select 1 from public.ev_feedback $q$);
select tests.row_count('EK05 [+] … and its dashboard is empty', $q$ select 1 from public.ev_dashboard(tests.org('org2')) x where (x ->> 'upcoming')::int = 0 $q$, 1);
select tests.row_count('EK06 [+] … and it cannot read another church''s event summary', $q$
  select 1 from public.ev_plan_summary(tests.evplan('Conférence test')) x where x is null $q$, 1);
select tests.login('delegate');
select tests.row_count('EK07 [+] the coordinator''s dashboard counts what waits for approval', $q$
  select 1 from public.ev_dashboard(tests.org('org1')) x where (x ->> 'waiting_approval')::int = 1 and (x ->> 'ratings')::int = 1 $q$, 1);
commit;
