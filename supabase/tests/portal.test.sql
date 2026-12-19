-- CHURCH OS · Division 01 · increment C: member portal.
-- Run through run.sh; fixtures as in membership.test.sql. Member1 has a login
-- (role Member, no permission). Acceptance tests of the brief: AT5 members
-- access their own portal; AT7 unauthorized users cannot access confidential
-- records.

\echo
\echo == PA. A member and their own record (AT5, AT7)
begin;
select tests.membership_setup();
select tests.login('member1');
select tests.row_count('PA01 [+] (AT5) a member sees exactly one person: themself',
  $q$ select 1 from public.persons $q$, 1);
select tests.row_count('PA02 [+] (AT5) … and their own member record with its number and status',
  $q$ select 1 from public.members where person_id = tests.person('Member1') and member_number is not null and status = 'active' $q$, 1);
select tests.row_count('PA03 [-] (AT7) … and no other member record',
  $q$ select 1 from public.members $q$, 1);
select tests.affects('PA04 [+] (AT5) the member updates their own phone, e-mail, address and language',
  $q$ update public.persons set phone = '+243 000 111 222', email = 'me@example.test', address = 'Test street 1', preferred_locale = 'en'
      where id = tests.person('Member1') $q$, 1);
select tests.rejects('PA05 [-] the member renames themself on the register',
  $q$ update public.persons set first_name = 'Other' where id = tests.person('Member1') $q$);
select tests.rejects('PA06 [-] … or changes their family name',
  $q$ update public.persons set last_name = 'Other' where id = tests.person('Member1') $q$);
select tests.rejects('PA07 [-] … or their date of birth',
  $q$ update public.persons set date_of_birth = date '1990-01-01' where id = tests.person('Member1') $q$);
select tests.rejects('PA08 [-] … or their gender',
  $q$ update public.persons set gender = 'male' where id = tests.person('Member1') $q$);
select tests.rejects('PA09 [-] the member moves themself to another branch',
  $q$ update public.persons set primary_branch_id = tests.branch('B2') where id = tests.person('Member1') $q$);
select tests.rejects('PA10 [-] the member archives their own record',
  $q$ update public.persons set archived_at = now() where id = tests.person('Member1') $q$);
select tests.affects('PA11 [-] (AT7) the member cannot change somebody else''s record',
  $q$ update public.persons set phone = '1' where id = tests.person('Alpha') $q$, 0);
select tests.affects('PA12 [-] (AT7) the member cannot change their own membership status or number',
  $q$ update public.members set status = 'inactive' where person_id = tests.person('Member1') $q$, 0);
select tests.rejects('PA13 [-] (AT7) … nor through the status function',
  $q$ select public.set_member_status(tests.member('Member1'), 'inactive', 'test') $q$);
select tests.row_count('PA14 [-] (AT7) the member sees no follow-up, no invitation, no audit line',
  $q$ select 1 from public.followups union all select 1 from public.invitations union all select 1 from public.audit_logs $q$, 0);
select tests.row_count('PA15 [-] (AT7) the directory and the searches show a member nobody but themself',
  $q$ select 1 from public.search_members(tests.org('org1')) where person_id <> tests.person('Member1')
      union all select 1 from public.search_persons(tests.org('org1'), 'Test') where person_id <> tests.person('Member1')
      union all select 1 from public.search_households(tests.org('org1')) $q$, 0);
select tests.login('b1_admin');
select tests.affects('PA16 [+] staff with persons.edit still correct a name',
  $q$ update public.persons set first_name = 'Tested' where id = tests.person('Member1') $q$, 1);
select tests.login('overseer');
select tests.affects('PA17 [-] staff with view only change nothing',
  $q$ update public.persons set first_name = 'X' where id = tests.person('Member1') $q$, 0);
rollback;

\echo
\echo == PB. My household and my family links (AT5, AT7)
begin;
select tests.membership_setup();
select tests.owner();
update public.persons set household_role = 'head' where id = tests.person('Alpha');
update public.persons set household_id = tests.household('Famille Alpha'), household_role = 'spouse' where id = tests.person('Member1');
insert into public.person_relationships (organization_id, branch_id, person_id, related_person_id, kind, is_emergency_contact)
values (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), tests.person('Member1'), 'spouse', true);
insert into public.person_relationships (organization_id, branch_id, person_id, related_name, related_phone, kind, is_authorized_guardian)
values (tests.org('org1'), tests.branch('B1'), tests.person('Member1'), 'Test Tuteur', '+243 000 444 555', 'guardian', true);
select tests.login('member1');
select tests.row_count('PB01 [+] (AT5) the member sees the 2 people of their household',
  $q$ select 1 from public.my_household(tests.org('org1')) where household_name = 'Famille Alpha' $q$, 2);
select tests.row_count('PB02 [+] … one of them marked as themself, with the role recorded',
  $q$ select 1 from public.my_household(tests.org('org1')) where is_me and household_role = 'spouse' and last_name = 'Member1' $q$, 1);
select tests.row_count('PB03 [+] … the head of the household first',
  $q$ select 1 from (select last_name from public.my_household(tests.org('org1')) limit 1) x where last_name = 'Alpha' $q$, 1);
select tests.row_count('PB04 [+] (AT5) the member sees their 2 family links',
  $q$ select 1 from public.my_relationships(tests.org('org1')) $q$, 2);
select tests.row_count('PB05 [+] … the contact outside the church with the phone typed on their record',
  $q$ select 1 from public.my_relationships(tests.org('org1'))
      where recorded_on_me and outside_name = 'Test Tuteur' and outside_phone = '+243 000 444 555' and is_authorized_guardian $q$, 1);
select tests.row_count('PB06 [+] … and the link recorded on the spouse''s side, by name only',
  $q$ select 1 from public.my_relationships(tests.org('org1'))
      where not recorded_on_me and last_name = 'Alpha' and kind = 'spouse' and outside_phone is null $q$, 1);
select tests.row_count('PB07 [-] (AT7) the household view does not open the other person''s record',
  $q$ select 1 from public.persons where id = tests.person('Alpha') $q$, 0);
select tests.row_count('PB08 [-] asking with another church''s id returns nothing',
  $q$ select 1 from public.my_household(tests.org('org2')) union all select 1 from public.my_relationships(tests.org('org2')) $q$, 0);
select tests.login('outsider');
select tests.row_count('PB09 [-] (AT7) a login without a person gets nothing',
  $q$ select 1 from public.my_household(tests.org('org1')) union all select 1 from public.my_relationships(tests.org('org1')) $q$, 0);
select tests.login('org2_admin');
select tests.row_count('PB10 [-] (AT7) another church''s administrator gets nothing',
  $q$ select 1 from public.my_household(tests.org('org1')) union all select 1 from public.my_relationships(tests.org('org1')) $q$, 0);
select tests.login('b1_admin');
select tests.row_count('PB11 [-] staff get nothing here either: these functions are about the caller',
  $q$ select 1 from public.my_household(tests.org('org1')) union all select 1 from public.my_relationships(tests.org('org1')) $q$, 0);
select tests.anon();
select tests.rejects('PB12 [-] (AT7) a visitor who is not signed in cannot call my_household',
  $q$ select 1 from public.my_household(tests.org('org1')) $q$);
select tests.rejects('PB13 [-] (AT7) … nor my_relationships',
  $q$ select 1 from public.my_relationships(tests.org('org1')) $q$);
select tests.owner();
update public.person_relationships set archived_at = now() where related_name = 'Test Tuteur';
update public.profiles set status = 'suspended' where id = tests.uid('member1');
select tests.login('member1');
select tests.row_count('PB14 [-] a suspended login gets nothing',
  $q$ select 1 from public.my_household(tests.org('org1')) union all select 1 from public.my_relationships(tests.org('org1')) $q$, 0);
select tests.owner();
update public.profiles set status = 'active' where id = tests.uid('member1');
select tests.login('member1');
select tests.row_count('PB15 [+] an archived link is no longer listed',
  $q$ select 1 from public.my_relationships(tests.org('org1')) $q$, 1);
rollback;

\echo
\echo == PC. From an invitation to the portal (AT5, AT7)
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.rejects('PC01 [-] a branch administrator cannot invite: granting access is the church administrator''s',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, person_id, token_hash, invited_by)
      values (tests.org('org1'), 'invitee@example.test', tests.role('member'), 'organization', tests.person('Alpha'), tests.sha('t-pc01'), tests.uid('b1_admin')) $q$);
select tests.login('org2_admin');
select tests.rejects('PC02 [-] (AT7) another church''s administrator cannot invite one of our people',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, person_id, token_hash, invited_by)
      values (tests.org('org1'), 'invitee@example.test', tests.role('member'), 'organization', tests.person('Alpha'), tests.sha('t-pc02'), tests.uid('org2_admin')) $q$);
select tests.login('org1_admin');
select tests.affects('PC03 [+] (AT5) the church administrator invites the member Alpha to the portal',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, person_id, token_hash, invited_by)
      values (tests.org('org1'), 'invitee@example.test', tests.role('member'), 'organization', tests.person('Alpha'), tests.sha('t-pc03'), tests.uid('org1_admin')) $q$, 1);
select tests.rejects('PC04 [-] a second open invitation for the same person is refused',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, person_id, token_hash, invited_by)
      values (tests.org('org1'), 'outsider@example.test', tests.role('member'), 'organization', tests.person('Alpha'), tests.sha('t-pc04'), tests.uid('org1_admin')) $q$, '23505');
select tests.rejects('PC05 [-] a person who already has a login is not invited again',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, person_id, token_hash, invited_by)
      values (tests.org('org1'), 'outsider@example.test', tests.role('member'), 'organization', tests.person('Member1'), tests.sha('t-pc05'), tests.uid('org1_admin')) $q$);
select tests.affects('PC06 [+] the administrator withdraws the invitation …',
  $q$ update public.invitations set status = 'revoked' where token_hash = tests.sha('t-pc03') $q$, 1);
select tests.affects('PC07 [+] … and issues a new one',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, person_id, token_hash, invited_by)
      values (tests.org('org1'), 'invitee@example.test', tests.role('member'), 'organization', tests.person('Alpha'), tests.sha('t-pc07'), tests.uid('org1_admin')) $q$, 1);
select tests.login('invitee');
select tests.rejects('PC08 [-] the withdrawn link no longer works',
  $q$ select public.accept_invitation('t-pc03') $q$);
select tests.row_count('PC09 [-] before accepting, the invitee sees no person and no member',
  $q$ select 1 from public.persons union all select 1 from public.members $q$, 0);
select tests.login('outsider');
select tests.rejects('PC10 [-] (AT7) somebody else with the link, signed in under another address, is refused',
  $q$ select public.accept_invitation('t-pc07') $q$);
select tests.login('invitee');
select tests.affects('PC11 [+] (AT5) the invitee accepts',
  $q$ select public.accept_invitation('t-pc07') $q$, 1);
select tests.row_count('PC12 [+] (AT5) … and now sees their own record, and only it',
  $q$ select 1 from public.persons where id = tests.person('Alpha') and (select count(*) from public.persons) = 1 $q$, 1);
select tests.row_count('PC13 [+] (AT5) … their member record',
  $q$ select 1 from public.members where person_id = tests.person('Alpha') and (select count(*) from public.members) = 1 $q$, 1);
select tests.row_count('PC14 [+] (AT5) … their household',
  $q$ select 1 from public.my_household(tests.org('org1')) where household_name = 'Famille Alpha' and is_me $q$, 1);
select tests.row_count('PC15 [+] (AT5) … and the name of their branch',
  $q$ select 1 from public.branches where id = tests.branch('B1') $q$, 1);
select tests.affects('PC16 [+] (AT5) they update their phone',
  $q$ update public.persons set phone = '+243 000 999 000' where id = tests.person('Alpha') $q$, 1);
select tests.row_count('PC17 [-] (AT7) they hold no permission at all',
  $q$ select 1 from public.my_permissions(tests.org('org1')) $q$, 0);
select tests.row_count('PC18 [-] (AT7) they read no follow-up, invitation, role assignment of others, consent or audit line',
  $q$ select 1 from public.followups union all select 1 from public.invitations
      union all select 1 from public.role_assignments where profile_id <> tests.uid('invitee')
      union all select 1 from public.audit_logs $q$, 0);
select tests.rejects('PC19 [-] the link works once',
  $q$ select public.accept_invitation('t-pc07') $q$);
select tests.login('org1_admin');
select tests.row_count('PC20 [+] the administrator sees the person now has a login',
  $q$ select 1 from public.persons where id = tests.person('Alpha') and profile_id = tests.uid('invitee') $q$, 1);
rollback;
