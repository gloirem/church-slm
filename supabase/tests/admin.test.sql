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

\echo == AF. Personal space and the 7.5 roles
begin;
select tests.login('member1');
select tests.row_count('AF01 [+] a member reads their own personal space',
  $q$ select 1 where jsonb_typeof(public.my_workspace(tests.org('org1')) -> 'roles') = 'array' $q$, 1);
select tests.login('org2_admin');
select tests.rejects('AF02 [-] … never another church''s', $q$ select public.my_workspace(tests.org('org1')) $q$);
select tests.anon();
select tests.rejects('AF03 [-] … nor anonymously', $q$ select public.my_workspace(tests.org('org1')) $q$);
select tests.owner();
select tests.row_count('AF04 [+] the three 7.5 roles exist as system roles',
  $q$ select 1 from public.roles where is_system and code in ('associate_pastor', 'department_leader', 'team_member') $q$, 3);
select tests.row_count('AF05 [-] the associate pastor reads no interview of others and no pay',
  $q$ select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id
      where r.code = 'associate_pastor' and rp.permission_code in ('care.interviews.all', 'hr.payroll', 'hr.approve', 'finance.approve') $q$, 0);
select tests.row_count('AF06 [-] a team member sees no member record',
  $q$ select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id
      where r.code in ('team_member', 'department_leader') and rp.permission_code like 'persons.%' $q$, 0);
select tests.login('org1_admin');
select tests.affects('AF07 [+] the church administrator makes member1 department leader in a local church',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by)
      select tests.org('org1'), tests.uid('member1'), r.id, 'branch', b.id, tests.uid('org1_admin')
      from public.roles r, public.branches b where r.code = 'department_leader' and b.organization_id = tests.org('org1') and b.is_headquarters $q$, 1);
select tests.login('member1');
select tests.row_count('AF08 [+] member1''s personal space now shows the role',
  $q$ select 1 from jsonb_array_elements(public.my_workspace(tests.org('org1')) -> 'roles') r where r ->> 'code' = 'department_leader' $q$, 1);
rollback;

\echo == AG. To do today and first steps
begin;
select tests.care_setup();
select tests.login('member1');
select tests.row_count('AG01 [+] a member reads their own to-do list (nothing to act on)',
  $q$ select 1 from (select public.my_todo(tests.org('org1')) j) x
      where (j ->> 'interviews_due')::int = 0 and (j ->> 'applications')::int = 0 and jsonb_typeof(j -> 'facts') = 'object' $q$, 1);
select tests.login('org2_admin');
select tests.rejects('AG02 [-] … never another church''s', $q$ select public.my_todo(tests.org('org1')) $q$);
select tests.anon();
select tests.rejects('AG03 [-] … nor anonymously', $q$ select public.my_todo(tests.org('org1')) $q$);
select tests.login('org1_admin');
select tests.row_count('AG04 [-] an administrator is never told about interview follow-ups',
  $q$ select 1 where (public.my_todo(tests.org('org1')) ->> 'interviews_due')::int = 0 $q$, 1);
rollback;
