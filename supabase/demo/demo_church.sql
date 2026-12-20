-- CHURCH OS · a fictional church filled with invented records, to show every
-- screen with data. Nothing here describes a real church or a real person.
-- Run once as the database owner. Does nothing if the church already exists.
-- The first church administrator of the platform receives full access to it.
do $demo$
declare
  v_org uuid; v_b1 uuid; v_b2 uuid; v_owner uuid; v_me uuid;
  v_first text[] := array['Grâce','Daniel','Esther','Samuel','Ruth','Patrick','Sarah','Joël','Déborah','Emmanuel','Rachel','Josué','Naomi','Pierre','Marthe','André','Lydie','Caleb','Priscille','Étienne','Anne','Moïse','Élise','Nathan'];
  v_last text[] := array['Kabamba','Mutombo','Ilunga','Kasongo','Mwamba','Tshibanda','Banza','Kalala','Ngoy','Mbuyi','Kabange','Lukusa'];
  v_people uuid[] := '{}'; v_p uuid; v_i integer; v_j integer; v_id uuid; v_id2 uuid;
  v_plan uuid; v_enr uuid; v_sess uuid; v_grp uuid; v_path uuid; v_prog uuid;
  v_today date := current_date; v_sunday date := current_date - extract(dow from current_date)::int;
begin
  if exists (select 1 from public.organizations where slug = 'demo') then
    raise notice 'demo church already exists'; return;
  end if;
  select ra.profile_id into v_owner from public.role_assignments ra join public.roles r on r.id = ra.role_id
  where r.code = 'organization_administrator' and ra.revoked_at is null order by ra.created_at limit 1;
  if v_owner is null then raise exception 'no church administrator found'; end if;

  insert into public.organizations (name, slug, default_locale, timezone, base_currency)
  values ('Église Lumière (démonstration)', 'demo', 'fr', 'Africa/Lubumbashi', 'USD') returning id into v_org;
  insert into public.branches (organization_id, name, code, is_headquarters) values (v_org, 'Lumière Centre', 'CENTRE', true) returning id into v_b1;
  insert into public.branches (organization_id, name, code, is_headquarters) values (v_org, 'Lumière Nord', 'NORD', false) returning id into v_b2;
  insert into public.organization_subscriptions (organization_id, plan_id, status) select v_org, id, 'trialing' from public.plans where code = 'network';
  insert into public.organization_public_profiles (organization_id) values (v_org) on conflict do nothing;
  insert into public.settings (organization_id, branch_id, key, value) values (v_org, null, 'membership.number_prefix', '"DEMO-"'::jsonb);
  perform app.seed_followup_stages(v_org);
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type)
  select v_org, v_owner, r.id, 'organization' from public.roles r where r.is_system and r.code in ('organization_administrator', 'senior_pastor');

  -- Follow-up reminders are switched on before any record is created, so the pastoral desk has reminders to show.
  insert into public.care_rules (organization_id, trigger, enabled, days_after) values (v_org, 'prayer_request', true, 2), (v_org, 'first_time_visitor', true, 2), (v_org, 'follow_up_deadline', true, 0);

  -- People: 72 invented members across the two local churches, then the viewer's own record.
  for v_i in 1..72 loop
    insert into public.persons (organization_id, primary_branch_id, person_type, first_name, last_name, gender, phone, date_of_birth, preferred_locale)
    values (v_org, case when v_i % 3 = 0 then v_b2 else v_b1 end, 'member',
            v_first[1 + (v_i * 7) % 24], v_last[1 + (v_i * 5) % 12],
            case when (1 + (v_i * 7) % 24) % 2 = 1 then 'female' else 'male' end,
            '+243 000 000 ' || lpad(v_i::text, 3, '0'), date '1960-01-01' + (v_i * 211), 'fr')
    returning id into v_p;
    v_people := v_people || v_p;
    insert into public.members (organization_id, person_id, branch_id, status, first_visit_on, joined_on)
    values (v_org, v_p, case when v_i % 3 = 0 then v_b2 else v_b1 end,
            case when v_i % 17 = 0 then 'inactive' when v_i > 66 then 'candidate' else 'active' end,
            v_today - (900 - v_i * 11), case when v_i > 66 then null else v_today - (860 - v_i * 11) end);
  end loop;
  insert into public.persons (organization_id, primary_branch_id, profile_id, person_type, first_name, last_name, preferred_locale)
  values (v_org, v_b1, v_owner, 'staff', 'Pasteur', 'Démonstration', 'fr') returning id into v_me;
  insert into public.members (organization_id, person_id, branch_id, status, joined_on) values (v_org, v_me, v_b1, 'active', v_today - 1500);

  -- Visitors in the follow-up journey.
  for v_i in 1..9 loop
    insert into public.persons (organization_id, primary_branch_id, person_type, first_name, last_name, gender, phone)
    values (v_org, case when v_i % 2 = 0 then v_b2 else v_b1 end, 'visitor', v_first[1 + (v_i * 11) % 24], 'Visiteur ' || v_i,
            case when v_i % 2 = 0 then 'male' else 'female' end, '+243 000 001 ' || lpad(v_i::text, 3, '0')) returning id into v_p;
    insert into public.followups (organization_id, branch_id, person_id, stage_id, source, first_visit_on, due_on, assigned_profile_id)
    select v_org, case when v_i % 2 = 0 then v_b2 else v_b1 end, v_p, s.id, 'Culte du dimanche', v_today - v_i * 6, v_today + (3 - v_i), v_owner
    from public.followup_stages s where s.organization_id = v_org and s.sort_order = 1 + v_i % 5;
  end loop;

  -- Twelve past Sundays in each local church, and next Sunday being prepared.
  for v_i in 1..12 loop
    for v_j in 1..2 loop
      insert into public.attendance_sessions (organization_id, branch_id, kind, service_type, title, held_on, status, closed_at, count_men, count_women, count_children, count_first_time, expected_attendance)
      values (v_org, case v_j when 1 then v_b1 else v_b2 end, 'service', 'sunday', 'Culte du dimanche', v_sunday - 7 * (v_i - 1), 'closed', now() - (v_i || ' days')::interval,
              (case v_j when 1 then 62 else 24 end) - v_i + (v_i * 5) % 9, (case v_j when 1 then 88 else 35 end) - v_i + (v_i * 7) % 11,
              (case v_j when 1 then 41 else 15 end) + (v_i * 3) % 7, (v_i * 2) % 6, case v_j when 1 then 200 else 80 end)
      returning id into v_sess;
      if v_i <= 3 then
        insert into public.attendance_records (organization_id, branch_id, session_id, person_id, method)
        select v_org, m.branch_id, v_sess, m.person_id, 'staff' from public.members m
        where m.organization_id = v_org and m.branch_id = case v_j when 1 then v_b1 else v_b2 end and m.status = 'active'
          and (hashtext(m.person_id::text || v_i::text) % 10) < 7;
      end if;
    end loop;
  end loop;
  insert into public.attendance_sessions (organization_id, branch_id, kind, service_type, title, held_on, status, venue, expected_attendance, leader_person_id)
  values (v_org, v_b1, 'service', 'sunday', 'Culte du dimanche', v_sunday + 7, 'open', 'Temple principal', 210, v_people[4]) returning id into v_sess;
  insert into public.service_items (organization_id, branch_id, session_id, sort_order, item_type, title, duration_minutes, person_id) values
    (v_org, v_b1, v_sess, 10, 'opening_prayer', 'Prière d’ouverture', 5, v_people[2]),
    (v_org, v_b1, v_sess, 20, 'praise_worship', 'Louange et adoration', 30, v_people[5]),
    (v_org, v_b1, v_sess, 30, 'announcements', 'Annonces', 10, v_people[8]),
    (v_org, v_b1, v_sess, 40, 'offering', 'Offrandes', 10, null),
    (v_org, v_b1, v_sess, 50, 'sermon', 'Prédication : Demeurez en moi', 45, v_me),
    (v_org, v_b1, v_sess, 60, 'closing_prayer', 'Prière finale et bénédiction', 5, v_me);
  insert into public.service_assignments (organization_id, branch_id, session_id, role, person_id, status) values
    (v_org, v_b1, v_sess, 'preacher', v_me, 'confirmed'), (v_org, v_b1, v_sess, 'worship_leader', v_people[5], 'confirmed'),
    (v_org, v_b1, v_sess, 'musician', v_people[10], 'assigned'), (v_org, v_b1, v_sess, 'usher', v_people[13], 'confirmed'),
    (v_org, v_b1, v_sess, 'usher', v_people[14], 'declined'), (v_org, v_b1, v_sess, 'media', v_people[16], 'assigned'),
    (v_org, v_b1, v_sess, 'children', v_people[20], 'substitute_requested'), (v_org, v_b1, v_sess, 'hospitality', v_people[22], 'confirmed');
  insert into public.volunteer_profiles (organization_id, branch_id, person_id, skills, availability, max_per_month)
  select v_org, app.person_branch(p), p, s, 'Dimanches matin', 3
  from unnest(array[v_people[5], v_people[10], v_people[13], v_people[16], v_people[20], v_people[22]], array['Chant, direction de louange','Clavier','Accueil','Son et projection','École du dimanche','Accueil, repas']) as t (p, s);

  -- Facilities and tasks.
  insert into public.resources (organization_id, branch_id, kind, name, condition) values
    (v_org, v_b1, 'hall', 'Temple principal', 'good'), (v_org, v_b1, 'classroom', 'Salle des enfants', 'fair'),
    (v_org, v_b1, 'sound', 'Console de mixage', 'good'), (v_org, v_b1, 'vehicle', 'Minibus', 'fair'), (v_org, v_b2, 'hall', 'Salle de Lumière Nord', 'good');
  insert into public.resource_bookings (organization_id, branch_id, resource_id, starts_at, ends_at, purpose, status)
  select v_org, r.branch_id, r.id, (v_today + 3)::timestamp + interval '16 hours', (v_today + 3)::timestamp + interval '18 hours', 'Répétition de la chorale', 'approved'
  from public.resources r where r.organization_id = v_org and r.name = 'Temple principal';
  insert into public.resource_bookings (organization_id, branch_id, resource_id, starts_at, ends_at, purpose, status)
  select v_org, r.branch_id, r.id, (v_today + 6)::timestamp + interval '8 hours', (v_today + 6)::timestamp + interval '14 hours', 'Sortie des jeunes', 'requested'
  from public.resources r where r.organization_id = v_org and r.name = 'Minibus';
  insert into public.operational_tasks (organization_id, branch_id, category, title, assigned_person_id, due_on, status, completed_at) values
    (v_org, v_b1, 'service_preparation', 'Imprimer le programme du culte', v_people[8], v_today + 5, 'open', null),
    (v_org, v_b1, 'technical_setup', 'Tester les micros sans fil', v_people[16], v_today + 6, 'open', null),
    (v_org, v_b1, 'cleaning', 'Nettoyer le temple après la veillée', v_people[13], v_today - 1, 'open', null),
    (v_org, v_b1, 'maintenance', 'Réparer la porte latérale', v_people[2], v_today - 4, 'done', now() - interval '3 days'),
    (v_org, v_b2, 'hospitality', 'Préparer le café d’accueil', v_people[3], v_today + 6, 'open', null);

  -- A reading programme that started 40 days ago, with readers at very different points.
  insert into public.reading_plans (organization_id, title, description, starts_on, status, published_at, kind, translation)
  values (v_org, 'Les Évangiles et les Actes en 117 jours', 'Un chapitre par jour, toute l’église ensemble.', v_today - 40, 'published', now() - interval '41 days', 'custom', 'Louis Segond 1910')
  returning id into v_plan;
  insert into public.reading_plan_days (organization_id, plan_id, day_number, reference, reflection_question, prayer_point, devotional)
  select v_org, v_plan, row_number() over (order by b.ord, c),
         b.name || ' ' || c,
         case when c % 3 = 1 then 'Qu’est-ce que ce chapitre m’apprend sur Jésus ?' end,
         case when c % 3 = 1 then 'Demander la grâce de mettre cette parole en pratique aujourd’hui.' end,
         case when c % 5 = 1 then 'Texte de démonstration : une courte méditation rédigée par l’église accompagne ici la lecture du jour.' end
  from (values (1, 'Matthieu', 28), (2, 'Marc', 16), (3, 'Luc', 24), (4, 'Jean', 21), (5, 'Actes', 28)) as b (ord, name, chapters), generate_series(1, 28) c
  where c <= b.chapters;
  for v_i in 1..46 loop
    v_p := case when v_i = 46 then v_me else v_people[v_i] end;
    insert into public.reading_enrollments (organization_id, branch_id, plan_id, person_id, share_progress, enrolled_on)
    values (v_org, app.person_branch(v_p), v_plan, v_p, v_i % 6 <> 0, v_today - 40) returning id into v_enr;
    -- Faithful readers, irregular readers, readers who stopped, and a few who never started.
    insert into public.reading_completions (organization_id, enrollment_id, day_number, completed_at)
    select v_org, v_enr, d, (v_today - 40 + d - 1)::timestamp + interval '6 hours'
    from generate_series(1, 41) d
    where case when v_i = 46 then d <= 39 and d not in (12, 27)
               when v_i % 9 = 0 then false
               when v_i % 5 = 0 then d <= 18
               when v_i % 4 = 0 then d <= 36 and d % 3 <> 0
               when v_i % 7 = 0 then d <= 31
               else d <= 41 - v_i % 3 end;
  end loop;
  update public.reading_encouragements set read_at = now() where organization_id = v_org and hashtext(person_id::text) % 2 = 0;
  insert into public.reading_encouragements (organization_id, branch_id, plan_id, person_id, sender_profile_id, kind, body)
  select v_org, app.person_branch(p), v_plan, p, v_owner, 'encouragement', 'Nous pensons à vous cette semaine. Reprenez simplement à la lecture du jour.'
  from unnest(array[v_people[5], v_people[10]]) p;
  insert into public.reading_followups (organization_id, branch_id, plan_id, person_id, due_on, note)
  values (v_org, v_b1, v_plan, v_people[5], v_today + 2, 'Appeler après le culte'), (v_org, v_b1, v_plan, v_people[10], v_today - 1, 'Visite avec le responsable du groupe');
  insert into public.reading_triggers (organization_id, code, enabled, message_fr, message_en) values
    (v_org, 'i7', true, 'Une semaine sans lecture : rien n’est perdu. Reprenez aujourd’hui, sans rattraper.', 'A week without reading: nothing is lost. Start again today, no need to catch up.');
  insert into public.reading_reflections (organization_id, enrollment_id, day_number, body)
  select v_org, e.id, 12, 'À relire calmement.' from public.reading_enrollments e where e.plan_id = v_plan and e.person_id = v_me;

  -- Devotional library and formation programmes.
  insert into public.devotionals (organization_id, kind, language, title, scripture_ref, body, reflection_questions, publish_on, status) values
    (v_org, 'weekly', 'fr', 'Demeurez en moi', 'Jean 15:1-8', E'Texte de démonstration.\n\nLe sarment ne porte pas de fruit par lui-même. Cette semaine, prenons chaque matin dix minutes de silence avant de commencer la journée.', 'Où ai-je essayé de porter du fruit seul ?', v_today - 1, 'published'),
    (v_org, 'daily', 'fr', 'Une parole pour aujourd’hui', 'Psaume 119:105', 'Texte de démonstration : une courte méditation quotidienne.', null, v_today, 'published'),
    (v_org, 'study', 'fr', 'Étude : la prière de Néhémie', 'Néhémie 1', 'Texte de démonstration : plan d’étude en trois parties.', 'Que fait Néhémie avant d’agir ?', v_today - 6, 'published'),
    (v_org, 'monthly_theme', 'fr', 'Janvier : recommencer avec Dieu', null, 'Brouillon de démonstration.', null, v_today + 12, 'draft');
  insert into public.formation_programmes (organization_id, kind, title, description, starts_on, ends_on, status)
  values (v_org, 'fasting', '21 jours de jeûne et de prière', 'Trois semaines pour toute l’église.', v_today - 9, v_today + 11, 'published') returning id into v_prog;
  insert into public.formation_steps (organization_id, programme_id, sort_order, title, instructions) values
    (v_org, v_prog, 10, 'Semaine 1 — Se préparer', 'Un repas en moins par jour. Lire Ésaïe 58.'),
    (v_org, v_prog, 20, 'Semaine 2 — Intercéder', 'Prier chaque soir pour une famille de l’église.'),
    (v_org, v_prog, 30, 'Semaine 3 — Rendre grâce', 'Écrire trois sujets de reconnaissance par jour.');
  for v_i in 1..31 loop
    v_p := case when v_i = 31 then v_me else v_people[v_i * 2] end;
    insert into public.formation_participants (organization_id, branch_id, programme_id, person_id, joined_on)
    values (v_org, app.person_branch(v_p), v_prog, v_p, v_today - 9) returning id into v_id;
    insert into public.formation_checkins (organization_id, participant_id, step_id, note, done_at)
    select v_org, v_id, s.id, case when v_i = 31 then 'Plus difficile que prévu, mais tenu.' end, now() - interval '2 days'
    from public.formation_steps s where s.programme_id = v_prog and (s.sort_order = 10 and v_i % 4 <> 0 or s.sort_order = 20 and v_i % 3 = 0 and v_i <> 31);
  end loop;
  insert into public.formation_programmes (organization_id, kind, title, status) values (v_org, 'memorization', 'Douze versets à mémoriser', 'draft') returning id into v_prog;
  insert into public.formation_steps (organization_id, programme_id, sort_order, title) values (v_org, v_prog, 10, 'Psaume 119:105'), (v_org, v_prog, 20, 'Jean 3:16'), (v_org, v_prog, 30, 'Romains 8:28');

  -- Small groups, with meetings and attendance.
  for v_i in 1..4 loop
    insert into public.small_groups (organization_id, branch_id, name, leader_person_id, meeting_day, place)
    values (v_org, case when v_i = 4 then v_b2 else v_b1 end, (array['Groupe de maison Est','Groupe de maison Ouest','Jeunes adultes','Groupe de Lumière Nord'])[v_i],
            case when v_i = 4 then v_people[3] else v_people[v_i * 2 - (v_i * 2) % 3 + 1] end, 'Mercredi 18 h', 'Chez le responsable') returning id into v_grp;
    insert into public.small_group_members (organization_id, group_id, person_id, joined_on)
    select v_org, v_grp, p, v_today - 200 from unnest(v_people) with ordinality as t (p, n)
    where n <= 60 and app.person_branch(p) = case when v_i = 4 then v_b2 else v_b1 end and (v_i = 4 or n % 3 = v_i - 1) and (v_i <> 4 or n % 2 = 0);
    for v_j in 1..4 loop
      insert into public.small_group_meetings (organization_id, group_id, held_on, topic) values (v_org, v_grp, v_today - 3 - 7 * (v_j - 1), 'Partage sur la lecture de la semaine') returning id into v_id;
      insert into public.small_group_attendance (organization_id, meeting_id, person_id)
      select v_org, v_id, m.person_id from public.small_group_members m where m.group_id = v_grp and hashtext(m.person_id::text || v_j::text) % 4 <> 0;
    end loop;
  end loop;

  -- Discipleship pathway.
  insert into public.discipleship_pathways (organization_id, name, description) values (v_org, 'Parcours du nouveau croyant', 'Quatre étapes, avec un accompagnateur.') returning id into v_path;
  insert into public.pathway_stages (organization_id, pathway_id, sort_order, title) values
    (v_org, v_path, 10, 'Les bases de la foi'), (v_org, v_path, 20, 'La prière et la Parole'), (v_org, v_path, 30, 'La vie d’église'), (v_org, v_path, 40, 'Servir');
  for v_i in 1..10 loop
    insert into public.pathway_enrollments (organization_id, branch_id, pathway_id, person_id, mentor_person_id, status, started_on)
    values (v_org, app.person_branch(v_people[60 + v_i]), v_path, v_people[60 + v_i], v_people[v_i], 'active', v_today - 70) returning id into v_id;
    insert into public.stage_completions (organization_id, enrollment_id, stage_id, completed_on)
    select v_org, v_id, s.id, v_today - 60 + s.sort_order from public.pathway_stages s where s.pathway_id = v_path and s.sort_order <= 10 * (v_i % 4);
  end loop;

  -- Prayer requests, counselling, one confidential case (opened and led by the viewer).
  insert into public.prayer_requests (organization_id, branch_id, person_id, source, title, description, category, confidentiality, preferred_follow_up, status, assigned_profile_id, follow_up_on) values
    (v_org, v_b1, v_people[7], 'portal', 'Recherche d’emploi', 'Demande de démonstration.', 'work', 'shared', 'prayer_only', 'submitted', null, null),
    (v_org, v_b1, v_people[11], 'portal', 'Santé de ma mère', 'Demande de démonstration.', 'health', 'pastoral', 'call', 'assigned', v_owner, v_today + 1),
    (v_org, v_b1, v_people[19], 'staff', 'Action de grâce pour une naissance', null, 'thanksgiving', 'shared', 'none', 'resolved', v_owner, null),
    (v_org, v_b2, v_people[6], 'portal', 'Réconciliation dans la famille', 'Demande de démonstration.', 'family', 'private', 'appointment', 'in_progress', v_owner, v_today + 4),
    (v_org, v_b1, v_people[23], 'portal', 'Examens de fin d’année', null, 'other', 'shared', 'prayer_only', 'under_review', null, null),
    (v_org, v_b1, v_people[29], 'staff', 'Deuil', 'Demande de démonstration.', 'grief', 'pastoral', 'visit', 'follow_up_required', v_owner, v_today - 1);
  insert into public.counseling_appointments (organization_id, branch_id, person_id, counselor_profile_id, mode, topic, starts_at, ends_at, location, status) values
    (v_org, v_b1, v_people[11], v_owner, 'in_person', 'Accompagnement', (v_today + 1)::timestamp + interval '13 hours', (v_today + 1)::timestamp + interval '14 hours', 'Bureau pastoral', 'confirmed'),
    (v_org, v_b1, v_people[25], v_owner, 'online', 'Préparation au mariage', (v_today + 3)::timestamp + interval '15 hours', (v_today + 3)::timestamp + interval '16 hours', null, 'confirmed'),
    (v_org, v_b1, v_people[31], null, 'in_person', 'Demande de rendez-vous', null, null, null, 'requested');
  insert into public.pastoral_cases (organization_id, branch_id, reference, person_id, lead_profile_id, category, classification, status, summary, next_follow_up_on)
  values (v_org, v_b1, 'PC-00001', v_people[29], v_owner, 'grief', 'confidential', 'in_progress', 'Dossier de démonstration : accompagnement après un deuil.', v_today + 6) returning id into v_id;
  insert into public.pastoral_case_notes (organization_id, case_id, kind, body, author_id)
  values (v_org, v_id, 'consultation', 'Note de démonstration. Première rencontre : écoute, prière, prochain rendez-vous fixé.', v_owner);

  -- The pastor's planning: agenda, year plan, preaching schedule, invitations, sermon drafts.
  insert into public.pastor_calendar_entries (organization_id, owner_profile_id, kind, title, starts_at, ends_at, place, visibility) values
    (v_org, v_owner, 'meeting', 'Conseil des responsables', (v_today + 1)::timestamp + interval '7 hours', (v_today + 1)::timestamp + interval '9 hours', 'Bureau pastoral', 'delegates'),
    (v_org, v_owner, 'visit', 'Visite à une famille en deuil', (v_today + 1)::timestamp + interval '13 hours 30 minutes', (v_today + 1)::timestamp + interval '15 hours', 'Quartier Est', 'delegates'),
    (v_org, v_owner, 'study', 'Préparation de la prédication', (v_today + 2)::timestamp + interval '6 hours', (v_today + 2)::timestamp + interval '10 hours', null, 'private'),
    (v_org, v_owner, 'service', 'Veillée de prière', (v_today + 4)::timestamp + interval '18 hours', (v_today + 4)::timestamp + interval '21 hours', 'Temple principal', 'delegates'),
    (v_org, v_owner, 'personal', 'Famille', (v_today + 5)::timestamp + interval '12 hours', (v_today + 5)::timestamp + interval '16 hours', null, 'private'),
    (v_org, v_owner, 'travel', 'Déplacement à Lubumbashi', (v_today + 9)::timestamp, (v_today + 11)::timestamp, 'Lubumbashi', 'delegates');
  insert into public.ministry_year_plans (organization_id, year, theme, objectives)
  values (v_org, extract(year from v_today)::int + 1, 'Enracinés et fondés', E'Former 40 nouveaux disciples.\nOuvrir un troisième groupe de maison.\nLire les Évangiles ensemble.') returning id into v_id;
  insert into public.ministry_year_plan_items (organization_id, plan_id, month, series, focus)
  select v_org, v_id, m, (array['Recommencer avec Dieu','La prière','La famille','Pâques : la croix et la vie','Le Saint-Esprit','Servir','Jeunesse','Mission','La Parole','La générosité','L’espérance','Noël : Dieu avec nous'])[m],
         (array['Jeûne de 21 jours','École de prière','Séminaire des couples','Baptêmes','Retraite spirituelle','Journée du service','Camp de jeunes','Évangélisation de quartier','Mois de la Bible','Action sociale','Conférence annuelle','Culte de Noël'])[m]
  from generate_series(1, 12) m;
  insert into public.guest_speakers (organization_id, name, church) values (v_org, 'Pasteur invité (exemple)', 'Église sœur (exemple)') returning id into v_id2;
  insert into public.preaching_schedule (organization_id, branch_id, service_date, service_label, preacher_person_id, guest_speaker_id, passage, series, title, status)
  select v_org, v_b1, v_sunday + 7 * w, 'Culte du dimanche', case when w = 3 then null when w % 2 = 0 then v_people[4] else v_me end, case when w = 3 then v_id2 end,
         'Jean ' || (14 + w), 'Demeurez en moi', (array['La vraie vigne','Porter du fruit','Aimez-vous les uns les autres','Vous êtes mes amis','Le monde et vous','L’Esprit de vérité','Votre joie sera parfaite','Prenez courage'])[w],
         case when w = 1 then 'confirmed' else 'planned' end
  from generate_series(1, 8) w;
  insert into public.preaching_invitations (organization_id, direction, counterpart, pastor_profile_id, event_date, end_date, place, theme, status) values
    (v_org, 'incoming', 'Conférence régionale (exemple)', v_owner, v_today + 23, v_today + 24, 'Likasi', 'La famille chrétienne', 'received'),
    (v_org, 'incoming', 'Église sœur (exemple)', v_owner, v_today + 37, null, 'Lubumbashi', 'Culte d’anniversaire', 'received');
  insert into public.preaching_invitations (organization_id, direction, counterpart, guest_speaker_id, event_date, place, theme, status)
  values (v_org, 'outgoing', 'Pasteur invité (exemple)', v_id2, v_sunday + 21, 'Temple principal', 'Demeurez en moi', 'draft');
  update public.preaching_invitations set status = 'accepted' where organization_id = v_org and counterpart = 'Église sœur (exemple)';
  update public.preaching_invitations set status = 'sent' where organization_id = v_org and direction = 'outgoing';
  insert into public.sermon_drafts (organization_id, owner_profile_id, title, passage, theme, series, language, body, status, preach_on) values
    (v_org, v_owner, 'La vraie vigne', 'Jean 15:1-8', 'Demeurer en Christ', 'Demeurez en moi', 'fr',
     E'Brouillon de démonstration.\n\nIntroduction — Une vigne que l’on ne taille pas donne des feuilles, pas des fruits.\n\n1. Le vigneron : le Père prend soin de chaque sarment.\n2. Le sarment : sans le cep, rien.\n3. Le fruit : il vient de la relation, pas de l’effort.\n\nConclusion — Une question pour la semaine : qu’est-ce qui m’empêche de demeurer ?', 'draft', v_sunday + 7),
    (v_org, v_owner, 'Porter du fruit', 'Jean 15:9-17', 'L’amour fraternel', 'Demeurez en moi', 'fr', E'Brouillon de démonstration.\n\nPlan à développer.', 'draft', v_sunday + 14);
  raise notice 'demo church created: % members, owner %', array_length(v_people, 1), v_owner;
end
$demo$;
