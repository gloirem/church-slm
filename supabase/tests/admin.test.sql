-- CHURCH OS · Administration screens (as in SLM App v7.5): the church's pastors
-- list, a custom role made from the screen, and a role given to an existing
-- account. The general rules on roles are tested in rls.test.sql.

\echo
\echo == AD. Administration
begin;
select tests.care_setup();
select tests.login('org1_admin');
select tests.affects('AD01 [+] the church administrator adds a pastor to the list',
  $q$ insert into public.church_pastors (organization_id, name) values (tests.org('org1'), 'Pasteur Samuel') $q$, 1);
select tests.rejects('AD02 [-] … not twice under the same name',
  $q$ insert into public.church_pastors (organization_id, name) values (tests.org('org1'), ' pasteur samuel ') $q$, '23505');
select tests.login('b1_admin');
select tests.rejects('AD03 [-] a branch administrator cannot change the church''s list',
  $q$ insert into public.church_pastors (organization_id, name) values (tests.org('org1'), 'Pasteur X') $q$);
select tests.login('delegate');
select tests.row_count('AD04 [+] the interview form offers the pastors of the list',
  $q$ select 1 from public.interview_counselors(tests.org('org1')) where name = 'Pasteur Samuel' $q$, 1);
select tests.login('org2_admin');
select tests.sees_nothing('AD05 [-] another church does not see the list', $q$ select 1 from public.church_pastors $q$);

select tests.login('org1_admin');
select tests.affects('AD06 [+] the church administrator creates a role of the church',
  $q$ insert into public.roles (organization_id, code, name, is_system, max_scope)
      values (tests.org('org1'), 'secretariat_accueil', '{"fr":"Secrétariat d''accueil","en":"Front desk"}', false, 'organization') $q$, 1);
select tests.affects('AD07 [+] … with a permission the administrator holds',
  $q$ insert into public.role_permissions (role_id, organization_id, permission_code)
      select id, tests.org('org1'), 'persons.view' from public.roles where code = 'secretariat_accueil' $q$, 1);
select tests.rejects('AD08 [-] … never one the administrator does not hold',
  $q$ insert into public.role_permissions (role_id, organization_id, permission_code)
      select id, tests.org('org1'), 'care.interviews.all' from public.roles where code = 'secretariat_accueil' $q$);
select tests.affects('AD09 [+] the role is given straight to an account that exists (member1)',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      select tests.org('org1'), tests.uid('member1'), id, 'organization', tests.uid('org1_admin') from public.roles where code = 'secretariat_accueil' $q$, 1);
select tests.rejects('AD10 [-] nobody gives a role to themself',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      select tests.org('org1'), tests.uid('org1_admin'), id, 'organization', tests.uid('org1_admin') from public.roles where code = 'secretariat_accueil' $q$);
select tests.login('member1');
select tests.row_count('AD11 [+] member1 now sees people through the new role',
  $q$ select 1 from public.persons where last_name = 'Alpha' $q$, 1);
rollback;

\echo == AE. Accounts and local churches
begin;
select tests.login('org1_admin');
select tests.row_count('AE01 [+] the church administrator sees the church''s logins, members included',
  $q$ select 1 from jsonb_array_elements(public.admin_accounts(tests.org('org1'))) a where a ->> 'profile_id' = tests.uid('member1')::text $q$, 1);
select tests.login('member1');
select tests.rejects('AE02 [-] a member cannot list the accounts', $q$ select public.admin_accounts(tests.org('org1')) $q$);
select tests.login('org2_admin');
select tests.rejects('AE03 [-] another church cannot list them', $q$ select public.admin_accounts(tests.org('org1')) $q$);
select tests.login('org1_admin');
select tests.affects('AE04 [+] the church administrator fills in a local church''s pastor and phone',
  $q$ update public.branches set pastor_name = 'Pasteur Samuel', phone = '0990000000' where organization_id = tests.org('org1') and is_headquarters $q$, 1);
select tests.login('b1_admin');
select tests.affects('AE05 [-] a branch administrator cannot change it', $q$ update public.branches set phone = '1' where organization_id = tests.org('org1') $q$, 0);
rollback;
