-- Phase 2b: static media paths (interim home of images until Storage is live),
-- event images, main services versus weekly gatherings. Run through run.sh.
--
-- Same conventions as gaps.test.sql. Every block starts with tests.images_setup()
-- (tests/sql/05_images_fixtures.sql), which includes the CMS and gaps fixtures.

\echo
\echo == W. Media with a static path: public read unchanged, only the back office sets the path
begin;
select tests.images_setup();
select tests.anon();
select tests.row_count('W01 [+] anon reads the public media row of org1 with its static path',
  $q$ select 1 from public.media_assets where static_path = '/churches/org1/hero.webp' $q$, 1);
select tests.row_count('W02 [-] anon: a media row that is not public stays invisible, static path or not',
  $q$ select 1 from public.media_assets where static_path = '/churches/org1/hidden.webp' $q$, 0);
select tests.row_count('W03 [+/-] anon sees exactly the public rows (1 uploaded + 1 static of org1, 1 static of org2)',
  $q$ select 1 from public.media_assets $q$, 3);
select tests.rejects('W04 [-] anon cannot change a static path',
  $q$ update public.media_assets set static_path = '/churches/org1/other.webp' $q$);
select tests.rejects('W05 [-] anon cannot insert media',
  $q$ insert into public.media_assets (organization_id, storage_path, mime_type, static_path)
      values (tests.org('org1'), tests.org('org1')::text || '/hq/x.webp', 'image/webp', '/churches/org1/x.webp') $q$);

select tests.login('cms_author');
select tests.rejects('W06 [-] an author cannot add media with a static path (back office only)',
  $q$ insert into public.media_assets (organization_id, storage_path, mime_type, static_path)
      values (tests.org('org1'), tests.org('org1')::text || '/hq/a.webp', 'image/webp', '/churches/org1/a.webp') $q$);
select tests.rejects('W07 [-] an author cannot point their own upload at a static file',
  $q$ update public.media_assets set static_path = '/churches/org1/hero.webp' where id = tests.media('pages/public.jpg') $q$);
select tests.affects('W08 [+] an author still adds ordinary media (no static path)',
  $q$ insert into public.media_assets (organization_id, storage_path, mime_type)
      values (tests.org('org1'), tests.org('org1')::text || '/hq/b.webp', 'image/webp') $q$, 1);
select tests.affects('W09 [+] an author still edits the alt text of their own upload',
  $q$ update public.media_assets set alt = '{"fr": "Texte"}' where id = tests.media('pages/public.jpg') $q$, 1);
select tests.login('cms_editor');
select tests.rejects('W10 [-] an editor cannot move a static path to another file',
  $q$ update public.media_assets set static_path = '/churches/org1/hidden.webp' where id = tests.media('static/hero.webp') $q$);
select tests.affects('W11 [+] an editor edits the alt text of a static image (path untouched)',
  $q$ update public.media_assets set alt = '{"fr": "Nouvelle description"}' where id = tests.media('static/hero.webp') $q$, 1);
select tests.affects('W12 [+] an editor may clear a static path (the file is then served from Storage)',
  $q$ update public.media_assets set static_path = null where id = tests.media('static/hidden.webp') $q$, 1);
select tests.login('cms_publisher');
select tests.affects('W13 [-] a publisher (no cms.create / cms.edit) cannot set a static path either: 0 rows',
  $q$ update public.media_assets set static_path = '/churches/org1/logo.webp' where id = tests.media('pages/public.jpg') $q$, 0);
select tests.login('cms_org2_editor');
select tests.affects('W14 [-] staff of org2 cannot touch org1''s static image: 0 rows',
  $q$ update public.media_assets set alt = '{"en": "Hacked"}' where id = tests.media('static/hero.webp') $q$, 0);

select tests.owner();
select tests.rejects('W15 [-] a static path outside /churches/ is refused (owner, no RLS)',
  $q$ update public.media_assets set static_path = '/images/hero.webp' where id = tests.media('static/hero.webp') $q$, '23514');
select tests.rejects('W16 [-] an absolute URL is refused as a static path (owner, no RLS)',
  $q$ update public.media_assets set static_path = 'https://example.org/churches/org1/hero.webp' where id = tests.media('static/hero.webp') $q$, '23514');
select tests.rejects('W17 [-] a path with ".." is refused (owner, no RLS)',
  $q$ update public.media_assets set static_path = '/churches/org1/../org2/logo.webp' where id = tests.media('static/hero.webp') $q$, '23514');
select tests.rejects('W18 [-] a script or SVG extension is refused (owner, no RLS)',
  $q$ update public.media_assets set static_path = '/churches/org1/logo.svg' where id = tests.media('static/hero.webp') $q$, '23514');
select tests.rejects('W19 [-] a query string is refused (owner, no RLS)',
  $q$ update public.media_assets set static_path = '/churches/org1/hero.webp?x=1' where id = tests.media('static/hero.webp') $q$, '23514');
select tests.rejects('W20 [-] a path in another church''s folder is refused (owner, no RLS)',
  $q$ update public.media_assets set static_path = '/churches/org2/logo.webp' where id = tests.media('static/hero.webp') $q$, '23514');
select tests.rejects('W21 [-] … also on insert (owner, no RLS)',
  $q$ insert into public.media_assets (organization_id, storage_path, mime_type, static_path)
      values (tests.org('org1'), tests.org('org1')::text || '/hq/c.webp', 'image/webp', '/churches/org2/c.webp') $q$, '23514');
select tests.affects('W22 [+] the back office sets a static path inside the church''s own folder',
  $q$ update public.media_assets set static_path = '/churches/org1/nuru/cover-01.webp' where id = tests.media('pages/public.jpg') $q$, 1);
select tests.row_count('W23 [+] media changes are in the audit log (owner, no RLS)',
  $q$ select 1 from public.audit_logs where table_name = 'media_assets' and action = 'UPDATE'
        and actor_profile_id = tests.uid('cms_editor') $q$, 2);
delete from public.plan_modules where plan_id = tests.plan('entry') and module_code = 'website';
select tests.anon();
select tests.row_count('W24 [-] `website` module removed from org2''s plan: its static image is no longer public',
  $q$ select 1 from public.media_assets where organization_id = tests.org('org2') $q$, 0);
rollback;

\echo
\echo == X. Event images and main services
begin;
select tests.images_setup();
select tests.anon();
select tests.row_count('X01 [+] anon reads the image of a published public event and resolves its media row',
  $q$ select 1 from public.events e join public.media_assets m on m.id = e.image_media_id
      where e.slug = 'e-published' and m.static_path = '/churches/org1/hero.webp' $q$, 1);
select tests.rejects('X02 [-] anon cannot set an event image',
  $q$ update public.events set image_media_id = null $q$);
select tests.row_count('X03 [+] anon reads is_main: org1 has one weekly gathering that is not a main service',
  $q$ select 1 from public.service_schedules where organization_id = tests.org('org1') and not is_main $q$, 1);
select tests.row_count('X04 [+] rows that existed before the column are main services',
  $q$ select 1 from public.service_schedules where is_main is null $q$, 0);
select tests.rejects('X05 [-] anon cannot change is_main',
  $q$ update public.service_schedules set is_main = true $q$);

select tests.login('cms_editor');
select tests.affects('X06 [+] an editor gives a draft event an image of their church',
  $q$ update public.events set image_media_id = tests.media('static/hero.webp') where slug = 'e-draft' $q$, 1);
select tests.login('cms_author');
select tests.affects('X07 [-] an author cannot change the image of a published event: 0 rows',
  $q$ update public.events set image_media_id = null where slug = 'e-published' $q$, 0);
select tests.affects('X08 [-] an author cannot change is_main (needs cms.publish): 0 rows',
  $q$ update public.service_schedules set is_main = true where organization_id = tests.org('org1') $q$, 0);
select tests.login('cms_publisher');
select tests.affects('X09 [+] a publisher marks the gathering as a main service',
  $q$ update public.service_schedules set is_main = true where organization_id = tests.org('org1') and not is_main $q$, 1);
select tests.affects('X10 [-] a publisher of org1 cannot change org2''s service times: 0 rows',
  $q$ update public.service_schedules set is_main = false where organization_id = tests.org('org2') $q$, 0);

select tests.owner();
select tests.rejects('X11 [-] an event cannot use another church''s image (owner, no RLS)',
  $q$ update public.events set image_media_id = tests.media('static/logo.webp') where slug = 'e-draft' $q$, '23503');
select tests.rejects('X12 [-] an event image must be an existing media row (owner, no RLS)',
  $q$ update public.events set image_media_id = gen_random_uuid() where slug = 'e-draft' $q$, '23503');
rollback;
