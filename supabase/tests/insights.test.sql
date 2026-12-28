-- CHURCH OS · Division 01 · increments E and F: search by date, export,
-- dashboard, extra fields, import. Fixtures as in membership.test.sql
-- (Alpha joined 2026-01-10 in B1; Member1 in B1; Gamma in org2).

\echo
\echo == IA. Search by adhesion date, export (AT6, AT7)
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.row_count('IA01 [+] search: joined from 2026-01-01 finds Alpha only',
  $q$ select 1 from public.search_members(tests.org('org1'), p_joined_from => date '2026-01-01') $q$, 1);
select tests.row_count('IA02 [+] search: joined before 2025 finds nobody',
  $q$ select 1 from public.search_members(tests.org('org1'), p_joined_to => date '2024-12-31') $q$, 0);
select tests.row_count('IA03 [+] search without dates still lists both members of B1',
  $q$ select 1 from public.search_members(tests.org('org1')) $q$, 2);
select tests.row_count('IA04 [+] a branch administrator exports the members of their own branch only',
  $q$ select 1 from jsonb_to_recordset(public.export_people(tests.org('org1'), '{branch}')) as x(branch text) where branch = 'Branch B1' $q$, 2);
select tests.login('overseer');
select tests.rejects('IA04b [-] staff with view only cannot export',
  $q$ select 1 from jsonb_array_elements(public.export_people(tests.org('org1'), '{last_name}')) $q$);
select tests.login('member1');
select tests.rejects('IA05 [-] (AT7) a member cannot export', $q$ select 1 from jsonb_array_elements(public.export_people(tests.org('org1'), '{last_name}')) $q$);
select tests.anon();
select tests.rejects('IA06 [-] (AT7) a visitor who is not signed in cannot export', $q$ select 1 from jsonb_array_elements(public.export_people(tests.org('org1'), '{last_name}')) $q$);
select tests.login('org2_admin');
select tests.rejects('IA07 [-] (AT7) another church''s administrator cannot export ours', $q$ select 1 from jsonb_array_elements(public.export_people(tests.org('org1'), '{last_name}')) $q$);
select tests.login('org1_admin');
select tests.row_count('IA08 [+] the church administrator exports the 2 members, with contact details',
  $q$ select 1 from jsonb_to_recordset(public.export_people(tests.org('org1'), '{member_number,phone}')) as x(member_number text, phone text) where member_number is not null and phone is not null $q$, 2);
select tests.row_count('IA09 [+] … filters apply to the export',
  $q$ select 1 from jsonb_array_elements(public.export_people(tests.org('org1'), '{last_name}', p_joined_from => date '2026-01-01')) $q$, 1);
select tests.row_count('IA10 [-] … never another church''s members',
  $q$ select 1 from jsonb_to_recordset(public.export_people(tests.org('org1'), '{last_name}')) as x(last_name text) where last_name = 'Gamma' $q$, 0);
select tests.owner();
select tests.row_count('IA11 [+] each successful export left one line in the access log, with the row count',
  $q$ select 1 from public.access_logs where event = 'export' and profile_id = tests.uid('org1_admin')
      and organization_id = tests.org('org1') and detail ->> 'what' = 'members' and (detail ->> 'rows')::int in (1, 2) $q$, 3);
select tests.row_count('IA12 [+] refused exports left none',
  $q$ select 1 from public.access_logs where event = 'export' and profile_id not in (tests.uid('org1_admin'), tests.uid('b1_admin')) $q$, 0);
rollback;

\echo
\echo == IB. Dashboard (AT6)
begin;
select tests.membership_setup();
select tests.owner();
insert into public.baptisms (organization_id, branch_id, person_id, baptized_on)
values (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), current_date);
insert into public.membership_applications (organization_id, branch_id, person_id)
values (tests.org('org1'), tests.branch('B2'), tests.person('Beta'));
select tests.login('b1_admin');
select tests.row_count('IB01 [+] (AT6) the B1 administrator gets one line: B1',
  $q$ select 1 from public.people_dashboard(tests.org('org1'), current_date - 30, current_date) $q$, 1);
select tests.row_count('IB02 [+] … 2 active members, 1 baptism in the period, 1 new member (Member1, registered today)',
  $q$ select 1 from public.people_dashboard(tests.org('org1'), current_date - 30, current_date)
      where branch_id = tests.branch('B1') and members_active = 2 and baptisms = 1 and new_members = 1 $q$, 1);
select tests.row_count('IB03 [+] … a period that covers January 2026 counts Alpha''s registration',
  $q$ select 1 from public.people_dashboard(tests.org('org1'), date '2026-01-01', date '2026-01-31') where new_members = 1 and baptisms = 0 $q$, 1);
select tests.login('org1_admin');
select tests.row_count('IB04 [+] the church administrator gets both branches, B2 with its pending application',
  $q$ select 1 from public.people_dashboard(tests.org('org1'), current_date - 30, current_date)
      where (branch_id = tests.branch('B2') and applications_pending = 1 and members_active = 0) or branch_id = tests.branch('B1') $q$, 2);
select tests.row_count('IB05 [-] an inverted period returns nothing',
  $q$ select 1 from public.people_dashboard(tests.org('org1'), current_date, current_date - 30) $q$, 0);
select tests.login('member1');
select tests.row_count('IB06 [-] (AT7) a member gets no dashboard',
  $q$ select 1 from public.people_dashboard(tests.org('org1'), current_date - 30, current_date) $q$, 0);
select tests.login('org2_admin');
select tests.row_count('IB07 [-] (AT7) another church gets nothing of ours',
  $q$ select 1 from public.people_dashboard(tests.org('org1'), current_date - 30, current_date) $q$, 0);
rollback;

\echo
\echo == IC. Extra fields
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.rejects('IC01 [-] a branch administrator cannot define a field',
  $q$ insert into public.person_field_definitions (organization_id, key, label) values (tests.org('org1'), 'profession', '{"fr":"Profession"}') $q$);
select tests.login('org1_admin');
select tests.affects('IC02 [+] the church administrator defines three fields',
  $q$ insert into public.person_field_definitions (organization_id, key, label, field_type, options) values
      (tests.org('org1'), 'profession', '{"fr":"Profession","en":"Occupation"}', 'text', '[]'),
      (tests.org('org1'), 'cell', '{"fr":"Cellule"}', 'choice', '["Nord","Sud"]'),
      (tests.org('org1'), 'children', '{"fr":"Enfants"}', 'number', '[]') $q$, 3);
select tests.rejects('IC03 [-] the same key twice is refused',
  $q$ insert into public.person_field_definitions (organization_id, key, label) values (tests.org('org1'), 'profession', '{"fr":"Autre"}') $q$, '23505');
select tests.rejects('IC04 [-] a choice field without options is refused',
  $q$ insert into public.person_field_definitions (organization_id, key, label, field_type) values (tests.org('org1'), 'empty', '{"fr":"Vide"}', 'choice') $q$, '23514');
select tests.rejects('IC05 [-] the type of a field cannot change afterwards',
  $q$ update public.person_field_definitions set field_type = 'date' where key = 'profession' $q$);
select tests.rejects('IC06 [-] another church''s administrator cannot define fields for us',
  $q$ select tests.login('org2_admin'); insert into public.person_field_definitions (organization_id, key, label) values (tests.org('org1'), 'x1', '{"fr":"X"}') $q$);
select tests.login('b1_admin');
select tests.row_count('IC07 [+] staff of the church read the definitions', $q$ select 1 from public.person_field_definitions $q$, 3);
select tests.affects('IC08 [+] the B1 administrator fills them on Alpha',
  $q$ update public.persons set custom_fields = '{"profession":"Test job","cell":"Nord","children":"3"}' where id = tests.person('Alpha') $q$, 1);
select tests.rejects('IC09 [-] an unknown field is refused',
  $q$ update public.persons set custom_fields = '{"salary":"1"}' where id = tests.person('Alpha') $q$, '23514');
select tests.rejects('IC10 [-] a value outside the choices is refused',
  $q$ update public.persons set custom_fields = '{"cell":"Ouest"}' where id = tests.person('Alpha') $q$, '23514');
select tests.rejects('IC11 [-] text in a number field is refused',
  $q$ update public.persons set custom_fields = '{"children":"many"}' where id = tests.person('Alpha') $q$, '23514');
select tests.rejects('IC12 [-] a value that is not text is refused',
  $q$ update public.persons set custom_fields = '{"children":3}' where id = tests.person('Alpha') $q$, '23514');
select tests.login('member1');
select tests.rejects('IC13 [-] a member cannot change the extra fields of their own record',
  $q$ update public.persons set custom_fields = '{"profession":"Self"}' where id = tests.person('Member1') $q$);
select tests.affects('IC14 [+] … and still updates their phone',
  $q$ update public.persons set phone = '+243 000 123 123' where id = tests.person('Member1') $q$, 1);
select tests.login('org2_admin');
select tests.row_count('IC15 [-] another church does not see our definitions', $q$ select 1 from public.person_field_definitions $q$, 0);
select tests.anon();
select tests.sees_nothing('IC16 [-] anon: person_field_definitions', $q$ select 1 from public.person_field_definitions $q$);
select tests.login('org1_admin');
select tests.affects('IC17 [+] (setup) the field "cell" is archived',
  $q$ update public.person_field_definitions set archived_at = now() where key = 'cell' $q$, 1);
select tests.login('b1_admin');
select tests.affects('IC18 [+] a value kept from before the field was archived may stay while others change',
  $q$ update public.persons set custom_fields = '{"profession":"New job","cell":"Nord","children":"3"}' where id = tests.person('Alpha') $q$, 1);
rollback;

\echo
\echo == ID. Import of a member list
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.row_count('ID01 [+] dry run: 1 ready, 1 duplicate (Alpha is on the register), 1 error (no last name), 1 error (bad date)',
  $q$ select 1 from public.import_members(tests.org('org1'), tests.branch('B1'),
        '[{"first_name":"New","last_name":"Person","phone":"+243 111 000 111"},
          {"first_name":"Test","last_name":"Alpha"},
          {"first_name":"Only"},
          {"first_name":"Bad","last_name":"Date","date_of_birth":"12/04/1990"}]'::jsonb, true)
      where (line, outcome) in ((1, 'ready'), (2, 'duplicate'), (3, 'error'), (4, 'error')) $q$, 4);
select tests.row_count('ID02 [+] … and a dry run wrote nothing',
  $q$ select 1 from public.persons where last_name = 'Person' $q$, 0);
select tests.row_count('ID03 [+] the real import creates the good line with a number and reports the others',
  $q$ select 1 from public.import_members(tests.org('org1'), tests.branch('B1'),
        '[{"first_name":"New","last_name":"Person","phone":"+243 111 000 111","joined_on":"2025-05-04","gender":"female"},
          {"first_name":"Test","last_name":"Alpha"},
          {"first_name":"Bad","last_name":"Date","date_of_birth":"12/04/1990"}]'::jsonb, false)
      where (line = 1 and outcome = 'created' and member_number is not null) or (line = 2 and outcome = 'duplicate') or (line = 3 and outcome = 'error') $q$, 3);
select tests.row_count('ID04 [+] … the new member is on the register of B1, with history',
  $q$ select 1 from public.members m join public.persons p on p.id = m.person_id
      where p.last_name = 'Person' and m.branch_id = tests.branch('B1') and m.joined_on = date '2025-05-04'
        and exists (select 1 from public.member_status_history h where h.member_id = m.id and h.change_type = 'registered') $q$, 1);
select tests.row_count('ID05 [+] importing the same file again creates nobody: the line is now a duplicate',
  $q$ select 1 from public.import_members(tests.org('org1'), tests.branch('B1'),
        '[{"first_name":"New","last_name":"Person","phone":"+243 111 000 111"}]'::jsonb, false) where outcome = 'duplicate' $q$, 1);
select tests.rejects('ID06 [-] the B1 administrator cannot import into B2',
  $q$ select 1 from public.import_members(tests.org('org1'), tests.branch('B2'), '[{"first_name":"A","last_name":"B"}]'::jsonb, false) $q$);
select tests.rejects('ID07 [-] an empty list is refused',
  $q$ select 1 from public.import_members(tests.org('org1'), tests.branch('B1'), '[]'::jsonb, false) $q$, '22023');
select tests.login('overseer');
select tests.rejects('ID08 [-] staff with view only cannot import',
  $q$ select 1 from public.import_members(tests.org('org1'), tests.branch('B1'), '[{"first_name":"A","last_name":"B"}]'::jsonb, false) $q$);
select tests.login('member1');
select tests.rejects('ID09 [-] (AT7) a member cannot import',
  $q$ select 1 from public.import_members(tests.org('org1'), tests.branch('B1'), '[{"first_name":"A","last_name":"B"}]'::jsonb, false) $q$);
rollback;
