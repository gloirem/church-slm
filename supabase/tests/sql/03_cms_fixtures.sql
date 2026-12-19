-- TEST ONLY. Phase 2 (website / CMS) fixtures, as a function: each block of
-- cms.test.sql calls tests.cms_setup() inside its own transaction and rolls it
-- back, so the Phase 1 tests keep their fixture counts.
-- Loaded as the cluster superuser, which is not an API user: the workflow guard
-- lets it insert rows in any status directly.
--
--   org1 (plan network: website, sermons, events)     org2 (plan entry: website, sermons — NOT events)
--   logins: cms_author, cms_author2 (Website Author, org1)
--           cms_editor, cms_publisher (org1)           cms_org2_editor, cms_org2_publisher (org2)
--           cms_b1_editor, cms_b1_publisher (branch B1 only)

create function tests.page(p_slug text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.website_pages where slug = p_slug $$;
create function tests.event(p_slug text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.events where slug = p_slug $$;
create function tests.sermon(p_slug text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.sermons where slug = p_slug $$;
create function tests.inquiry(p_name text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.contact_inquiries where name = p_name $$;
create function tests.media(p_path_suffix text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.media_assets where storage_path like '%/' || p_path_suffix $$;

create function tests.cms_setup() returns void language plpgsql as $fn$
declare
  o1 uuid := tests.org('org1');
  o2 uuid := tests.org('org2');
  b1 uuid := tests.branch('B1');
  b2 uuid := tests.branch('B2');
  a1 uuid; a2 uuid;
begin
  insert into auth.users (email, email_confirmed_at)
  select u || '@example.test', now()
  from unnest(array['cms_author', 'cms_author2', 'cms_editor', 'cms_publisher',
                    'cms_b1_editor', 'cms_b1_publisher', 'cms_org2_editor', 'cms_org2_publisher']) u;
  a1 := tests.uid('cms_author');
  a2 := tests.uid('cms_author2');

  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, valid_from) values
    (o1, a1,                              tests.role('website_author'),    'organization', null, now() - interval '1 day'),
    (o1, a2,                              tests.role('website_author'),    'organization', null, now() - interval '1 day'),
    (o1, tests.uid('cms_editor'),         tests.role('website_editor'),    'organization', null, now() - interval '1 day'),
    (o1, tests.uid('cms_publisher'),      tests.role('website_publisher'), 'organization', null, now() - interval '1 day'),
    (o1, tests.uid('cms_b1_editor'),      tests.role('website_editor'),    'branch',       b1,   now() - interval '1 day'),
    (o1, tests.uid('cms_b1_publisher'),   tests.role('website_publisher'), 'branch',       b1,   now() - interval '1 day'),
    (o2, tests.uid('cms_org2_editor'),    tests.role('website_editor'),    'organization', null, now() - interval '1 day'),
    (o2, tests.uid('cms_org2_publisher'), tests.role('website_publisher'), 'organization', null, now() - interval '1 day');

  -- Pages: 10 in org1 (one per situation), 2 in org2.
  insert into public.website_pages
    (organization_id, branch_id, slug, title, status, publish_at, published_at, archived_at, created_by) values
    (o1, null, 'p-published',   '{"fr": "Publiée"}',        'published', null,                     now() - interval '2 days', null,  a1),
    (o1, null, 'p-draft',       '{"fr": "Brouillon"}',      'draft',     null,                     null,                      null,  a1),
    (o1, null, 'p-draft2',      '{"fr": "Brouillon 2"}',    'draft',     null,                     null,                      null,  a2),
    (o1, null, 'p-review',      '{"fr": "En relecture"}',   'in_review', null,                     null,                      null,  a1),
    (o1, null, 'p-approved',    '{"fr": "Approuvée"}',      'approved',  null,                     null,                      null,  a1),
    (o1, null, 'p-archived',    '{"fr": "Archivée"}',       'archived',  null,                     now() - interval '9 days', now(), a1),
    (o1, null, 'p-future',      '{"fr": "Programmée"}',     'published', now() + interval '7 days', now(),                    null,  a1),
    (o1, b1,   'p-b1-draft',    '{"fr": "B1 brouillon"}',   'draft',     null,                     null,                      null,  a1),
    (o1, b1,   'p-b1-approved', '{"fr": "B1 approuvée"}',   'approved',  null,                     null,                      null,  a1),
    (o1, b2,   'p-b2-draft',    '{"fr": "B2 brouillon"}',   'draft',     null,                     null,                      null,  a1),
    (o2, null, 'q-published',   '{"en": "Published"}',      'published', null,                     now() - interval '2 days', null,  null),
    (o2, null, 'q-draft',       '{"en": "Draft"}',          'draft',     null,                     null,                      null,  null);

  insert into public.sermon_series (organization_id, slug, title, status, published_at) values
    (o1, 'ser-published', '{"fr": "Série"}',           'published', now()),
    (o1, 'ser-draft',     '{"fr": "Série brouillon"}', 'draft',     null);

  insert into public.sermons (organization_id, slug, title, status, published_at) values
    (o1, 's-published',  '{"fr": "Prédication"}',     'published', now()),
    (o1, 's-draft',      '{"fr": "Prédication b."}',  'draft',     null),
    (o2, 's2-published', '{"en": "Sermon"}',          'published', now());

  insert into public.announcements (organization_id, title, status, published_at) values
    (o1, '{"fr": "Annonce"}',           'published', now()),
    (o1, '{"fr": "Annonce brouillon"}', 'draft',     null);

  insert into public.events (organization_id, slug, title, starts_at, is_public, status, published_at) values
    (o1, 'e-published', '{"fr": "Événement"}',        now() + interval '10 days', true,  'published', now()),
    (o1, 'e-internal',  '{"fr": "Événement interne"}', now() + interval '10 days', false, 'published', now()),
    (o1, 'e-draft',     '{"fr": "Événement b."}',     now() + interval '10 days', true,  'draft',     null),
    (o2, 'e2-published', '{"en": "Event"}',           now() + interval '10 days', true,  'published', now());

  insert into public.website_navigation (organization_id, location, label, href, is_visible) values
    (o1, 'header', '{"fr": "Accueil"}', '/',       true),
    (o1, 'header', '{"fr": "Caché"}',   '/hidden', false);

  insert into public.service_schedules (organization_id, branch_id, weekday, start_time, is_active) values
    (o1, b1, 0, '09:00', true),
    (o1, b2, 0, '10:00', true),
    (o1, b1, 3, '18:00', false);

  insert into public.media_assets (organization_id, storage_path, mime_type, is_public, created_by) values
    (o1, o1::text || '/hq/pages/public.jpg',  'image/jpeg', true,  a1),
    (o1, o1::text || '/hq/pages/private.jpg', 'image/jpeg', false, a1);

  insert into public.organization_public_profiles (organization_id, pastor_name) values
    (o1, 'Test Pastor One'), (o2, 'Test Pastor Two');

  insert into public.contact_inquiries (organization_id, branch_id, kind, name, email, message, consent_given, created_at) values
    (o1, null, 'contact', 'Inquiry Org1', 'i1@example.test', 'test', true, now() - interval '2 days'),
    (o1, b1,   'visit',   'Inquiry B1',   'i2@example.test', 'test', true, now() - interval '2 days'),
    (o1, b2,   'visit',   'Inquiry B2',   'i3@example.test', 'test', true, now() - interval '2 days'),
    (o2, null, 'contact', 'Inquiry Org2', 'i4@example.test', 'test', true, now() - interval '2 days');
end $fn$;

grant execute on all functions in schema tests to anon, authenticated;
