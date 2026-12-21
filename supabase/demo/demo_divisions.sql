-- CHURCH OS · invented records for the demonstration church "Église Lumière",
-- for every division added after demo_church.sql: a year of services, finance,
-- ministries, social, evangelism, HR, academy, communications, events and
-- governance. Nothing here describes a real church or a real person.
-- Run once as the database owner, after demo_church.sql. Touches only the
-- organisation whose slug is 'demo'. Does nothing if its ministries exist.
do $demo$
declare
  v_org uuid; v_b1 uuid; v_b2 uuid; v_owner uuid; v_owner_name text := 'Administrateur (démo)';
  v_people uuid[]; v_n integer; v_i integer; v_j integer; v_d date; v_id uuid; v_id2 uuid; v_id3 uuid;
  v_today date := current_date; v_year integer := extract(year from current_date)::integer;
  v_cash1 uuid; v_bank1 uuid; v_momo1 uuid; v_cash2 uuid;
  v_min uuid[] := '{}'; v_min_names text[] := array['Jeunesse','Femmes','Hommes','Enfants','Louange','Intercession','Accueil','Médias'];
  v_min_codes text[] := array['jeunesse','femmes','hommes','enfants','louange','intercession','accueil','medias'];
  v_school uuid; v_prog uuid; v_course uuid[] := '{}'; v_class uuid[] := '{}'; v_student uuid; v_enr uuid;
  v_dept uuid[] := '{}'; v_pos uuid; v_emp uuid[] := '{}'; v_leave uuid;
  v_camp uuid; v_act uuid; v_ben uuid; v_case uuid;
  v_event uuid; v_plan uuid; v_meet uuid; v_doc uuid;
  v_alpha text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_fn text; v_ln text; v_amount numeric;
begin
  select id into v_org from public.organizations where slug = 'demo';
  if v_org is null then raise exception 'run demo_church.sql first'; end if;
  if exists (select 1 from public.ministries where organization_id = v_org) then
    raise notice 'demo divisions already filled'; return;
  end if;
  select id into v_b1 from public.branches where organization_id = v_org and code = 'CENTRE';
  select id into v_b2 from public.branches where organization_id = v_org and code = 'NORD';
  select ra.profile_id into v_owner from public.role_assignments ra join public.roles r on r.id = ra.role_id
  where ra.organization_id = v_org and r.code = 'organization_administrator' and ra.revoked_at is null limit 1;
  select coalesce(nullif(btrim(display_name), ''), v_owner_name) into v_owner_name from public.profiles where id = v_owner;
  select array_agg(id order by created_at, id) into v_people from public.persons
  where organization_id = v_org and person_type = 'member' and archived_at is null;
  v_n := cardinality(v_people);

  -- The owner may see and do everything in the demonstration church.
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type)
  select v_org, v_owner, r.id, 'organization' from public.roles r
  where r.is_system and r.code in ('finance_officer', 'hr_manager', 'academy_administrator', 'communications_officer', 'church_secretary',
                                   'data_protection_officer', 'social_officer', 'evangelism_coordinator', 'events_coordinator')
    and not exists (select 1 from public.role_assignments x where x.organization_id = v_org and x.profile_id = v_owner and x.role_id = r.id and x.revoked_at is null);

  -- ── A year of services: every Sunday in both churches, closed with head counts ──
  for v_i in 1..52 loop
    v_d := (v_today - extract(dow from v_today)::int) - (v_i - 1) * 7;
    insert into public.attendance_sessions (organization_id, branch_id, kind, service_type, title, held_on, starts_at, status, checkin_code,
      count_men, count_women, count_children, count_first_time, closed_at)
    values (v_org, v_b1, 'service', 'sunday', 'Culte du dimanche', v_d, v_d + time '09:00', 'closed', md5(random()::text),
            70 + (v_i * 7) % 25 + (52 - v_i) / 3, 95 + (v_i * 11) % 30 + (52 - v_i) / 2, 45 + (v_i * 5) % 20, 2 + v_i % 6, v_d + time '12:30'),
           (v_org, v_b2, 'service', 'sunday', 'Culte du dimanche', v_d, v_d + time '09:30', 'closed', md5(random()::text),
            25 + (v_i * 3) % 12 + (52 - v_i) / 5, 34 + (v_i * 5) % 15 + (52 - v_i) / 4, 18 + (v_i * 7) % 10, 1 + v_i % 4, v_d + time '12:00');
    -- Volunteers on duty at the central church's service.
    for v_j in 1..4 loop
      insert into public.service_assignments (organization_id, branch_id, session_id, role, person_id, status)
      select v_org, v_b1, s.id, (array['usher','worship_leader','media','hospitality'])[v_j], v_people[1 + (v_i * 4 + v_j) % v_n],
             case when (v_i + v_j) % 9 = 0 then 'declined' else 'confirmed' end
      from public.attendance_sessions s where s.organization_id = v_org and s.branch_id = v_b1 and s.held_on = v_d and s.kind = 'service';
    end loop;
  end loop;
  insert into public.volunteer_profiles (organization_id, branch_id, person_id, skills, availability, max_per_month)
  select v_org, v_b1, p, 'Accueil, technique', 'Dimanche matin', 3 from unnest(v_people[1:30]) p
  on conflict do nothing;

  -- ── Ministries and departments, with members, budgets, objectives and reports ──
  for v_i in 1..8 loop
    insert into public.ministries (organization_id, branch_id, code, name, kind, purpose, status)
    values (v_org, case when v_i = 8 then v_b2 else v_b1 end, v_min_codes[v_i], v_min_names[v_i],
            case when v_i in (7, 8) then 'department' else 'ministry' end, 'Ministère de démonstration : ' || lower(v_min_names[v_i]) || '.', 'active')
    returning id into v_id;
    v_min := v_min || v_id;
    for v_j in 1..(6 + v_i % 5) loop
      insert into public.ministry_members (organization_id, ministry_id, person_id, role, joined_on)
      values (v_org, v_id, v_people[1 + (v_i * 9 + v_j * 3) % v_n],
              case v_j when 1 then 'leader' when 2 then 'assistant' when 3 then 'secretary' else 'member' end, v_today - (200 + v_j * 13))
      on conflict do nothing;
    end loop;
    insert into public.ministry_budgets (organization_id, ministry_id, year, status, note, submitted_at, decided_by_name, decided_at)
    values (v_org, v_id, v_year, case when v_i <= 5 then 'approved' when v_i = 6 then 'submitted' else 'draft' end, 'Budget annuel (démo)',
            case when v_i <= 6 then now() - interval '60 days' end, case when v_i <= 5 then v_owner_name end, case when v_i <= 5 then now() - interval '50 days' end)
    returning id into v_id2;
    insert into public.ministry_budget_lines (organization_id, budget_id, label, rubric, amount_usd)
    values (v_org, v_id2, 'Activités et programmes', 'prog', 600 + v_i * 150), (v_org, v_id2, 'Matériel', 'logis', 250 + v_i * 40),
           (v_org, v_id2, 'Transport et accueil', 'autres', 120 + v_i * 25);
    for v_j in 1..4 loop
      insert into public.ministry_objectives (organization_id, ministry_id, year, period, title, expected_outcome, owner_person_id, progress, status)
      values (v_org, v_id, v_year, 'q' || v_j, (array['Former de nouveaux responsables','Organiser une activité d''évangélisation','Accueillir de nouveaux membres','Mettre en place un suivi mensuel'])[v_j],
              'Résultat attendu (démo)', v_people[1 + (v_i * 9 + 1) % v_n],
              case when v_j = 1 then 100 when v_j = 2 then 60 + v_i * 3 when v_j = 3 then 30 + v_i * 4 else 10 end,
              case when v_j = 1 then 'achieved' when v_j = 2 and v_i % 3 = 0 then 'not_achieved' when v_j <= 3 then 'in_progress' else 'planned' end);
    end loop;
    for v_j in 1..10 loop
      insert into public.ministry_reports (organization_id, ministry_id, period_kind, period_start, activities, participation, achievements, challenges,
        expenditure_usd, status, submitted_at, acknowledged_at, feedback)
      values (v_org, v_id, 'month', (date_trunc('month', v_today) - make_interval(months => v_j))::date,
              'Réunions hebdomadaires, une sortie, un temps de prière.', 15 + (v_i * v_j) % 25, 'Bonne participation.', 'Transport difficile.',
              40 + (v_i * v_j * 7) % 120, case when v_j = 1 then 'submitted' else 'acknowledged' end,
              (date_trunc('month', v_today) - make_interval(months => v_j - 1))::date + 2,
              case when v_j > 1 then (date_trunc('month', v_today) - make_interval(months => v_j - 1))::date + 5 end,
              case when v_j > 1 then 'Merci pour le rapport.' end);
    end loop;
    insert into public.ministry_announcements (organization_id, ministry_id, title, body, pinned, author_name)
    values (v_org, v_id, 'Réunion du mois', 'Rendez-vous samedi à 15 h au temple (démo).', v_i = 1, v_owner_name);
  end loop;
  insert into public.ministry_year_plans (organization_id, year, theme, objectives, status, approved_at)
  values (v_org, v_year, 'Une Église qui sert (démonstration)', 'Former, servir, envoyer.', 'approved', now() - interval '300 days')
  on conflict do nothing;

  -- ── Finance: accounts, a year of offerings and expenses, payment requests ──
  insert into public.fin_accounts (organization_id, branch_id, name, kind) values (v_org, v_b1, 'Caisse centrale', 'cash') returning id into v_cash1;
  insert into public.fin_accounts (organization_id, branch_id, name, kind) values (v_org, v_b1, 'Banque (démo)', 'bank') returning id into v_bank1;
  insert into public.fin_accounts (organization_id, branch_id, name, kind) values (v_org, v_b1, 'Mobile money (démo)', 'mobile_money') returning id into v_momo1;
  insert into public.fin_accounts (organization_id, branch_id, name, kind) values (v_org, v_b2, 'Caisse Nord', 'cash') returning id into v_cash2;
  for v_i in 1..52 loop
    v_d := (v_today - extract(dow from v_today)::int) - (v_i - 1) * 7;
    insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, service_label, status,
      entered_by_name, validated_by_name, validated_at, source, payment_method)
    values (v_org, v_b1, v_cash1, v_d, 'in', 'USD', 420 + (v_i * 37) % 180 + (52 - v_i) * 3, 'Offrande', 'Culte du dimanche', 'validated', 'Trésorier (démo)', v_owner_name, v_d + 1, 'app', 'cash'),
           (v_org, v_b1, v_cash1, v_d, 'in', 'USD', 610 + (v_i * 53) % 240 + (52 - v_i) * 4, 'Dîme', 'Culte du dimanche', 'validated', 'Trésorier (démo)', v_owner_name, v_d + 1, 'app', 'cash'),
           (v_org, v_b2, v_cash2, v_d, 'in', 'USD', 150 + (v_i * 19) % 70, 'Offrande', 'Culte du dimanche', 'validated', 'Trésorier (démo)', v_owner_name, v_d + 1, 'app', 'cash');
    if v_i % 4 = 0 then
      insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, rubric, item_label, status,
        entered_by_name, validated_by_name, validated_at, source)
      values (v_org, v_b1, v_bank1, v_d + 2, 'out', 'USD', 900, 'Coût fixe', 'fixes', 'Salaires du personnel', 'validated', 'Trésorier (démo)', v_owner_name, v_d + 3, 'app'),
             (v_org, v_b1, v_cash1, v_d + 3, 'out', 'USD', 180 + (v_i * 13) % 90, 'Coût fixe', 'logis', 'Électricité et eau', 'validated', 'Trésorier (démo)', v_owner_name, v_d + 4, 'app'),
             (v_org, v_b1, v_cash1, v_d + 4, 'out', 'USD', 120 + (v_i * 29) % 160, 'Dépense courante', 'culte', 'Fournitures du culte', 'validated', 'Trésorier (démo)', v_owner_name, v_d + 5, 'app'),
             (v_org, v_b2, v_cash2, v_d + 4, 'out', 'USD', 90 + (v_i * 7) % 50, 'Dépense courante', 'logis', 'Loyer de la salle', 'validated', 'Trésorier (démo)', v_owner_name, v_d + 5, 'app');
    end if;
    if v_i % 13 = 5 then
      insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, rubric, item_label, status,
        entered_by_name, validated_by_name, validated_at, source)
      values (v_org, v_b1, v_bank1, v_d + 1, 'out', 'USD', 1500 + v_i * 20, 'Dépense ponctuelle', 'constr', 'Travaux du temple', 'validated', 'Trésorier (démo)', v_owner_name, v_d + 2, 'app');
    end if;
  end loop;
  -- This week's entries still waiting for validation.
  insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, service_label, status, entered_by_name, source, payment_method, payment_provider, payment_reference)
  values (v_org, v_b1, v_momo1, v_today, 'in', 'USD', 75, 'Action de grâce', 'Culte du dimanche', 'pending', 'Trésorier (démo)', 'app', 'mobile_money', 'mpesa', 'DEMO-0001'),
         (v_org, v_b1, v_cash1, v_today, 'in', 'CDF', 185000, 'Offrande spéciale', 'Culte du dimanche', 'pending', 'Trésorier (démo)', 'app', 'cash', null, null);
  insert into public.fin_requests (organization_id, branch_id, account_id, reference, kind, rubric, subject, beneficiary, currency, amount, due_on, justification, circuit, step, status, requested_by_name, ministry_id)
  values (v_org, v_b1, v_cash1, 'DEM-' || v_year || '-001', 'ponctuelle', 'prog', 'Camp de jeunesse', 'Ministère Jeunesse', 'USD', 650, v_today + 10, 'Location du site et transport (démo).', '{1,2}', 1, 'in_progress', 'Responsable Jeunesse (démo)', v_min[1]),
         (v_org, v_b1, v_cash1, 'DEM-' || v_year || '-002', 'courante', 'logis', 'Sonorisation', 'Fournisseur (démo)', 'USD', 320, v_today + 5, 'Remplacement de deux micros (démo).', '{1,2}', 2, 'authorized', 'Responsable Médias (démo)', v_min[8]);

  -- ── Social: beneficiaries, cases and aid ──
  for v_i in 1..14 loop
    v_fn := (array['Mama Odette','Papa Jean','Veuve Ruth','Famille Ngoy','Mama Clarisse','Papa Albert','Veuve Hélène'])[1 + v_i % 7];
    insert into public.social_beneficiaries (organization_id, number, full_name, category, household_size, birth_year, place, notes)
    values (v_org, 'BEN-' || lpad(v_i::text, 4, '0'), v_fn || ' ' || v_i || ' (démo)', (array['A','B','C'])[1 + v_i % 3], 1 + v_i % 7, 1950 + v_i * 3, 'Quartier fictif', 'Personne inventée.')
    returning id into v_ben;
    insert into public.social_cases (organization_id, number, beneficiary_id, type, priority, status, summary, opened_on, recorded_by_name)
    values (v_org, 'SOC-' || v_year || '-' || lpad(v_i::text, 4, '0'), v_ben, (array['medical','schooling','bereavement','widow','livelihood','urgent'])[1 + v_i % 6],
            'P' || (1 + v_i % 4), (array['registered','assessed','in_decision','granted','paid','follow_up','closed'])[1 + v_i % 7],
            'Situation inventée pour la démonstration.', v_today - v_i * 20, 'Service social (démo)')
    returning id into v_case;
    if v_i % 7 >= 3 then
      v_amount := 40 + v_i * 15;
      insert into public.social_aids (organization_id, number, case_id, beneficiary_id, kind, heading, currency, amount, description, mode, status,
        decided_by_name, decided_at, paid_by_name, paid_on)
      values (v_org, 'AID-' || v_year || '-' || lpad(v_i::text, 4, '0'), v_case, v_ben, 'cash',
              (array['medical','schooling','bereavement','other'])[1 + v_i % 4], 'USD', v_amount, 'Aide inventée (démo).', 'cash',
              case when v_i % 7 >= 4 then 'paid' else 'granted' end, v_owner_name, now() - make_interval(days => v_i * 15),
              case when v_i % 7 >= 4 then 'Caissier (démo)' end, case when v_i % 7 >= 4 then v_today - v_i * 14 end);
    end if;
  end loop;

  -- ── Evangelism: campaigns, field reports and consented responses ──
  for v_i in 1..4 loop
    insert into public.evangelism_campaigns (organization_id, branch_id, title, category, description, theme, target_community, location, starts_on, ends_on,
      pastor_person_id, coordinator_person_id, budget_usd, status, public_code)
    values (v_org, case when v_i = 3 then v_b2 else v_b1 end,
            (array['Croisade de Pâques','Porte-à-porte quartier Est','Campus en fête','Noël solidaire'])[v_i],
            (array['crusade','door_to_door','university','seasonal'])[v_i], 'Campagne inventée pour la démonstration.', 'Jésus, la lumière du monde',
            'Quartiers voisins', 'Lieu fictif', v_today - (300 - v_i * 70), v_today - (295 - v_i * 70), v_people[1], v_people[2], 300 + v_i * 150,
            case when v_i = 4 then 'approved' else 'completed' end, null)
    returning id into v_camp;
    for v_j in 1..3 loop
      insert into public.outreach_activities (organization_id, campaign_id, activity_on, people_reached, prayers, info_requests, decisions, team_present, notes, reported_by_name, client_ref)
      values (v_org, v_camp, v_today - (300 - v_i * 70) + v_j, 60 + v_i * 20 + v_j * 15, 12 + v_j * 3, 5 + v_j, 3 + v_i + v_j, 8 + v_j, 'Rapport de terrain (démo).', 'Équipe (démo)', gen_random_uuid())
      returning id into v_act;
      for v_n in 1..(2 + v_j) loop
        insert into public.gospel_responses (organization_id, branch_id, reference, campaign_id, activity_id, responded_on, place, requests, full_name, phone,
          channel, language, age_band, consent_follow_up, consent_at, follow_up_status, recorded_by_name, client_ref, source)
        values (v_org, v_b1, 'GR-' || v_i || v_j || v_n || '-' || substr(md5(random()::text), 1, 6), v_camp, v_act, v_today - (300 - v_i * 70) + v_j, 'Lieu fictif',
                array['decision','follow_up'], 'Contact inventé ' || v_i || v_j || v_n, '+243 000 000 ' || lpad((v_i * 100 + v_j * 10 + v_n)::text, 3, '0'),
                'phone', 'fr', 'adult', true, now() - make_interval(days => 300 - v_i * 70),
                (array['assigned','contacted','discipleship_started','connected'])[1 + (v_i + v_n) % 4], 'Équipe (démo)', gen_random_uuid(), 'field');
      end loop;
    end loop;
  end loop;
  v_n := cardinality(v_people);

  -- ── HR: departments, positions, staff and leave ──
  insert into public.hr_departments (organization_id, branch_id, name, description) values (v_org, v_b1, 'Pastorat', 'Équipe pastorale (démo)') returning id into v_id; v_dept := v_dept || v_id;
  insert into public.hr_departments (organization_id, branch_id, name, description) values (v_org, v_b1, 'Administration', 'Secrétariat et finances (démo)') returning id into v_id; v_dept := v_dept || v_id;
  insert into public.hr_departments (organization_id, branch_id, name, description) values (v_org, v_b1, 'Entretien et sécurité', 'Bâtiments (démo)') returning id into v_id; v_dept := v_dept || v_id;
  insert into public.hr_leave_types (organization_id, code, name, paid, annual_days) values (v_org, 'annual', 'Congé annuel', true, 21) on conflict do nothing;
  select id into v_leave from public.hr_leave_types where organization_id = v_org and code = 'annual';
  for v_i in 1..9 loop
    insert into public.hr_positions (organization_id, department_id, title, is_leadership, headcount)
    values (v_org, v_dept[1 + (v_i - 1) / 3], (array['Pasteur principal','Pasteur adjoint','Évangéliste','Secrétaire','Comptable','Caissier','Agent d''entretien','Gardien','Chauffeur'])[v_i], v_i in (1, 4), 1)
    returning id into v_pos;
    select first_name, last_name into v_fn, v_ln from public.persons where id = v_people[1 + v_i * 5 % v_n];
    insert into public.hr_employees (organization_id, employee_number, person_id, first_name, last_name, branch_id, department_id, position_id, category, start_date, status)
    values (v_org, 'EMP-' || lpad(v_i::text, 4, '0'), v_people[1 + v_i * 5 % v_n], v_fn, v_ln, v_b1, v_dept[1 + (v_i - 1) / 3], v_pos,
            case when v_i <= 6 then 'full_time' else 'part_time' end, v_today - (400 + v_i * 90), case when v_i = 9 then 'probation' else 'active' end)
    returning id into v_id;
    v_emp := v_emp || v_id;
  end loop;
  insert into public.hr_leave_requests (organization_id, employee_id, leave_type_id, starts_on, ends_on, days, reason, status, requested_by_name)
  values (v_org, v_emp[4], v_leave, v_today + 14, v_today + 21, 6, 'Repos annuel (démo)', 'requested', 'Secrétaire (démo)'),
         (v_org, v_emp[7], v_leave, v_today - 40, v_today - 33, 6, 'Repos annuel (démo)', 'approved', 'Agent (démo)');

  -- ── Academy: a school, a programme, courses, classes, students, results and certificates ──
  insert into public.academy_schools (organization_id, code, name, description) values (v_org, 'ebl', 'École biblique Lumière', 'École inventée (démo)') returning id into v_school;
  insert into public.academy_programmes (organization_id, school_id, code, title, description, status) values (v_org, v_school, 'FONDS', 'Fondements de la foi', 'Parcours inventé (démo)', 'published') returning id into v_prog;
  for v_i in 1..4 loop
    insert into public.academy_courses (organization_id, school_id, code, title, description, duration_hours, pass_mark, status)
    values (v_org, v_school, 'EBL-10' || v_i, (array['Introduction à la Bible','Vie de prière','Doctrine du salut','Service et leadership'])[v_i], 'Cours inventé (démo).', 12, 60, 'published')
    returning id into v_id;
    v_course := v_course || v_id;
    insert into public.academy_classes (organization_id, course_id, branch_id, title, pace, delivery, starts_on, ends_on, place, capacity, self_enrol, status)
    values (v_org, v_id, v_b1, 'Promotion ' || v_year, 'instructor_led', 'physical', v_today - 120 + v_i * 20, v_today + v_i * 20, 'Salle 2 (démo)', 30, true,
            case when v_i <= 2 then 'running' else 'open' end)
    returning id into v_id2;
    v_class := v_class || v_id2;
  end loop;
  for v_i in 1..24 loop
    select first_name, last_name into v_fn, v_ln from public.persons where id = v_people[1 + (v_i * 3) % v_n];
    insert into public.academy_students (organization_id, student_number, person_id, external, first_name, last_name, branch_id, status)
    values (v_org, 'STU-' || lpad(v_i::text, 5, '0'), v_people[1 + (v_i * 3) % v_n], false, v_fn, v_ln, v_b1, 'active')
    returning id into v_student;
    for v_j in 1..2 loop
      insert into public.academy_enrolments (organization_id, student_id, class_id, course_id, status, enrolled_on, completed_on, final_score, final_grade, lesson_percent, attendance_percent)
      values (v_org, v_student, v_class[v_j + (v_i % 2) * 2], v_course[v_j + (v_i % 2) * 2],
              case when v_j = 1 and v_i % 3 <> 0 then 'completed' else 'enrolled' end, v_today - 110,
              case when v_j = 1 and v_i % 3 <> 0 then v_today - (v_i * 2) end,
              case when v_j = 1 and v_i % 3 <> 0 then 62 + (v_i * 7) % 35 end, case when v_j = 1 and v_i % 3 <> 0 then (array['A','B','B','C'])[1 + v_i % 4] end,
              case when v_j = 1 and v_i % 3 <> 0 then 100 else 30 + v_i * 2 end, case when v_j = 1 and v_i % 3 <> 0 then 90 else 70 end)
      returning id into v_enr;
      if v_j = 1 and v_i % 3 <> 0 then
        insert into public.academy_certificates (organization_id, number, verification_code, kind, student_id, enrolment_id, student_name, title, final_grade, issued_on, status, signatories, issued_by_name)
        values (v_org, 'CERT-' || v_year || '-' || lpad(v_i::text, 4, '0'),
                (select string_agg(substr(v_alpha, 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 10)),
                'course', v_student, v_enr, v_fn || ' ' || v_ln,
                (select title from public.academy_courses where id = v_course[1 + (v_i % 2) * 2]),
                (array['A','B','B','C'])[1 + v_i % 4], v_today - (v_i * 2) + 1, 'valid', '[]'::jsonb, v_owner_name);
      end if;
    end loop;
  end loop;

  -- ── Events: plans, registrations and check-ins ──
  for v_i in 1..5 loop
    insert into public.events (organization_id, branch_id, slug, title, description, venue, starts_at, ends_at, is_public, capacity, registration_open, status, published_at)
    values (v_org, v_b1, 'demo-evenement-' || v_i,
            jsonb_build_object('fr', (array['Conférence des femmes','Camp de jeunesse','Concert de louange','Séminaire des couples','Retraite des responsables'])[v_i],
                               'en', (array['Women''s conference','Youth camp','Worship concert','Couples seminar','Leaders'' retreat'])[v_i]),
            jsonb_build_object('fr', 'Événement inventé pour la démonstration.', 'en', 'Invented event for the demonstration.'),
            'Temple Lumière (démo)', now() + make_interval(days => (v_i - 3) * 35), now() + make_interval(days => (v_i - 3) * 35, hours => 4),
            true, 300, v_i >= 3, 'published', now() - interval '60 days')
    returning id into v_event;
    insert into public.ev_plans (organization_id, event_id, branch_id, ministry_id, kind, organiser_name, expected_attendance, status, submitted_at, decided_by_name, decided_at,
      registration_mode, capacity, waitlist, max_guests, fee_amount, fee_currency, summary, closed_at)
    values (v_org, v_event, v_b1, v_min[1 + v_i % 4], (array['conference','youth','concert','seminar','retreat'])[v_i], 'Comité (démo)', 150 + v_i * 30,
            case when v_i <= 2 then 'closed' when v_i = 5 then 'submitted' else 'approved' end, now() - interval '70 days',
            case when v_i <= 4 then v_owner_name end, case when v_i <= 4 then now() - interval '65 days' end,
            'open', 300, true, 2, case when v_i = 2 then 10 else 0 end, 'USD',
            case when v_i <= 2 then 'Bilan positif (démo).' end, case when v_i <= 2 then now() + make_interval(days => (v_i - 3) * 35 + 1) end)
    returning id into v_plan;
    if v_i <= 4 then
      for v_j in 1..(20 + v_i * 6) loop
        select first_name, last_name into v_fn, v_ln from public.persons where id = v_people[1 + (v_i * 13 + v_j) % v_n];
        insert into public.ev_registrations (organization_id, plan_id, branch_id, person_id, first_name, last_name, guests, source, status, ticket_code, consent_contact,
          checked_in_at, checked_in_by_name)
        values (v_org, v_plan, v_b1, v_people[1 + (v_i * 13 + v_j) % v_n], v_fn, v_ln, v_j % 3, 'member', 'registered',
                (select string_agg(substr(v_alpha, 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 12)), true,
                case when v_i <= 2 and v_j % 5 <> 0 then now() + make_interval(days => (v_i - 3) * 35) end, case when v_i <= 2 and v_j % 5 <> 0 then 'Accueil (démo)' end)
        on conflict do nothing;
      end loop;
    end if;
  end loop;

  -- ── Communications: messages sent and inbox notices for the owner ──
  insert into public.comm_messages (organization_id, audience, person_types, topic, subject, body, channels, status, author_name, decided_by_name, decided_at, sent_at, recipients)
  values (v_org, 'church', '{member}', 'announcements', 'Bienvenue sur la démonstration', 'Ceci est un message inventé.', '{in_app}', 'sent', v_owner_name, v_owner_name, now() - interval '9 days', now() - interval '9 days', v_n),
         (v_org, 'church', '{member}', 'events', 'Conférence des femmes', 'Les inscriptions sont ouvertes (démo).', '{in_app}', 'sent', v_owner_name, v_owner_name, now() - interval '4 days', now() - interval '4 days', v_n),
         (v_org, 'church', '{member}', 'announcements', 'Jeûne de janvier', 'Programme à venir (démo).', '{in_app}', 'submitted', 'Secrétariat (démo)', null, null, null, null);
  insert into public.notifications (organization_id, profile_id, topic, title, body, link, source_kind)
  values (v_org, v_owner, 'announcements', 'Bienvenue sur la démonstration', 'Ceci est un message inventé.', '/me/inbox', 'message'),
         (v_org, v_owner, 'events', 'Conférence des femmes', 'Les inscriptions sont ouvertes (démo).', '/me/inbox', 'message');

  -- ── Governance: documents, a board meeting, compliance, risks and assets ──
  insert into public.gov_documents (organization_id, reference, kind, title, description, access_level, status, current_version, effective_on, review_on, owner_name)
  values (v_org, 'DOC-' || v_year || '-0001', 'statutes', 'Statuts de l''Église (démo)', 'Texte inventé.', 'members', 'approved', 1, v_today - 400, v_today + 20, 'Secrétariat')
  returning id into v_doc;
  insert into public.gov_document_versions (organization_id, document_id, version, note, body, status, author_name, approved_at, approved_by_name)
  values (v_org, v_doc, 1, 'Première version', 'Article 1 — Texte inventé pour la démonstration.', 'approved', 'Secrétariat (démo)', now() - interval '400 days', v_owner_name);
  insert into public.gov_documents (organization_id, reference, kind, title, access_level, status, owner_name)
  values (v_org, 'DOC-' || v_year || '-0002', 'policy', 'Politique de protection des enfants (démo)', 'leaders', 'draft', 'Secrétariat') returning id into v_id;
  insert into public.gov_document_versions (organization_id, document_id, version, note, body, status, author_name)
  values (v_org, v_id, 1, 'Projet', 'Texte inventé pour la démonstration.', 'draft', 'Secrétariat (démo)');
  insert into public.gov_meetings (organization_id, body, title, starts_at, ends_at, location, quorum, status, minutes, minutes_status, minutes_by_name, minutes_approved_at, minutes_approved_by_name, organiser_name)
  values (v_org, 'board', 'Conseil de l''Église — trimestre', now() - interval '20 days', now() - interval '20 days' + interval '2 hours', 'Salle du conseil (démo)', 5, 'held',
          'Procès-verbal inventé pour la démonstration.', 'approved', 'Secrétariat (démo)', now() - interval '15 days', v_owner_name, 'Secrétariat (démo)')
  returning id into v_meet;
  insert into public.gov_meeting_invitees (organization_id, meeting_id, person_id, role, answer, attendance)
  select v_org, v_meet, v_people[g], case g when 1 then 'chair' when 2 then 'secretary' else 'member' end, 'accepted', case when g = 7 then 'excused' else 'present' end
  from generate_series(1, 7) g;
  insert into public.gov_resolutions (organization_id, meeting_id, number, title, text, votes_for, votes_against, votes_abstain, outcome, recorded_by_name)
  values (v_org, v_meet, 'RES-' || v_year || '-001', 'Budget annuel', 'Le conseil adopte le budget annuel (démo).', 6, 0, 0, 'adopted', 'Secrétariat (démo)');
  insert into public.gov_meetings (organization_id, body, title, starts_at, location, quorum, status, organiser_name)
  values (v_org, 'leadership', 'Réunion des responsables', now() + interval '10 days', 'Salle 1 (démo)', 8, 'planned', 'Secrétariat (démo)');
  insert into public.gov_compliance_items (organization_id, area, title, requirement, frequency, next_due_on, last_done_on, status)
  values (v_org, 'registration', 'Renouvellement de l''enregistrement (démo)', 'Exemple inventé, à remplacer par les obligations réelles.', 'yearly', v_today + 25, v_today - 340, 'compliant'),
         (v_org, 'insurance', 'Assurance du bâtiment (démo)', 'Exemple inventé.', 'yearly', v_today - 5, v_today - 370, 'pending');
  insert into public.gov_risks (organization_id, reference, title, description, category, likelihood, impact, mitigation, owner_person_id, review_on, status)
  values (v_org, 'RSK-' || v_year || '-001', 'Coupures d''électricité pendant le culte', 'Exemple inventé.', 'operational', 4, 3, 'Groupe électrogène (démo).', v_people[3], v_today + 30, 'mitigating'),
         (v_org, 'RSK-' || v_year || '-002', 'Dépendance à un seul trésorier', 'Exemple inventé.', 'financial', 3, 5, 'Former un adjoint (démo).', v_people[4], v_today + 15, 'open'),
         (v_org, 'RSK-' || v_year || '-003', 'Sécurité des enfants', 'Exemple inventé.', 'safeguarding', 2, 5, 'Politique et formation (démo).', v_people[5], v_today + 45, 'open');
  insert into public.gov_assets (organization_id, branch_id, reference, category, name, location, ownership, acquired_on, value, currency, valued_on, insurance_expires_on, condition, status, responsible_person_id)
  values (v_org, v_b1, 'AST-0001', 'building', 'Temple Lumière Centre (démo)', 'Adresse fictive', 'owned', v_today - 3000, 85000, 'USD', v_today - 200, v_today + 20, 'good', 'in_use', v_people[6]),
         (v_org, v_b1, 'AST-0002', 'vehicle', 'Minibus de l''Église (démo)', 'Parking', 'donated', v_today - 900, 12000, 'USD', v_today - 200, v_today + 120, 'fair', 'in_use', v_people[7]),
         (v_org, v_b2, 'AST-0003', 'equipment', 'Sonorisation Nord (démo)', 'Salle Nord', 'owned', v_today - 500, 2400, 'USD', v_today - 100, null, 'good', 'in_use', v_people[8]);

  raise notice 'demo divisions filled';
end
$demo$;
