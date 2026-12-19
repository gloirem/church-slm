-- Phase 3 membership: households, members, history, registration, status
-- changes, branch transfers, directory. Run through run.sh.
--
-- Same conventions as rls.test.sql. Every block starts with
-- tests.membership_setup() (tests/sql/06_membership_fixtures.sql):
--   org1  B1: Alpha (member M00001, household "Famille Alpha"), Member1 (member M00002, has a login)
--         B2: Beta (visitor)
--   org2  C1: Gamma (member M00001)     C2: Delta
-- Logins: org1_admin (organization), b1_admin / b2_admin (branch), overseer
-- (region R1 = B1, persons.view only), member1 (Member role), outsider.

\echo
\echo == MA. Members: who sees whom (design §8 tests 1, 4)
begin;
select tests.membership_setup();
select tests.login('org1_admin');
select tests.row_count('MA01 [+] the organization administrator sees the 2 members of org1',
  $q$ select 1 from public.members $q$, 2);
select tests.row_count('MA02 [-] (test 1) … and not the member of org2, even by id',
  $q$ select 1 from public.members where id = tests.member('Gamma') $q$, 0);
select tests.login('b1_admin');
select tests.row_count('MA03 [+] the B1 administrator sees the 2 members of B1',
  $q$ select 1 from public.members $q$, 2);
select tests.login('b2_admin');
select tests.row_count('MA04 [-] (test 4) the B2 administrator sees no member of B1',
  $q$ select 1 from public.members $q$, 0);
select tests.row_count('MA05 [-] (test 4) … and none of their history',
  $q$ select 1 from public.member_status_history $q$, 0);
select tests.login('overseer');
select tests.row_count('MA06 [+] the regional overseer (R1 = B1) sees the B1 members',
  $q$ select 1 from public.members $q$, 2);
select tests.login('member1');
select tests.row_count('MA07 [+] a member sees their own member record only',
  $q$ select 1 from public.members $q$, 1);
select tests.row_count('MA08 [+] … which is their own',
  $q$ select 1 from public.members where person_id = tests.person('Member1') $q$, 1);
select tests.row_count('MA09 [+] … and their own history line',
  $q$ select 1 from public.member_status_history $q$, 1);
select tests.login('outsider');
select tests.row_count('MA10 [-] a signed-in user with no role sees no member',
  $q$ select 1 from public.members $q$, 0);
select tests.login('suspended');
select tests.row_count('MA11 [-] (test 29) a suspended administrator sees no member',
  $q$ select 1 from public.members $q$, 0);
select tests.login('expired');
select tests.row_count('MA12 [-] (test 29) an expired assignment sees no member',
  $q$ select 1 from public.members $q$, 0);
select tests.anon();
select tests.sees_nothing('MA13 [-] anon reads no member',
  $q$ select 1 from public.members $q$);
select tests.sees_nothing('MA14 [-] anon reads no household',
  $q$ select 1 from public.households $q$);
select tests.sees_nothing('MA15 [-] anon reads no history',
  $q$ select 1 from public.member_status_history $q$);
rollback;

\echo
\echo == MB. Members: direct writes
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.affects('MB01 [+] the B1 administrator edits dates of a B1 member',
  $q$ update public.members set first_visit_on = date '2025-12-01' where id = tests.member('Alpha') $q$, 1);
select tests.rejects('MB02 [-] status cannot be changed by a plain update',
  $q$ update public.members set status = 'inactive' where id = tests.member('Alpha') $q$);
select tests.rejects('MB03 [-] (test 5) branch cannot be changed by a plain update',
  $q$ update public.members set branch_id = tests.branch('B2') where id = tests.member('Alpha') $q$);
select tests.rejects('MB04 [-] the member number is fixed',
  $q$ update public.members set member_number = 'M99999' where id = tests.member('Alpha') $q$);
select tests.rejects('MB05 [-] the member cannot be pointed at another person',
  $q$ update public.members set person_id = tests.person('Beta') where id = tests.member('Alpha') $q$);
select tests.rejects('MB06 [-] members cannot be deleted (no privilege)',
  $q$ delete from public.members where id = tests.member('Alpha') $q$);
select tests.rejects('MB07 [-] (test 2) cannot insert a member into org2',
  $q$ insert into public.members (organization_id, person_id, branch_id)
      values (tests.org('org2'), tests.person('Delta'), tests.branch('C2')) $q$);
select tests.rejects('MB08 [-] cannot insert a member into B2 (out of scope)',
  $q$ insert into public.members (organization_id, person_id, branch_id)
      values (tests.org('org1'), tests.person('Beta'), tests.branch('B2')) $q$);
-- The branch invariant answers before the composite foreign key would.
select tests.rejects('MB09 [-] (test 3) a member cannot reference a person of another organization',
  $q$ insert into public.members (organization_id, person_id, branch_id)
      values (tests.org('org1'), tests.person('Delta'), tests.branch('B1')) $q$, '23514');
select tests.rejects('MB10 [-] the history cannot be written through the API',
  $q$ insert into public.member_status_history (organization_id, branch_id, member_id, person_id, change_type, to_status)
      values (tests.org('org1'), tests.branch('B1'), tests.member('Alpha'), tests.person('Alpha'), 'status', 'inactive') $q$);
select tests.affects('MB11 [+] the B1 administrator (persons.archive) archives a member',
  $q$ update public.members set archived_at = now() where id = tests.member('Alpha') $q$, 1);
select tests.row_count('MB12 [+] … stamped with who archived',
  $q$ select 1 from public.members where id = tests.member('Alpha') and archived_by = tests.uid('b1_admin') $q$, 1);
select tests.login('b2_admin');
select tests.affects('MB13 [-] (test 4) the B2 administrator cannot edit a B1 member: 0 rows',
  $q$ update public.members set first_visit_on = date '2020-01-01' where id = tests.member('Member1') $q$, 0);
select tests.login('overseer');
select tests.affects('MB14 [-] the overseer (view only) cannot edit: 0 rows',
  $q$ update public.members set first_visit_on = date '2020-01-01' where id = tests.member('Member1') $q$, 0);
select tests.login('member1');
select tests.affects('MB15 [-] a member cannot edit their own member record: 0 rows',
  $q$ update public.members set joined_on = date '2000-01-01' where person_id = tests.person('Member1') $q$, 0);
select tests.login('delegate');
select tests.rejects('MB16 [-] staff with persons.view only cannot register a member row',
  $q$ insert into public.members (organization_id, person_id, branch_id)
      values (tests.org('org1'), tests.person('Alpha'), tests.branch('B1')) $q$);
rollback;

\echo
\echo == MC. Invariants and member numbers (owner session: apply to every role)
begin;
select tests.membership_setup();
set constraints all immediate;
select tests.row_count('MC01 [+] numbers are issued per organization: org1 has M00001 and M00002',
  $q$ select 1 from public.members where organization_id = tests.org('org1') and member_number in ('M00001', 'M00002') $q$, 2);
select tests.row_count('MC02 [+] … and org2 starts again at M00001',
  $q$ select 1 from public.members where organization_id = tests.org('org2') and member_number = 'M00001' $q$, 1);
select tests.rejects('MC03 [-] a person is a member once',
  $q$ insert into public.members (organization_id, person_id, branch_id)
      values (tests.org('org1'), tests.person('Alpha'), tests.branch('B1')) $q$, '23505');
select tests.rejects('MC04 [-] a member row must sit in its person''s branch',
  $q$ insert into public.members (organization_id, person_id, branch_id)
      values (tests.org('org1'), tests.person('Beta'), tests.branch('B1')) $q$, '23514');
select tests.rejects('MC05 [-] moving the person alone leaves the member behind: refused',
  $q$ update public.persons set primary_branch_id = tests.branch('B2') where id = tests.person('Alpha') $q$, '23514');
select tests.rejects('MC06 [-] unknown status refused by the table',
  $q$ update public.members set status = 'vip' where id = tests.member('Alpha') $q$, '23514');
select tests.rejects('MC07 [-] first visit after joining refused',
  $q$ update public.members set first_visit_on = date '2026-02-01' where id = tests.member('Alpha') $q$, '23514');
select tests.rejects('MC08 [-] the history is append-only: no update, even for the owner',
  $q$ update public.member_status_history set reason = 'x' $q$);
select tests.rejects('MC09 [-] … and no delete',
  $q$ delete from public.member_status_history $q$);
select tests.rejects('MC10 [-] a member''s organization never changes',
  $q$ update public.members set organization_id = tests.org('org2') where id = tests.member('Alpha') $q$);
select tests.row_count('MC11 [+] each registration wrote one history line (3 fixtures)',
  $q$ select 1 from public.member_status_history where change_type = 'registered' and to_status = 'active' $q$, 3);
select tests.row_count('MC12 [+] the registration is dated by the joining date when there is one',
  $q$ select 1 from public.member_status_history where member_id = tests.member('Alpha') and effective_on = date '2026-01-10' $q$, 1);
select tests.affects('MC13 [+] a back-office status change is possible …',
  $q$ update public.members set status = 'inactive' where id = tests.member('Alpha') $q$, 1);
select tests.row_count('MC14 [+] … and still writes its history line',
  $q$ select 1 from public.member_status_history
      where member_id = tests.member('Alpha') and change_type = 'status' and from_status = 'active' and to_status = 'inactive' $q$, 1);
select tests.affects('MC15 [+] an import may bring an existing number',
  $q$ insert into public.members (organization_id, person_id, branch_id, member_number)
      values (tests.org('org2'), tests.person('Delta'), tests.branch('C2'), 'OLD-17') $q$, 1);
select tests.row_count('MC16 [+] … kept as given',
  $q$ select 1 from public.members where id = tests.member('Delta') and member_number = 'OLD-17' $q$, 1);
select tests.owner();
insert into public.settings (organization_id, branch_id, key, value) values (tests.org('org2'), null, 'membership.number_prefix', '"C2-"');
insert into public.persons (organization_id, primary_branch_id, first_name, last_name) values (tests.org('org2'), tests.branch('C2'), 'Test', 'Delta2');
select tests.affects('MC18 [+] a church with its own prefix registers its next member',
  $q$ insert into public.members (organization_id, person_id, branch_id)
      values (tests.org('org2'), tests.person('Delta2'), tests.branch('C2')) $q$, 1);
select tests.row_count('MC19 [+] … numbered with that prefix, the counter going on (C2-00002)',
  $q$ select 1 from public.members where id = tests.member('Delta2') and member_number = 'C2-00002' $q$, 1);
update public.settings set value = '"x y; drop"' where key = 'membership.number_prefix';
insert into public.persons (organization_id, primary_branch_id, first_name, last_name) values (tests.org('org2'), tests.branch('C2'), 'Test', 'Delta3');
insert into public.members (organization_id, person_id, branch_id) values (tests.org('org2'), tests.person('Delta3'), tests.branch('C2'));
select tests.row_count('MC20 [-] a malformed prefix is ignored: back to M',
  $q$ select 1 from public.members where id = tests.member('Delta3') and member_number = 'M00003' $q$, 1);
select tests.row_count('MC17 [+] member changes are audited',
  $q$ select 1 from public.audit_logs where table_name = 'members' and row_id = tests.member('Alpha') $q$, 2);
rollback;

\echo
\echo == MD. register_member()
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.row_count('MD01 [+] the B1 administrator registers a new member',
  $q$ select public.register_member(tests.org('org1'), tests.branch('B1'), 'Test', 'Epsilon',
        p_phone => '+243 000 111 222', p_joined_on => date '2026-12-01') $q$, 1);
select tests.row_count('MD02 [+] … the person exists, typed member, in B1',
  $q$ select 1 from public.persons where last_name = 'Epsilon' and person_type = 'member'
      and primary_branch_id = tests.branch('B1') and created_by = tests.uid('b1_admin') $q$, 1);
select tests.row_count('MD03 [+] … with the next number of org1',
  $q$ select 1 from public.members where id = tests.member('Epsilon') and member_number = 'M00003' and status = 'active' $q$, 1);
select tests.row_count('MD04 [+] … and its history line, signed by the administrator',
  $q$ select 1 from public.member_status_history where member_id = tests.member('Epsilon')
      and change_type = 'registered' and actor_profile_id = tests.uid('b1_admin') and effective_on = date '2026-12-01' $q$, 1);
select tests.rejects('MD05 [-] cannot register into B2 (out of scope)',
  $q$ select public.register_member(tests.org('org1'), tests.branch('B2'), 'Test', 'Zeta') $q$);
select tests.rejects('MD06 [-] (test 2) cannot register into org2',
  $q$ select public.register_member(tests.org('org2'), tests.branch('C1'), 'Test', 'Zeta') $q$);
select tests.rejects('MD07 [-] unknown status refused',
  $q$ select public.register_member(tests.org('org1'), tests.branch('B1'), 'Test', 'Zeta', p_status => 'vip') $q$, '22023');
select tests.rejects('MD08 [-] an existing member cannot be registered twice',
  $q$ select public.register_member(tests.org('org1'), tests.branch('B1'), p_person_id => tests.person('Alpha')) $q$, '23505');
select tests.rejects('MD09 [-] a person of B2 is not visible: cannot be converted',
  $q$ select public.register_member(tests.org('org1'), tests.branch('B2'), p_person_id => tests.person('Beta')) $q$);
select tests.row_count('MD10 [+] nothing was left behind by the refused calls',
  $q$ select 1 from public.persons where last_name = 'Zeta' $q$, 0);
select tests.login('b2_admin');
select tests.rejects('MD11 [-] the visitor Beta belongs to B2, not B1: branch mismatch',
  $q$ select public.register_member(tests.org('org1'), tests.branch('B1'), p_person_id => tests.person('Beta')) $q$, '23514');
select tests.row_count('MD12 [+] the B2 administrator converts the visitor Beta into a member',
  $q$ select public.register_member(tests.org('org1'), tests.branch('B2'), p_person_id => tests.person('Beta'),
        p_status => 'candidate') $q$, 1);
select tests.row_count('MD13 [+] … same person row, now typed member',
  $q$ select 1 from public.persons where id = tests.person('Beta') and person_type = 'member' $q$, 1);
select tests.row_count('MD14 [+] … as a candidate',
  $q$ select 1 from public.members where person_id = tests.person('Beta') and status = 'candidate' $q$, 1);
select tests.login('overseer');
select tests.rejects('MD15 [-] the overseer (view only) cannot register',
  $q$ select public.register_member(tests.org('org1'), tests.branch('B1'), 'Test', 'Zeta') $q$);
select tests.login('member1');
select tests.rejects('MD16 [-] a member cannot register members',
  $q$ select public.register_member(tests.org('org1'), tests.branch('B1'), 'Test', 'Zeta') $q$);
select tests.anon();
select tests.rejects('MD17 [-] anon cannot call register_member',
  $q$ select public.register_member(tests.org('org1'), tests.branch('B1'), 'Test', 'Zeta') $q$);
rollback;

\echo
\echo == ME. set_member_status()
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.row_count('ME01 [+] the B1 administrator sets a member inactive',
  $q$ select public.set_member_status(tests.member('Alpha'), 'inactive', 'Parti à Lubumbashi', date '2026-11-30') $q$, 1);
select tests.row_count('ME02 [+] … the status changed',
  $q$ select 1 from public.members where id = tests.member('Alpha') and status = 'inactive' $q$, 1);
select tests.row_count('ME03 [+] … with a history line: from, to, reason, date, actor',
  $q$ select 1 from public.member_status_history where member_id = tests.member('Alpha') and change_type = 'status'
      and from_status = 'active' and to_status = 'inactive' and reason = 'Parti à Lubumbashi'
      and effective_on = date '2026-11-30' and actor_profile_id = tests.uid('b1_admin') $q$, 1);
select tests.rejects('ME04 [-] same status again refused',
  $q$ select public.set_member_status(tests.member('Alpha'), 'inactive') $q$, '23514');
select tests.rejects('ME05 [-] unknown status refused',
  $q$ select public.set_member_status(tests.member('Alpha'), 'vip') $q$, '22023');
select tests.row_count('ME06 [+] a second change does not inherit the first reason',
  $q$ select public.set_member_status(tests.member('Alpha'), 'active') $q$, 1);
select tests.row_count('ME07 [+] … its history line has no reason and today''s date',
  $q$ select 1 from public.member_status_history where member_id = tests.member('Alpha')
      and to_status = 'active' and change_type = 'status' and reason is null and effective_on = current_date $q$, 1);
select tests.login('b2_admin');
select tests.rejects('ME08 [-] (test 4) the B2 administrator cannot change a B1 member',
  $q$ select public.set_member_status(tests.member('Alpha'), 'inactive') $q$);
select tests.login('org2_admin');
select tests.rejects('ME09 [-] (test 1) another church''s administrator cannot either',
  $q$ select public.set_member_status(tests.member('Alpha'), 'inactive') $q$);
select tests.login('overseer');
select tests.rejects('ME10 [-] the overseer sees the member but cannot change the status',
  $q$ select public.set_member_status(tests.member('Alpha'), 'inactive') $q$);
select tests.login('member1');
select tests.rejects('ME11 [-] a member cannot change their own status',
  $q$ select public.set_member_status(tests.member('Member1'), 'inactive') $q$);
select tests.login('suspended');
select tests.rejects('ME12 [-] (test 29) a suspended administrator cannot',
  $q$ select public.set_member_status(tests.member('Alpha'), 'inactive') $q$);
select tests.anon();
select tests.rejects('ME13 [-] anon cannot call set_member_status',
  $q$ select public.set_member_status(tests.member('Alpha'), 'inactive') $q$);
select tests.owner();
select tests.row_count('ME14 [+] none of the refused calls changed anything',
  $q$ select 1 from public.members where id = tests.member('Alpha') and status = 'active' $q$, 1);
rollback;

\echo
\echo == MF. transfer_member()
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.rejects('MF01 [-] (test 5) the B1 administrator cannot push a member to B2',
  $q$ select public.transfer_member(tests.member('Alpha'), tests.branch('B2')) $q$);
select tests.login('b2_admin');
select tests.rejects('MF02 [-] the B2 administrator cannot pull a B1 member in',
  $q$ select public.transfer_member(tests.member('Alpha'), tests.branch('B2')) $q$);
select tests.login('org1_admin');
select tests.rejects('MF03 [-] same branch refused',
  $q$ select public.transfer_member(tests.member('Alpha'), tests.branch('B1')) $q$, '23514');
select tests.rejects('MF04 [-] (test 1) a branch of another church refused',
  $q$ select public.transfer_member(tests.member('Alpha'), tests.branch('C1')) $q$);
select tests.row_count('MF05 [+] the organization administrator transfers Alpha from B1 to B2',
  $q$ select public.transfer_member(tests.member('Alpha'), tests.branch('B2'), 'Déménagement') $q$, 1);
select tests.row_count('MF06 [+] … member and person moved together',
  $q$ select 1 from public.members m join public.persons p on p.id = m.person_id
      where m.id = tests.member('Alpha') and m.branch_id = tests.branch('B2') and p.primary_branch_id = tests.branch('B2') $q$, 1);
select tests.row_count('MF07 [+] … with a transfer line naming the branch left',
  $q$ select 1 from public.member_status_history where member_id = tests.member('Alpha') and change_type = 'transfer'
      and from_branch_id = tests.branch('B1') and branch_id = tests.branch('B2') and reason = 'Déménagement'
      and actor_profile_id = tests.uid('org1_admin') $q$, 1);
select tests.login('b2_admin');
select tests.row_count('MF08 [+] the B2 administrator now sees the member',
  $q$ select 1 from public.members where id = tests.member('Alpha') $q$, 1);
select tests.row_count('MF09 [+] … and its transfer line',
  $q$ select 1 from public.member_status_history where member_id = tests.member('Alpha') and change_type = 'transfer' $q$, 1);
select tests.login('b1_admin');
select tests.row_count('MF10 [-] the B1 administrator no longer sees the member',
  $q$ select 1 from public.members where id = tests.member('Alpha') $q$, 0);
select tests.row_count('MF11 [+] … but keeps the line saying the member left B1',
  $q$ select 1 from public.member_status_history where member_id = tests.member('Alpha') and change_type = 'transfer' $q$, 1);
select tests.owner();
insert into public.branches (organization_id, name, code, status) values (tests.org('org1'), 'Branch B3 (inactive)', 'B3', 'inactive');
select tests.login('org1_admin');
select tests.rejects('MF12 [-] an inactive branch cannot receive a member',
  $q$ select public.transfer_member(tests.member('Alpha'), tests.branch('B3')) $q$, '23514');
select tests.anon();
select tests.rejects('MF13 [-] anon cannot call transfer_member',
  $q$ select public.transfer_member(tests.member('Alpha'), tests.branch('B1')) $q$);
rollback;

\echo
\echo == MG. Households
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.row_count('MG01 [+] the B1 administrator sees the B1 household',
  $q$ select 1 from public.households $q$, 1);
select tests.affects('MG02 [+] … adds one',
  $q$ insert into public.households (organization_id, branch_id, name) values (tests.org('org1'), tests.branch('B1'), 'Famille Test') $q$, 1);
select tests.affects('MG03 [+] … renames it',
  $q$ update public.households set name = 'Famille Test 2' where name = 'Famille Test' $q$, 1);
select tests.affects('MG04 [+] … puts a B1 person in it',
  $q$ update public.persons set household_id = tests.household('Famille Test 2') where id = tests.person('Member1') $q$, 1);
select tests.rejects('MG05 [-] (test 3) a person cannot join a household of another church',
  $q$ update public.persons set household_id = tests.household('Gamma household') where id = tests.person('Member1') $q$, '23503');
select tests.rejects('MG06 [-] cannot add a household in B2',
  $q$ insert into public.households (organization_id, branch_id, name) values (tests.org('org1'), tests.branch('B2'), 'X') $q$);
select tests.rejects('MG07 [-] (test 5) cannot move a household to B2',
  $q$ update public.households set branch_id = tests.branch('B2') where name = 'Famille Alpha' $q$);
select tests.rejects('MG08 [-] households cannot be deleted (no privilege)',
  $q$ delete from public.households $q$);
select tests.login('b2_admin');
select tests.row_count('MG09 [-] (test 4) the B2 administrator sees no B1 household',
  $q$ select 1 from public.households $q$, 0);
select tests.login('org2_admin');
select tests.row_count('MG10 [-] (test 1) org2 sees only its own household',
  $q$ select 1 from public.households where organization_id = tests.org('org1') $q$, 0);
select tests.login('member1');
select tests.row_count('MG11 [+] a member sees the household they belong to, and only that one',
  $q$ select 1 from public.households $q$, 1);
select tests.rejects('MG12 [-] a member cannot put themself in another household',
  $q$ update public.persons set household_id = tests.household('Famille Alpha') where id = tests.person('Member1') $q$);
select tests.affects('MG13 [-] a member cannot rename their household: 0 rows',
  $q$ update public.households set name = 'Hacked' $q$, 0);
select tests.login('overseer');
select tests.rejects('MG14 [-] the overseer (view only) cannot add a household',
  $q$ insert into public.households (organization_id, branch_id, name) values (tests.org('org1'), tests.branch('B1'), 'X') $q$);
rollback;

\echo
\echo == MH. Directory, counts, duplicates
begin;
select tests.membership_setup();
select tests.login('org1_admin');
select tests.row_count('MH01 [+] the directory lists the 2 members of org1',
  $q$ select 1 from public.search_members(tests.org('org1')) $q$, 2);
select tests.row_count('MH02 [+] … alphabetically, with the total on each row',
  $q$ select 1 from (select last_name, total_count, row_number() over () as n from public.search_members(tests.org('org1'))) d
      where (n = 1 and last_name = 'Alpha' and total_count = 2) or (n = 2 and last_name = 'Member1') $q$, 2);
select tests.row_count('MH03 [+] search by name, any case',
  $q$ select 1 from public.search_members(tests.org('org1'), 'alph') $q$, 1);
select tests.row_count('MH04 [+] search by member number',
  $q$ select 1 from public.search_members(tests.org('org1'), 'M00002') where last_name = 'Member1' $q$, 1);
select tests.row_count('MH05 [+] filter by status finds nothing inactive',
  $q$ select 1 from public.search_members(tests.org('org1'), p_status => 'inactive') $q$, 0);
select tests.row_count('MH06 [+] filter by branch B2 finds nothing',
  $q$ select 1 from public.search_members(tests.org('org1'), p_branch_id => tests.branch('B2')) $q$, 0);
select tests.row_count('MH07 [+] paging: second page of one',
  $q$ select 1 from public.search_members(tests.org('org1'), p_limit => 1, p_offset => 1) where last_name = 'Member1' and total_count = 2 $q$, 1);
select tests.row_count('MH08 [-] (test 1) asking for org2''s directory returns nothing',
  $q$ select 1 from public.search_members(tests.org('org2')) $q$, 0);
select tests.row_count('MH09 [+] counts per status',
  $q$ select 1 from public.member_counts(tests.org('org1')) where status = 'active' and total = 2 $q$, 1);
select tests.row_count('MH10 [+] duplicate check finds a person by the same names, whatever the case',
  $q$ select 1 from public.person_duplicates(tests.org('org1'), ' test ', 'ALPHA') where is_member and matched_on = 'name' $q$, 1);
select tests.row_count('MH11 [-] (test 1) … and never a person of org2',
  $q$ select 1 from public.person_duplicates(tests.org('org2'), 'Test', 'Gamma') $q$, 0);
select tests.login('b2_admin');
select tests.row_count('MH12 [-] (test 4) the B2 administrator''s directory is empty',
  $q$ select 1 from public.search_members(tests.org('org1')) $q$, 0);
select tests.row_count('MH13 [-] … their counts too',
  $q$ select 1 from public.member_counts(tests.org('org1')) $q$, 0);
select tests.row_count('MH14 [-] … and the duplicate check shows no B1 person',
  $q$ select 1 from public.person_duplicates(tests.org('org1'), 'Test', 'Alpha') $q$, 0);
select tests.login('member1');
select tests.row_count('MH15 [-] a member''s directory holds only themself',
  $q$ select 1 from public.search_members(tests.org('org1')) $q$, 1);
select tests.anon();
select tests.rejects('MH16 [-] anon cannot call search_members',
  $q$ select 1 from public.search_members(tests.org('org1')) $q$);
select tests.rejects('MH17 [-] anon cannot call member_counts',
  $q$ select 1 from public.member_counts(tests.org('org1')) $q$);
select tests.rejects('MH18 [-] anon cannot call person_duplicates',
  $q$ select 1 from public.person_duplicates(tests.org('org1'), 'Test', 'Alpha') $q$);
rollback;
