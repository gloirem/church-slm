-- RLS and access-control tests (design §8). Run through run.sh.
--
-- Conventions
--   * Every assertion is ONE line starting with `select tests.<assertion>(`;
--     run.sh counts those lines and fails if any did not produce a result.
--   * Each block is a transaction that is rolled back, so blocks are independent.
--   * tests.login('x') switches to the API role `authenticated` with x's JWT;
--     tests.anon() to `anon`. Statements under test run under that role.
--     tests.owner() (fixture changes inside a block) is used only where noted.
--   * Each negative test has a positive counterpart, so nothing passes merely
--     because everybody is denied.

\echo
\echo == A. Coverage: every table protected (design §8 test 32)
select tests.row_count('A01 every public table has RLS enabled',
  $q$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity $q$, 0);
select tests.row_count('A02 every public table has at least one policy',
  $q$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')
        and not exists (select 1 from pg_policy p where p.polrelid = c.oid) $q$, 0);
select tests.row_count('A03 the schema has the 322 expected tables (10 of the worship department + 1 of the phones that ring + 1 of the pastor''s calls + 1 of the corrected notes + 1 of the account requests + 4 of the pastoral follow-up + 1 of the leadership''s notes + 5 of the social tools + 3 of the evangelism tools + 3 of the people tools + 2 of the finance detail + 7 of the assets and their upkeep + 5 of the activities calendar + 2 of the finance desk + 1 of the website''s membership form + 3 of the couples + 1 of mobile money + 2 of Mon service + 1 of the Bible app + 3 of the phone sign-in + 1 of the recycle bin + 5 of the social department completed + 1 of the appointments + 1 of appearance + 1 of event posters + 2 of the duplicates tool + 1 of the pastors list + 1 of the 7.5 comments + 1 of the 7.5 interviews + 1 of the 7.5 import + 20 of Division 12 + 8 of Division 08 + 7 of Division 09 + 30 of Division 05 + 27 of Division 10 + 19 of Division 14 + 13 of the social department + 12 of Division 06 + 15 of Division 07 + 19 Phase 1 + 11 Phase 2 + website_sections + 10 of Division 01 + 14 of Division 04 + 15 of Division 02 + 19 of Division 03 + 10 of Division 13)',
  $q$ select 1 from pg_tables where schemaname = 'public' $q$, 322);
-- Phase 2 opened the public website to anon. A04-A06 pin down exactly how far:
-- SELECT only, on the ten public-content tables only (nine of Phase 2 plus
-- website_sections), through one policy each.
select tests.row_count('A04 every policy is for authenticated only, except <table>_public_select (SELECT, anon+authenticated) on the 10 public-content tables',
  $q$ select 1 from pg_policies where schemaname = 'public'
      and not (roles::text[] = array['authenticated']
               or (roles::text[] = array['anon', 'authenticated'] and cmd = 'SELECT'
                   and policyname = tablename || '_public_select'
                   and tablename = any (tests.public_content_tables()))) $q$, 0);
select tests.row_count('A04b exactly 10 policies name anon',
  $q$ select 1 from pg_policies where schemaname = 'public' and 'anon' = any (roles::text[]) $q$, 10);
select tests.row_count('A05 anon holds no privilege on any public table except SELECT on the 10 public-content tables',
  $q$ select 1 from information_schema.role_table_grants
      where table_schema = 'public' and grantee in ('anon', 'PUBLIC')
        and not (grantee = 'anon' and privilege_type = 'SELECT' and table_name = any (tests.public_content_tables())) $q$, 0);
select tests.row_count('A05b anon holds no privilege at all on contact_inquiries, content_revisions or any Phase 1 table (column grants included)',
  $q$ select 1 from information_schema.column_privileges
      where table_schema = 'public' and grantee in ('anon', 'PUBLIC')
        and table_name <> all (tests.public_content_tables()) $q$, 0);
select tests.row_count('A06 anon can execute exactly thirty functions: request_password_mail, request_account, public_member_form, submit_membership_request, bible_names, bible_confirm, invitation_state, bible_member, bible_sync, phone_login, invitation_phone, interview_times_taken, book_interview_public, app_appearance, site_feed, resolve_organization, submit_contact_inquiry, public_branches, app.public_org_ids, public_campaign_form, submit_gospel_response, academy_public_catalogue, submit_academy_application, academy_verify_certificate, comm_unsubscribe, ev_public_registration, ev_register_public, ev_ticket, ev_cancel_ticket, ev_rate',
  $q$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'app') and has_function_privilege('anon', p.oid, 'execute')
        and p.proname not in ('request_password_mail', 'request_account', 'public_member_form', 'submit_membership_request', 'bible_names', 'bible_confirm', 'invitation_state', 'bible_member', 'bible_sync', 'phone_login', 'invitation_phone', 'interview_times_taken', 'book_interview_public', 'app_appearance', 'site_feed', 'resolve_organization', 'submit_contact_inquiry', 'public_branches', 'public_org_ids', 'public_campaign_form', 'submit_gospel_response', 'academy_public_catalogue', 'submit_academy_application', 'academy_verify_certificate', 'comm_unsubscribe', 'ev_public_registration', 'ev_register_public', 'ev_ticket', 'ev_cancel_ticket', 'ev_rate') $q$, 0);
select tests.row_count('A06b … and those thirty exist and are executable by anon',
  $q$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'app') and has_function_privilege('anon', p.oid, 'execute') $q$, 30);
select tests.row_count('A07 every SECURITY DEFINER function pins search_path',
  $q$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'app') and p.prosecdef
        and not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') $q$, 0);
select tests.row_count('A08 no view in public (a view could bypass RLS)',
  $q$ select 1 from pg_views where schemaname = 'public' $q$, 0);
select tests.row_count('A09 authenticated cannot UPDATE/DELETE/INSERT audit_logs, access_logs or content_revisions by privilege',
  $q$ select 1 from information_schema.role_table_grants
      where table_schema = 'public' and table_name in ('audit_logs', 'access_logs', 'content_revisions')
        and grantee = 'authenticated' and privilege_type <> 'SELECT' $q$, 0);
select tests.row_count('A10 authenticated holds only SELECT and UPDATE on contact_inquiries (no INSERT, no DELETE)',
  $q$ select 1 from information_schema.role_table_grants
      where table_schema = 'public' and table_name = 'contact_inquiries'
        and grantee = 'authenticated' and privilege_type not in ('SELECT', 'UPDATE') $q$, 0);
select tests.row_count('A11 no API role may DELETE or TRUNCATE workflow content, media or homepage sections',
  $q$ select 1 from information_schema.role_table_grants
      where table_schema = 'public' and grantee in ('anon', 'authenticated')
        and table_name in ('website_pages', 'sermon_series', 'sermons', 'announcements', 'events', 'media_assets', 'website_sections')
        and privilege_type in ('DELETE', 'TRUNCATE') $q$, 0);
select tests.row_count('A12 every table with organization_id has the tenant-lock trigger (append-only logs excepted)',
  $q$ select c.table_name from information_schema.columns c
      where c.table_schema = 'public' and c.column_name = 'organization_id'
        and c.table_name not in ('audit_logs', 'access_logs', 'consent_records', 'content_revisions',
                                 'role_permissions', 'role_assignments')
        and not exists (select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                        where t.tgrelid = ('public.' || c.table_name)::regclass and p.proname = 'lock_tenant_key') $q$, 0);
select tests.row_count('A13 every Phase 2 table that can change is audited',
  $q$ select t from unnest(tests.public_content_tables() || array['contact_inquiries']) t
      where not exists (select 1 from pg_trigger g join pg_proc p on p.oid = g.tgfoid
                        where g.tgrelid = ('public.' || t)::regclass and p.proname = 'audit') $q$, 0);

\echo
\echo == B. Cross-organization isolation (tests 1-3)
begin;
select tests.login('org1_admin');
select tests.row_count('B01 [+] org1 admin sees the 3 persons of org1', $q$ select 1 from public.persons $q$, 3);
select tests.row_count('B02 [-] org1 admin reads an org2 person by known id: 0 rows',
  $q$ select 1 from public.persons where id = tests.person('Gamma') $q$, 0);
select tests.row_count('B03 [-] org1 admin sees no org2 branch, setting, consent, role assignment, subscription',
  $q$ select 1 from public.branches where organization_id = tests.org('org2')
      union all select 1 from public.settings where organization_id = tests.org('org2')
      union all select 1 from public.consent_records where organization_id = tests.org('org2')
      union all select 1 from public.role_assignments where organization_id = tests.org('org2')
      union all select 1 from public.organization_subscriptions where organization_id = tests.org('org2') $q$, 0);
select tests.row_count('B04 [+] org1 admin sees exactly one organization: its own',
  $q$ select 1 from public.organizations $q$, 1);
select tests.rejects('B05 [-] org1 admin inserts a person into org2',
  $q$ insert into public.persons (organization_id, primary_branch_id, first_name, last_name)
      values (tests.org('org2'), tests.branch('C1'), 'X', 'Intruder') $q$);
select tests.rejects('B06 [-] org1 admin inserts an org1 person pointing at an org2 branch',
  $q$ insert into public.persons (organization_id, primary_branch_id, first_name, last_name)
      values (tests.org('org1'), tests.branch('C1'), 'X', 'Intruder') $q$);
select tests.affects('B07 [-] org1 admin updates an org2 person: 0 rows',
  $q$ update public.persons set first_name = 'Hacked' where id = tests.person('Gamma') $q$, 0);
select tests.rejects('B08 [-] org1 admin writes an org2 setting',
  $q$ insert into public.settings (organization_id, key, value) values (tests.org('org2'), 'test.x', '1') $q$);
select tests.affects('B09 [+] org1 admin creates a person in org1 / B2',
  $q$ insert into public.persons (organization_id, primary_branch_id, first_name, last_name)
      values (tests.org('org1'), tests.branch('B2'), 'New', 'Person') $q$, 1);
select tests.rejects('B10 [-] org1 admin moves a person to another organization (tenant key immutable)',
  $q$ update public.persons set organization_id = tests.org('org2'), primary_branch_id = tests.branch('C1')
      where id = tests.person('Alpha') $q$);
select tests.affects('B11 [-] org1 admin renames org2: 0 rows',
  $q$ update public.organizations set name = 'Hacked' where id = tests.org('org2') $q$, 0);
select tests.affects('B12 [+] org1 admin renames its own organization',
  $q$ update public.organizations set name = 'Test Church One (renamed)' where id = tests.org('org1') $q$, 1);
select tests.rejects('B13 [-] org1 admin changes its own organization status/slug (platform-only columns)',
  $q$ update public.organizations set slug = 'stolen' where id = tests.org('org1') $q$);
select tests.owner();   -- constraint test, RLS not involved: run as owner so the FK itself is what refuses
select tests.rejects('B14 [-] (owner, no RLS) child row referencing another tenant''s parent: composite FK',
  $q$ insert into public.persons (organization_id, primary_branch_id, first_name, last_name)
      values (tests.org('org1'), tests.branch('C1'), 'X', 'Cross') $q$, '23503');
select tests.rejects('B15 [-] (owner, no RLS) role assignment scoped to another tenant''s branch: composite FK',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id)
      values (tests.org('org1'), tests.uid('outsider'), tests.role('branch_administrator'), 'branch', tests.branch('C1')) $q$, '23503');
rollback;

\echo
\echo == C. Branch and region scope (tests 4-5)
begin;
select tests.login('b1_admin');
select tests.row_count('C01 [+] B1 admin sees the 2 persons of B1', $q$ select 1 from public.persons $q$, 2);
select tests.row_count('C02 [-] B1 admin reads a B2 person by id: 0 rows',
  $q$ select 1 from public.persons where id = tests.person('Beta') $q$, 0);
select tests.affects('C03 [+] B1 admin edits a B1 person',
  $q$ update public.persons set phone = '111' where id = tests.person('Alpha') $q$, 1);
select tests.rejects('C04 [-] B1 admin moves a B1 person to B2 (WITH CHECK)',
  $q$ update public.persons set primary_branch_id = tests.branch('B2') where id = tests.person('Alpha') $q$);
select tests.rejects('C05 [-] B1 admin creates a person in B2',
  $q$ insert into public.persons (organization_id, primary_branch_id, first_name, last_name)
      values (tests.org('org1'), tests.branch('B2'), 'X', 'Intruder') $q$);
select tests.affects('C06 [-] B1 admin edits a B2 person: 0 rows',
  $q$ update public.persons set phone = '999' where id = tests.person('Beta') $q$, 0);
select tests.affects('C07 [+] B1 admin creates a person in B1',
  $q$ insert into public.persons (organization_id, primary_branch_id, first_name, last_name)
      values (tests.org('org1'), tests.branch('B1'), 'New', 'InB1') $q$, 1);
select tests.row_count('C08 [+/-] B1 admin reads the B1 setting only (not B2, not organization-wide)',
  $q$ select 1 from public.settings $q$, 1);
select tests.rejects('C09 [-] B1 admin writes an organization-wide setting',
  $q$ insert into public.settings (organization_id, key, value) values (tests.org('org1'), 'test.y', '1') $q$);
select tests.affects('C10 [-] B1 admin moves its setting to B2 (WITH CHECK)',
  $q$ update public.settings set value = '"x"' where branch_id = tests.branch('B2') $q$, 0);
select tests.rejects('C11 [-] B1 admin re-points its own setting at B2 (WITH CHECK)',
  $q$ update public.settings set branch_id = tests.branch('B2') where branch_id = tests.branch('B1') $q$);
select tests.row_count('C12 [+/-] B1 admin sees role assignments scoped to B1 only (5), none of B2 or organization scope',
  $q$ select 1 from public.role_assignments $q$, 5);
select tests.rejects('C13 [-] B1 admin (no structure.manage) edits its branch',
  $q$ insert into public.branches (organization_id, name, code) values (tests.org('org1'), 'Rogue', 'RG') $q$);
select tests.login('overseer');
select tests.row_count('C14 [+] regional overseer of R1 sees persons of B1 (a branch of the region)',
  $q$ select 1 from public.persons where id in (tests.person('Alpha'), tests.person('Member1')) $q$, 2);
select tests.row_count('C14b [-] regional overseer of R1 sees no person of B2 (outside the region)',
  $q$ select 1 from public.persons where primary_branch_id = tests.branch('B2') $q$, 0);
select tests.affects('C15 [-] regional overseer (view only) edits a B1 person: 0 rows',
  $q$ update public.persons set phone = '999' where id = tests.person('Alpha') $q$, 0);
select tests.login('org1_admin');
select tests.row_count('C16 [+] org1 admin reads all 3 settings of org1', $q$ select 1 from public.settings $q$, 3);
rollback;

\echo
\echo == D. Own record
begin;
select tests.login('member1');
select tests.row_count('D01 [+/-] a member sees exactly one person: themself',
  $q$ select last_name from public.persons where last_name = 'Member1'
      union all select last_name from public.persons where last_name <> 'Member1' $q$, 1);
select tests.affects('D02 [+] a member edits their own phone number',
  $q$ update public.persons set phone = '222' where id = tests.person('Member1') $q$, 1);
select tests.rejects('D03 [-] a member moves themself to another branch',
  $q$ update public.persons set primary_branch_id = tests.branch('B2') where id = tests.person('Member1') $q$);
select tests.rejects('D04 [-] a member unlinks / re-links the login on their record',
  $q$ update public.persons set profile_id = null where id = tests.person('Member1') $q$);
select tests.rejects('D05 [-] a member archives themself',
  $q$ update public.persons set archived_at = now() where id = tests.person('Member1') $q$);
select tests.row_count('D06 [-] a member sees no setting, no audit row, no access log',
  $q$ select 1 from public.settings union all select 1 from public.audit_logs union all select 1 from public.access_logs $q$, 0);
select tests.row_count('D07 [+/-] a member sees only their own role assignment',
  $q$ select 1 from public.role_assignments $q$, 1);
select tests.row_count('D08 [+] a member sees their organization and its branches (structure is org-wide)',
  $q$ select 1 from public.organizations union all select 1 from public.branches $q$, 3);
select tests.affects('D09 [+] a login edits its own display name',
  $q$ update public.profiles set display_name = 'Me' where id = tests.uid('member1') $q$, 1);
select tests.rejects('D10 [-] a login changes its own profile status (column not granted)',
  $q$ update public.profiles set status = 'active' where id = tests.uid('member1') $q$);
select tests.affects('D11 [-] a login edits somebody else''s profile: 0 rows',
  $q$ update public.profiles set display_name = 'Hacked' where id = tests.uid('org1_admin') $q$, 0);
select tests.row_count('D12 [-] a member sees no other login''s profile',
  $q$ select 1 from public.profiles where id <> tests.uid('member1') $q$, 0);
select tests.login('org1_admin');
select tests.row_count('D13 [+/-] org1 admin sees the 11 logins holding a role in org1, and no org2/platform login',
  $q$ select 1 from public.profiles $q$, 11);
rollback;

\echo
\echo == E. Privilege escalation through role assignments (test 26)
begin;
select tests.login('b1_admin');
select tests.rejects('E01 [-] a branch admin assigns itself Organization Administrator',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (tests.org('org1'), tests.uid('b1_admin'), tests.role('organization_administrator'), 'organization', tests.uid('b1_admin')) $q$);
select tests.rejects('E02 [-] a branch admin (no access.manage) assigns a role to somebody else',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by)
      values (tests.org('org1'), tests.uid('outsider'), tests.role('member'), 'branch', tests.branch('B1'), tests.uid('b1_admin')) $q$);
select tests.affects('E03 [-] a branch admin widens its own assignment (extend validity): 0 rows',
  $q$ update public.role_assignments set valid_to = now() + interval '10 years' where profile_id = tests.uid('b1_admin') $q$, 0);

select tests.login('org1_admin');
select tests.rejects('E04 [-] even the organization admin cannot assign a role to itself',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (tests.org('org1'), tests.uid('org1_admin'), tests.role('senior_pastor'), 'organization', tests.uid('org1_admin')) $q$);
select tests.affects('E05 [+] org1 admin grants Branch Administrator of B1 to another login',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by)
      values (tests.org('org1'), tests.uid('outsider'), tests.role('branch_administrator'), 'branch', tests.branch('B1'), tests.uid('org1_admin')) $q$, 1);
select tests.rejects('E06 [-] org1 admin grants a role while naming somebody else as grantor',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (tests.org('org1'), tests.uid('invitee'), tests.role('member'), 'organization', tests.uid('b1_admin')) $q$);
select tests.rejects('E07 [-] org1 admin grants a role in org2',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (tests.org('org2'), tests.uid('invitee'), tests.role('member'), 'organization', tests.uid('org1_admin')) $q$);
select tests.rejects('E08 [-] org1 admin creates a platform-scope assignment (test 27)',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (null, tests.uid('invitee'), tests.role('super_administrator'), 'platform', tests.uid('org1_admin')) $q$);
-- E09/E10 → 23514: the max_scope invariant trigger refuses before the policy is consulted.
select tests.rejects('E09 [-] org1 admin assigns the platform role at organization scope',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (tests.org('org1'), tests.uid('invitee'), tests.role('super_administrator'), 'organization', tests.uid('org1_admin')) $q$, '23514');
select tests.rejects('E10 [-] org1 admin assigns a branch-level role at organization scope (max_scope)',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (tests.org('org1'), tests.uid('invitee'), tests.role('branch_administrator'), 'organization', tests.uid('org1_admin')) $q$, '23514');
select tests.rejects('E11 [-] org1 admin rewrites the scope of an existing assignment (immutable)',
  $q$ update public.role_assignments set branch_id = tests.branch('B1') where profile_id = tests.uid('b2_admin') $q$);
select tests.rejects('E12 [-] org1 admin gives a church role to a platform staff login (accounts kept separate)',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (tests.org('org1'), tests.uid('platform'), tests.role('member'), 'organization', tests.uid('org1_admin')) $q$, '23514');
select tests.affects('E13 [+] org1 admin revokes the B2 admin',
  $q$ update public.role_assignments set revoked_at = now() where profile_id = tests.uid('b2_admin') $q$, 1);
select tests.rejects('E14 [-] a revocation cannot be undone',
  $q$ update public.role_assignments set revoked_at = null where profile_id = tests.uid('b2_admin') $q$);
select tests.rejects('E15 [-] nobody can delete assignment history (no privilege)',
  $q$ delete from public.role_assignments where profile_id = tests.uid('b2_admin') $q$);
select tests.login('b2_admin');
select tests.row_count('E16 [-] the revoked B2 admin sees no person on its very next query',
  $q$ select 1 from public.persons $q$, 0);

select tests.login('delegate');   -- holds access.manage + persons.view at B1 only
select tests.affects('E17 [+] a delegate grants its own (custom) role inside its branch',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by)
      values (tests.org('org1'), tests.uid('invitee'), tests.role('access_delegate'), 'branch', tests.branch('B1'), tests.uid('delegate')) $q$, 1);
select tests.rejects('E18 [-] a delegate grants a role holding permissions it lacks (Organization Administrator at B1)',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by)
      values (tests.org('org1'), tests.uid('invitee'), tests.role('organization_administrator'), 'branch', tests.branch('B1'), tests.uid('delegate')) $q$);
select tests.rejects('E19 [-] a delegate grants Branch Administrator at B1 (holds only part of its permissions)',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by)
      values (tests.org('org1'), tests.uid('capped'), tests.role('branch_administrator'), 'branch', tests.branch('B1'), tests.uid('delegate')) $q$);
select tests.rejects('E20 [-] a delegate grants its role in another branch (B2)',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by)
      values (tests.org('org1'), tests.uid('capped'), tests.role('access_delegate'), 'branch', tests.branch('B2'), tests.uid('delegate')) $q$);
select tests.rejects('E21 [-] a delegate grants a role at organization scope',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (tests.org('org1'), tests.uid('capped'), tests.role('member'), 'organization', tests.uid('delegate')) $q$);
select tests.affects('E22 [-] a delegate revokes the Organization Administrator: 0 rows',
  $q$ update public.role_assignments set revoked_at = now() where profile_id = tests.uid('org1_admin') $q$, 0);
select tests.affects('E23 [-] a delegate touches its own assignment: 0 rows',
  $q$ update public.role_assignments set valid_to = now() + interval '10 years' where profile_id = tests.uid('delegate') $q$, 0);
select tests.rejects('E24 [-] (test 28) an API user calls the internal grant resolver directly',
  $q$ select * from app.my_grants('persons.view') $q$);
rollback;

\echo
\echo == F. Custom roles (test 27)
begin;
select tests.login('org1_admin');
select tests.affects('F01 [+] org1 admin creates a custom role',
  $q$ insert into public.roles (organization_id, code, name, max_scope)
      values (tests.org('org1'), 'greeter', '{"en": "Greeter"}', 'branch') $q$, 1);
select tests.affects('F02 [+] org1 admin adds a permission it holds to the custom role',
  $q$ insert into public.role_permissions (role_id, organization_id, permission_code)
      values (tests.role('greeter'), tests.org('org1'), 'persons.view') $q$, 1);
-- 23514: the invariant trigger (BEFORE INSERT) refuses before the policy is even consulted.
select tests.rejects('F03 [-] org1 admin adds a platform permission to a custom role',
  $q$ insert into public.role_permissions (role_id, organization_id, permission_code)
      values (tests.role('greeter'), tests.org('org1'), 'platform.tenants.manage') $q$, '23514');
select tests.rejects('F04 [-] org1 admin creates a role flagged as system / without organization',
  $q$ insert into public.roles (organization_id, code, name, is_system, max_scope)
      values (null, 'fake_system', '{"en": "Fake"}', true, 'organization') $q$);
select tests.rejects('F05 [-] org1 admin creates a custom role with platform max_scope',
  $q$ insert into public.roles (organization_id, code, name, max_scope)
      values (tests.org('org1'), 'fake_platform', '{"en": "Fake"}', 'platform') $q$, '23514');
select tests.rejects('F06 [-] org1 admin creates a role in org2',
  $q$ insert into public.roles (organization_id, code, name, max_scope)
      values (tests.org('org2'), 'intruder', '{"en": "Intruder"}', 'branch') $q$);
select tests.affects('F07 [-] org1 admin edits a system role: 0 rows',
  $q$ update public.roles set max_scope = 'organization' where code = 'member' $q$, 0);
select tests.rejects('F08 [-] org1 admin adds a permission to a system role',
  $q$ insert into public.role_permissions (role_id, organization_id, permission_code)
      values (tests.role('member'), null, 'persons.view') $q$);
select tests.affects('F09 [-] org1 admin removes a permission from a system role: 0 rows',
  $q$ delete from public.role_permissions where role_id = tests.role('branch_administrator') $q$, 0);
select tests.row_count('F10 [+] system roles and their permissions are readable (read-only) by tenants',
  $q$ select 1 from public.roles where is_system and code = 'branch_administrator'
      union all select 1 from public.role_permissions where role_id = tests.role('branch_administrator') and permission_code = 'persons.view' $q$, 2);

select tests.login('rolemgr');    -- holds roles.manage + access.view at org1, nothing else
select tests.affects('F11 [+] a role manager adds a permission it holds (access.view) to a custom role',
  $q$ insert into public.role_permissions (role_id, organization_id, permission_code)
      values (tests.role('greeter'), tests.org('org1'), 'access.view') $q$, 1);
select tests.rejects('F12 [-] a role manager adds a permission it lacks (persons.export) to a custom role',
  $q$ insert into public.role_permissions (role_id, organization_id, permission_code)
      values (tests.role('greeter'), tests.org('org1'), 'persons.export') $q$);
select tests.rejects('F13 [-] a role manager widens ITS OWN role with a permission it lacks (access.manage)',
  $q$ insert into public.role_permissions (role_id, organization_id, permission_code)
      values (tests.role('role_manager'), tests.org('org1'), 'access.manage') $q$);
select tests.row_count('F14 [-] a role manager still sees no person', $q$ select 1 from public.persons $q$, 0);

select tests.login('delegate');
select tests.rejects('F15 [-] a login without roles.manage creates a custom role',
  $q$ insert into public.roles (organization_id, code, name, max_scope)
      values (tests.org('org1'), 'rogue', '{"en": "Rogue"}', 'branch') $q$);
select tests.rejects('F16 [-] a login without roles.manage adds a permission to its own role',
  $q$ insert into public.role_permissions (role_id, organization_id, permission_code)
      values (tests.role('access_delegate'), tests.org('org1'), 'persons.edit') $q$);

select tests.login('capped');     -- persons.view capped to branch scope, role assigned at organization scope
select tests.row_count('F17 [-] scope_ceiling: a permission capped at branch scope is not effective organization-wide',
  $q$ select 1 from public.persons $q$, 0);
rollback;

\echo
\echo == G. Platform Super Administrator: tenants and plans, no church content (test 13 analogue)
begin;
select tests.login('platform');
select tests.row_count('G01 [+] platform admin sees every organization (org1, org2, slm)',
  $q$ select 1 from public.organizations $q$, 3);
select tests.row_count('G02 [+] platform admin sees every subscription',
  $q$ select 1 from public.organization_subscriptions $q$, 3);
select tests.row_count('G03 [-] platform admin reads NO church content: persons, branches, regions, settings, consent, invitations, custom roles',
  $q$ select 1 from public.persons union all select 1 from public.branches union all select 1 from public.regions
      union all select 1 from public.settings union all select 1 from public.consent_records
      union all select 1 from public.invitations union all select 1 from public.roles where organization_id is not null $q$, 0);
select tests.row_count('G04 [-] platform admin reads no tenant role assignment and no tenant audit/access log',
  $q$ select 1 from public.role_assignments where organization_id is not null
      union all select 1 from public.audit_logs where organization_id is not null
      union all select 1 from public.access_logs where organization_id is not null $q$, 0);
select tests.row_count('G05 [+] platform admin reads platform-level audit events',
  $q$ select 1 from public.audit_logs where organization_id is null limit 1 $q$, 1);
select tests.affects('G06 [-] platform admin edits a church person: 0 rows',
  $q$ update public.persons set first_name = 'Hacked' $q$, 0);
-- 23514: the platform/church separation trigger refuses first; G08 shows the policy refuses too.
select tests.rejects('G07 [-] platform admin assigns itself Organization Administrator of org1',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (tests.org('org1'), tests.uid('platform'), tests.role('organization_administrator'), 'organization', tests.uid('platform')) $q$, '23514');
select tests.rejects('G08 [-] platform admin assigns a church role in org1 to another login',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (tests.org('org1'), tests.uid('outsider'), tests.role('organization_administrator'), 'organization', tests.uid('platform')) $q$);
select tests.rejects('G09 [-] platform admin invites an administrator into a church that already has one',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, token_hash, invited_by)
      values (tests.org('org1'), 'outsider@example.test', tests.role('organization_administrator'), 'organization', tests.sha('t-g09'), tests.uid('platform')) $q$);
select tests.affects('G10 [+] platform admin creates a new organization',
  $q$ insert into public.organizations (name, slug, default_locale, timezone, base_currency)
      values ('Test Church Three', 'org3', 'fr', 'Africa/Kinshasa', 'USD') $q$, 1);
select tests.affects('G11 [+] platform admin subscribes it to a plan',
  $q$ insert into public.organization_subscriptions (organization_id, plan_id, status)
      values (tests.org('org3'), tests.plan('essential'), 'trialing') $q$, 1);
select tests.affects('G12 [+] bootstrap: platform admin invites the FIRST Organization Administrator of the new church',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, token_hash, invited_by)
      values (tests.org('org3'), 'outsider@example.test', tests.role('organization_administrator'), 'organization', tests.sha('t-g12'), tests.uid('platform')) $q$, 1);
select tests.rejects('G13 [-] bootstrap is one-off: a second pending invitation is refused',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, token_hash, invited_by)
      values (tests.org('org3'), 'invitee@example.test', tests.role('organization_administrator'), 'organization', tests.sha('t-g13'), tests.uid('platform')) $q$);
select tests.rejects('G14 [-] bootstrap cannot hand out any other role',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, token_hash, invited_by)
      values (tests.org('slm'), 'invitee@example.test', tests.role('senior_pastor'), 'organization', tests.sha('t-g14'), tests.uid('platform')) $q$);
select tests.rejects('G15 [-] platform admin cannot redeem its own bootstrap invitation (wrong account + separation)',
  $q$ select public.accept_invitation('t-g12') $q$);
select tests.affects('G15b [+] platform admin grants a platform role to another (non-church) login',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (null, tests.uid('invitee'), tests.role('super_administrator'), 'platform', tests.uid('platform')) $q$, 1);
select tests.rejects('G15c [-] platform admin grants a platform role to a login that holds a church role (separation)',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (null, tests.uid('member1'), tests.role('super_administrator'), 'platform', tests.uid('platform')) $q$, '23514');
select tests.affects('G15d [-] platform admin cannot extend or alter its own platform assignment: 0 rows',
  $q$ update public.role_assignments set valid_to = now() + interval '10 years' where profile_id = tests.uid('platform') $q$, 0);
select tests.login('outsider');
select tests.affects('G16 [+] the invited person accepts and becomes Organization Administrator of the new church',
  $q$ select public.accept_invitation('t-g12') $q$, 1);
select tests.row_count('G17 [+] … and now sees that organization, and only that one',
  $q$ select 1 from public.organizations where slug = 'org3' union all select 1 from public.organizations where slug <> 'org3' $q$, 1);
select tests.affects('G18 [+] … and creates its headquarters branch',
  $q$ insert into public.branches (organization_id, name, code, is_headquarters) values (tests.org('org3'), 'HQ', 'HQ3', true) $q$, 1);

select tests.login('platform');
select tests.affects('G19 [+] platform admin edits a plan',
  $q$ update public.plans set sort_order = 11 where code = 'entry' $q$, 1);
select tests.affects('G20 [+] platform admin suspends org2',
  $q$ update public.organizations set status = 'suspended' where slug = 'org2' $q$, 1);
select tests.login('org2_admin');
select tests.row_count('G21 [-] users of a suspended organization see no person, branch or organization',
  $q$ select 1 from public.persons union all select 1 from public.branches union all select 1 from public.organizations $q$, 0);
select tests.login('org1_admin');
select tests.affects('G22 [-] a church admin edits a plan: 0 rows',
  $q$ update public.plans set sort_order = 99 where code = 'entry' $q$, 0);
select tests.rejects('G23 [-] a church admin gives its church another subscription',
  $q$ insert into public.organization_subscriptions (organization_id, plan_id, status)
      values (tests.org('org1'), tests.plan('network'), 'past_due') $q$);
select tests.affects('G24 [-] a church admin edits its own subscription: 0 rows',
  $q$ update public.organization_subscriptions set current_period_end = now() + interval '10 years'
      where organization_id = tests.org('org1') $q$, 0);
select tests.rejects('G25 [-] a church admin adds a module to its plan',
  $q$ insert into public.plan_modules (plan_id, module_code) values (tests.plan('entry'), 'finance') $q$);
select tests.rejects('G26 [-] a church admin creates an organization',
  $q$ insert into public.organizations (name, slug, default_locale, timezone, base_currency)
      values ('Rogue', 'rogue', 'fr', 'UTC', 'USD') $q$);
rollback;

\echo
\echo == H. Suspended profile, expired or revoked assignment, no assignment (test 29)
begin;
select tests.login('b1_admin');
select tests.row_count('H01 [+] control: an active Branch Administrator of B1 sees persons',
  $q$ select 1 from public.persons $q$, 2);
select tests.login('suspended');
select tests.report(tests.visible_rows_everywhere(tests.public_content_tables()) = 0,
  'H02 [-] a suspended profile reads 0 rows across ALL tables (public website content aside: it is public)',
  tests.visible_rows_everywhere(tests.public_content_tables()) || ' rows visible');
select tests.rejects('H03 [-] a suspended profile cannot write (person insert)',
  $q$ insert into public.persons (organization_id, primary_branch_id, first_name, last_name)
      values (tests.org('org1'), tests.branch('B1'), 'X', 'Y') $q$);
select tests.login('expired');
select tests.row_count('H04 [-] an expired assignment gives no person, organization, branch, setting or consent',
  $q$ select 1 from public.persons union all select 1 from public.organizations union all select 1 from public.branches
      union all select 1 from public.settings union all select 1 from public.consent_records $q$, 0);
select tests.rejects('H05 [-] an expired assignment cannot write',
  $q$ insert into public.persons (organization_id, primary_branch_id, first_name, last_name)
      values (tests.org('org1'), tests.branch('B1'), 'X', 'Y') $q$);
select tests.login('revoked');
select tests.row_count('H06 [-] a revoked assignment gives no person, organization, branch, setting or consent',
  $q$ select 1 from public.persons union all select 1 from public.organizations union all select 1 from public.branches
      union all select 1 from public.settings union all select 1 from public.consent_records $q$, 0);
select tests.login('outsider');
select tests.row_count('H07 [-] a signed-in user with no assignment sees no tenant data at all',
  $q$ select 1 from public.persons union all select 1 from public.organizations union all select 1 from public.branches
      union all select 1 from public.regions union all select 1 from public.settings union all select 1 from public.consent_records
      union all select 1 from public.role_assignments union all select 1 from public.invitations
      union all select 1 from public.organization_subscriptions union all select 1 from public.audit_logs
      union all select 1 from public.access_logs union all select 1 from public.roles where organization_id is not null $q$, 0);
select tests.owner();   -- fixture change inside the test: an assignment that starts tomorrow
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, valid_from)
values (tests.org('org1'), tests.uid('outsider'), tests.role('branch_administrator'), 'branch', tests.branch('B1'), now() + interval '1 day');
select tests.login('outsider');
select tests.row_count('H08 [-] an assignment that is not valid yet gives nothing',
  $q$ select 1 from public.persons union all select 1 from public.organizations $q$, 0);
rollback;

\echo
\echo == I. Audit log: trigger-fed and immutable (test 30)
begin;
select tests.login('b1_admin');
select tests.affects('I01 [+] (setup) B1 admin edits a person',
  $q$ update public.persons set phone = '333' where id = tests.person('Alpha') $q$, 1);
select tests.row_count('I02 [-] B1 admin (no audit.view) reads no audit row',
  $q$ select 1 from public.audit_logs $q$, 0);
select tests.login('org1_admin');
select tests.row_count('I03 [+] the edit is in the audit log: actor, table, row, changed column, old and new value',
  $q$ select 1 from public.audit_logs
      where table_name = 'persons' and action = 'UPDATE' and row_id = tests.person('Alpha')
        and actor_profile_id = tests.uid('b1_admin') and changed_columns = array['phone']
        and old_values = '{"phone": "000"}' and new_values = '{"phone": "333"}' $q$, 1);
select tests.row_count('I04 [-] org1 admin reads no audit row of org2 and no platform event',
  $q$ select 1 from public.audit_logs where organization_id is distinct from tests.org('org1') $q$, 0);
select tests.rejects('I05 [-] org1 admin updates an audit row',
  $q$ update public.audit_logs set actor_profile_id = null $q$);
select tests.rejects('I06 [-] org1 admin deletes audit rows',
  $q$ delete from public.audit_logs $q$);
select tests.rejects('I07 [-] org1 admin forges an audit row',
  $q$ insert into public.audit_logs (organization_id, action, table_name) values (tests.org('org1'), 'INSERT', 'forged') $q$);
select tests.rejects('I08 [-] org1 admin forges an access log row',
  $q$ insert into public.access_logs (organization_id, event) values (tests.org('org1'), 'login') $q$);
select tests.row_count('I09 [+/-] org1 admin reads org1 access logs only',
  $q$ select 1 from public.access_logs $q$, 1);
select tests.affects('I10 [+] (setup) org1 admin invites somebody',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, branch_id, token_hash, invited_by)
      values (tests.org('org1'), 'invitee@example.test', tests.role('branch_administrator'), 'branch', tests.branch('B1'), tests.sha('t-i10'), tests.uid('org1_admin')) $q$, 1);
select tests.row_count('I11 [+] the invitation is audited, without its token hash',
  $q$ select 1 from public.audit_logs where table_name = 'invitations' and action = 'INSERT' and not new_values ? 'token_hash' $q$, 1);
select tests.affects('I12 [+] (setup) org1 admin grants a role',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
      values (tests.org('org1'), tests.uid('outsider'), tests.role('member'), 'organization', tests.uid('org1_admin')) $q$, 1);
select tests.row_count('I13 [+] every role assignment change is audited',
  $q$ select 1 from public.audit_logs where table_name = 'role_assignments' and action = 'INSERT'
        and actor_profile_id = tests.uid('org1_admin') and new_values ->> 'profile_id' = tests.uid('outsider')::text $q$, 1);
select tests.owner();   -- not an RLS test: even the table owner is stopped by the append-only trigger
select tests.rejects('I14 [-] (owner, no RLS) UPDATE audit_logs is refused by the append-only trigger',
  $q$ update public.audit_logs set action = 'DELETE' $q$);
select tests.rejects('I15 [-] (owner, no RLS) DELETE FROM audit_logs is refused by the append-only trigger',
  $q$ delete from public.audit_logs $q$);
select tests.rejects('I16 [-] (owner, no RLS) TRUNCATE audit_logs is refused',
  $q$ truncate public.audit_logs $q$);
rollback;

\echo
\echo == J. Consent records: scoped and append-only
begin;
select tests.login('b1_admin');
select tests.row_count('J01 [+/-] B1 admin sees the consent of B1 persons only',
  $q$ select 1 from public.consent_records $q$, 1);
select tests.affects('J02 [+] B1 admin records a consent for a B1 person',
  $q$ insert into public.consent_records (organization_id, person_id, purpose, channel, status, captured_via, policy_version, recorded_by)
      values (tests.org('org1'), tests.person('Alpha'), 'marketing', 'sms', 'granted', 'verbal', 'test-1', tests.uid('b1_admin')) $q$, 1);
select tests.rejects('J03 [-] B1 admin records a consent for a B2 person',
  $q$ insert into public.consent_records (organization_id, person_id, purpose, status, captured_via, policy_version, recorded_by)
      values (tests.org('org1'), tests.person('Beta'), 'marketing', 'granted', 'verbal', 'test-1', tests.uid('b1_admin')) $q$);
select tests.rejects('J04 [-] B1 admin records a consent in somebody else''s name',
  $q$ insert into public.consent_records (organization_id, person_id, purpose, status, captured_via, policy_version, recorded_by)
      values (tests.org('org1'), tests.person('Alpha'), 'photo_use', 'granted', 'verbal', 'test-1', tests.uid('org1_admin')) $q$);
select tests.rejects('J05 [-] consent cannot be edited',
  $q$ update public.consent_records set status = 'withdrawn' $q$);
select tests.rejects('J06 [-] consent cannot be deleted',
  $q$ delete from public.consent_records $q$);
select tests.login('member1');
select tests.affects('J07 [+] a member withdraws a consent for themself (new row)',
  $q$ insert into public.consent_records (organization_id, person_id, purpose, status, captured_via, policy_version, recorded_by)
      values (tests.org('org1'), tests.person('Member1'), 'marketing', 'withdrawn', 'self_service', 'test-1', tests.uid('member1')) $q$, 1);
select tests.rejects('J08 [-] a member records a consent for another person',
  $q$ insert into public.consent_records (organization_id, person_id, purpose, status, captured_via, policy_version, recorded_by)
      values (tests.org('org1'), tests.person('Alpha'), 'marketing', 'granted', 'self_service', 'test-1', tests.uid('member1')) $q$);
select tests.row_count('J09 [+/-] a member sees only their own consent', $q$ select 1 from public.consent_records $q$, 1);
rollback;

\echo
\echo == K. Anonymous visitors (test 31)
begin;
select tests.anon();
select tests.sees_nothing('K01 [-] anon: currencies',                 $q$ select 1 from public.currencies $q$);
select tests.sees_nothing('K02 [-] anon: modules',                    $q$ select 1 from public.modules $q$);
select tests.sees_nothing('K03 [-] anon: plans',                      $q$ select 1 from public.plans $q$);
select tests.sees_nothing('K04 [-] anon: plan_modules',               $q$ select 1 from public.plan_modules $q$);
select tests.sees_nothing('K05 [-] anon: organizations (table)',      $q$ select 1 from public.organizations $q$);
select tests.sees_nothing('K06 [-] anon: organization_subscriptions', $q$ select 1 from public.organization_subscriptions $q$);
select tests.sees_nothing('K07 [-] anon: regions',                    $q$ select 1 from public.regions $q$);
select tests.sees_nothing('K08 [-] anon: branches',                   $q$ select 1 from public.branches $q$);
select tests.sees_nothing('K09 [-] anon: settings',                   $q$ select 1 from public.settings $q$);
select tests.sees_nothing('K10 [-] anon: profiles',                   $q$ select 1 from public.profiles $q$);
select tests.sees_nothing('K11 [-] anon: persons',                    $q$ select 1 from public.persons $q$);
select tests.sees_nothing('K12 [-] anon: permissions',                $q$ select 1 from public.permissions $q$);
select tests.sees_nothing('K13 [-] anon: roles',                      $q$ select 1 from public.roles $q$);
select tests.sees_nothing('K14 [-] anon: role_permissions',           $q$ select 1 from public.role_permissions $q$);
select tests.sees_nothing('K15 [-] anon: role_assignments',           $q$ select 1 from public.role_assignments $q$);
select tests.sees_nothing('K16 [-] anon: invitations',                $q$ select 1 from public.invitations $q$);
select tests.sees_nothing('K17 [-] anon: consent_records',            $q$ select 1 from public.consent_records $q$);
select tests.sees_nothing('K18 [-] anon: audit_logs',                 $q$ select 1 from public.audit_logs $q$);
select tests.sees_nothing('K19 [-] anon: access_logs',                $q$ select 1 from public.access_logs $q$);
select tests.sees_nothing('K19b [-] anon: contact_inquiries',          $q$ select 1 from public.contact_inquiries $q$);
select tests.sees_nothing('K19c [-] anon: content_revisions',          $q$ select 1 from public.content_revisions $q$);
select tests.report(tests.visible_rows_everywhere(tests.public_content_tables()) = 0,
  'K20 [-] anon reads 0 rows across ALL tables other than the 9 public-content ones (those: section N of cms.test.sql)');
select tests.rejects('K21 [-] anon inserts a person',
  $q$ insert into public.persons (organization_id, primary_branch_id, first_name, last_name)
      values (tests.org('org1'), tests.branch('B1'), 'X', 'Y') $q$);
select tests.row_count('K22 [+] anon resolves an active organization by slug: one row',
  $q$ select * from public.resolve_organization('slm') $q$, 1);
select tests.row_count('K23 [+] … and gets exactly the safe columns id, slug, name, default_locale',
  $q$ select 1 from (select to_jsonb(r) j from public.resolve_organization('org1') r) x
      where (select array_agg(k order by k) from jsonb_object_keys(j) k) = array['default_locale', 'id', 'name', 'slug'] $q$, 1);
select tests.row_count('K24 [-] anon resolves an unknown slug: 0 rows',
  $q$ select * from public.resolve_organization('does-not-exist') $q$, 0);
select tests.rejects('K25 [-] anon calls accept_invitation',
  $q$ select public.accept_invitation('whatever') $q$);
select tests.rejects('K26 [-] (test 28) anon calls an app.* helper',
  $q$ select app.org_ids() $q$);
select tests.owner();   -- fixture change inside the test: suspend org1
update public.organizations set status = 'suspended' where slug = 'org1';
select tests.anon();
select tests.row_count('K27 [-] a suspended organization does not resolve',
  $q$ select * from public.resolve_organization('org1') $q$, 0);
rollback;

\echo
\echo == L. Module gating by plan
begin;
select tests.login('org1_admin');   -- org1 is on `network`: multi_site and custom_roles are on
select tests.affects('L01 [+] plan with multi_site: organization admin creates a region',
  $q$ insert into public.regions (organization_id, name, code) values (tests.org('org1'), 'Region Two', 'R2') $q$, 1);
select tests.affects('L02 [+] plan with multi_site: organization admin creates another branch',
  $q$ insert into public.branches (organization_id, name, code) values (tests.org('org1'), 'Branch B3', 'B3') $q$, 1);
select tests.row_count('L03 [-] is_module_enabled answers false for somebody else''s organization (no plan probing)',
  $q$ select 1 where app.is_module_enabled(tests.org('org2'), 'core') $q$, 0);
select tests.row_count('L04 [+] is_module_enabled: own organization, module in plan',
  $q$ select 1 where app.is_module_enabled(tests.org('org1'), 'multi_site') $q$, 1);

select tests.login('org2_admin');   -- org2 is on `entry`: neither multi_site nor custom_roles
select tests.row_count('L05 [-] is_module_enabled: own organization, module NOT in plan',
  $q$ select 1 where app.is_module_enabled(tests.org('org2'), 'multi_site') $q$, 0);
select tests.rejects('L06 [-] plan without multi_site: same role, creating a region is refused',
  $q$ insert into public.regions (organization_id, name, code) values (tests.org('org2'), 'Region', 'RX') $q$);
select tests.rejects('L07 [-] plan without multi_site: creating a non-headquarters branch is refused',
  $q$ insert into public.branches (organization_id, name, code) values (tests.org('org2'), 'Branch C3', 'C3') $q$);
select tests.rejects('L08 [-] plan without multi_site: turning the headquarters into an ordinary branch is refused',
  $q$ update public.branches set is_headquarters = false where code = 'C1' $q$);
select tests.rejects('L09 [-] plan without custom_roles: roles.manage is not effective, no custom role',
  $q$ insert into public.roles (organization_id, code, name, max_scope)
      values (tests.org('org2'), 'greeter2', '{"en": "Greeter"}', 'branch') $q$);
select tests.row_count('L10 [+] plan with people: the organization admin sees its 2 persons',
  $q$ select 1 from public.persons $q$, 2);

select tests.login('platform');
select tests.affects('L11 [+] (as platform admin) org2''s subscription is cancelled',
  $q$ update public.organization_subscriptions set status = 'cancelled' where organization_id = tests.org('org2') $q$, 1);
select tests.login('org2_admin');
select tests.row_count('L12 [-] no live subscription: non-core modules are off, persons are no longer readable',
  $q$ select 1 from public.persons $q$, 0);
select tests.row_count('L13 [+] … but core stays on: organization, branches and role assignments remain visible',
  $q$ select 1 from public.organizations union all select 1 from public.branches union all select 1 from public.role_assignments $q$, 4);

select tests.login('platform');
select tests.affects('L14 [+] (as platform admin) org2 is moved to the network plan',
  $q$ insert into public.organization_subscriptions (organization_id, plan_id, status)
      values (tests.org('org2'), tests.plan('network'), 'active') $q$, 1);
select tests.login('org2_admin');
select tests.affects('L15 [+] after the upgrade the same admin creates a region',
  $q$ insert into public.regions (organization_id, name, code) values (tests.org('org2'), 'Region', 'RX') $q$, 1);
select tests.affects('L16 [+] … and a custom role',
  $q$ insert into public.roles (organization_id, code, name, max_scope)
      values (tests.org('org2'), 'greeter2', '{"en": "Greeter"}', 'branch') $q$, 1);

select tests.owner();   -- fixture change inside the test: let the new subscription lapse
update public.organization_subscriptions
   set current_period_start = now() - interval '60 days', current_period_end = now() - interval '1 day'
 where organization_id = tests.org('org2') and status = 'active';
select tests.login('org2_admin');
select tests.rejects('L17 [-] a subscription past its period end no longer unlocks modules',
  $q$ insert into public.regions (organization_id, name, code) values (tests.org('org2'), 'Region', 'RY') $q$);
rollback;

\echo
\echo == M. Invitations
begin;
select tests.login('delegate');
select tests.rejects('M01 [-] a delegate invites somebody as Organization Administrator',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, token_hash, invited_by)
      values (tests.org('org1'), 'invitee@example.test', tests.role('organization_administrator'), 'organization', tests.sha('t-m01'), tests.uid('delegate')) $q$);
select tests.affects('M01b [+] a delegate invites somebody into its own role and branch',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, branch_id, token_hash, invited_by)
      values (tests.org('org1'), 'outsider@example.test', tests.role('access_delegate'), 'branch', tests.branch('B1'), tests.sha('t-m01b'), tests.uid('delegate')) $q$, 1);
select tests.rejects('M01c [-] a delegate links an invitation to a person outside its scope (would hand over that record)',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, branch_id, person_id, token_hash, invited_by)
      values (tests.org('org1'), 'outsider@example.test', tests.role('access_delegate'), 'branch', tests.branch('B1'), tests.person('Beta'), tests.sha('t-m01c'), tests.uid('delegate')) $q$);
select tests.rejects('M01d [-] an invitation cannot be created already accepted or with a far-future expiry',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, branch_id, token_hash, invited_by, expires_at)
      values (tests.org('org1'), 'outsider@example.test', tests.role('access_delegate'), 'branch', tests.branch('B1'), tests.sha('t-m01d'), tests.uid('delegate'), now() + interval '5 years') $q$);
select tests.login('org1_admin');
select tests.affects('M02 [+] org1 admin invites a Branch Administrator for B1',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, branch_id, token_hash, invited_by)
      values (tests.org('org1'), 'invitee@example.test', tests.role('branch_administrator'), 'branch', tests.branch('B1'), tests.sha('t-m02'), tests.uid('org1_admin')) $q$, 1);
select tests.rejects('M03 [-] org1 admin marks the invitation accepted by hand',
  $q$ update public.invitations set status = 'accepted', accepted_by = tests.uid('org1_admin') where token_hash = tests.sha('t-m02') $q$);
select tests.rejects('M04 [-] org1 admin swaps the role on a pending invitation',
  $q$ update public.invitations set status = 'revoked', role_id = tests.role('organization_administrator') where token_hash = tests.sha('t-m02') $q$);
select tests.login('b2_admin');
select tests.row_count('M05 [-] another branch''s admin does not see the invitation',
  $q$ select 1 from public.invitations $q$, 0);
select tests.login('outsider');
select tests.rejects('M06 [-] a different account cannot redeem the invitation, even with the token',
  $q$ select public.accept_invitation('t-m02') $q$);
select tests.login('invitee');
select tests.rejects('M07 [-] a wrong token is refused',
  $q$ select public.accept_invitation('not-the-token') $q$);
select tests.row_count('M08 [-] before accepting, the invitee sees no person',
  $q$ select 1 from public.persons $q$, 0);
select tests.affects('M09 [+] the invitee redeems the invitation',
  $q$ select public.accept_invitation('t-m02') $q$, 1);
select tests.row_count('M09b [+] the resulting assignment names the inviter as grantor',
  $q$ select 1 from public.role_assignments where profile_id = tests.uid('invitee') and granted_by = tests.uid('org1_admin') $q$, 1);
select tests.row_count('M10 [+] … and now sees the persons of B1 only',
  $q$ select 1 from public.persons $q$, 2);
select tests.rejects('M11 [-] an invitation works once',
  $q$ select public.accept_invitation('t-m02') $q$);
select tests.login('org1_admin');
select tests.affects('M12 [+] (setup) org1 admin sends a second invitation …',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, token_hash, invited_by)
      values (tests.org('org1'), 'outsider@example.test', tests.role('member'), 'organization', tests.sha('t-m12'), tests.uid('org1_admin')) $q$, 1);
select tests.affects('M13 [+] … and revokes it',
  $q$ update public.invitations set status = 'revoked' where token_hash = tests.sha('t-m12') $q$, 1);
select tests.login('outsider');
select tests.rejects('M14 [-] a revoked invitation cannot be redeemed',
  $q$ select public.accept_invitation('t-m12') $q$);
select tests.owner();   -- fixture change inside the test: an expired invitation
insert into public.invitations (organization_id, email, role_id, scope_type, token_hash, expires_at)
values (tests.org('org1'), 'outsider@example.test', tests.role('member'), 'organization', tests.sha('t-m15'), now() - interval '1 minute');
select tests.login('outsider');
select tests.rejects('M15 [-] an expired invitation cannot be redeemed',
  $q$ select public.accept_invitation('t-m15') $q$);
rollback;
