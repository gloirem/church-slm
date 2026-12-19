-- TEST ONLY. Fixtures, loaded as the cluster superuser after migrations + seed.
-- Two organizations with two branches each, and one login per situation.
--
--   org1 (plan: network)            org2 (plan: entry)
--     region R1 ── branch B1 (HQ)     branch C1 (HQ)
--                  branch B2          branch C2
--
-- Everything is invented test data under the reserved domain example.test.

insert into auth.users (email, email_confirmed_at)
select u || '@example.test', now()
from unnest(array[
  'platform',     -- Super Administrator (platform scope)
  'org1_admin',   -- Organization Administrator, org1
  'org2_admin',   -- Organization Administrator, org2
  'b1_admin',     -- Branch Administrator, B1
  'b2_admin',     -- Branch Administrator, B2
  'overseer',     -- Regional Overseer, R1 (covers B1 only)
  'delegate',     -- custom role access_delegate at B1 (may grant, but only what it holds)
  'rolemgr',      -- custom role role_manager at org1 (may edit roles, holds little)
  'capped',       -- custom role capped_viewer at org1 (persons.view capped to branch scope)
  'member1',      -- Member of org1, linked to a person in B1
  'suspended',    -- Branch Administrator B1, profile suspended
  'expired',      -- Branch Administrator B1, assignment past valid_to
  'revoked',      -- Branch Administrator B1, assignment revoked
  'outsider',     -- signed in, no assignment anywhere
  'invitee'       -- signed in, no assignment; will receive an invitation
]) u;

update public.profiles set status = 'suspended' where id = tests.uid('suspended');

insert into public.organizations (name, slug, default_locale, timezone, base_currency) values
  ('Test Church One', 'org1', 'fr', 'Africa/Lubumbashi', 'USD'),
  ('Test Church Two', 'org2', 'en', 'Africa/Kinshasa',   'CDF');

insert into public.organization_subscriptions (organization_id, plan_id, status) values
  (tests.org('org1'), tests.plan('network'), 'active'),
  (tests.org('org2'), tests.plan('entry'),   'active');

insert into public.regions (organization_id, name, code) values (tests.org('org1'), 'Region One', 'R1');

insert into public.branches (organization_id, region_id, name, code, is_headquarters) values
  (tests.org('org1'), tests.region('R1'), 'Branch B1', 'B1', true),
  (tests.org('org1'), null,               'Branch B2', 'B2', false),
  (tests.org('org2'), null,               'Branch C1', 'C1', true),
  (tests.org('org2'), null,               'Branch C2', 'C2', false);

insert into public.persons (organization_id, primary_branch_id, profile_id, person_type, first_name, last_name, phone) values
  (tests.org('org1'), tests.branch('B1'), null,                 'member',  'Test', 'Alpha',   '000'),
  (tests.org('org1'), tests.branch('B1'), tests.uid('member1'), 'member',  'Test', 'Member1', '000'),
  (tests.org('org1'), tests.branch('B2'), null,                 'visitor', 'Test', 'Beta',    '000'),
  (tests.org('org2'), tests.branch('C1'), null,                 'member',  'Test', 'Gamma',   '000'),
  (tests.org('org2'), tests.branch('C2'), null,                 'member',  'Test', 'Delta',   '000');

insert into public.settings (organization_id, branch_id, key, value) values
  (tests.org('org1'), null,               'test.org_wide', '"org1"'),
  (tests.org('org1'), tests.branch('B1'), 'test.branch',   '"b1"'),
  (tests.org('org1'), tests.branch('B2'), 'test.branch',   '"b2"'),
  (tests.org('org2'), null,               'test.org_wide', '"org2"');

-- Custom roles of org1.
insert into public.roles (organization_id, code, name, max_scope) values
  (tests.org('org1'), 'access_delegate', '{"en": "Access delegate"}', 'branch'),
  (tests.org('org1'), 'role_manager',    '{"en": "Role manager"}',    'organization'),
  (tests.org('org1'), 'capped_viewer',   '{"en": "Capped viewer"}',   'organization');

insert into public.role_permissions (role_id, organization_id, permission_code, scope_ceiling) values
  (tests.role('access_delegate'), tests.org('org1'), 'access.view',   null),
  (tests.role('access_delegate'), tests.org('org1'), 'access.manage', null),
  (tests.role('access_delegate'), tests.org('org1'), 'persons.view',  null),
  (tests.role('role_manager'),    tests.org('org1'), 'roles.manage',  null),
  (tests.role('role_manager'),    tests.org('org1'), 'access.view',   null),
  (tests.role('capped_viewer'),   tests.org('org1'), 'persons.view',  'branch');

insert into public.role_assignments
  (organization_id, profile_id, role_id, scope_type, region_id, branch_id, valid_from, valid_to, revoked_at)
values
  (null,              tests.uid('platform'),   tests.role('super_administrator'),        'platform',     null, null, now() - interval '30 days', null, null),
  (tests.org('org1'), tests.uid('org1_admin'), tests.role('organization_administrator'), 'organization', null, null, now() - interval '30 days', null, null),
  (tests.org('org2'), tests.uid('org2_admin'), tests.role('organization_administrator'), 'organization', null, null, now() - interval '30 days', null, null),
  (tests.org('org1'), tests.uid('b1_admin'),   tests.role('branch_administrator'),       'branch', null, tests.branch('B1'), now() - interval '30 days', null, null),
  (tests.org('org1'), tests.uid('b2_admin'),   tests.role('branch_administrator'),       'branch', null, tests.branch('B2'), now() - interval '30 days', null, null),
  (tests.org('org1'), tests.uid('overseer'),   tests.role('regional_overseer'),          'region', tests.region('R1'), null, now() - interval '30 days', null, null),
  (tests.org('org1'), tests.uid('delegate'),   tests.role('access_delegate'),            'branch', null, tests.branch('B1'), now() - interval '30 days', null, null),
  (tests.org('org1'), tests.uid('rolemgr'),    tests.role('role_manager'),               'organization', null, null, now() - interval '30 days', null, null),
  (tests.org('org1'), tests.uid('capped'),     tests.role('capped_viewer'),              'organization', null, null, now() - interval '30 days', null, null),
  (tests.org('org1'), tests.uid('member1'),    tests.role('member'),                     'organization', null, null, now() - interval '30 days', null, null),
  (tests.org('org1'), tests.uid('suspended'),  tests.role('branch_administrator'),       'branch', null, tests.branch('B1'), now() - interval '30 days', null, null),
  (tests.org('org1'), tests.uid('expired'),    tests.role('branch_administrator'),       'branch', null, tests.branch('B1'), now() - interval '30 days', now() - interval '1 day', null),
  (tests.org('org1'), tests.uid('revoked'),    tests.role('branch_administrator'),       'branch', null, tests.branch('B1'), now() - interval '30 days', null, now() - interval '1 day');

insert into public.consent_records (organization_id, person_id, purpose, status, captured_via, policy_version) values
  (tests.org('org1'), tests.person('Alpha'), 'membership_processing', 'granted', 'paper_form', 'test-1'),
  (tests.org('org1'), tests.person('Beta'),  'membership_processing', 'granted', 'paper_form', 'test-1'),
  (tests.org('org2'), tests.person('Gamma'), 'membership_processing', 'granted', 'paper_form', 'test-1');

insert into public.access_logs (organization_id, profile_id, event) values
  (tests.org('org1'), tests.uid('b1_admin'),   'login'),
  (tests.org('org2'), tests.uid('org2_admin'), 'login');
