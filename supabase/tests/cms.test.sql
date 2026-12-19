-- Phase 2 tests: website and CMS (docs/phase-2-contract.md). Run through run.sh.
--
-- Same conventions as rls.test.sql: one assertion per line, each block is a
-- transaction that is rolled back, [+] / [-] mark positive and negative tests.
-- Every block starts with tests.cms_setup() (fixtures of tests/sql/03_cms_fixtures.sql):
--   org1 pages   p-published, p-draft (author), p-draft2 (author2), p-review,
--                p-approved, p-archived, p-future (published, publish_at in 7 days),
--                p-b1-draft, p-b1-approved (branch B1), p-b2-draft (branch B2)
--   org2 pages   q-published, q-draft          org2's plan has NO events module

\echo
\echo == N. Public website: what a visitor who is not signed in can read
begin;
select tests.cms_setup();
select tests.anon();
select tests.row_count('N01 [+] anon reads the published page of org1',
  $q$ select 1 from public.website_pages where slug = 'p-published' $q$, 1);
select tests.row_count('N02 [-] anon: draft page invisible',
  $q$ select 1 from public.website_pages where slug in ('p-draft', 'p-draft2', 'p-b1-draft', 'p-b2-draft', 'q-draft') $q$, 0);
select tests.row_count('N03 [-] anon: page in review invisible',
  $q$ select 1 from public.website_pages where slug = 'p-review' $q$, 0);
select tests.row_count('N04 [-] anon: approved (not yet published) page invisible',
  $q$ select 1 from public.website_pages where slug in ('p-approved', 'p-b1-approved') $q$, 0);
select tests.row_count('N05 [-] anon: archived page invisible',
  $q$ select 1 from public.website_pages where slug = 'p-archived' $q$, 0);
select tests.row_count('N06 [-] anon: published page with publish_at in the future invisible',
  $q$ select 1 from public.website_pages where slug = 'p-future' $q$, 0);
select tests.row_count('N07 [+/-] anon sees exactly 2 pages in the whole table (one published page per organization)',
  $q$ select 1 from public.website_pages $q$, 2);
select tests.row_count('N08 [+/-] anon: sermons — the 2 published ones, not the draft',
  $q$ select 1 from public.sermons $q$, 2);
select tests.row_count('N09 [+/-] anon: sermon series — the published one only',
  $q$ select 1 from public.sermon_series $q$, 1);
select tests.row_count('N10 [+/-] anon: announcements — the published one only',
  $q$ select 1 from public.announcements $q$, 1);
select tests.row_count('N11 [+/-] anon: events — only org1''s published public event (not the draft, not the internal one)',
  $q$ select slug from public.events where slug = 'e-published'
      union all select slug from public.events where slug <> 'e-published' $q$, 1);
select tests.row_count('N12 [-] module switched off by the plan: org2 (no `events` module) has a published event, anon does not see it',
  $q$ select 1 from public.events where organization_id = tests.org('org2') $q$, 0);
select tests.row_count('N13 [+/-] anon: navigation — the visible item, not the hidden one',
  $q$ select 1 from public.website_navigation $q$, 1);
select tests.row_count('N14 [+/-] anon: service times — the 2 active ones, not the inactive one',
  $q$ select 1 from public.service_schedules $q$, 2);
select tests.row_count('N15 [+/-] anon: media — the public asset, not the private one',
  $q$ select 1 from public.media_assets $q$, 1);
select tests.row_count('N16 [+] anon: public profile of each active organization with a website (org1, org2, slm)',
  $q$ select 1 from public.organization_public_profiles $q$, 3);
select tests.sees_nothing('N17 [-] anon cannot read contact_inquiries',
  $q$ select 1 from public.contact_inquiries $q$);
select tests.sees_nothing('N18 [-] anon cannot read content_revisions',
  $q$ select 1 from public.content_revisions $q$);
select tests.rejects('N19 [-] anon cannot insert a page',
  $q$ insert into public.website_pages (organization_id, slug, title) values (tests.org('org1'), 'x', '{"fr": "x"}') $q$);
select tests.rejects('N20 [-] anon cannot update a published page',
  $q$ update public.website_pages set title = '{"fr": "Hacked"}' where slug = 'p-published' $q$);
select tests.rejects('N21 [-] anon cannot delete a navigation item',
  $q$ delete from public.website_navigation $q$);
select tests.rejects('N22 [-] anon cannot insert an inquiry directly into the table',
  $q$ insert into public.contact_inquiries (organization_id, kind, name, email, consent_given)
      values (tests.org('org1'), 'contact', 'X', 'x@example.test', true) $q$);
select tests.rejects('N23 [-] anon cannot call set_content_status',
  $q$ select public.set_content_status('website_pages', tests.page('p-approved'), 'published') $q$);
select tests.rejects('N24 [-] anon cannot update the public profile',
  $q$ update public.organization_public_profiles set pastor_name = 'Hacked' $q$);

-- Signed in, but not staff: the same public view, nothing more.
select tests.login('outsider');
select tests.row_count('N25 [+/-] a signed-in user with no role sees the same 2 published pages',
  $q$ select 1 from public.website_pages $q$, 2);
select tests.login('member1');
select tests.row_count('N26 [+/-] a member of org1 (no CMS permission) sees published pages only',
  $q$ select 1 from public.website_pages $q$, 2);
select tests.login('suspended');
select tests.row_count('N27 [+/-] a suspended login still sees public pages — and only those',
  $q$ select 1 from public.website_pages $q$, 2);

-- The gates, one at a time (fixture changes as owner).
select tests.owner();
update public.website_pages set publish_at = now() - interval '1 minute' where slug = 'p-future';
select tests.anon();
select tests.row_count('N28 [+] once publish_at is due, the scheduled page is public',
  $q$ select 1 from public.website_pages where slug = 'p-future' $q$, 1);
select tests.owner();
delete from public.plan_modules where plan_id = tests.plan('entry') and module_code = 'website';
select tests.anon();
select tests.row_count('N29 [-] `website` module removed from org2''s plan: its published page and profile disappear',
  $q$ select 1 from public.website_pages where organization_id = tests.org('org2')
      union all select 1 from public.organization_public_profiles where organization_id = tests.org('org2') $q$, 0);
select tests.row_count('N30 [+] … while its sermon (module `sermons`, still in the plan) stays public',
  $q$ select 1 from public.sermons where organization_id = tests.org('org2') $q$, 1);
select tests.row_count('N31 [+] … and org1 (other plan) is untouched',
  $q$ select 1 from public.website_pages where organization_id = tests.org('org1') $q$, 2);
select tests.owner();
update public.organization_subscriptions set status = 'expired' where organization_id = tests.org('org2');
select tests.anon();
select tests.row_count('N32 [-] subscription lapsed: nothing of org2 is public any more',
  $q$ select 1 from public.sermons where organization_id = tests.org('org2') $q$, 0);
select tests.owner();
update public.organizations set status = 'suspended' where slug = 'org1';
select tests.anon();
select tests.row_count('N33 [-] suspended organization: no page, sermon, event, announcement, navigation, service time, media or profile is public',
  $q$ select 1 from public.website_pages where organization_id = tests.org('org1')
      union all select 1 from public.sermons where organization_id = tests.org('org1')
      union all select 1 from public.sermon_series where organization_id = tests.org('org1')
      union all select 1 from public.events where organization_id = tests.org('org1')
      union all select 1 from public.announcements where organization_id = tests.org('org1')
      union all select 1 from public.website_navigation where organization_id = tests.org('org1')
      union all select 1 from public.service_schedules where organization_id = tests.org('org1')
      union all select 1 from public.media_assets where organization_id = tests.org('org1')
      union all select 1 from public.organization_public_profiles where organization_id = tests.org('org1') $q$, 0);
rollback;

\echo
\echo == O. Staff read: organization isolation and branch scope
begin;
select tests.cms_setup();
select tests.login('cms_author');
select tests.row_count('O01 [+] an org1 author (cms.view, organization scope) sees all 10 org1 pages, whatever their status',
  $q$ select 1 from public.website_pages where organization_id = tests.org('org1') $q$, 10);
select tests.row_count('O02 [-] … but of org2 only the published page (public), not its draft',
  $q$ select 1 from public.website_pages where organization_id = tests.org('org2') $q$, 1);
select tests.login('cms_org2_editor');
select tests.row_count('O03 [-] an org2 editor sees no unpublished org1 page',
  $q$ select 1 from public.website_pages where organization_id = tests.org('org1') and slug <> 'p-published' $q$, 0);
select tests.row_count('O04 [+] … and both org2 pages',
  $q$ select 1 from public.website_pages where organization_id = tests.org('org2') $q$, 2);
select tests.rejects('O05 [-] an org2 editor inserts a page into org1',
  $q$ insert into public.website_pages (organization_id, slug, title) values (tests.org('org1'), 'intruder', '{"fr": "x"}') $q$);
select tests.affects('O06 [-] an org2 editor edits an org1 draft: 0 rows',
  $q$ update public.website_pages set title = '{"fr": "Hacked"}' where slug = 'p-draft' $q$, 0);
select tests.affects('O07 [+] an org2 editor edits an org2 draft',
  $q$ update public.website_pages set title = '{"en": "Edited"}' where slug = 'q-draft' $q$, 1);
select tests.rejects('O08 [-] an org2 editor moves its draft to org1 (tenant key immutable)',
  $q$ update public.website_pages set organization_id = tests.org('org1') where slug = 'q-draft' $q$);
select tests.row_count('O09 [-] module off: an org2 editor does not see org2''s own event (plan without `events`)',
  $q$ select 1 from public.events where organization_id = tests.org('org2') $q$, 0);
select tests.rejects('O10 [-] module off: an org2 editor cannot create an event',
  $q$ insert into public.events (organization_id, slug, title, starts_at) values (tests.org('org2'), 'x', '{"en": "x"}', now()) $q$);
select tests.affects('O11 [+] … but can create a sermon (module `sermons` is in the plan)',
  $q$ insert into public.sermons (organization_id, slug, title) values (tests.org('org2'), 'new-sermon', '{"en": "x"}') $q$, 1);

select tests.login('cms_b1_editor');
select tests.row_count('O12 [+/-] a B1 editor sees the 2 B1 pages and the public one — not B2''s draft, not organization-wide drafts',
  $q$ select 1 from public.website_pages where organization_id = tests.org('org1') $q$, 3);
select tests.affects('O13 [+] a B1 editor edits the B1 draft',
  $q$ update public.website_pages set title = '{"fr": "B1 modifié"}' where slug = 'p-b1-draft' $q$, 1);
select tests.affects('O14 [-] a B1 editor edits the B2 draft: 0 rows',
  $q$ update public.website_pages set title = '{"fr": "Hacked"}' where slug = 'p-b2-draft' $q$, 0);
select tests.affects('O15 [-] a B1 editor edits an organization-wide draft: 0 rows',
  $q$ update public.website_pages set title = '{"fr": "Hacked"}' where slug = 'p-draft' $q$, 0);
select tests.rejects('O16 [-] a B1 editor moves its draft to B2 (WITH CHECK)',
  $q$ update public.website_pages set branch_id = tests.branch('B2') where slug = 'p-b1-draft' $q$);
select tests.rejects('O17 [-] a B1 editor makes its draft organization-wide (WITH CHECK)',
  $q$ update public.website_pages set branch_id = null where slug = 'p-b1-draft' $q$);
select tests.affects('O18 [+] a B1 editor creates a page for B1',
  $q$ insert into public.website_pages (organization_id, branch_id, slug, title)
      values (tests.org('org1'), tests.branch('B1'), 'b1-new', '{"fr": "x"}') $q$, 1);
select tests.rejects('O19 [-] a B1 editor creates a page for B2',
  $q$ insert into public.website_pages (organization_id, branch_id, slug, title)
      values (tests.org('org1'), tests.branch('B2'), 'b2-new', '{"fr": "x"}') $q$);
select tests.rejects('O20 [-] a B1 editor creates an organization-wide page',
  $q$ insert into public.website_pages (organization_id, slug, title) values (tests.org('org1'), 'org-new', '{"fr": "x"}') $q$);
select tests.rejects('O21 [-] a B1 editor creates a sermon series (organization scope only)',
  $q$ insert into public.sermon_series (organization_id, slug, title) values (tests.org('org1'), 'x', '{"fr": "x"}') $q$);
select tests.row_count('O22 [+/-] a B1 editor sees the B1 service times (2, inactive included) and B2''s public one',
  $q$ select 1 from public.service_schedules $q$, 3);

select tests.owner();   -- constraint tests, RLS not involved: the foreign key itself must refuse
select tests.rejects('O23 [-] (owner, no RLS) org1 page pointing at an org2 branch: composite FK',
  $q$ insert into public.website_pages (organization_id, branch_id, slug, title)
      values (tests.org('org1'), tests.branch('C1'), 'cross', '{"fr": "x"}') $q$, '23503');
select tests.rejects('O24 [-] (owner, no RLS) org2 page using org1''s media as og image: composite FK',
  $q$ update public.website_pages set og_image_media_id = tests.media('public.jpg') where slug = 'q-draft' $q$, '23503');
select tests.rejects('O25 [-] (owner, no RLS) org2 profile using org1''s media as logo: composite FK',
  $q$ update public.organization_public_profiles set logo_media_id = tests.media('public.jpg')
      where organization_id = tests.org('org2') $q$, '23503');
select tests.rejects('O26 [-] (owner, no RLS) org2 sermon in an org1 series: composite FK',
  $q$ update public.sermons set series_id = (select id from public.sermon_series where slug = 'ser-published')
      where slug = 's2-published' $q$, '23503');
select tests.rejects('O27 [-] (owner, no RLS) media path outside the organization''s folder',
  $q$ insert into public.media_assets (organization_id, storage_path, mime_type)
      values (tests.org('org1'), tests.org('org2')::text || '/hq/x.jpg', 'image/jpeg') $q$, '23514');
select tests.rejects('O28 [-] (owner, no RLS) a bilingual field with a key other than fr/en',
  $q$ update public.website_pages set title = '{"de": "x"}' where slug = 'p-draft' $q$, '23514');
select tests.rejects('O29 [-] (owner, no RLS) navigation link with a javascript: target',
  $q$ insert into public.website_navigation (organization_id, location, label, href)
      values (tests.org('org1'), 'header', '{"fr": "x"}', 'javascript:alert(1)') $q$, '23514');
select tests.rejects('O30 [-] (owner, no RLS) SVG upload registered as media (script risk)',
  $q$ insert into public.media_assets (organization_id, storage_path, mime_type)
      values (tests.org('org1'), tests.org('org1')::text || '/hq/x.svg', 'image/svg+xml') $q$, '23514');
rollback;

\echo
\echo == P. Authors, editors, publishers: who may edit and who may move content on
begin;
select tests.cms_setup();
select tests.login('cms_author');
select tests.affects('P01 [+] an author edits their own draft',
  $q$ update public.website_pages set body = '{"fr": "texte"}' where slug = 'p-draft' $q$, 1);
select tests.affects('P02 [-] an author edits another author''s draft: 0 rows',
  $q$ update public.website_pages set body = '{"fr": "Hacked"}' where slug = 'p-draft2' $q$, 0);
select tests.affects('P03 [-] an author edits their own page once it is in review: 0 rows',
  $q$ update public.website_pages set body = '{"fr": "x"}' where slug = 'p-review' $q$, 0);
select tests.affects('P04 [-] an author edits their own published page: 0 rows',
  $q$ update public.website_pages set body = '{"fr": "x"}' where slug = 'p-published' $q$, 0);
select tests.affects('P05 [+] an author creates a draft',
  $q$ insert into public.website_pages (organization_id, slug, title) values (tests.org('org1'), 'a-new', '{"fr": "Nouveau"}') $q$, 1);
select tests.row_count('P05b [+] … stamped with the author as created_by (cannot be forged)',
  $q$ select 1 from public.website_pages where slug = 'a-new' and created_by = tests.uid('cms_author') and status = 'draft' $q$, 1);
select tests.rejects('P06 [-] an author inserts a page already published',
  $q$ insert into public.website_pages (organization_id, slug, title, status, published_at)
      values (tests.org('org1'), 'a-pub', '{"fr": "x"}', 'published', now()) $q$);
select tests.rejects('P07 [-] direct status update rejected: an author sets status = published on their own draft',
  $q$ update public.website_pages set status = 'published' where slug = 'p-draft' $q$);
select tests.rejects('P08 [-] direct update of published_at rejected',
  $q$ update public.website_pages set published_at = now() where slug = 'p-draft' $q$);
select tests.rejects('P09 [-] an author cannot publish through the function either',
  $q$ select public.set_content_status('website_pages', tests.page('p-approved'), 'published') $q$);
select tests.rejects('P10 [-] an author cannot approve',
  $q$ select public.set_content_status('website_pages', tests.page('p-review'), 'approved') $q$);
select tests.rejects('P11 [-] an author cannot submit another author''s draft',
  $q$ select public.set_content_status('website_pages', tests.page('p-draft2'), 'in_review') $q$);
select tests.rejects('P12 [-] an author cannot archive',
  $q$ select public.set_content_status('website_pages', tests.page('p-draft'), 'archived') $q$);
select tests.affects('P13 [+] an author submits their own draft for review',
  $q$ select public.set_content_status('website_pages', tests.page('p-draft'), 'in_review') $q$, 1);
select tests.row_count('P14 [+] the status change wrote one revision: submit, draft → in_review, by the author, with a snapshot',
  $q$ select 1 from public.content_revisions
      where entity_table = 'website_pages' and entity_id = tests.page('p-draft') and action = 'submit'
        and from_status = 'draft' and to_status = 'in_review' and actor_profile_id = tests.uid('cms_author')
        and snapshot ->> 'status' = 'in_review' and snapshot ->> 'slug' = 'p-draft' $q$, 1);

select tests.login('cms_editor');
select tests.affects('P15 [+] an editor edits any draft (another person''s)',
  $q$ update public.website_pages set body = '{"fr": "relu"}' where slug = 'p-draft2' $q$, 1);
select tests.rejects('P16 [-] direct status update rejected for an editor too',
  $q$ update public.website_pages set status = 'approved' where slug = 'p-draft2' $q$);
select tests.affects('P17 [+] an editor approves the page in review',
  $q$ select public.set_content_status('website_pages', tests.page('p-review'), 'approved') $q$, 1);
select tests.rejects('P18 [-] an editor cannot publish the approved page',
  $q$ select public.set_content_status('website_pages', tests.page('p-approved'), 'published') $q$);
select tests.rejects('P19 [-] an editor cannot archive',
  $q$ select public.set_content_status('website_pages', tests.page('p-published'), 'archived') $q$);
select tests.affects('P20 [-] an editor edits an approved page: 0 rows (what was approved is what gets published)',
  $q$ update public.website_pages set body = '{"fr": "x"}' where slug = 'p-approved' $q$, 0);

select tests.login('cms_publisher');
select tests.affects('P21 [-] a publisher (no cms.edit) edits a draft: 0 rows',
  $q$ update public.website_pages set body = '{"fr": "x"}' where slug = 'p-draft2' $q$, 0);
select tests.rejects('P22 [-] a publisher cannot approve the page in review',
  $q$ select public.set_content_status('website_pages', tests.page('p-draft'), 'approved') $q$);
select tests.rejects('P23 [-] without cms.skip_review a publisher cannot go from draft to published',
  $q$ select public.set_content_status('website_pages', tests.page('p-draft2'), 'published') $q$, '23514');
select tests.affects('P24 [+] a publisher publishes the approved page',
  $q$ select public.set_content_status('website_pages', tests.page('p-approved'), 'published') $q$, 1);
select tests.row_count('P25 [+] … published_at is set and the revision is written',
  $q$ select 1 from public.website_pages p
      join public.content_revisions r on r.entity_id = p.id and r.action = 'publish' and r.to_status = 'published'
      where p.slug = 'p-approved' and p.status = 'published' and p.published_at is not null $q$, 1);
select tests.anon();
select tests.row_count('P26 [+] … and the page is now public',
  $q$ select 1 from public.website_pages where slug = 'p-approved' $q$, 1);
select tests.login('cms_publisher');
select tests.rejects('P27 [-] a transition that does not exist (published → approved) is refused',
  $q$ select public.set_content_status('website_pages', tests.page('p-published'), 'approved') $q$, '23514');
select tests.rejects('P28 [-] a table that is not workflow content is refused',
  $q$ select public.set_content_status('persons', tests.person('Alpha'), 'archived') $q$, '22023');
select tests.affects('P29 [+] a publisher archives the published page',
  $q$ select public.set_content_status('website_pages', tests.page('p-published'), 'archived') $q$, 1);
select tests.row_count('P30 [+] … archived_at is set',
  $q$ select 1 from public.website_pages where slug = 'p-published' and status = 'archived' and archived_at is not null $q$, 1);
select tests.anon();
select tests.row_count('P31 [-] … and the page is no longer public',
  $q$ select 1 from public.website_pages where slug = 'p-published' $q$, 0);
select tests.login('cms_publisher');
select tests.affects('P32 [+] a publisher restores it: back to draft, not straight to public',
  $q$ select public.set_content_status('website_pages', tests.page('p-published'), 'draft') $q$, 1);
select tests.row_count('P33 [+] … draft again, archived_at and published_at cleared',
  $q$ select 1 from public.website_pages where slug = 'p-published' and status = 'draft'
        and archived_at is null and published_at is null $q$, 1);

-- skip_review: a church setting, switched on by whoever holds settings.manage at organization scope.
select tests.rejects('P34 [-] a publisher cannot switch cms.skip_review on themself (no settings.manage)',
  $q$ insert into public.settings (organization_id, key, value) values (tests.org('org1'), 'cms.skip_review', 'true') $q$);
select tests.login('b1_admin');
select tests.affects('P35 [+] (setup) a Branch Administrator writes cms.skip_review for their branch …',
  $q$ insert into public.settings (organization_id, branch_id, key, value)
      values (tests.org('org1'), tests.branch('B1'), 'cms.skip_review', 'true') $q$, 1);
select tests.login('cms_publisher');
select tests.rejects('P36 [-] … which changes nothing: only the organization-wide setting counts',
  $q$ select public.set_content_status('website_pages', tests.page('p-draft2'), 'published') $q$, '23514');
select tests.login('org1_admin');
select tests.affects('P37 [+] (setup) the Organization Administrator switches cms.skip_review on',
  $q$ insert into public.settings (organization_id, key, value) values (tests.org('org1'), 'cms.skip_review', 'true') $q$, 1);
select tests.login('cms_publisher');
select tests.affects('P38 [+] skip_review path: a publisher takes a draft straight to published',
  $q$ select public.set_content_status('website_pages', tests.page('p-draft2'), 'published') $q$, 1);
select tests.login('cms_editor');
select tests.rejects('P39 [-] skip_review does not let an editor publish',
  $q$ select public.set_content_status('website_pages', tests.page('p-b2-draft'), 'published') $q$);
select tests.login('cms_author');
select tests.rejects('P40 [-] … nor an author, even for their own draft',
  $q$ select public.set_content_status('website_pages', tests.page('p-b1-draft'), 'published') $q$);

-- Scope and tenant of the workflow function.
select tests.login('cms_org2_publisher');
select tests.rejects('P41 [-] an org2 publisher cannot change the status of an org1 page',
  $q$ select public.set_content_status('website_pages', tests.page('p-b1-approved'), 'published') $q$);
select tests.rejects('P42 [-] module off: an org2 publisher cannot archive org2''s own event (plan without `events`)',
  $q$ select public.set_content_status('events', tests.event('e2-published'), 'archived') $q$);
select tests.affects('P43 [+] … but can archive org2''s published sermon',
  $q$ select public.set_content_status('sermons', tests.sermon('s2-published'), 'archived') $q$, 1);
select tests.login('cms_b1_publisher');
select tests.rejects('P44 [-] cross-branch: a B1 publisher cannot archive an organization-wide page',
  $q$ select public.set_content_status('website_pages', tests.page('p-review'), 'archived') $q$);
select tests.rejects('P45 [-] cross-branch: a B1 publisher cannot publish a B2 page',
  $q$ select public.set_content_status('website_pages', tests.page('p-b2-draft'), 'published') $q$);
select tests.affects('P46 [+] a B1 publisher publishes the approved B1 page',
  $q$ select public.set_content_status('website_pages', tests.page('p-b1-approved'), 'published') $q$, 1);
select tests.login('cms_b1_editor');
select tests.row_count('P47 [+/-] a B1 editor reads the history of B1 content only (1 revision), not the organization-wide ones',
  $q$ select 1 from public.content_revisions $q$, 1);
select tests.login('member1');
select tests.row_count('P48 [-] a member without cms.view reads no revision',
  $q$ select 1 from public.content_revisions $q$, 0);
select tests.rejects('P49 [-] … and cannot use the workflow function',
  $q$ select public.set_content_status('website_pages', tests.page('p-b2-draft'), 'in_review') $q$);
select tests.login('suspended');
select tests.rejects('P50 [-] a suspended login cannot use the workflow function',
  $q$ select public.set_content_status('website_pages', tests.page('p-b2-draft'), 'in_review') $q$);

-- Revisions are append-only.
select tests.login('org1_admin');
select tests.row_count('P51 [+] the Organization Administrator reads the whole history of org1 (7 changes so far)',
  $q$ select 1 from public.content_revisions where organization_id = tests.org('org1') $q$, 7);
select tests.row_count('P51b [-] … and none of org2',
  $q$ select 1 from public.content_revisions where organization_id = tests.org('org2') $q$, 0);
select tests.rejects('P52 [-] revisions immutable: an administrator cannot update one',
  $q$ update public.content_revisions set action = 'approve' $q$);
select tests.rejects('P53 [-] … nor delete one',
  $q$ delete from public.content_revisions $q$);
select tests.rejects('P54 [-] … nor insert one by hand',
  $q$ insert into public.content_revisions (organization_id, entity_table, entity_id, action, from_status, to_status, snapshot)
      values (tests.org('org1'), 'website_pages', tests.page('p-draft'), 'publish', 'draft', 'published', '{}') $q$);
select tests.owner();
select tests.rejects('P55 [-] (owner, no RLS) UPDATE of a revision: refused by trigger even for the table owner',
  $q$ update public.content_revisions set action = 'approve' $q$);
select tests.rejects('P56 [-] (owner, no RLS) DELETE of a revision',
  $q$ delete from public.content_revisions $q$);
select tests.rejects('P57 [-] (owner, no RLS) TRUNCATE of revisions',
  $q$ truncate public.content_revisions $q$);
select tests.row_count('P58 [+] every status change above is also in the audit log, with the actor',
  $q$ select 1 from public.audit_logs where table_name = 'website_pages' and action = 'UPDATE'
        and 'status' = any (changed_columns) and actor_profile_id is not null $q$, 7);
rollback;

\echo
\echo == Q. Navigation, service times, public profile, media (no review step: live at once)
begin;
select tests.cms_setup();
select tests.login('cms_editor');
select tests.rejects('Q01 [-] an editor (no cms.publish) cannot add a navigation item',
  $q$ insert into public.website_navigation (organization_id, location, label, href)
      values (tests.org('org1'), 'header', '{"fr": "x"}', '/x') $q$);
select tests.affects('Q02 [-] an editor cannot change the public profile: 0 rows',
  $q$ update public.organization_public_profiles set pastor_name = 'Hacked' where organization_id = tests.org('org1') $q$, 0);
select tests.row_count('Q03 [+] an editor sees both navigation items, the hidden one included',
  $q$ select 1 from public.website_navigation $q$, 2);
select tests.login('cms_publisher');
select tests.affects('Q04 [+] a publisher adds a navigation item',
  $q$ insert into public.website_navigation (organization_id, location, label, href)
      values (tests.org('org1'), 'footer', '{"fr": "Contact"}', '/contact') $q$, 1);
select tests.affects('Q05 [+] a publisher updates the public profile of org1',
  $q$ update public.organization_public_profiles set brand_primary = '#123456' where organization_id = tests.org('org1') $q$, 1);
select tests.affects('Q06 [-] … but not org2''s: 0 rows',
  $q$ update public.organization_public_profiles set pastor_name = 'Hacked' where organization_id = tests.org('org2') $q$, 0);
select tests.rejects('Q07 [-] a publisher cannot add navigation to org2',
  $q$ insert into public.website_navigation (organization_id, location, label, href)
      values (tests.org('org2'), 'header', '{"fr": "x"}', '/x') $q$);
select tests.affects('Q08 [+] a publisher deletes a navigation item',
  $q$ delete from public.website_navigation where href = '/hidden' $q$, 1);
select tests.rejects('Q09 [-] nobody deletes a page through the API (no privilege: content is archived)',
  $q$ delete from public.website_pages where slug = 'p-draft' $q$);
select tests.login('cms_b1_publisher');
select tests.rejects('Q10 [-] a B1 publisher cannot add organization-wide navigation',
  $q$ insert into public.website_navigation (organization_id, location, label, href)
      values (tests.org('org1'), 'header', '{"fr": "x"}', '/x') $q$);
select tests.affects('Q11 [-] a B1 publisher cannot change the organization''s public profile: 0 rows',
  $q$ update public.organization_public_profiles set pastor_name = 'Hacked' where organization_id = tests.org('org1') $q$, 0);
select tests.affects('Q12 [+] a B1 publisher adds a service time for B1',
  $q$ insert into public.service_schedules (organization_id, branch_id, weekday, start_time)
      values (tests.org('org1'), tests.branch('B1'), 5, '18:30') $q$, 1);
select tests.rejects('Q13 [-] a B1 publisher adds a service time for B2',
  $q$ insert into public.service_schedules (organization_id, branch_id, weekday, start_time)
      values (tests.org('org1'), tests.branch('B2'), 5, '18:30') $q$);
select tests.affects('Q14 [-] a B1 publisher changes B2''s service time: 0 rows',
  $q$ update public.service_schedules set start_time = '11:00' where branch_id = tests.branch('B2') $q$, 0);
select tests.affects('Q15 [-] a B1 publisher deletes B2''s service time: 0 rows',
  $q$ delete from public.service_schedules where branch_id = tests.branch('B2') $q$, 0);
select tests.login('cms_author');
select tests.affects('Q16 [+] an author registers an upload under the organization''s folder',
  $q$ insert into public.media_assets (organization_id, storage_path, mime_type, alt)
      values (tests.org('org1'), tests.org('org1')::text || '/hq/pages/new.png', 'image/png', '{"fr": "photo"}') $q$, 1);
select tests.rejects('Q17 [-] an author registers an upload under another organization''s folder',
  $q$ insert into public.media_assets (organization_id, storage_path, mime_type)
      values (tests.org('org1'), tests.org('org2')::text || '/hq/pages/new.png', 'image/png') $q$, '23514');
select tests.row_count('Q18 [+] an author sees all 3 media rows of org1, private ones included',
  $q$ select 1 from public.media_assets $q$, 3);
select tests.login('cms_author2');
select tests.affects('Q19 [-] another author cannot edit that upload: 0 rows',
  $q$ update public.media_assets set alt = '{"fr": "Hacked"}' where storage_path like '%/new.png' $q$, 0);
select tests.login('cms_editor');
select tests.affects('Q20 [+] an editor can',
  $q$ update public.media_assets set alt = '{"fr": "corrigé"}' where storage_path like '%/new.png' $q$, 1);
select tests.login('cms_org2_editor');
select tests.row_count('Q21 [-] an org2 editor sees of org1''s media only the public asset',
  $q$ select 1 from public.media_assets where organization_id = tests.org('org1') $q$, 1);
select tests.rejects('Q22 [-] an org2 editor registers media in org1',
  $q$ insert into public.media_assets (organization_id, storage_path, mime_type)
      values (tests.org('org1'), tests.org('org1')::text || '/hq/x.png', 'image/png') $q$);
select tests.login('org1_admin');
select tests.affects('Q23 [+] the new roles can be granted: the Organization Administrator makes someone Website Editor of B1',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by)
      values (tests.org('org1'), tests.uid('outsider'), tests.role('website_editor'), 'branch', tests.branch('B1'), tests.uid('org1_admin')) $q$, 1);
select tests.login('cms_editor');
select tests.rejects('Q24 [-] a Website Editor cannot grant a website role',
  $q$ insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by)
      values (tests.org('org1'), tests.uid('invitee'), tests.role('website_author'), 'branch', tests.branch('B1'), tests.uid('cms_editor')) $q$);
rollback;

\echo
\echo == R. Contact and visit inquiries
begin;
select tests.cms_setup();
select tests.anon();
select tests.affects('R01 [+] anon submits an inquiry with consent',
  $q$ select public.submit_contact_inquiry('org1', 'contact', '  Jean   Test ', 'Jean@Example.TEST', null, 'Bonjour', 'fr', true) $q$, 1);
select tests.rejects('R02 [-] consent false: rejected',
  $q$ select public.submit_contact_inquiry('org1', 'contact', 'No Consent', 'nc@example.test', null, 'Bonjour', 'fr', false) $q$, '22023');
select tests.rejects('R03 [-] consent missing (null): rejected',
  $q$ select public.submit_contact_inquiry('org1', 'contact', 'No Consent', 'nc@example.test', null, 'Bonjour', 'fr', null) $q$, '22023');
select tests.rejects('R04 [-] consent omitted (default): rejected',
  $q$ select public.submit_contact_inquiry(org_slug => 'org1', kind => 'contact', name => 'No Consent', email => 'nc@example.test', message => 'x') $q$, '22023');
select tests.rejects('R05 [-] malformed e-mail',
  $q$ select public.submit_contact_inquiry('org1', 'contact', 'Bad', 'not-an-email', null, 'x', 'fr', true) $q$, '22023');
select tests.rejects('R06 [-] e-mail carrying a line break (header injection)',
  $q$ select public.submit_contact_inquiry('org1', 'contact', 'Bad', E'a@example.test\nbcc: x@example.test', null, 'x', 'fr', true) $q$, '22023');
select tests.rejects('R07 [-] neither e-mail nor phone',
  $q$ select public.submit_contact_inquiry('org1', 'visit', 'Nobody', null, null, null, 'fr', true) $q$, '22023');
select tests.rejects('R08 [-] name too long (121 characters)',
  $q$ select public.submit_contact_inquiry('org1', 'contact', repeat('a', 121), 'l@example.test', null, 'x', 'fr', true) $q$, '22023');
select tests.rejects('R09 [-] message too long (4001 characters)',
  $q$ select public.submit_contact_inquiry('org1', 'contact', 'Long', 'l@example.test', null, repeat('a', 4001), 'fr', true) $q$, '22023');
select tests.rejects('R10 [-] a contact inquiry without a message',
  $q$ select public.submit_contact_inquiry('org1', 'contact', 'Empty', 'e@example.test', null, '   ', 'fr', true) $q$, '22023');
select tests.rejects('R11 [-] unknown kind',
  $q$ select public.submit_contact_inquiry('org1', 'prayer', 'Kind', 'k@example.test', null, 'x', 'fr', true) $q$, '22023');
select tests.rejects('R12 [-] unknown organization',
  $q$ select public.submit_contact_inquiry('does-not-exist', 'contact', 'Org', 'o@example.test', null, 'x', 'fr', true) $q$, '22023');
select tests.rejects('R13 [-] malformed phone',
  $q$ select public.submit_contact_inquiry('org1', 'visit', 'Phone', null, 'call me maybe', null, 'fr', true) $q$, '22023');
select tests.affects('R14 [+] a visit inquiry with a phone number only and no message is accepted',
  $q$ select public.submit_contact_inquiry('org1', 'visit', 'Marie Test', null, '+243 000 000 000', null, null, true) $q$, 1);
select tests.sees_nothing('R15 [-] anon cannot read back what was submitted',
  $q$ select 1 from public.contact_inquiries $q$);
select tests.login('outsider');
select tests.affects('R16 [+] a signed-in visitor can use the form too',
  $q$ select public.submit_contact_inquiry('org1', 'contact', 'Signed In', 'si@example.test', null, 'Hello', 'en', true) $q$, 1);
select tests.row_count('R17 [-] … and cannot read inquiries either',
  $q$ select 1 from public.contact_inquiries $q$, 0);

select tests.login('org1_admin');
select tests.row_count('R18 [+] the Organization Administrator (inquiries.view) sees the 6 inquiries of org1',
  $q$ select 1 from public.contact_inquiries $q$, 6);
select tests.row_count('R19 [+] the submission was stored normalised: trimmed name, lower-case e-mail, consent, status new, no branch',
  $q$ select 1 from public.contact_inquiries where name = 'Jean Test' and email = 'jean@example.test'
        and consent_given and status = 'new' and branch_id is null and preferred_locale = 'fr' and kind = 'contact' $q$, 1);
select tests.row_count('R20 [-] … and no inquiry of org2',
  $q$ select 1 from public.contact_inquiries where organization_id = tests.org('org2') $q$, 0);
select tests.rejects('R21 [-] even an administrator cannot insert an inquiry directly',
  $q$ insert into public.contact_inquiries (organization_id, kind, name, email, consent_given)
      values (tests.org('org1'), 'contact', 'X', 'x@example.test', true) $q$);
select tests.rejects('R22 [-] … nor delete one',
  $q$ delete from public.contact_inquiries $q$);
select tests.login('cms_editor');
select tests.row_count('R23 [-] a Website Editor (no inquiries.view) reads no inquiry',
  $q$ select 1 from public.contact_inquiries $q$, 0);
select tests.login('member1');
select tests.row_count('R24 [-] a member reads no inquiry',
  $q$ select 1 from public.contact_inquiries $q$, 0);
select tests.login('b1_admin');
select tests.row_count('R25 [+/-] cross-branch: the B1 administrator sees the B1 inquiry only (not B2''s, not the organization-wide ones)',
  $q$ select name from public.contact_inquiries where name = 'Inquiry B1'
      union all select name from public.contact_inquiries where name <> 'Inquiry B1' $q$, 1);
select tests.affects('R26 [+] the B1 administrator takes the B1 inquiry in hand',
  $q$ update public.contact_inquiries set status = 'in_progress', handled_by = tests.uid('b1_admin') where id = tests.inquiry('Inquiry B1') $q$, 1);
select tests.affects('R27 [-] … but not the B2 inquiry: 0 rows',
  $q$ update public.contact_inquiries set status = 'closed' where id = tests.inquiry('Inquiry B2') $q$, 0);
select tests.rejects('R28 [-] what the visitor wrote cannot be edited',
  $q$ update public.contact_inquiries set message = 'rewritten' where id = tests.inquiry('Inquiry B1') $q$);
select tests.rejects('R29 [-] an inquiry cannot be moved to another branch through the API',
  $q$ update public.contact_inquiries set branch_id = tests.branch('B2') where id = tests.inquiry('Inquiry B1') $q$);
select tests.rejects('R30 [-] handled_by cannot be pointed at somebody else',
  $q$ update public.contact_inquiries set handled_by = tests.uid('org2_admin') where id = tests.inquiry('Inquiry B1') $q$);
select tests.login('overseer');
select tests.row_count('R31 [-] a role without inquiries.view (Regional Overseer) reads no inquiry',
  $q$ select 1 from public.contact_inquiries $q$, 0);

select tests.owner();
select tests.row_count('R32 [+] the audit log records that inquiries arrived (4 fixtures + 3 submitted) …',
  $q$ select 1 from public.audit_logs where table_name = 'contact_inquiries' and action = 'INSERT' $q$, 7);
select tests.row_count('R33 [-] … without copying name, e-mail, phone or message into it',
  $q$ select 1 from public.audit_logs where table_name = 'contact_inquiries'
        and (new_values ?| array['name', 'email', 'phone', 'message'] or old_values ?| array['name', 'email', 'phone', 'message']) $q$, 0);
select tests.rejects('R34 [-] (owner, no RLS) a row without consent cannot exist: check constraint',
  $q$ insert into public.contact_inquiries (organization_id, kind, name, email, consent_given)
      values (tests.org('org1'), 'contact', 'X', 'x@example.test', false) $q$, '23514');

-- Abuse guard.
select tests.anon();
select public.submit_contact_inquiry('org1', 'contact', 'Jean Test', 'jean@example.test', null, 'encore', 'fr', true);
select public.submit_contact_inquiry('org1', 'contact', 'Jean Test', 'jean@example.test', null, 'encore', 'fr', true);
select tests.rejects('R35 [-] the same sender is stopped at the 4th inquiry within 10 minutes',
  $q$ select public.submit_contact_inquiry('org1', 'contact', 'Jean Test', 'JEAN@example.test', null, 'encore', 'fr', true) $q$, 'PT429');
select tests.affects('R36 [+] … another sender is still accepted',
  $q$ select public.submit_contact_inquiry('org1', 'contact', 'Autre Test', 'autre@example.test', null, 'x', 'fr', true) $q$, 1);
select tests.owner();
insert into public.contact_inquiries (organization_id, kind, name, email, consent_given)
select tests.org('org1'), 'contact', 'Flood ' || g, 'flood' || g || '@example.test', true from generate_series(1, 20) g;
select tests.anon();
select tests.rejects('R37 [-] per-organization cap: more than 20 inquiries in a minute are refused',
  $q$ select public.submit_contact_inquiry('org1', 'contact', 'One More', 'more@example.test', null, 'x', 'fr', true) $q$, 'PT429');
select tests.affects('R38 [+] … the cap is per organization: org2 still accepts',
  $q$ select public.submit_contact_inquiry('org2', 'contact', 'Org Two', 'two@example.test', null, 'x', 'en', true) $q$, 1);
select tests.owner();
update public.organizations set status = 'suspended' where slug = 'org2';
select tests.anon();
select tests.rejects('R39 [-] an inactive (suspended) organization does not accept inquiries',
  $q$ select public.submit_contact_inquiry('org2', 'contact', 'Late', 'late@example.test', null, 'x', 'en', true) $q$, '22023');
rollback;
