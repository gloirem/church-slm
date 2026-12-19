-- CHURCH OS · Division 01 · increment B: households and relationships.
-- Run through run.sh; fixtures as in membership.test.sql ("Famille Alpha" in B1
-- holds Alpha; Member1 has a login). Acceptance test of the brief: AT4 household
-- relationships work correctly; AT6/AT7 isolation.

create function tests.rel(p_person text, p_kind text) returns uuid
language sql stable security definer set search_path = '' as $$
  select r.id from public.person_relationships r join public.persons p on p.id = r.person_id
  where p.last_name = p_person and r.kind = p_kind and r.archived_at is null $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == HA. Household roles and relationships (AT4)
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.affects('HA01 [+] (AT4) the B1 administrator makes Alpha head of the household',
  $q$ update public.persons set household_role = 'head' where id = tests.person('Alpha') $q$, 1);
select tests.affects('HA02 [+] (AT4) … and adds Member1 to it as spouse',
  $q$ update public.persons set household_id = tests.household('Famille Alpha'), household_role = 'spouse' where id = tests.person('Member1') $q$, 1);
select tests.row_count('HA03 [+] the household list counts its 2 people',
  $q$ select 1 from public.search_households(tests.org('org1')) where name = 'Famille Alpha' and people = 2 and total_count = 1 $q$, 1);
select tests.rejects('HA04 [-] a household role without a household is refused',
  $q$ update public.persons set household_id = null where id = tests.person('Member1') $q$, '23514');
select tests.rejects('HA05 [-] unknown household role refused',
  $q$ update public.persons set household_role = 'boss' where id = tests.person('Member1') $q$, '23514');
select tests.affects('HA06 [+] (AT4) Member1 is recorded as Alpha''s spouse and emergency contact',
  $q$ insert into public.person_relationships (organization_id, person_id, related_person_id, kind, is_emergency_contact)
      values (tests.org('org1'), tests.person('Alpha'), tests.person('Member1'), 'spouse', true) $q$, 1);
select tests.row_count('HA07 [+] … filed in Alpha''s branch by the database',
  $q$ select 1 from public.person_relationships where id = tests.rel('Alpha', 'spouse') and branch_id = tests.branch('B1') $q$, 1);
select tests.affects('HA08 [+] (AT4) an authorized guardian outside the church: name and phone',
  $q$ insert into public.person_relationships (organization_id, person_id, related_name, related_phone, kind, is_authorized_guardian)
      values (tests.org('org1'), tests.person('Alpha'), 'Test Tuteur', '+243 000 444 555', 'guardian', true) $q$, 1);
select tests.rejects('HA09 [-] the same link twice refused',
  $q$ insert into public.person_relationships (organization_id, person_id, related_person_id, kind)
      values (tests.org('org1'), tests.person('Alpha'), tests.person('Member1'), 'spouse') $q$, '23505');
select tests.rejects('HA10 [-] a person cannot be linked to themself',
  $q$ insert into public.person_relationships (organization_id, person_id, related_person_id, kind)
      values (tests.org('org1'), tests.person('Alpha'), tests.person('Alpha'), 'sibling') $q$, '23514');
select tests.rejects('HA11 [-] a link needs a person or a name, not both',
  $q$ insert into public.person_relationships (organization_id, person_id, related_person_id, related_name, kind)
      values (tests.org('org1'), tests.person('Alpha'), tests.person('Member1'), 'X', 'relative') $q$, '23514');
select tests.rejects('HA12 [-] (AT6) cannot link to a person of B2 one cannot see',
  $q$ insert into public.person_relationships (organization_id, person_id, related_person_id, kind)
      values (tests.org('org1'), tests.person('Alpha'), tests.person('Beta'), 'sibling') $q$);
select tests.rejects('HA13 [-] (AT7) cannot link to a person of another church',
  $q$ insert into public.person_relationships (organization_id, person_id, related_person_id, kind)
      values (tests.org('org1'), tests.person('Alpha'), tests.person('Gamma'), 'sibling') $q$);
select tests.rejects('HA14 [-] (AT6) cannot add a link for a person of B2',
  $q$ insert into public.person_relationships (organization_id, person_id, related_name, kind)
      values (tests.org('org1'), tests.person('Beta'), 'X', 'relative') $q$);
select tests.rejects('HA15 [-] the parties of a link are fixed',
  $q$ update public.person_relationships set kind = 'sibling' where id = tests.rel('Alpha', 'spouse') $q$);
select tests.affects('HA16 [+] flags and note can be edited',
  $q$ update public.person_relationships set note = 'À prévenir en premier' where id = tests.rel('Alpha', 'spouse') $q$, 1);
select tests.rejects('HA17 [-] links cannot be deleted (no privilege)',
  $q$ delete from public.person_relationships $q$);
select tests.affects('HA18 [+] a link is archived instead',
  $q$ update public.person_relationships set archived_at = now() where id = tests.rel('Alpha', 'guardian') $q$, 1);
select tests.row_count('HA19 [+] … stamped with who archived',
  $q$ select 1 from public.person_relationships where kind = 'guardian' and archived_by = tests.uid('b1_admin') $q$, 1);
select tests.row_count('HA20 [+] person search finds Alpha by name',
  $q$ select 1 from public.search_persons(tests.org('org1'), 'alph') $q$, 1);
select tests.row_count('HA21 [-] (AT6) … and never Beta of B2',
  $q$ select 1 from public.search_persons(tests.org('org1'), 'beta') $q$, 0);
select tests.row_count('HA22 [-] a one-letter search returns nothing',
  $q$ select 1 from public.search_persons(tests.org('org1'), 'a') $q$, 0);

select tests.login('b2_admin');
select tests.row_count('HA23 [-] (AT6) the B2 administrator sees no B1 family link',
  $q$ select 1 from public.person_relationships $q$, 0);
select tests.row_count('HA24 [-] (AT6) … and no B1 household in the list',
  $q$ select 1 from public.search_households(tests.org('org1')) $q$, 0);
select tests.affects('HA25 [-] (AT6) … and cannot archive one: 0 rows',
  $q$ update public.person_relationships set archived_at = now() $q$, 0);
select tests.login('overseer');
select tests.row_count('HA26 [+] view-only staff of the region read the links',
  $q$ select 1 from public.person_relationships where archived_at is null $q$, 1);
select tests.rejects('HA27 [-] … but cannot add one',
  $q$ insert into public.person_relationships (organization_id, person_id, related_name, kind)
      values (tests.org('org1'), tests.person('Alpha'), 'X', 'relative') $q$);
select tests.login('member1');
select tests.row_count('HA28 [+] a member sees the link they are part of',
  $q$ select 1 from public.person_relationships $q$, 1);
select tests.rejects('HA29 [-] (AT7) … cannot change their own household role',
  $q$ update public.persons set household_role = 'head' where id = tests.person('Member1') $q$);
select tests.rejects('HA30 [-] (AT7) … and cannot add a link',
  $q$ insert into public.person_relationships (organization_id, person_id, related_name, kind)
      values (tests.org('org1'), tests.person('Member1'), 'X', 'relative') $q$);
select tests.login('org2_admin');
select tests.row_count('HA31 [-] (AT7) another church sees no link of org1',
  $q$ select 1 from public.person_relationships $q$, 0);
select tests.anon();
select tests.sees_nothing('HA32 [-] anon reads no family link', $q$ select 1 from public.person_relationships $q$);
select tests.rejects('HA33 [-] anon cannot search persons', $q$ select 1 from public.search_persons(tests.org('org1'), 'alpha') $q$);
select tests.rejects('HA34 [-] anon cannot list households', $q$ select 1 from public.search_households(tests.org('org1')) $q$);

select tests.login('org1_admin');
select tests.row_count('HA35 [+] a transfer takes the person''s links along',
  $q$ select public.transfer_member(tests.member('Alpha'), tests.branch('B2')) $q$, 1);
select tests.owner();
select tests.row_count('HA36 [+] … they are now filed in B2',
  $q$ select 1 from public.person_relationships r where r.person_id = tests.person('Alpha') and r.branch_id = tests.branch('B2') $q$, 2);
rollback;
