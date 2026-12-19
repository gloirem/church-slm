-- TEST ONLY. Fixtures for gaps.test.sql (homepage sections, end times, public
-- branch listing, my_permissions). tests.gaps_setup() runs tests.cms_setup()
-- first and adds, inside the calling transaction (rolled back with it):
--   website_sections  org1: hero (visible), vision (hidden)     org2: hero (visible)
--   branches          org1: B2 gets an address; B3 inactive; B4 archived
--   one service time with an end, one all-day published public event

create function tests.gaps_setup() returns void language plpgsql as $fn$
declare
  o1 uuid := tests.org('org1');
  o2 uuid := tests.org('org2');
begin
  perform tests.cms_setup();

  insert into public.website_sections (organization_id, code, content, position, is_visible) values
    (o1, 'hero',   '{"eyebrow": {"fr": "Bienvenue"}, "actions": [{"fr": "Venir"}]}', 0, true),
    (o1, 'vision', '{"headline": {"fr": "Vision masquée"}}',                         1, false),
    (o2, 'hero',   '{"eyebrow": {"en": "Welcome"}}',                                 0, true);

  update public.branches set address = '1 Test Street, Test City', service_times = '{"sunday": "10:00"}'
  where code = 'B2';
  insert into public.branches (organization_id, name, code, status, archived_at) values
    (o1, 'Branch B3 (inactive)', 'B3', 'inactive', null),
    (o1, 'Branch B4 (archived)', 'B4', 'active',   now());

  update public.service_schedules set end_time = '11:30' where branch_id = tests.branch('B1') and weekday = 0;
  update public.events set is_all_day = true where slug = 'e-published';
end $fn$;

grant execute on all functions in schema tests to anon, authenticated;
