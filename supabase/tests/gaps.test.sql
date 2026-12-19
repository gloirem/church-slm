-- Phase 2 gaps: homepage sections, bilingual profile fields, end times, all-day
-- events, public branch listing, my_permissions. Run through run.sh.
--
-- Same conventions as cms.test.sql. Every block starts with tests.gaps_setup()
-- (tests/sql/04_gaps_fixtures.sql), which includes the CMS fixtures:
--   sections  org1: hero (visible), vision (hidden)   org2: hero (visible)
--   branches  org1: B1 (HQ), B2 (address), B3 inactive, B4 archived   org2: C1, C2

\echo
\echo == S. Homepage sections (website_sections): public read, cms.publish to write
begin;
select tests.gaps_setup();
select tests.anon();
select tests.row_count('S01 [+] anon reads the visible section of org1',
  $q$ select 1 from public.website_sections where organization_id = tests.org('org1') and code = 'hero' $q$, 1);
select tests.row_count('S02 [-] anon: hidden section invisible',
  $q$ select 1 from public.website_sections where code = 'vision' $q$, 0);
select tests.row_count('S03 [+/-] anon sees exactly 2 sections in the whole table (one visible per organization)',
  $q$ select 1 from public.website_sections $q$, 2);
select tests.rejects('S04 [-] anon cannot insert a section',
  $q$ insert into public.website_sections (organization_id, code) values (tests.org('org1'), 'x') $q$);
select tests.rejects('S05 [-] anon cannot update a section',
  $q$ update public.website_sections set content = '{"eyebrow": {"fr": "Hacked"}}' $q$);
select tests.rejects('S06 [-] anon cannot delete a section',
  $q$ delete from public.website_sections $q$);

select tests.login('outsider');
select tests.row_count('S07 [+/-] a signed-in user with no role sees the same 2 visible sections',
  $q$ select 1 from public.website_sections $q$, 2);
select tests.login('member1');
select tests.row_count('S08 [-] a member of org1 (no CMS permission) does not see the hidden section',
  $q$ select 1 from public.website_sections where organization_id = tests.org('org1') $q$, 1);

select tests.login('cms_author');
select tests.row_count('S09 [+] staff with cms.view see both org1 sections, the hidden one included',
  $q$ select 1 from public.website_sections where organization_id = tests.org('org1') $q$, 2);
select tests.rejects('S10 [-] an author (no cms.publish) cannot add a section',
  $q$ insert into public.website_sections (organization_id, code) values (tests.org('org1'), 'mission') $q$);
select tests.login('cms_editor');
select tests.affects('S11 [-] an editor (no cms.publish) cannot change a section: 0 rows',
  $q$ update public.website_sections set content = '{"eyebrow": {"fr": "Hacked"}}' where organization_id = tests.org('org1') $q$, 0);
select tests.rejects('S12 [-] an editor cannot add a section',
  $q$ insert into public.website_sections (organization_id, code) values (tests.org('org1'), 'mission') $q$);

select tests.login('cms_publisher');
select tests.affects('S13 [+] a publisher adds a section',
  $q$ insert into public.website_sections (organization_id, code, content, position)
      values (tests.org('org1'), 'mission', '{"pillars": [{"title": {"fr": "Former"}, "text": {"fr": "x"}}]}', 2) $q$, 1);
select tests.row_count('S14 [+] … stamped with the publisher as author',
  $q$ select 1 from public.website_sections where code = 'mission' and created_by = tests.uid('cms_publisher') $q$, 1);
select tests.affects('S15 [+] a publisher edits a section',
  $q$ update public.website_sections set content = '{"eyebrow": {"fr": "Bienvenue chez nous"}}'
      where organization_id = tests.org('org1') and code = 'hero' $q$, 1);
select tests.affects('S16 [+] a publisher shows the hidden section',
  $q$ update public.website_sections set is_visible = true where code = 'vision' $q$, 1);
select tests.affects('S17 [-] a publisher of org1 cannot change org2''s section: 0 rows',
  $q$ update public.website_sections set content = '{"eyebrow": {"en": "Hacked"}}' where organization_id = tests.org('org2') $q$, 0);
select tests.rejects('S18 [-] a publisher of org1 cannot add a section to org2',
  $q$ insert into public.website_sections (organization_id, code) values (tests.org('org2'), 'mission') $q$);
select tests.rejects('S19 [-] a publisher cannot move a section to org2 (tenant key immutable)',
  $q$ update public.website_sections set organization_id = tests.org('org2') where code = 'mission' $q$);
select tests.rejects('S20 [-] nobody deletes a section through the API (no privilege: hide it)',
  $q$ delete from public.website_sections where code = 'mission' $q$);
select tests.rejects('S21 [-] a second row for the same section code is refused',
  $q$ insert into public.website_sections (organization_id, code) values (tests.org('org1'), 'hero') $q$, '23505');
select tests.rejects('S22 [-] a section code outside the allowed form is refused',
  $q$ insert into public.website_sections (organization_id, code) values (tests.org('org1'), 'Hero Banner') $q$, '23514');
select tests.rejects('S23 [-] content that is not a JSON object is refused',
  $q$ update public.website_sections set content = '["x"]' where organization_id = tests.org('org1') and code = 'hero' $q$, '23514');
select tests.rejects('S24 [-] a single text longer than 5 000 characters is refused',
  $q$ update public.website_sections set content = jsonb_build_object('text', jsonb_build_object('fr', repeat('x', 5001)))
      where organization_id = tests.org('org1') and code = 'hero' $q$, '23514');
select tests.login('cms_b1_publisher');
select tests.affects('S25 [-] a branch-scope publisher cannot change the organization''s sections: 0 rows',
  $q$ update public.website_sections set is_visible = false where organization_id = tests.org('org1') $q$, 0);
select tests.rejects('S26 [-] a branch-scope publisher cannot add a section',
  $q$ insert into public.website_sections (organization_id, code) values (tests.org('org1'), 'footer') $q$);
select tests.login('cms_org2_publisher');
select tests.affects('S27 [+] an org2 publisher edits org2''s own section',
  $q$ update public.website_sections set position = 3 where organization_id = tests.org('org2') $q$, 1);

select tests.anon();
select tests.row_count('S28 [+] anon now sees the 3 visible sections of org1 (hero, vision, mission)',
  $q$ select 1 from public.website_sections where organization_id = tests.org('org1') $q$, 3);
select tests.owner();
select tests.row_count('S29 [+] section changes are in the audit log (owner, no RLS)',
  $q$ select 1 from public.audit_logs where table_name = 'website_sections' and action = 'UPDATE'
        and actor_profile_id = tests.uid('cms_publisher') $q$, 2);
delete from public.plan_modules where plan_id = tests.plan('entry') and module_code = 'website';
select tests.anon();
select tests.row_count('S30 [-] `website` module removed from org2''s plan: its section is no longer public',
  $q$ select 1 from public.website_sections where organization_id = tests.org('org2') $q$, 0);
select tests.owner();
update public.organizations set status = 'suspended' where slug = 'org1';
select tests.anon();
select tests.row_count('S31 [-] suspended organization: none of its sections is public',
  $q$ select 1 from public.website_sections $q$, 0);
rollback;

\echo
\echo == T. New columns: end time, bilingual address / landmark / pastor name, all-day events
begin;
select tests.gaps_setup();
select tests.anon();
select tests.row_count('T01 [+] anon reads the end time of an active service time',
  $q$ select 1 from public.service_schedules where end_time = '11:30' $q$, 1);
select tests.row_count('T02 [+] anon reads the all-day flag of a published public event',
  $q$ select 1 from public.events where slug = 'e-published' and is_all_day $q$, 1);
select tests.rejects('T03 [-] anon cannot set an end time',
  $q$ update public.service_schedules set end_time = '12:00' $q$);
select tests.rejects('T04 [-] anon cannot set the landmark of a church',
  $q$ update public.organization_public_profiles set landmark = '{"fr": "Hacked"}' $q$);

select tests.login('cms_b1_publisher');
select tests.affects('T05 [+] a B1 publisher sets the end time of a B1 service',
  $q$ update public.service_schedules set end_time = '11:45' where branch_id = tests.branch('B1') and weekday = 0 $q$, 1);
select tests.rejects('T06 [-] an end time before the start is refused',
  $q$ update public.service_schedules set end_time = '08:00' where branch_id = tests.branch('B1') and weekday = 0 $q$, '23514');
select tests.rejects('T07 [-] an end time equal to the start is refused',
  $q$ insert into public.service_schedules (organization_id, branch_id, weekday, start_time, end_time)
      values (tests.org('org1'), tests.branch('B1'), 6, '09:00', '09:00') $q$, '23514');
select tests.affects('T08 [-] a B1 publisher cannot set the end time of a B2 service: 0 rows',
  $q$ update public.service_schedules set end_time = '12:00' where branch_id = tests.branch('B2') $q$, 0);
select tests.affects('T09 [+] a service time without an end is still accepted',
  $q$ insert into public.service_schedules (organization_id, branch_id, weekday, start_time)
      values (tests.org('org1'), tests.branch('B1'), 6, '09:00') $q$, 1);

select tests.login('cms_publisher');
select tests.affects('T10 [+] a publisher fills in the bilingual address, landmark and pastor name',
  $q$ update public.organization_public_profiles
         set address_i18n = '{"fr": "1, rue Test", "en": "1 Test Street"}',
             landmark = '{"fr": "Repère test", "en": "Test landmark"}',
             pastor_name_i18n = '{"fr": "Pasteur Test", "en": "Pastor Test"}'
       where organization_id = tests.org('org1') $q$, 1);
select tests.rejects('T11 [-] a bilingual address with a key other than fr / en is refused',
  $q$ update public.organization_public_profiles set address_i18n = '{"de": "x"}' where organization_id = tests.org('org1') $q$, '23514');
select tests.rejects('T12 [-] a landmark that is not an object is refused',
  $q$ update public.organization_public_profiles set landmark = '"x"' where organization_id = tests.org('org1') $q$, '23514');
select tests.affects('T13 [-] a publisher of org1 cannot set org2''s landmark: 0 rows',
  $q$ update public.organization_public_profiles set landmark = '{"en": "Hacked"}' where organization_id = tests.org('org2') $q$, 0);
select tests.login('cms_editor');
select tests.affects('T14 [-] an editor (no cms.publish) cannot set the landmark: 0 rows',
  $q$ update public.organization_public_profiles set landmark = '{"fr": "Hacked"}' where organization_id = tests.org('org1') $q$, 0);
select tests.anon();
select tests.row_count('T15 [+] anon reads the landmark and bilingual address the publisher saved',
  $q$ select 1 from public.organization_public_profiles
      where landmark ->> 'en' = 'Test landmark' and address_i18n ->> 'fr' = '1, rue Test'
        and pastor_name_i18n ->> 'en' = 'Pastor Test' $q$, 1);

select tests.login('cms_author');
select tests.affects('T16 [+] an author creates an all-day draft event',
  $q$ insert into public.events (organization_id, slug, title, starts_at, is_all_day)
      values (tests.org('org1'), 'e-all-day', '{"fr": "Journée"}', now() + interval '3 days', true) $q$, 1);
select tests.anon();
select tests.row_count('T17 [-] … which stays invisible to anon while it is a draft',
  $q$ select 1 from public.events where slug = 'e-all-day' $q$, 0);
select tests.login('cms_author2');
select tests.affects('T18 [-] another author cannot flip the all-day flag of that draft: 0 rows',
  $q$ update public.events set is_all_day = false where slug = 'e-all-day' $q$, 0);
rollback;

\echo
\echo == U. public_branches: the only way a visitor reads places of worship
begin;
select tests.gaps_setup();
select tests.anon();
select tests.row_count('U01 [+] anon lists the 2 active branches of org1',
  $q$ select 1 from public.public_branches('org1') $q$, 2);
select tests.row_count('U02 [+] … headquarters first, with the address the church filled in',
  $q$ select 1 from (select *, row_number() over () as n from public.public_branches('org1')) b
      where (b.n = 1 and b.is_headquarters and b.name = 'Branch B1')
         or (b.n = 2 and not b.is_headquarters and b.address = '1 Test Street, Test City'
             and b.service_times = '{"sunday": "10:00"}') $q$, 2);
select tests.row_count('U03 [-] inactive and archived branches are not listed',
  $q$ select 1 from public.public_branches('org1') where name like 'Branch B3%' or name like 'Branch B4%' $q$, 0);
select tests.row_count('U04 [+] the slug is trimmed and case-insensitive, like resolve_organization',
  $q$ select 1 from public.public_branches('  ORG1 ') $q$, 2);
select tests.row_count('U05 [-] unknown slug: no row',
  $q$ select 1 from public.public_branches('nope') $q$, 0);
select tests.row_count('U06 [-] null slug: no row',
  $q$ select 1 from public.public_branches(null) $q$, 0);
select tests.rejects('U07 [-] the internal branch code is not a column of the listing',
  $q$ select code from public.public_branches('org1') $q$, '42703');
select tests.rejects('U08 [-] nor region, status, timezone or staff ids',
  $q$ select region_id, status, timezone, created_by from public.public_branches('org1') $q$, '42703');
select tests.row_count('U09 [+] the listing has exactly its five public columns',
  $q$ select 1 from pg_proc p, unnest(p.proargnames, p.proargmodes) a (name, mode)
      where p.proname = 'public_branches' and a.mode = 't'
        and a.name in ('id', 'name', 'is_headquarters', 'address', 'service_times') $q$, 5);
select tests.row_count('U09b [-] … and no other',
  $q$ select 1 from pg_proc p, unnest(p.proargnames, p.proargmodes) a (name, mode)
      where p.proname = 'public_branches' and a.mode = 't' $q$, 5);
select tests.rejects('U10 [-] anon still cannot read the branches table itself',
  $q$ select 1 from public.branches $q$);
select tests.rejects('U11 [-] anon cannot read regions either',
  $q$ select 1 from public.regions $q$);
select tests.login('outsider');
select tests.row_count('U12 [+] a signed-in user with no role gets the same listing',
  $q$ select 1 from public.public_branches('org1') $q$, 2);
select tests.row_count('U13 [-] … and still reads no row of the branches table',
  $q$ select 1 from public.branches $q$, 0);
select tests.owner();
delete from public.plan_modules where plan_id = tests.plan('entry') and module_code = 'website';
select tests.anon();
select tests.row_count('U14 [-] church without the `website` module (org2): no listing',
  $q$ select 1 from public.public_branches('org2') $q$, 0);
select tests.row_count('U15 [+] … org1 is untouched',
  $q$ select 1 from public.public_branches('org1') $q$, 2);
select tests.owner();
update public.organizations set status = 'suspended' where slug = 'org1';
select tests.anon();
select tests.row_count('U16 [-] suspended organization: no listing',
  $q$ select 1 from public.public_branches('org1') $q$, 0);
rollback;

\echo
\echo == V. my_permissions: effective permissions of the caller and scopes in one organization
begin;
select tests.gaps_setup();
select tests.anon();
select tests.rejects('V01 [-] anon cannot call my_permissions',
  $q$ select * from public.my_permissions(tests.org('org1')) $q$);
select tests.login('cms_publisher');
select tests.row_count('V02 [+] a Website Publisher of org1 holds exactly cms.view, cms.publish, cms.archive at organization scope',
  $q$ select 1 from public.my_permissions(tests.org('org1'))
      where permission_code in ('cms.view', 'cms.publish', 'cms.archive')
        and scope_type = 'organization' and region_id is null and branch_id is null $q$, 3);
select tests.row_count('V03 [-] … and nothing else (no cms.edit, no inquiries.*, no persons.*)',
  $q$ select 1 from public.my_permissions(tests.org('org1')) $q$, 3);
select tests.row_count('V04 [-] … and nothing in org2',
  $q$ select 1 from public.my_permissions(tests.org('org2')) $q$, 0);
select tests.row_count('V05 [-] an unknown or null organization returns no row',
  $q$ select 1 from public.my_permissions(gen_random_uuid())
      union all select 1 from public.my_permissions(null) $q$, 0);
select tests.login('cms_b1_publisher');
select tests.row_count('V06 [+] a branch-scope publisher gets the same 3 codes scoped to branch B1',
  $q$ select 1 from public.my_permissions(tests.org('org1'))
      where scope_type = 'branch' and branch_id = tests.branch('B1') $q$, 3);
select tests.row_count('V07 [-] … and none at organization scope',
  $q$ select 1 from public.my_permissions(tests.org('org1')) where scope_type = 'organization' $q$, 0);
select tests.login('overseer');
select tests.row_count('V08 [+] a Regional Overseer''s rows are scoped to region R1',
  $q$ select 1 from public.my_permissions(tests.org('org1'))
      where scope_type <> 'region' or region_id is distinct from tests.region('R1') $q$, 0);
select tests.row_count('V08b [+] … and there is at least one',
  $q$ select 1 from public.my_permissions(tests.org('org1')) limit 1 $q$, 1);
select tests.login('org1_admin');
select tests.row_count('V09 [+] the Organization Administrator holds all six cms.* permissions and both inquiries.* ones',
  $q$ select 1 from public.my_permissions(tests.org('org1'))
      where (permission_code like 'cms.%' or permission_code like 'inquiries.%') and scope_type = 'organization' $q$, 8);
select tests.row_count('V10 [+] the answer matches app.has_permission for every permission in the catalogue',
  $q$ select 1 from public.permissions p
      where p.scope_kind = 'tenant'
        and app.has_permission(p.code, tests.org('org1'))
            is distinct from exists (select 1 from public.my_permissions(tests.org('org1')) m
                                     where m.permission_code = p.code and m.scope_type = 'organization') $q$, 0);
select tests.login('outsider');
select tests.row_count('V11 [-] a login with no assignment holds nothing',
  $q$ select 1 from public.my_permissions(tests.org('org1')) $q$, 0);
select tests.login('suspended');
select tests.row_count('V12 [-] a suspended login holds nothing',
  $q$ select 1 from public.my_permissions(tests.org('org1')) $q$, 0);
select tests.login('expired');
select tests.row_count('V13 [-] an expired assignment gives nothing',
  $q$ select 1 from public.my_permissions(tests.org('org1')) $q$, 0);
select tests.login('revoked');
select tests.row_count('V14 [-] a revoked assignment gives nothing',
  $q$ select 1 from public.my_permissions(tests.org('org1')) $q$, 0);
select tests.login('platform');
select tests.row_count('V15 [-] platform staff hold no church permission (platform grants are not listed)',
  $q$ select 1 from public.my_permissions(tests.org('org1')) $q$, 0);
select tests.owner();
delete from public.plan_modules where plan_id = tests.plan('network') and module_code = 'website';
select tests.login('cms_publisher');
select tests.row_count('V16 [-] module switched off by the plan: its permissions are no longer effective',
  $q$ select 1 from public.my_permissions(tests.org('org1')) $q$, 0);
select tests.owner();
insert into public.plan_modules (plan_id, module_code) values (tests.plan('network'), 'website');
update public.role_assignments set revoked_at = now() where profile_id = tests.uid('cms_publisher');
select tests.login('cms_publisher');
select tests.row_count('V17 [-] revocation applies to the very next call',
  $q$ select 1 from public.my_permissions(tests.org('org1')) $q$, 0);
rollback;
