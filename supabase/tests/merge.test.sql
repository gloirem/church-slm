-- CHURCH OS · Duplicates: suggestions, merging people and families, "two different people".

\echo
\echo == DU. Duplicates
begin;
select tests.membership_setup();
select tests.owner();
insert into public.households (organization_id, branch_id, name) values
  (tests.org('org1'), tests.branch('B1'), 'Famille KITENGE Mahibwe Gilbert'),
  (tests.org('org1'), tests.branch('B1'), 'Famille Kitenge Maibwe Gilbert');
insert into public.persons (organization_id, primary_branch_id, person_type, first_name, last_name, phone, household_id, household_role) values
  (tests.org('org1'), tests.branch('B1'), 'member',  'Gilbert', 'Kitenge', '+243 994 359 899', tests.household('Famille KITENGE Mahibwe Gilbert'), 'head'),
  (tests.org('org1'), tests.branch('B1'), 'contact', 'Daphnis', 'Malak',   null, tests.household('Famille KITENGE Mahibwe Gilbert'), 'child'),
  (tests.org('org1'), tests.branch('B1'), 'contact', 'Daphnis', 'MALAK',   null, tests.household('Famille Kitenge Maibwe Gilbert'), 'child'),
  (tests.org('org1'), tests.branch('B1'), 'visitor', 'Francine', 'Mbuyi',  '+243 972 165 839', null, null),
  (tests.org('org1'), tests.branch('B1'), 'member',  'Francine', 'MBUYI',  '+243972165839', null, null),
  (tests.org('org1'), tests.branch('B1'), 'member',  'Elie', 'Mutombo',    null, null, null);
insert into public.members (organization_id, person_id, branch_id, status)
  select tests.org('org1'), id, tests.branch('B1'), 'active' from public.persons
   where (first_name, last_name) in (('Francine', 'MBUYI'), ('Elie', 'Mutombo'), ('Gilbert', 'Kitenge'));
insert into public.consent_records (organization_id, person_id, purpose, status, captured_via, policy_version)
  select tests.org('org1'), id, 'membership_processing', 'granted', 'paper_form', 'test-1' from public.persons where first_name = 'Francine' and last_name = 'Mbuyi';

create temp table ids as
  select (select id from public.persons where first_name = 'Daphnis' and last_name = 'Malak') as daph_a,
         (select id from public.persons where first_name = 'Daphnis' and last_name = 'MALAK') as daph_b,
         (select id from public.persons where last_name = 'Mbuyi') as fran_visitor,
         (select id from public.persons where last_name = 'MBUYI') as fran_member,
         (select id from public.persons where last_name = 'Mutombo') as elie,
         (select id from public.persons where last_name = 'Beta') as beta,
         tests.household('Famille KITENGE Mahibwe Gilbert') as fam_keep,
         tests.household('Famille Kitenge Maibwe Gilbert') as fam_drop;
grant select on ids to authenticated;

select tests.login('org1_admin');
select tests.row_count('DU01 [+] the two spellings of one family are suggested',
  $q$ select 1 from public.duplicate_candidates(tests.org('org1')) c, ids
       where c.kind = 'household' and least(fam_keep, fam_drop) = c.first_id and greatest(fam_keep, fam_drop) = c.second_id $q$, 1);
select tests.row_count('DU02 [+] a visitor and a member with the same phone are suggested',
  $q$ select 1 from public.duplicate_candidates(tests.org('org1')) c, ids
       where c.kind = 'person' and c.reason = 'phone' and least(fran_visitor, fran_member) = c.first_id and greatest(fran_visitor, fran_member) = c.second_id $q$, 1);
select tests.row_count('DU03 [+] the same child entered twice is suggested',
  $q$ select 1 from public.duplicate_candidates(tests.org('org1')) c, ids
       where c.kind = 'person' and least(daph_a, daph_b) = c.first_id and greatest(daph_a, daph_b) = c.second_id $q$, 1);

select tests.login('member1');
select tests.rejects('DU04 [-] a member cannot merge records',
  $q$ select public.merge_persons((select fran_member from ids), (select fran_visitor from ids)) $q$);
select tests.login('org2_admin');
select tests.rejects('DU05 [-] another church cannot merge these records',
  $q$ select public.merge_households((select fam_keep from ids), (select fam_drop from ids)) $q$);

select tests.login('org1_admin');
select tests.row_count('DU06 [+] merging two families brings everyone into the kept one',
  $q$ select 1 where (public.merge_households((select fam_keep from ids), (select fam_drop from ids)) ->> 'moved')::int = 1 $q$, 1);
select tests.row_count('DU07 [+] … and archives the other family',
  $q$ select 1 from public.households where id = (select fam_drop from ids) and archived_at is not null $q$, 1);
select tests.affects('DU08 [+] a visitor and a member with the same phone are merged into the member',
  $q$ select public.merge_persons((select fran_member from ids), (select fran_visitor from ids)) $q$, 1);
select tests.row_count('DU09 [+] … and the visitor record is archived',
  $q$ select 1 from public.persons where id = (select fran_visitor from ids) and archived_at is not null $q$, 1);
select tests.affects('DU10 [+] merging a member into a visitor moves the member record',
  $q$ select public.merge_persons((select beta from ids), (select elie from ids)) $q$, 1);
select tests.row_count('DU11 [+] … the kept person is now the member, in the member''s church',
  $q$ select 1 from public.members m join public.persons p on p.id = m.person_id
       where p.id = (select beta from ids) and p.person_type = 'member' and p.primary_branch_id = m.branch_id $q$, 1);
select tests.rejects('DU12 [-] an archived record cannot be merged again',
  $q$ select public.merge_persons((select fran_member from ids), (select fran_visitor from ids)) $q$, '22023');
select tests.row_count('DU13 [+] the merges are logged',
  $q$ select 1 from public.person_merges where organization_id = tests.org('org1') $q$, 3);
select tests.affects('DU14 [+] two people can be marked as different',
  $q$ select public.dismiss_duplicate('person', (select daph_a from ids), (select daph_b from ids)) $q$, 1);
select tests.row_count('DU15 [-] … and are no longer suggested',
  $q$ select 1 from public.duplicate_candidates(tests.org('org1')) c, ids where c.first_id = least(daph_a, daph_b) and c.second_id = greatest(daph_a, daph_b) $q$, 0);
select tests.login('member1');
select tests.sees_nothing('DU16 [-] a member does not see the merge log', $q$ select 1 from public.person_merges $q$);
rollback;
