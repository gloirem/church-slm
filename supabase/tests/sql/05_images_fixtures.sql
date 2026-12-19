-- TEST ONLY. Fixtures for images.test.sql (static media paths, event images,
-- main services). tests.images_setup() runs tests.gaps_setup() first and adds,
-- inside the calling transaction (rolled back with it):
--   media_assets  org1: static/hero.webp (public, static_path), static/hidden.webp (not public, static_path)
--                 org2: static/logo.webp (public, static_path)
--   events        org1 e-published gets the org1 static image
--   service_schedules  org1: one extra weekly gathering that is not a main service

create function tests.images_setup() returns void language plpgsql as $fn$
declare
  o1 uuid := tests.org('org1');
  o2 uuid := tests.org('org2');
begin
  perform tests.gaps_setup();

  insert into public.media_assets (organization_id, storage_path, mime_type, is_public, static_path, alt, width, height) values
    (o1, o1::text || '/hq/static/hero.webp',   'image/webp', true,  '/churches/org1/hero.webp',   '{"fr": "Photo", "en": "Photo"}', 1400, 737),
    (o1, o1::text || '/hq/static/hidden.webp', 'image/webp', false, '/churches/org1/hidden.webp', null, null, null),
    (o2, o2::text || '/hq/static/logo.webp',   'image/webp', true,  '/churches/org2/logo.webp',   null, null, null);

  update public.events set image_media_id = tests.media('static/hero.webp') where slug = 'e-published';

  insert into public.service_schedules (organization_id, weekday, start_time, end_time, label, position, is_main) values
    (o1, 3, '17:00', '19:00', '{"fr": "Culte d’enseignement", "en": "Teaching service"}', 5, false);
end $fn$;

grant execute on all functions in schema tests to anon, authenticated;
