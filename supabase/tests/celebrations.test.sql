-- CHURCH OS · Célébrations: birthdays, wedding and baptism anniversaries.
-- Fixtures as in membership.test.sql (Alpha and Member1 members in B1,
-- Beta a visitor in B2, Gamma a member of org2). "Today" is the church's day.

\echo
\echo == CE. Upcoming celebrations
begin;
select tests.membership_setup();
select tests.owner();
create function pg_temp.today1() returns date language sql stable as $$
  select (now() at time zone o.timezone)::date from public.organizations o where o.id = tests.org('org1') $$;
update public.persons set date_of_birth = pg_temp.today1() - interval '30 years' where last_name = 'Alpha';
update public.persons set date_of_birth = pg_temp.today1() + 10 - interval '40 years',
                          married_on    = pg_temp.today1() + 5 - interval '10 years' where last_name = 'Member1';
update public.persons set married_on    = pg_temp.today1() + 5 - interval '10 years' where last_name = 'Alpha';
update public.persons set date_of_birth = pg_temp.today1() + 2 - interval '20 years' where last_name = 'Beta';
update public.persons set date_of_birth = pg_temp.today1() - interval '25 years' where last_name = 'Gamma';
insert into public.person_relationships (organization_id, branch_id, person_id, related_person_id, kind)
values (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), tests.person('Member1'), 'spouse');
insert into public.baptisms (organization_id, branch_id, person_id, baptized_on)
values (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), pg_temp.today1() + 3 - interval '2 years');

select tests.login('b1_admin');
select tests.row_count('CE01 [+] the B1 administrator sees 4 celebrations in 30 days: 2 birthdays, 1 wedding, 1 baptism',
  $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 30) $q$, 4);
select tests.row_count('CE02 [+] … the linked couple appears once, with the partner''s name and 10 years',
  $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 30)
      where kind = 'wedding' and years = 10 and partner_name is not null $q$, 1);
select tests.row_count('CE03 [+] … Alpha turns 30 today, Member1 40 in 10 days, Alpha''s baptism is 2 years old',
  $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 30)
      where (kind, last_name, years) in (('birthday', 'Alpha', 30), ('birthday', 'Member1', 40), ('baptism', 'Alpha', 2)) $q$, 3);
select tests.row_count('CE04 [+] today only: Alpha''s birthday',
  $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 0) where kind = 'birthday' and last_name = 'Alpha' $q$, 1);
select tests.row_count('CE05 [-] … and nothing else today',
  $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 0) $q$, 1);
select tests.row_count('CE06 [-] a B1 administrator does not see Beta (B2)',
  $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 366) where last_name = 'Beta' $q$, 0);
select tests.login('org1_admin');
select tests.row_count('CE07 [+] the church administrator also sees Beta: 5 celebrations',
  $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 30) $q$, 5);
select tests.row_count('CE08 [-] … never another church''s people',
  $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 366) where last_name = 'Gamma' $q$, 0);
select tests.login('member1');
select tests.rejects('CE09 [-] a member without people access cannot list celebrations',
  $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 30) $q$);
select tests.rejects('CE10 [-] a member cannot change their own wedding date',
  $q$ update public.persons set married_on = date '2001-01-01' where id = tests.person('Member1') $q$);
select tests.anon();
select tests.rejects('CE11 [-] not signed in: refused', $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 30) $q$);
select tests.login('org2_admin');
select tests.rejects('CE12 [-] another church''s administrator cannot list ours',
  $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 30) $q$);
select tests.login('b1_admin');
select tests.affects('CE13 [+] staff with persons.edit can set a wedding date',
  $q$ update public.persons set married_on = date '2001-06-01' where id = tests.person('Member1') $q$, 1);
select tests.owner();
update public.persons set married_on = pg_temp.today1() + 5 - interval '10 years' where last_name = 'Member1';
update public.members set status = 'moved' where id = tests.member('Member1');
select tests.login('b1_admin');
select tests.row_count('CE14 [-] a member who moved away is left out (Member1''s birthday gone; Alpha keeps the wedding)',
  $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 30) where last_name = 'Member1' $q$, 0);
select tests.row_count('CE15 [+] … Alpha''s wedding still shows',
  $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 30) where kind = 'wedding' and last_name = 'Alpha' $q$, 1);
select tests.owner();
select tests.row_count('CE16 [+] 29 February falls on the 28th in other years, and on the 29th in leap years',
  $q$ select 1 where app.next_anniversary(date '2000-02-29', date '2027-01-01') = date '2027-02-28'
                 and app.next_anniversary(date '2000-02-29', date '2028-01-01') = date '2028-02-29'
                 and app.next_anniversary(date '1990-03-10', date '2027-03-11') = date '2028-03-10' $q$, 1);
rollback;
