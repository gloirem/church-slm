-- CHURCH OS · Event posters and the website feed.

\echo
\echo == PO. Event posters and website feed
begin;
select tests.login('delegate');
select public.ev_create_event(tests.org('org1'), tests.branch('B1'), true, 'Conférence affiche', null, 'Temple central', now() + interval '10 days', now() + interval '12 days', true, 'conference', null);
select public.ev_create_event(tests.org('org1'), tests.branch('B1'), true, 'Réunion interne', null, null, now() + interval '10 days', null, false, 'other', null);
create temp table pe as select
  (select event_id from public.ev_plans where id = tests.evplan('Conférence affiche')) pub,
  (select event_id from public.ev_plans where id = tests.evplan('Réunion interne')) priv;
grant select on pe to anon, authenticated;
select tests.affects('PO01 [+] the events team adds the poster and the website details',
  $q$ insert into public.event_site_info (organization_id, event_id, poster, theme, speakers)
      values (tests.org('org1'), (select pub from pe), 'data:image/jpeg;base64,/9j/4AAQ', 'Lève-toi et brille', 'Pasteur Test') $q$, 1);
select tests.affects('PO02 [+] … and on the private event too',
  $q$ insert into public.event_site_info (organization_id, event_id, theme) values (tests.org('org1'), (select priv from pe), 'Secret') $q$, 1);
select tests.rejects('PO03 [-] a poster must be an image',
  $q$ update public.event_site_info set poster = 'data:text/html;base64,PHNjcmlwdD4=' where event_id = (select pub from pe) $q$, '23514');
select tests.login('member1');
select tests.affects('PO04 [-] a member cannot change a poster',
  $q$ update public.event_site_info set theme = 'x' where event_id = (select pub from pe) $q$, 0);
select tests.owner();
update public.events set status = 'published', published_at = now() where id in ((select pub from pe), (select priv from pe));
select tests.anon();
select tests.row_count('PO05 [+] the website feed has the public event with its poster and details',
  $q$ select 1 from jsonb_array_elements(public.site_feed('org1') -> 'evenements') e
       where e ->> 'titre' = 'Conférence affiche' and e ->> 'affiche' like 'data:image/jpeg;base64,%' and e ->> 'theme' = 'Lève-toi et brille'
         and e ->> 'type' = 'Conférence / Séminaire' and e ->> 'dateFin' is not null $q$, 1);
select tests.row_count('PO06 [-] … but not an event that is not public',
  $q$ select 1 from jsonb_array_elements(public.site_feed('org1') -> 'evenements') e where e ->> 'titre' = 'Réunion interne' $q$, 0);
select tests.row_count('PO07 [-] … nor another church''s events',
  $q$ select 1 from jsonb_array_elements(public.site_feed('org2') -> 'evenements') e where e ->> 'titre' = 'Conférence affiche' $q$, 0);
select tests.sees_nothing('PO08 [-] anon cannot read the posters table', $q$ select 1 from public.event_site_info $q$);
rollback;
