-- CHURCH OS · Division 02 · increment A: services, programme, rota.
-- b1_admin: Branch Administrator of B1 (attendance.*, services.plan). overseer: view only.
-- member1 is the person Member1 (B1), with a login and no permission.

create function tests.assignment(p_person text, p_title text) returns uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.service_assignments a join public.persons p on p.id = a.person_id
  join public.attendance_sessions s on s.id = a.session_id where p.last_name = p_person and s.title = p_title $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == SA. Services and their programme (service creation)
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.affects('SA01 [+] the B1 administrator creates a Sunday service with venue, times, leader and expected attendance',
  $q$ insert into public.attendance_sessions (organization_id, branch_id, title, service_type, held_on, starts_at, ends_at, venue, leader_person_id, expected_attendance)
      values (tests.org('org1'), tests.branch('B1'), 'Culte 1', 'sunday', current_date + 7, '09:00', '11:00', 'Grande salle', tests.person('Alpha'), 150) $q$, 1);
select tests.rejects('SA02 [-] an end before the start is refused',
  $q$ update public.attendance_sessions set ends_at = '08:00' where title = 'Culte 1' $q$, '23514');
select tests.rejects('SA03 [-] an unknown service type is refused',
  $q$ update public.attendance_sessions set service_type = 'party' where title = 'Culte 1' $q$, '23514');
select tests.affects('SA04 [+] adds three programme items',
  $q$ insert into public.service_items (organization_id, session_id, sort_order, item_type, duration_minutes, person_id) values
      (tests.org('org1'), tests.session('Culte 1'), 10, 'opening_prayer', 5, tests.person('Member1')),
      (tests.org('org1'), tests.session('Culte 1'), 20, 'praise_worship', 30, null),
      (tests.org('org1'), tests.session('Culte 1'), 30, 'sermon', 45, tests.person('Alpha')) $q$, 3);
select tests.row_count('SA05 [+] … filed in the service''s branch',
  $q$ select 1 from public.service_items where session_id = tests.session('Culte 1') and branch_id = tests.branch('B1') $q$, 3);
select tests.affects('SA06 [+] saves a template',
  $q$ insert into public.service_templates (organization_id, name, items, roles) values (tests.org('org1'), 'Dimanche type',
      '[{"item_type":"opening_prayer","duration_minutes":"5"},{"item_type":"sermon","title":"Message","duration_minutes":"40"}]', '["preacher","usher"]') $q$, 1);
select tests.affects('SA07 [+] (setup) a second service',
  $q$ insert into public.attendance_sessions (organization_id, branch_id, title, held_on, starts_at) values (tests.org('org1'), tests.branch('B1'), 'Culte 2', current_date + 7, '10:30') $q$, 1);
select tests.row_count('SA08 [+] applying the template copies its 2 items into the service',
  $q$ select 1 from (select public.apply_service_template(tests.session('Culte 2'), (select id from public.service_templates where name = 'Dimanche type')) as n) x where n = 2 $q$, 1);
select tests.row_count('SA09 [+] … in order, with title and duration',
  $q$ select 1 from public.service_items where session_id = tests.session('Culte 2') and item_type = 'sermon' and title = 'Message' and duration_minutes = 40 $q$, 1);
select tests.login('overseer');
select tests.row_count('SA10 [+] staff with view only read the programme', $q$ select 1 from public.service_items $q$, 5);
select tests.rejects('SA11 [-] … cannot add an item',
  $q$ insert into public.service_items (organization_id, session_id, item_type) values (tests.org('org1'), tests.session('Culte 1'), 'offering') $q$);
select tests.affects('SA12 [-] … cannot change or remove one',
  $q$ delete from public.service_items $q$, 0);
select tests.rejects('SA13 [-] … cannot apply a template',
  $q$ select public.apply_service_template(tests.session('Culte 1'), (select id from public.service_templates where name = 'Dimanche type')) $q$);
select tests.login('b2_admin');
select tests.row_count('SA14 [-] another branch sees neither the programme nor the team',
  $q$ select 1 from public.service_items union all select 1 from public.service_assignments $q$, 0);
select tests.rejects('SA15 [-] … and cannot plan in it',
  $q$ insert into public.service_items (organization_id, session_id, item_type) values (tests.org('org1'), tests.session('Culte 1'), 'offering') $q$);
select tests.login('org2_admin');
select tests.row_count('SA16 [-] another church sees no programme, team, template or volunteer',
  $q$ select 1 from public.service_items union all select 1 from public.service_templates union all select 1 from public.volunteer_profiles $q$, 0);
select tests.rejects('SA17 [-] … and cannot copy our template into its own service',
  $q$ insert into public.attendance_sessions (organization_id, branch_id, title) values (tests.org('org2'), tests.branch('C1'), 'Leur culte');
      select 1 / public.apply_service_template(tests.session('Leur culte'), (select t.id from public.service_templates t)) $q$, '22012');
select tests.anon();
select tests.sees_nothing('SA18 [-] anon: service_items', $q$ select 1 from public.service_items $q$);
select tests.sees_nothing('SA19 [-] anon: service_assignments', $q$ select 1 from public.service_assignments $q$);
select tests.sees_nothing('SA20 [-] anon: service_templates', $q$ select 1 from public.service_templates $q$);
select tests.sees_nothing('SA21 [-] anon: volunteer_profiles', $q$ select 1 from public.volunteer_profiles $q$);
rollback;

\echo
\echo == SB. Volunteer rota (volunteer scheduling, conflict detection)
begin;
select tests.membership_setup();
select tests.owner();
insert into public.attendance_sessions (organization_id, branch_id, title, held_on, starts_at, ends_at) values
  (tests.org('org1'), tests.branch('B1'), 'Culte 1', current_date + 7, '09:00', '11:00'),
  (tests.org('org1'), tests.branch('B1'), 'Culte 2', current_date + 7, '10:30', '12:30'),
  (tests.org('org1'), tests.branch('B1'), 'Culte 3', current_date + 7, '15:00', null),
  (tests.org('org1'), tests.branch('B1'), 'Culte 4', current_date + 7, '16:30', null),
  (tests.org('org1'), tests.branch('B1'), 'Culte 5', current_date + 7, '18:30', null);
select tests.login('b1_admin');
select tests.affects('SB01 [+] Member1 is assigned as usher at service 1',
  $q$ insert into public.service_assignments (organization_id, session_id, role, person_id) values (tests.org('org1'), tests.session('Culte 1'), 'usher', tests.person('Member1')) $q$, 1);
select tests.rejects('SB02 [-] … and cannot be assigned to service 2, which overlaps',
  $q$ insert into public.service_assignments (organization_id, session_id, role, person_id) values (tests.org('org1'), tests.session('Culte 2'), 'usher', tests.person('Member1')) $q$, '23P01');
select tests.affects('SB03 [+] … but can serve at service 3 in the afternoon',
  $q$ insert into public.service_assignments (organization_id, session_id, role, person_id) values (tests.org('org1'), tests.session('Culte 3'), 'media', tests.person('Member1')) $q$, 1);
select tests.rejects('SB04 [-] a service without an end time counts two hours: service 4 at 16:30 overlaps service 3',
  $q$ insert into public.service_assignments (organization_id, session_id, role, person_id) values (tests.org('org1'), tests.session('Culte 4'), 'media', tests.person('Member1')) $q$, '23P01');
select tests.rejects('SB05 [-] the same person twice in the same role is refused',
  $q$ insert into public.service_assignments (organization_id, session_id, role, person_id) values (tests.org('org1'), tests.session('Culte 1'), 'usher', tests.person('Member1')) $q$, '23505');
select tests.affects('SB06 [+] a volunteer profile with a limit of 2 services a month',
  $q$ insert into public.volunteer_profiles (organization_id, person_id, skills, max_per_month) values (tests.org('org1'), tests.person('Member1'), 'accueil, son', 2) $q$, 1);
select tests.rejects('SB07 [-] a third service in the month is refused',
  $q$ insert into public.service_assignments (organization_id, session_id, role, person_id) values (tests.org('org1'), tests.session('Culte 5'), 'usher', tests.person('Member1')) $q$, '23514');
select tests.login('member1');
select tests.row_count('SB08 [+] the volunteer sees their 2 coming services with role, date and time',
  $q$ select 1 from public.my_assignments(tests.org('org1')) where status = 'assigned' and held_on = current_date + 7 and starts_at is not null $q$, 2);
select tests.affects('SB09 [+] confirms the first',
  $q$ update public.service_assignments set status = 'confirmed' where id = tests.assignment('Member1', 'Culte 1') $q$, 1);
select tests.affects('SB10 [+] asks for a substitute for the second, with a note',
  $q$ update public.service_assignments set status = 'substitute_requested', response_note = 'en voyage' where id = tests.assignment('Member1', 'Culte 3') $q$, 1);
select tests.rejects('SB11 [-] cannot change their role',
  $q$ update public.service_assignments set role = 'preacher' where id = tests.assignment('Member1', 'Culte 1') $q$);
select tests.rejects('SB12 [-] cannot reset an answer to "assigned"',
  $q$ update public.service_assignments set status = 'assigned' where id = tests.assignment('Member1', 'Culte 1') $q$);
select tests.rejects('SB13 [-] cannot assign anybody to a service',
  $q$ insert into public.service_assignments (organization_id, session_id, role, person_id) values (tests.org('org1'), tests.session('Culte 5'), 'preacher', tests.person('Alpha')) $q$);
select tests.affects('SB14 [-] cannot remove their assignment', $q$ delete from public.service_assignments $q$, 0);
select tests.row_count('SB15 [-] sees nobody else''s assignment and no programme',
  $q$ select 1 from public.service_assignments where person_id <> tests.person('Member1') union all select 1 from public.service_items $q$, 0);
select tests.affects('SB16 [-] cannot change their own limit',
  $q$ update public.volunteer_profiles set max_per_month = 30 $q$, 0);
select tests.login('b1_admin');
select tests.row_count('SB17 [+] the administrator sees the answers, dated',
  $q$ select 1 from public.service_assignments where status in ('confirmed', 'substitute_requested') and responded_at is not null $q$, 2);
select tests.affects('SB18 [+] replaces the volunteer who asked for a substitute: Alpha takes service 3',
  $q$ insert into public.service_assignments (organization_id, session_id, role, person_id) values (tests.org('org1'), tests.session('Culte 3'), 'media', tests.person('Alpha')) $q$, 1);
select tests.affects('SB19 [+] … and removes the first assignment',
  $q$ delete from public.service_assignments where id = tests.assignment('Member1', 'Culte 3') $q$, 1);
select tests.login('overseer');
select tests.rejects('SB20 [-] staff with view only cannot assign',
  $q$ insert into public.service_assignments (organization_id, session_id, role, person_id) values (tests.org('org1'), tests.session('Culte 5'), 'usher', tests.person('Alpha')) $q$);
select tests.login('b2_admin');
select tests.rejects('SB21 [-] another branch cannot assign in our service',
  $q$ insert into public.service_assignments (organization_id, session_id, role, person_id) values (tests.org('org1'), tests.session('Culte 5'), 'usher', tests.person('Beta')) $q$);
select tests.login('outsider');
select tests.row_count('SB22 [-] a login without a person has no assignment',
  $q$ select 1 from public.my_assignments(tests.org('org1')) $q$, 0);
select tests.anon();
select tests.rejects('SB23 [-] a visitor who is not signed in cannot read assignments',
  $q$ select 1 from public.my_assignments(tests.org('org1')) $q$);
rollback;
