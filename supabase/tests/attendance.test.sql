-- CHURCH OS · Division 02: attendance. Fixtures as in membership.test.sql.
-- b1_admin (Branch Administrator B1): view, record, manage. overseer: view only.
-- member1: a member with a login, no permission.

create function tests.session(p_title text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.attendance_sessions where title = p_title $$;
create function tests.code(p_title text) returns text
language sql stable security definer set search_path = '' as $$
  select checkin_code from public.attendance_sessions where title = p_title $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == TA. Sessions and marking
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.affects('TA01 [+] the B1 administrator opens a Sunday service',
  $q$ insert into public.attendance_sessions (organization_id, branch_id, title, kind) values (tests.org('org1'), tests.branch('B1'), 'Culte test', 'service') $q$, 1);
select tests.rejects('TA02 [-] … but not one for B2',
  $q$ insert into public.attendance_sessions (organization_id, branch_id, title) values (tests.org('org1'), tests.branch('B2'), 'Autre') $q$);
select tests.rejects('TA03 [-] a session cannot be created already closed with a chosen code (the database resets both)',
  $q$ insert into public.attendance_sessions (organization_id, branch_id, title, status, closed_at, checkin_code)
      values (tests.org('org1'), tests.branch('B1'), 'Forcée', 'closed', now(), repeat('a', 32));
      select 1 / (select count(*) from public.attendance_sessions where title = 'Forcée' and (status = 'closed' or checkin_code = repeat('a', 32)))::int $q$, '22012');
select tests.affects('TA04 [+] marks Alpha and Member1 present in one go',
  $q$ insert into public.attendance_records (organization_id, session_id, person_id)
      values (tests.org('org1'), tests.session('Culte test'), tests.person('Alpha')), (tests.org('org1'), tests.session('Culte test'), tests.person('Member1')) $q$, 2);
select tests.row_count('TA05 [+] … filed in the session''s branch, method staff, signed',
  $q$ select 1 from public.attendance_records where session_id = tests.session('Culte test') and branch_id = tests.branch('B1')
      and method = 'staff' and recorded_by = tests.uid('b1_admin') $q$, 2);
select tests.rejects('TA06 [-] the same person twice is refused',
  $q$ insert into public.attendance_records (organization_id, session_id, person_id) values (tests.org('org1'), tests.session('Culte test'), tests.person('Alpha')) $q$, '23505');
select tests.affects('TA07 [+] unmarks Member1 while the session is open',
  $q$ delete from public.attendance_records where session_id = tests.session('Culte test') and person_id = tests.person('Member1') $q$, 1);
select tests.affects('TA08 [+] enters the head counts',
  $q$ update public.attendance_sessions set count_men = 40, count_women = 55, count_children = 30, count_first_time = 4 where id = tests.session('Culte test') $q$, 1);
select tests.row_count('TA09 [+] the list of sessions shows 1 named, 125 counted, 4 first-time',
  $q$ select 1 from public.search_attendance_sessions(tests.org('org1')) where title = 'Culte test' and present = 1 and counted = 125 and first_time = 4 $q$, 1);
select tests.row_count('TA10 [+] the roster lists the 2 people of B1, Alpha ticked',
  $q$ select 1 from public.attendance_roster(tests.session('Culte test')) where (last_name = 'Alpha' and present) or (last_name = 'Member1' and not present) $q$, 2);
select tests.row_count('TA11 [-] … and nobody of B2 without a search',
  $q$ select 1 from public.attendance_roster(tests.session('Culte test')) where last_name = 'Beta' $q$, 0);
select tests.rejects('TA12 [-] the code of a session cannot be changed',
  $q$ update public.attendance_sessions set checkin_code = repeat('b', 32) where id = tests.session('Culte test') $q$);
select tests.login('overseer');
select tests.row_count('TA13 [+] staff with view only see the session and who was present',
  $q$ select 1 from public.attendance_records r join public.attendance_sessions s on s.id = r.session_id $q$, 1);
select tests.rejects('TA14 [-] … cannot mark',
  $q$ insert into public.attendance_records (organization_id, session_id, person_id) values (tests.org('org1'), tests.session('Culte test'), tests.person('Member1')) $q$);
select tests.affects('TA15 [-] … cannot unmark', $q$ delete from public.attendance_records $q$, 0);
select tests.affects('TA16 [-] … cannot close', $q$ update public.attendance_sessions set status = 'closed' $q$, 0);
select tests.login('b2_admin');
select tests.row_count('TA17 [-] another branch sees neither the session nor the records',
  $q$ select 1 from public.attendance_sessions union all select 1 from public.attendance_records union all select 1 from public.search_attendance_sessions(tests.org('org1')) $q$, 0);
select tests.rejects('TA18 [-] … and cannot mark in it',
  $q$ insert into public.attendance_records (organization_id, session_id, person_id) values (tests.org('org1'), tests.session('Culte test'), tests.person('Beta')) $q$);
select tests.login('org2_admin');
select tests.row_count('TA19 [-] another church sees nothing',
  $q$ select 1 from public.attendance_sessions union all select 1 from public.attendance_records union all select 1 from public.attendance_roster(tests.session('Culte test')) $q$, 0);
select tests.anon();
select tests.sees_nothing('TA20 [-] anon: attendance_sessions', $q$ select 1 from public.attendance_sessions $q$);
select tests.sees_nothing('TA21 [-] anon: attendance_records', $q$ select 1 from public.attendance_records $q$);
select tests.sees_nothing('TA22 [-] anon: attendance_corrections', $q$ select 1 from public.attendance_corrections $q$);
rollback;

\echo
\echo == TB. Closing, corrections, reopening
begin;
select tests.membership_setup();
select tests.owner();
insert into public.attendance_sessions (organization_id, branch_id, title) values (tests.org('org1'), tests.branch('B1'), 'Culte test');
insert into public.attendance_records (organization_id, branch_id, session_id, person_id) values (tests.org('org1'), tests.branch('B1'), tests.session('Culte test'), tests.person('Alpha'));
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by)
values (tests.org('org1'), tests.uid('outsider'), tests.role('branch_pastor'), 'branch', tests.branch('B1'), tests.uid('org1_admin'));
select tests.login('outsider');   -- now Branch Pastor of B1: view and record, not manage
select tests.rejects('TB01 [-] a correction is refused while the session is open',
  $q$ select public.correct_attendance(tests.session('Culte test'), tests.person('Member1'), true, 'forgot') $q$);
select tests.affects('TB02 [+] the branch pastor closes the session',
  $q$ update public.attendance_sessions set status = 'closed' where id = tests.session('Culte test') $q$, 1);
select tests.row_count('TB03 [+] … stamped with who and when',
  $q$ select 1 from public.attendance_sessions where id = tests.session('Culte test') and closed_by = tests.uid('outsider') and closed_at is not null $q$, 1);
select tests.rejects('TB04 [-] once closed, marking is refused',
  $q$ insert into public.attendance_records (organization_id, session_id, person_id) values (tests.org('org1'), tests.session('Culte test'), tests.person('Member1')) $q$);
select tests.rejects('TB05 [-] … and unmarking',
  $q$ delete from public.attendance_records where session_id = tests.session('Culte test') $q$);
select tests.rejects('TB06 [-] … and changing the counts',
  $q$ update public.attendance_sessions set count_men = 1 where id = tests.session('Culte test') $q$);
select tests.rejects('TB07 [-] the branch pastor cannot reopen it',
  $q$ update public.attendance_sessions set status = 'open' where id = tests.session('Culte test') $q$);
select tests.rejects('TB08 [-] … nor correct it',
  $q$ select public.correct_attendance(tests.session('Culte test'), tests.person('Member1'), true, 'forgot') $q$);
select tests.login('b1_admin');
select tests.rejects('TB09 [-] a correction without a reason is refused',
  $q$ select public.correct_attendance(tests.session('Culte test'), tests.person('Member1'), true, ' ') $q$, '22023');
select tests.affects('TB10 [+] the B1 administrator adds Member1 with a reason',
  $q$ select public.correct_attendance(tests.session('Culte test'), tests.person('Member1'), true, 'arrived late, not ticked') $q$, 1);
select tests.affects('TB11 [+] … and removes Alpha',
  $q$ select public.correct_attendance(tests.session('Culte test'), tests.person('Alpha'), false, 'ticked by mistake') $q$, 1);
select tests.row_count('TB12 [+] the session now shows Member1 only, marked as a correction',
  $q$ select 1 from public.attendance_records where session_id = tests.session('Culte test') and person_id = tests.person('Member1') and method = 'correction'
      and (select count(*) from public.attendance_records where session_id = tests.session('Culte test')) = 1 $q$, 1);
select tests.row_count('TB13 [+] two correction lines, with reason and author',
  $q$ select 1 from public.attendance_corrections where session_id = tests.session('Culte test') and actor_profile_id = tests.uid('b1_admin') and char_length(reason) > 3 $q$, 2);
select tests.rejects('TB14 [-] correcting to what is already true is refused',
  $q$ select public.correct_attendance(tests.session('Culte test'), tests.person('Member1'), true, 'again') $q$, '23514');
select tests.rejects('TB15 [-] correction lines cannot be edited',
  $q$ update public.attendance_corrections set reason = 'changed' $q$);
select tests.rejects('TB16 [-] … nor deleted',
  $q$ delete from public.attendance_corrections $q$);
select tests.affects('TB17 [+] the B1 administrator reopens the session',
  $q$ update public.attendance_sessions set status = 'open' where id = tests.session('Culte test') $q$, 1);
select tests.row_count('TB18 [+] … the closing stamp is cleared',
  $q$ select 1 from public.attendance_sessions where id = tests.session('Culte test') and closed_at is null and closed_by is null $q$, 1);
select tests.login('b2_admin');
select tests.rejects('TB19 [-] another branch''s administrator cannot correct',
  $q$ select public.correct_attendance(tests.session('Culte test'), tests.person('Alpha'), true, 'no') $q$);
select tests.anon();
select tests.rejects('TB20 [-] a visitor who is not signed in cannot correct',
  $q$ select public.correct_attendance(tests.session('Culte test'), tests.person('Alpha'), true, 'no') $q$);
rollback;

\echo
\echo == TC. A member checks in and reads their own attendance
begin;
select tests.membership_setup();
select tests.owner();
insert into public.attendance_sessions (organization_id, branch_id, title) values (tests.org('org1'), tests.branch('B1'), 'Culte test');
insert into public.attendance_sessions (organization_id, branch_id, title, held_on) values (tests.org('org1'), tests.branch('B1'), 'Ancien culte', current_date - 10);
insert into public.attendance_sessions (organization_id, branch_id, title) values (tests.org('org2'), tests.branch('C1'), 'Autre église');
insert into public.attendance_records (organization_id, branch_id, session_id, person_id) values (tests.org('org1'), tests.branch('B1'), tests.session('Culte test'), tests.person('Alpha'));
select tests.login('member1');
select tests.row_count('TC01 [-] a member sees no session and nobody else''s presence',
  $q$ select 1 from public.attendance_sessions union all select 1 from public.attendance_records $q$, 0);
select tests.rejects('TC02 [-] a member cannot mark themself directly',
  $q$ insert into public.attendance_records (organization_id, session_id, person_id) values (tests.org('org1'), tests.session('Culte test'), tests.person('Member1')) $q$);
select tests.rejects('TC03 [-] a wrong code is refused',
  $q$ select 1 from public.self_check_in(repeat('0', 32)) $q$);
select tests.rejects('TC04 [-] the code of a session held ten days ago is refused',
  $q$ select 1 from public.self_check_in(tests.code('Ancien culte')) $q$);
select tests.rejects('TC05 [-] the code of another church is refused',
  $q$ select 1 from public.self_check_in(tests.code('Autre église')) $q$);
select tests.row_count('TC06 [+] with today''s code the member is checked in',
  $q$ select 1 from public.self_check_in(tests.code('Culte test')) where title = 'Culte test' and not already $q$, 1);
select tests.row_count('TC07 [+] a second scan changes nothing and says so',
  $q$ select 1 from public.self_check_in(tests.code('Culte test')) where already $q$, 1);
select tests.row_count('TC08 [+] the member reads their own attendance: one line, title and date',
  $q$ select 1 from public.my_attendance(tests.org('org1')) where title = 'Culte test' and held_on = current_date $q$, 1);
select tests.row_count('TC09 [+] … and sees their own record only',
  $q$ select 1 from public.attendance_records where person_id = tests.person('Member1') and method = 'self'
      and (select count(*) from public.attendance_records) = 1 $q$, 1);
select tests.owner();
update public.attendance_sessions set status = 'closed', closed_at = now() where title = 'Culte test';
select tests.login('outsider');
select tests.rejects('TC10 [-] a login without a person cannot check in',
  $q$ select 1 from public.self_check_in(tests.code('Culte test')) $q$);
select tests.row_count('TC11 [-] … and has no attendance',
  $q$ select 1 from public.my_attendance(tests.org('org1')) $q$, 0);
select tests.login('member1');
select tests.rejects('TC12 [-] the code stops working once the session is closed',
  $q$ select 1 from public.self_check_in(tests.code('Culte test')) $q$);
select tests.anon();
select tests.rejects('TC13 [-] a visitor who is not signed in cannot check in',
  $q$ select 1 from public.self_check_in(tests.code('Culte test')) $q$);
select tests.rejects('TC14 [-] … nor read attendance',
  $q$ select 1 from public.my_attendance(tests.org('org1')) $q$);
rollback;
