-- TEST ONLY. Fixtures for membership.test.sql. tests.membership_setup() adds,
-- inside the calling transaction (rolled back with it):
--   households  org1/B1 "Famille Alpha" (Alpha in it) · org2/C1 "Gamma household"
--   members     org1: Alpha (B1, active, M00001), Member1 (B1, active, M00002)
--               org2: Gamma (C1, active, M00001)
--   person Beta (B2) stays a visitor; Delta (C2) stays a plain person.

create function tests.member(p_last_name text) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.id from public.members m join public.persons p on p.id = m.person_id where p.last_name = p_last_name $$;
create function tests.household(p_name text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.households where name = p_name $$;

create function tests.membership_setup() returns void language plpgsql as $fn$
declare
  o1 uuid := tests.org('org1');
  o2 uuid := tests.org('org2');
begin
  insert into public.households (organization_id, branch_id, name) values
    (o1, tests.branch('B1'), 'Famille Alpha'),
    (o2, tests.branch('C1'), 'Gamma household');
  update public.persons set household_id = tests.household('Famille Alpha') where last_name = 'Alpha';

  insert into public.members (organization_id, person_id, branch_id, status, joined_on) values
    (o1, tests.person('Alpha'),   tests.branch('B1'), 'active', date '2026-01-10'),
    (o1, tests.person('Member1'), tests.branch('B1'), 'active', null),
    (o2, tests.person('Gamma'),   tests.branch('C1'), 'active', null);
end $fn$;

grant execute on all functions in schema tests to anon, authenticated;
