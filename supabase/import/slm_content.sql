-- GENERATED FILE — do not edit. Source: content/slm/site-content.json
-- Rebuild: node scripts/build-slm-import.mjs
--
-- Loads the pilot church's website content (copied from its live site on
-- 19 December 2026) into the database, for the organization with slug 'slm'.
-- French and English exactly as in the file. Nothing is invented, no image is
-- loaded (none was supplied), no user is created.
--
-- Run as a back-office session (role postgres), after every migration and the
-- two seed files. IDEMPOTENT: a second run changes no row.
--
--   organization_public_profiles  welcome headline and message (hero), pastors'
--                                 names and title, address, landmark, phone,
--                                 WhatsApp, e-mail, social links. Colours, logo,
--                                 photo and pastor_message are left untouched.
--   service_schedules             the 2 service times with their end, organization-wide
--                                 (branch_id null), matched on weekday + start time.
--   website_sections              hero, about, vision, mission, departments, magazine, closing_call, footer.
--                                 A section hidden by staff stays hidden.
--   sermons                       the latest message, PUBLISHED.
--   events                        the prayer marathon, PUBLISHED, public, all-day.
--
-- Publication. Status normally changes only through set_content_status(), which
-- needs a signed-in user holding cms.publish — and no user exists yet. A
-- back-office session is not an API user, so the workflow guard lets it write
-- the published state directly; this file sets the SAME fields the function
-- sets (status 'published', published_at now(), archived_at null) and writes
-- the SAME history row to content_revisions (action 'publish', draft →
-- published, snapshot of the row, actor null = back-office import). On a later
-- run an existing sermon or event keeps whatever status staff gave it; only its
-- texts are brought back in line with the file.
--
-- Not loaded (no column for it; reported, not guessed):
--   * latest_message.dates gives a range (2026-10-28 to 2026-10-30); sermons
--     has one date, preached_on: the first day is stored.
--   * organization.name is already organizations.name (seed).
--   * _source and existing_site_sections describe the old site; they are not content.

begin;

do $$
begin
  if not exists (select 1 from public.organizations where slug = 'slm') then
    raise exception 'organization ''slm'' not found: apply the seed files first';
  end if;
end $$;

-- 1. Public profile and contacts -------------------------------------------------
insert into public.organization_public_profiles as p (organization_id, welcome_headline, welcome_message, pastor_name, pastor_name_i18n, pastor_title, address, address_i18n, landmark, phone, whatsapp, email, social)
select o.id,
       '{"fr":"Un lieu pour rencontrer Dieu","en":"A place to encounter God"}'::jsonb,
       '{"fr":"Une famille pour grandir. Découvrez la foi, trouvez votre raison d’être et prenez place dans une communauté qui transforme des vies.","en":"A family to grow with. Discover faith, find your purpose and become part of a community transforming lives."}'::jsonb,
       'Pasteurs Jacques et Flore Cremer',
       '{"fr":"Pasteurs Jacques et Flore Cremer","en":"Pastors Jacques and Flore Cremer"}'::jsonb,
       '{"fr":"Couple pastoral","en":"Senior pastors"}'::jsonb,
       '904, avenue Kabinda, Q/Joli Site, Kolwezi, RD Congo',
       '{"fr":"904, avenue Kabinda, Q/Joli Site, Kolwezi, RD Congo","en":"904 Avenue Kabinda, Joli Site, Kolwezi, DR Congo"}'::jsonb,
       '{"fr":"Repère : derrière le Gouvernorat","en":"Landmark: behind the Governor’s Office"}'::jsonb,
       '+243 974 280 960',
       'https://wa.me/243974280960',
       'jackcremer2017@gmail.com',
       '{"facebook":"https://www.facebook.com/profile.php?id=100063702512557","youtube":"https://www.youtube.com/channel/UCCZkyMcrEmrBFV5kAnro15w","whatsapp_channel":"https://whatsapp.com/channel/0029Vb0Rmig6GcGEHUH9j71N"}'::jsonb
from public.organizations o
where o.slug = 'slm'
on conflict (organization_id) do update
  set welcome_headline = excluded.welcome_headline,
      welcome_message = excluded.welcome_message,
      pastor_name = excluded.pastor_name,
      pastor_name_i18n = excluded.pastor_name_i18n,
      pastor_title = excluded.pastor_title,
      address = excluded.address,
      address_i18n = excluded.address_i18n,
      landmark = excluded.landmark,
      phone = excluded.phone,
      whatsapp = excluded.whatsapp,
      email = excluded.email,
      social = excluded.social
  where (p.welcome_headline, p.welcome_message, p.pastor_name, p.pastor_name_i18n, p.pastor_title, p.address, p.address_i18n, p.landmark, p.phone, p.whatsapp, p.email, p.social)
        is distinct from (excluded.welcome_headline, excluded.welcome_message, excluded.pastor_name, excluded.pastor_name_i18n, excluded.pastor_title, excluded.address, excluded.address_i18n, excluded.landmark, excluded.phone, excluded.whatsapp, excluded.email, excluded.social);

-- 2. Service times ---------------------------------------------------------------
create temporary table _slm_schedules (weekday smallint, start_time time, end_time time, label jsonb, position int)
  on commit drop;
insert into _slm_schedules values
  (0, '07:30:00', '09:45:00', '{"fr":"Premier culte","en":"First service"}'::jsonb, 0),
  (0, '10:00:00', '12:30:00', '{"fr":"Deuxième culte","en":"Second service"}'::jsonb, 1);

update public.service_schedules s
   set end_time = f.end_time, label = f.label, position = f.position, is_active = true
  from _slm_schedules f, public.organizations o
 where o.slug = 'slm' and s.organization_id = o.id and s.branch_id is null
   and s.weekday = f.weekday and s.start_time = f.start_time
   and (s.end_time, s.label, s.position, s.is_active) is distinct from (f.end_time, f.label, f.position, true);

insert into public.service_schedules (organization_id, weekday, start_time, end_time, label, position)
select o.id, f.weekday, f.start_time, f.end_time, f.label, f.position
from _slm_schedules f, public.organizations o
where o.slug = 'slm'
  and not exists (select 1 from public.service_schedules s
                  where s.organization_id = o.id and s.branch_id is null
                    and s.weekday = f.weekday and s.start_time = f.start_time);

-- 3. Homepage sections -----------------------------------------------------------
insert into public.website_sections as w (organization_id, code, content, position)
select o.id, f.code, f.content, f.position
from public.organizations o,
     (values
       ('hero', '{"eyebrow":{"fr":"Bienvenue chez nous","en":"Welcome home"},"actions":[{"fr":"Préparer votre visite","en":"Plan your visit"},{"fr":"Rendez-vous","en":"Appointment"},{"fr":"Suivre en ligne","en":"Watch online"}]}'::jsonb, 0),
       ('about', '{"church_description":{"fr":"Salt and Light Ministries est une église de Kolwezi conduite par les pasteurs Jacques et Flore Cremer : une famille fondée sur la Parole, engagée dans la croissance spirituelle, le service et une transformation qui dure.","en":"Salt and Light Ministries is a church in Kolwezi led by Pastors Jacques and Flore Cremer: a family grounded in the Word, committed to spiritual growth, service and lasting transformation."}}'::jsonb, 1),
       ('vision', '{"eyebrow":{"fr":"Pourquoi Salt and Light ?","en":"Why Salt and Light?"},"headline":{"fr":"Sel de la terre, lumière du monde","en":"Salt of the earth, light of the world"},"text":{"fr":"Notre vision : amener chaque enfant de Dieu à jouer pleinement son rôle de sel de la terre et de lumière du monde. Dieu n’a pas sauvé ses enfants pour qu’ils restent spectateurs, mais pour que chacun trouve sa place dans la vigne du Seigneur.","en":"Our vision: to bring every child of God to play their full part as salt of the earth and light of the world. God did not save his children to remain spectators, but for each one to find their place in the Lord’s vineyard."}}'::jsonb, 2),
       ('mission', '{"eyebrow":{"fr":"Notre mission","en":"Our mission"},"headline":{"fr":"Comment devenons-nous sel et lumière ?","en":"How do we become salt and light?"},"intro":{"fr":"Quatre engagements portent la vision que Dieu nous a confiée, de l’annonce de l’Évangile à l’enseignement de la saine doctrine.","en":"Four commitments carry the vision God has entrusted to us, from proclaiming the Gospel to teaching sound doctrine."},"pillars":[{"title":{"fr":"Évangéliser","en":"Evangelise"},"text":{"fr":"En annonçant l’Évangile, en gagnant les âmes et en faisant d’elles des disciples.","en":"Proclaiming the Gospel, winning souls and making them disciples."}},{"title":{"fr":"Former","en":"Equip"},"text":{"fr":"En formant et en équipant des leaders pour une plus grande influence du Royaume de Dieu sur la terre.","en":"Training and equipping leaders for a greater influence of the Kingdom of God on earth."}},{"title":{"fr":"Transformer la société","en":"Transform society"},"text":{"fr":"En soutenant le développement de la société par la promotion des valeurs chrétiennes et la pratique des bonnes œuvres.","en":"Supporting the development of society by promoting Christian values and practising good works."}},{"title":{"fr":"Enseigner","en":"Teach"},"text":{"fr":"En promouvant la saine doctrine, fondement d’une foi solide et d’un service fidèle.","en":"Promoting sound doctrine, the foundation of a solid faith and faithful service."}}],"values":{"fr":["la sanctification","l’amour","le service"],"en":["holiness","love","service"]}}'::jsonb, 3),
       ('departments', '{"headline":{"fr":"Des départements. Une seule famille","en":"Many ministries. One family"},"intro":{"fr":"Chaque âge et chaque saison de la vie a sa place.","en":"Every age and every season of life has its place."},"items":[{"name":{"fr":"Men of Impact","en":"Men of Impact"},"text":{"fr":"Des hommes debout dans leur foyer, leur travail et leur ville.","en":"Men who stand firm in their homes, their work and their city."}},{"name":{"fr":"Women of Light","en":"Women of Light"},"text":{"fr":"Grandir, bâtir, impacter et transmettre la vie.","en":"Growing, building, making an impact and passing on life."}},{"name":{"fr":"Jeunesse","en":"Youth"},"text":{"fr":"Une génération qui connaît sa raison d’être.","en":"A generation that knows its purpose."}},{"name":{"fr":"École du dimanche","en":"Sunday school"},"text":{"fr":"Chaque enfant connu par son prénom.","en":"Every child known by name."}},{"name":{"fr":"Fiançailles, Mariage & Famille","en":"Engagement, Marriage & Family"},"text":{"fr":"Préparer les fiancés, accompagner les jeunes mariés, soutenir les couples.","en":"Preparing engaged couples, walking with newlyweds, supporting marriages."}},{"name":{"fr":"Intercession","en":"Intercession"},"text":{"fr":"Porter l’église, les familles et la ville devant Dieu.","en":"Carrying the church, families and the city before God."}},{"name":{"fr":"Action sociale","en":"Social care"},"text":{"fr":"Quand la vie pèse, la communauté porte les siens.","en":"When life weighs heavy, the community carries its own."}},{"name":{"fr":"Évangélisation","en":"Evangelism"},"text":{"fr":"Gagner les âmes et en faire des disciples.","en":"Winning souls and making disciples."}},{"name":{"fr":"Louange & adoration","en":"Praise & worship"},"text":{"fr":"Chantres et musiciens au service de chaque culte.","en":"Singers and musicians serving at every service."}}]}'::jsonb, 4),
       ('magazine', '{"name":"NURU","description":{"fr":"Son nom signifie « lumière ». Chaque numéro reprend l’enseignement reçu à l’église pour éclairer notre marche : versets, leçons, questions de réflexion et prière.","en":"Its name means “light”. Each issue takes up the teaching received at church to light our walk: verses, lessons, questions for reflection and prayer."},"issues":[{"number":2,"date":"2026-11","title":{"fr":"Les batailles spirituelles","en":"Spiritual Battles"}},{"number":1,"date":"2026-11","title":{"fr":"Servir dans la vision du Père","en":"Serving in the Father’s Vision"}}]}'::jsonb, 5),
       ('closing_call', '{"eyebrow":{"fr":"Rejoignez-nous ce dimanche","en":"Join us this Sunday"},"headline":{"fr":"Venez tel que vous êtes","en":"Come as you are"}}'::jsonb, 6),
       ('footer', '{"tagline":{"fr":"Sel de la terre · Lumière du monde","en":"Salt of the earth · Light of the world"},"verse":{"fr":"Que votre lumière luise. Matthieu 5 : 16","en":"Let your light so shine. Matthew 5:16"},"city":{"fr":"Kolwezi · RD Congo","en":"Kolwezi · DR Congo"}}'::jsonb, 7)
     ) as f (code, content, position)
where o.slug = 'slm'
on conflict (organization_id, code) do update
  set content = excluded.content, position = excluded.position
  where (w.content, w.position) is distinct from (excluded.content, excluded.position);

-- 4. Latest message → published sermon --------------------------------------------
with saved as (
  insert into public.sermons as s
    (organization_id, slug, title, speaker_name, preached_on, language, status, published_at)
  select o.id, 'les-batailles-spirituelles', '{"fr":"Les batailles spirituelles : comment les reconnaître et comment les vaincre","en":"Spiritual battles: how to recognise them and how to overcome them"}'::jsonb, 'Pasteur Jacques Cremer',
         '2026-10-28'::date, 'fr', 'published', now()
  from public.organizations o
  where o.slug = 'slm'
  on conflict (organization_id, slug) do update
    set title = excluded.title, speaker_name = excluded.speaker_name,
        preached_on = excluded.preached_on, language = excluded.language
    where (s.title, s.speaker_name, s.preached_on, s.language)
          is distinct from (excluded.title, excluded.speaker_name, excluded.preached_on, excluded.language)
  returning s.id, s.organization_id, s.branch_id, (s.xmax = 0) as is_new, to_jsonb(s) as snapshot
)
insert into public.content_revisions
  (organization_id, branch_id, entity_table, entity_id, action, from_status, to_status, actor_profile_id, snapshot)
select organization_id, branch_id, 'sermons', id, 'publish', 'draft', 'published', null, snapshot
from saved
where is_new;

-- 5. Prayer marathon → published public event -------------------------------------
with saved as (
  insert into public.events as e
    (organization_id, slug, title, description, starts_at, ends_at, is_all_day, is_public, status, published_at)
  select o.id, 'marathon-de-priere', '{"fr":"Marathon de prière"}'::jsonb, '{"fr":"Détruire les œuvres de la sorcellerie"}'::jsonb,
         '2026-12-02T00:00:00+02:00'::timestamptz, '2026-12-20T23:59:00+02:00'::timestamptz,
         true, true, 'published', now()
  from public.organizations o
  where o.slug = 'slm'
  on conflict (organization_id, slug) do update
    set title = excluded.title, description = excluded.description,
        starts_at = excluded.starts_at, ends_at = excluded.ends_at, is_all_day = excluded.is_all_day
    where (e.title, e.description, e.starts_at, e.ends_at, e.is_all_day)
          is distinct from (excluded.title, excluded.description, excluded.starts_at, excluded.ends_at, excluded.is_all_day)
  returning e.id, e.organization_id, e.branch_id, (e.xmax = 0) as is_new, to_jsonb(e) as snapshot
)
insert into public.content_revisions
  (organization_id, branch_id, entity_table, entity_id, action, from_status, to_status, actor_profile_id, snapshot)
select organization_id, branch_id, 'events', id, 'publish', 'draft', 'published', null, snapshot
from saved
where is_new;

commit;
