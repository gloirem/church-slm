-- CHURCH OS · Division 01 · increment D: applications, baptism, restoration.
-- Fixtures as in membership.test.sql. Beta is a visitor of B2; Member1 has a login.

create function tests.application(p_person text) returns uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.membership_applications a join public.persons p on p.id = a.person_id
  where p.last_name = p_person order by (a.status = 'pending') desc, a.created_at desc limit 1 $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == LA. Membership applications
begin;
select tests.membership_setup();
select tests.login('b2_admin');
select tests.affects('LA01 [+] the B2 administrator records the visitor Beta''s application',
  $q$ insert into public.membership_applications (organization_id, person_id, note) values (tests.org('org1'), tests.person('Beta'), 'asked after service') $q$, 1);
select tests.row_count('LA02 [+] … filed pending in Beta''s branch by the database',
  $q$ select 1 from public.membership_applications where id = tests.application('Beta') and status = 'pending' and branch_id = tests.branch('B2') $q$, 1);
select tests.rejects('LA03 [-] a second pending application for the same person is refused',
  $q$ insert into public.membership_applications (organization_id, person_id) values (tests.org('org1'), tests.person('Beta')) $q$, '23505');
select tests.rejects('LA04 [-] an application cannot be created already approved',
  $q$ insert into public.membership_applications (organization_id, person_id, status, decided_at) values (tests.org('org1'), tests.person('Alpha'), 'approved', now()) $q$);
select tests.rejects('LA05 [-] nor approved by a plain update',
  $q$ update public.membership_applications set status = 'approved', decided_at = now() where id = tests.application('Beta') $q$);
select tests.login('b1_admin');
select tests.row_count('LA06 [-] another branch''s administrator does not see it',
  $q$ select 1 from public.membership_applications $q$, 0);
select tests.rejects('LA07 [-] … and cannot decide it',
  $q$ select public.decide_membership_application(tests.application('Beta'), true) $q$);
select tests.rejects('LA08 [-] an active member cannot apply again',
  $q$ insert into public.membership_applications (organization_id, person_id) values (tests.org('org1'), tests.person('Alpha')) $q$, '23514');
select tests.owner();   -- fixture change inside the test: Member1 is no longer active, so could apply
update public.members set status = 'inactive' where person_id = tests.person('Member1');
select tests.login('overseer');
select tests.rejects('LA09 [-] staff with view only cannot record an application',
  $q$ insert into public.membership_applications (organization_id, person_id) values (tests.org('org1'), tests.person('Member1')) $q$);
select tests.login('org2_admin');
select tests.rejects('LA10 [-] another church cannot decide it',
  $q$ select public.decide_membership_application(tests.application('Beta'), true) $q$);
select tests.anon();
select tests.rejects('LA11 [-] a visitor who is not signed in cannot decide it',
  $q$ select public.decide_membership_application(tests.application('Beta'), true) $q$);
select tests.login('b2_admin');
select tests.affects('LA12 [+] the B2 administrator approves',
  $q$ select public.decide_membership_application(tests.application('Beta'), true, 'welcome') $q$, 1);
select tests.row_count('LA13 [+] … Beta is now an active member of B2 with a number, joined today',
  $q$ select 1 from public.members where person_id = tests.person('Beta') and status = 'active' and branch_id = tests.branch('B2')
      and member_number is not null and joined_on = current_date $q$, 1);
select tests.row_count('LA14 [+] … no longer a visitor',
  $q$ select 1 from public.persons where id = tests.person('Beta') and person_type = 'member' $q$, 1);
select tests.row_count('LA15 [+] … the history says registered, with the reason and who decided',
  $q$ select 1 from public.member_status_history where person_id = tests.person('Beta') and change_type = 'registered'
      and reason = 'welcome' and actor_profile_id = tests.uid('b2_admin') $q$, 1);
select tests.row_count('LA16 [+] … and the application is approved, dated and signed',
  $q$ select 1 from public.membership_applications where id = tests.application('Beta') and status = 'approved'
      and decided_by = tests.uid('b2_admin') and decision_note = 'welcome' $q$, 1);
select tests.rejects('LA17 [-] a decided application cannot be decided again',
  $q$ select public.decide_membership_application(tests.application('Beta'), false) $q$, '23514');
select tests.rejects('LA18 [-] nor withdrawn',
  $q$ update public.membership_applications set status = 'withdrawn' where id = tests.application('Beta') $q$);
rollback;

\echo
\echo == LB. Applying for oneself, rejection, candidates
begin;
select tests.membership_setup();
select tests.owner();
update public.members set status = 'candidate' where person_id = tests.person('Member1');
select tests.login('member1');
select tests.affects('LB01 [+] a person with a login applies for themself',
  $q$ insert into public.membership_applications (organization_id, person_id) values (tests.org('org1'), tests.person('Member1')) $q$, 1);
select tests.rejects('LB02 [-] … but not for somebody else',
  $q$ insert into public.membership_applications (organization_id, person_id) values (tests.org('org1'), tests.person('Beta')) $q$);
select tests.rejects('LB03 [-] … and cannot approve their own application',
  $q$ select public.decide_membership_application(tests.application('Member1'), true) $q$);
select tests.affects('LB04 [+] they withdraw it',
  $q$ update public.membership_applications set status = 'withdrawn' where id = tests.application('Member1') $q$, 1);
select tests.affects('LB05 [+] … and apply again',
  $q$ insert into public.membership_applications (organization_id, person_id) values (tests.org('org1'), tests.person('Member1')) $q$, 1);
select tests.login('b1_admin');
select tests.affects('LB06 [+] the B1 administrator approves: the candidate becomes active, same number',
  $q$ select public.decide_membership_application(tests.application('Member1'), true) $q$, 1);
select tests.row_count('LB07 [+] … one member record, active, history shows candidate → active',
  $q$ select 1 from public.members m where m.person_id = tests.person('Member1') and m.status = 'active'
      and (select count(*) from public.members where person_id = tests.person('Member1')) = 1
      and exists (select 1 from public.member_status_history h where h.member_id = m.id and h.from_status = 'candidate' and h.to_status = 'active') $q$, 1);
select tests.login('b2_admin');
select tests.affects('LB08 [+] (setup) Beta applies through staff',
  $q$ insert into public.membership_applications (organization_id, person_id) values (tests.org('org1'), tests.person('Beta')) $q$, 1);
select tests.affects('LB09 [+] the administrator rejects, with a note',
  $q$ select public.decide_membership_application(tests.application('Beta'), false, 'come to the class first') $q$, 1);
select tests.row_count('LB10 [+] … Beta is not a member, the application says rejected',
  $q$ select 1 from public.membership_applications a where a.id = tests.application('Beta') and a.status = 'rejected'
      and not exists (select 1 from public.members where person_id = tests.person('Beta')) $q$, 1);
rollback;

\echo
\echo == LC. Baptism records
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.affects('LC01 [+] the B1 administrator records Alpha''s baptism',
  $q$ insert into public.baptisms (organization_id, person_id, baptized_on, place, officiant)
      values (tests.org('org1'), tests.person('Alpha'), date '2020-03-01', 'Test river', 'Test pastor') $q$, 1);
select tests.row_count('LC02 [+] … filed in Alpha''s branch',
  $q$ select 1 from public.baptisms where person_id = tests.person('Alpha') and branch_id = tests.branch('B1') $q$, 1);
select tests.rejects('LC03 [-] a second baptism record for the same person is refused',
  $q$ insert into public.baptisms (organization_id, person_id, baptized_on) values (tests.org('org1'), tests.person('Alpha'), date '2021-01-01') $q$, '23505');
select tests.rejects('LC04 [-] a baptism in the future is refused',
  $q$ insert into public.baptisms (organization_id, person_id, baptized_on) values (tests.org('org1'), tests.person('Member1'), current_date + 30) $q$, '23514');
select tests.rejects('LC05 [-] the B1 administrator cannot record one for a person of B2',
  $q$ insert into public.baptisms (organization_id, person_id, baptized_on) values (tests.org('org1'), tests.person('Beta'), date '2020-01-01') $q$);
select tests.rejects('LC06 [-] a record cannot be moved to another person',
  $q$ update public.baptisms set person_id = tests.person('Member1') where person_id = tests.person('Alpha') $q$);
select tests.affects('LC07 [+] the date is corrected',
  $q$ update public.baptisms set baptized_on = date '2020-03-08' where person_id = tests.person('Alpha') $q$, 1);
select tests.login('overseer');
select tests.row_count('LC08 [+] staff with view only read it', $q$ select 1 from public.baptisms $q$, 1);
select tests.affects('LC09 [-] … and change nothing',
  $q$ update public.baptisms set place = 'x' where person_id = tests.person('Alpha') $q$, 0);
select tests.login('b2_admin');
select tests.row_count('LC10 [-] another branch sees nothing', $q$ select 1 from public.baptisms $q$, 0);
select tests.login('org2_admin');
select tests.row_count('LC11 [-] another church sees nothing', $q$ select 1 from public.baptisms $q$, 0);
select tests.login('member1');
select tests.row_count('LC12 [-] a member does not see somebody else''s baptism', $q$ select 1 from public.baptisms $q$, 0);
select tests.rejects('LC13 [-] … and cannot record their own',
  $q$ insert into public.baptisms (organization_id, person_id, baptized_on) values (tests.org('org1'), tests.person('Member1'), date '2019-01-01') $q$);
select tests.login('b1_admin');
select tests.affects('LC14 [+] (setup) staff record Member1''s baptism',
  $q$ insert into public.baptisms (organization_id, person_id, baptized_on) values (tests.org('org1'), tests.person('Member1'), date '2019-01-01') $q$, 1);
select tests.login('member1');
select tests.row_count('LC15 [+] the member reads their own baptism record', $q$ select 1 from public.baptisms $q$, 1);
select tests.anon();
select tests.sees_nothing('LC16 [-] anon: baptisms', $q$ select 1 from public.baptisms $q$);
select tests.sees_nothing('LC17 [-] anon: membership_applications', $q$ select 1 from public.membership_applications $q$);
select tests.login('org1_admin');
select tests.affects('LC18 [+] (setup) Alpha is transferred to B2',
  $q$ select public.transfer_member(tests.member('Alpha'), tests.branch('B2')) $q$, 1);
select tests.row_count('LC19 [+] the baptism record followed Alpha to B2',
  $q$ select 1 from public.baptisms where person_id = tests.person('Alpha') and branch_id = tests.branch('B2') $q$, 1);
rollback;

\echo
\echo == LD. Restoration
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.rejects('LD01 [-] an active member cannot be "restored"',
  $q$ select public.restore_member(tests.member('Alpha')) $q$, '23514');
select tests.affects('LD02 [+] (setup) Alpha becomes inactive',
  $q$ select public.set_member_status(tests.member('Alpha'), 'inactive', 'left') $q$, 1);
select tests.login('overseer');
select tests.rejects('LD03 [-] staff with view only cannot restore',
  $q$ select public.restore_member(tests.member('Alpha')) $q$);
select tests.login('b2_admin');
select tests.rejects('LD04 [-] another branch cannot restore',
  $q$ select public.restore_member(tests.member('Alpha')) $q$);
select tests.login('b1_admin');
select tests.affects('LD05 [+] the B1 administrator restores Alpha',
  $q$ select public.restore_member(tests.member('Alpha'), 'came back') $q$, 1);
select tests.row_count('LD06 [+] … active again, and the history names it a restoration',
  $q$ select 1 from public.members m where m.id = tests.member('Alpha') and m.status = 'active'
      and exists (select 1 from public.member_status_history h where h.member_id = m.id and h.change_type = 'restoration'
                  and h.from_status = 'inactive' and h.reason = 'came back') $q$, 1);
select tests.affects('LD07 [+] (setup) an ordinary status change afterwards …',
  $q$ select public.set_member_status(tests.member('Alpha'), 'moved') $q$, 1);
select tests.row_count('LD08 [+] … is not recorded as a restoration',
  $q$ select 1 from public.member_status_history where member_id = tests.member('Alpha') and change_type = 'restoration' $q$, 1);
rollback;
