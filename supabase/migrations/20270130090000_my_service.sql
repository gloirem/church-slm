-- "Mon service" (owner, 23 Dec 2026: "i want mon service to be applicable for
-- all the department"). Whoever serves in a department reports from the member
-- app with that department's own short form. Nothing to assign: belonging to
-- the department (ministry_members) opens it.
--   * Every department has a form at once: app.service_default() picks one from
--     its code; a row in service_forms replaces it.
--   * Attendance reports fill the service in "Cultes et présences".
--   * Offering reports become pending entries of the finance journal, under the
--     counter's name. Finance validates them as any other entry (never the
--     person who recorded them), and only finance and the sender see amounts.
--   * Departments that meet people in private (social, visits, counselling)
--     send numbers only: a discreet form has no free text at all.

create table public.service_forms (
  ministry_id     uuid primary key,
  organization_id uuid not null references public.organizations (id),
  fields          jsonb not null,
  discreet        boolean not null default false,
  who             text not null default 'all' check (who in ('all', 'leaders')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id)
);

create table public.service_reports (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null,
  branch_id       uuid not null,
  target          text not null default 'none' check (target in ('none', 'attendance', 'offering')),
  held_on         date not null,
  occasion        text check (occasion is null or char_length(btrim(occasion)) between 1 and 120),
  answers         jsonb not null default '{}' check (jsonb_typeof(answers) = 'object'),
  form            jsonb not null default '[]',
  note            text check (note is null or char_length(note) <= 1000),
  witness         text check (witness is null or char_length(witness) <= 120),
  status          text not null default 'sent' check (status in ('sent', 'returned', 'approved')),
  sent_by         uuid not null,
  sent_by_name    text not null,
  sent_at         timestamptz not null default now(),
  decided_by      uuid,
  decided_by_name text,
  decided_at      timestamptz,
  decision_note   text check (decision_note is null or char_length(decision_note) <= 500),
  client_ref      uuid not null,
  session_id      uuid,
  collection_id   uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, client_ref),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, session_id) references public.attendance_sessions (organization_id, id),
  foreign key (organization_id, collection_id) references public.fin_collections (organization_id, id)
);
create index service_reports_week_idx on public.service_reports (organization_id, held_on desc);
create index service_reports_ministry_idx on public.service_reports (ministry_id, held_on desc);
create index service_reports_sender_idx on public.service_reports (sent_by, sent_at desc);

do $$
declare t text;
begin
  foreach t in array array['service_forms', 'service_reports'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit(''answers'', ''note'', ''witness'')', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- Readers: the sender; for an offering, finance only; otherwise the department's
-- leaders and those who oversee departments. Writing goes through the functions.
create policy service_forms_select on public.service_forms for select to authenticated
  using (ministry_id = any ((select app.ministry_read_ids())::uuid[]));
create policy service_reports_select on public.service_reports for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and (
    sent_by = (select auth.uid())
    or (target = 'offering' and branch_id = any ((select app.branch_ids('finance.view'))::uuid[]))
    or (target <> 'offering' and (ministry_id = any ((select app.my_ministry_ids(array['leader', 'assistant']))::uuid[])
                                  or ministry_id = any ((select app.overseen_ministry_ids('ministries.view'))::uuid[])))));

-- ---------------------------------------------------------------------------
-- Forms
-- ---------------------------------------------------------------------------
-- A question: k key, l label (fr/en), t type (n number, y yes/no, t text), r required.
create function app.valid_service_fields(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) between 1 and 12
    and not exists (select 1 from jsonb_array_elements(p) f
      where jsonb_typeof(f) <> 'object' or coalesce(f ->> 'k', '') !~ '^[a-z][a-z0-9_]{0,30}$' or coalesce(f ->> 't', '') not in ('n', 'y', 't')
         or not app.is_i18n_filled(f -> 'l') or char_length(coalesce(f -> 'l' ->> 'fr', '')) > 80 or char_length(coalesce(f -> 'l' ->> 'en', '')) > 80
         or (f ? 'r' and jsonb_typeof(f -> 'r') <> 'boolean'))
    and (select count(distinct f ->> 'k') = count(*) from jsonb_array_elements(p) f)
$$;
alter table public.service_forms add constraint service_forms_fields_check check (app.valid_service_fields(fields));

create function app.sf(p_key text, p_type text, p_fr text, p_en text, p_required boolean default false) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('k', p_key, 't', p_type, 'l', jsonb_build_object('fr', p_fr, 'en', p_en), 'r', p_required)
$$;

-- Where a department's report goes, from its code. Not a setting: it decides
-- who may read amounts and what is written in the journal.
create function app.service_target(p_code text) returns text
language sql immutable set search_path = '' as $$
  select case when p_code ~ '^(finance|tresor|treasur)' then 'offering'
              when p_code ~ '^(protocol|usher|accueil|hospitality|welcome)' then 'attendance' else 'none' end
$$;

create function app.service_default(p_code text) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare d boolean := false; f jsonb;
  present constant jsonb := app.sf('present', 'n', 'Personnes présentes', 'People present', true);
  team constant jsonb := app.sf('team', 'n', 'Équipiers présents', 'Team members present', true);
  newly constant jsonb := app.sf('new', 'n', 'Nouveaux', 'Newcomers');
  theme constant jsonb := app.sf('theme', 't', 'Thème ou activité', 'Theme or activity');
  did constant jsonb := app.sf('done', 't', 'Ce qui a été fait', 'What was done', true);
begin
  f := case
    when p_code ~ '^(protocol|usher|accueil|hospitality|welcome)' then jsonb_build_array(
      app.sf('men', 'n', 'Hommes', 'Men', true), app.sf('women', 'n', 'Femmes', 'Women', true), app.sf('children', 'n', 'Enfants', 'Children', true),
      app.sf('first_time', 'n', 'Première visite', 'First-time visitors'))
    when p_code ~ '^(finance|tresor|treasur)' then jsonb_build_array(app.sf('envelopes', 'n', 'Enveloppes comptées', 'Envelopes counted'))
    when p_code ~ '^(evangel|mission)' then jsonb_build_array(
      app.sf('place', 't', 'Lieu', 'Place', true), app.sf('reached', 'n', 'Personnes touchées', 'People reached', true), app.sf('prayers', 'n', 'Prières faites', 'Prayers'),
      app.sf('decisions', 'n', 'Décisions pour Christ', 'Decisions for Christ'), app.sf('follow_up', 'n', 'Personnes à recontacter', 'People to contact again'), team)
    when p_code ~ '^(louange|worship|chorale|choir|music)' then jsonb_build_array(
      team, app.sf('songs', 'n', 'Chants conduits', 'Songs led'), app.sf('rehearsal', 'y', 'Répétition faite', 'Rehearsal held'), app.sf('sound', 'y', 'Sonorisation en ordre', 'Sound system in order'))
    when p_code ~ '^(ecodim|enfant|child|ecole_du_dimanche|sunday)' then jsonb_build_array(
      app.sf('children', 'n', 'Enfants présents', 'Children present', true), newly, app.sf('teachers', 'n', 'Moniteurs présents', 'Teachers present'), app.sf('lesson', 't', 'Leçon du jour', 'Lesson of the day'))
    when p_code ~ '^(jeune|youth|homme|men|soeur|sour|femme|women)' then jsonb_build_array(present, newly, theme)
    when p_code ~ '^(cellule|cell|home)' then jsonb_build_array(app.sf('cells', 'n', 'Cellules tenues', 'Cells held', true), present, newly)
    when p_code ~ '^(culte|service)' then jsonb_build_array(
      app.sf('on_time', 'y', 'Culte commencé à l’heure', 'Service started on time'), app.sf('minutes', 'n', 'Durée en minutes', 'Length in minutes'), team, app.sf('preacher', 't', 'Prédicateur', 'Preacher'))
    when p_code ~ '^(presse|media|communic)' then jsonb_build_array(
      app.sf('live', 'y', 'Diffusion en direct faite', 'Live stream done'), app.sf('views', 'n', 'Vues du direct', 'Live views'), app.sf('posts', 'n', 'Publications faites', 'Posts published'), team)
    when p_code ~ '^(securite|security)' then jsonb_build_array(
      team, app.sf('vehicles', 'n', 'Véhicules garés', 'Vehicles parked'), app.sf('incidents', 'n', 'Incidents', 'Incidents', true))
    when p_code ~ '^(logist|gestion_des_assets|asset|maint|construct|technique)' then jsonb_build_array(
      did, app.sf('broken', 'n', 'Équipements en panne', 'Equipment out of order'), app.sf('needs', 't', 'Matériel à acheter ou réparer', 'Items to buy or repair'))
    when p_code ~ '^(bapt)' then jsonb_build_array(
      app.sf('candidates', 'n', 'Candidats suivis', 'Candidates followed', true), app.sf('sessions', 'n', 'Séances tenues', 'Sessions held'), app.sf('baptised', 'n', 'Personnes baptisées', 'People baptised'))
    when p_code ~ '^(education|academ|formation|discipl)' then jsonb_build_array(
      app.sf('sessions', 'n', 'Séances tenues', 'Sessions held', true), present, theme)
    when p_code ~ '^(diacon|deacon)' then jsonb_build_array(team, app.sf('communion', 'y', 'Sainte cène servie', 'Communion served'), did)
    when p_code ~ '^(social|welfare)' then jsonb_build_array(
      app.sf('families', 'n', 'Familles reçues', 'Families received', true), app.sf('visits', 'n', 'Visites faites', 'Visits made'), app.sf('waiting', 'n', 'Demandes en attente', 'Requests waiting'))
    when p_code ~ '^(visit)' then jsonb_build_array(
      app.sf('homes', 'n', 'Foyers visités', 'Homes visited', true), app.sf('hospital', 'n', 'Visites à l’hôpital', 'Hospital visits'), app.sf('again', 'n', 'Personnes à revoir', 'People to see again'))
    when p_code ~ '^(fiancail|mariage|marriage|couple|famil)' then jsonb_build_array(
      app.sf('couples', 'n', 'Couples suivis', 'Couples followed', true), app.sf('sessions', 'n', 'Séances tenues', 'Sessions held'))
    when p_code ~ '^(interces|prayer|priere)' then jsonb_build_array(present, app.sf('hours', 'n', 'Heures de prière', 'Hours of prayer'), app.sf('topics', 'n', 'Sujets portés', 'Topics prayed for'))
    when p_code ~ '^(corps_pastoral|pastor|ancien|elder)' then jsonb_build_array(
      app.sf('interviews', 'n', 'Entretiens tenus', 'Interviews held', true), app.sf('visits', 'n', 'Visites faites', 'Visits made'), app.sf('meetings', 'n', 'Réunions tenues', 'Meetings held'))
    when p_code ~ '^(juridi|legal|rh|hr|admin)' then jsonb_build_array(app.sf('handled', 'n', 'Dossiers traités', 'Files handled', true), app.sf('open', 'n', 'Dossiers en cours', 'Files open'))
    else jsonb_build_array(did, app.sf('present', 'n', 'Personnes présentes', 'People present'), app.sf('next', 't', 'Prochaine étape', 'Next step'))
  end;
  d := p_code ~ '^(social|welfare|visit|fiancail|mariage|marriage|couple|famil|interces|prayer|priere|corps_pastoral|pastor|ancien|elder|juridi|legal|rh|hr|admin)';
  return jsonb_build_object('fields', f, 'discreet', d, 'who', 'all');
end $$;

create function app.service_form(p_ministry uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('fields', s.fields, 'discreet', s.discreet, 'who', s.who, 'own', true) from public.service_forms s where s.ministry_id = m.id),
                  app.service_default(m.code) || jsonb_build_object('own', false)) || jsonb_build_object('target', app.service_target(m.code))
  from public.ministries m where m.id = p_ministry
$$;

-- Where a report stands. An offering follows its entries in the finance journal.
create function app.service_state(r public.service_reports) returns text
language sql stable security definer set search_path = '' as $$
  select case when r.collection_id is null then r.status else
    (select case when bool_or(e.status = 'pending') then 'sent' when bool_and(e.status = 'rejected') then 'rejected' else 'approved' end
     from public.fin_entries e where e.collection_id = r.collection_id) end
$$;

create function app.may_report(p_ministry uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_ministry = any (app.my_ministry_ids(case when app.service_form(p_ministry) ->> 'who' = 'leaders'
    then array['leader', 'assistant', 'secretary', 'treasurer', 'coordinator']
    else array['leader', 'assistant', 'secretary', 'treasurer', 'coordinator', 'member', 'volunteer'] end))
$$;
revoke all on function app.valid_service_fields(jsonb), app.sf(text, text, text, text, boolean), app.service_target(text), app.service_default(text),
  app.service_form(uuid), app.service_state(public.service_reports), app.may_report(uuid) from public;

-- ---------------------------------------------------------------------------
-- The member app
-- ---------------------------------------------------------------------------
create function public.my_service(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o uuid := p_organization_id;
begin
  if not (app.is_active() and o = any (app.org_ids())) then return null; end if;
  return jsonb_build_object(
    'departments', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'form', app.service_form(m.id)) order by m.name), '[]'::jsonb)
      from public.ministries m where m.organization_id = o and m.status = 'active' and app.may_report(m.id)),
    'services', (select coalesce(jsonb_agg(jsonb_build_object('weekday', s.weekday, 'label', s.label) order by s.weekday, s.start_time), '[]'::jsonb)
      from public.service_schedules s where s.organization_id = o and s.is_active and s.label is not null),
    'reports', (select coalesce(jsonb_agg(x.j order by x.at desc), '[]'::jsonb) from (
      select r.sent_at as at, jsonb_build_object('id', r.id, 'ministry_id', r.ministry_id, 'held_on', r.held_on, 'occasion', r.occasion, 'target', r.target,
        'state', app.service_state(r), 'answers', r.answers, 'note', r.note, 'witness', r.witness, 'decision_note', r.decision_note, 'sent_at', r.sent_at) as j
      from public.service_reports r where r.organization_id = o and r.sent_by = (select auth.uid()) order by r.sent_at desc limit 30) x));
end $$;

-- Sends a report, or a corrected one (p_report) while it has not been approved.
create function public.service_send(p_ministry uuid, p_held_on date, p_occasion text, p_answers jsonb, p_note text, p_witness text, p_client_ref uuid, p_report uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  m public.ministries; old public.service_reports; v_form jsonb; v_target text; v_branch uuid; v_id uuid; v_answers jsonb := '{}'; f jsonb; v text; n numeric;
  v_occasion text := nullif(btrim(coalesce(p_occasion, '')), ''); v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_witness text := nullif(btrim(coalesce(p_witness, '')), '');
  v_account uuid; v_collection uuid; v_session uuid; v_closed boolean; l jsonb; v_lines jsonb := '[]';
begin
  select * into m from public.ministries where id = p_ministry and status = 'active';
  if not found or not app.is_active() or not (m.organization_id = any (app.org_ids())) or not app.may_report(m.id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select id into v_id from public.service_reports where organization_id = m.organization_id and client_ref = p_client_ref;
  if found then return v_id; end if; -- the same report sent twice by a phone counts once
  if p_client_ref is null or p_held_on is null or p_held_on > current_date + 1 or p_held_on < current_date - 60 then raise exception 'invalid date' using errcode = '23514'; end if;
  v_form := app.service_form(m.id); v_target := v_form ->> 'target';
  if v_target <> 'none' and v_occasion is null then raise exception 'choose the service' using errcode = '23514'; end if;
  if (v_form ->> 'discreet')::boolean then v_note := null; end if;
  v_branch := coalesce(m.branch_id, (select p.primary_branch_id from public.persons p where p.organization_id = m.organization_id and p.id = any (app.my_person_ids()) limit 1));
  if v_branch is null then raise exception 'no local church on the record' using errcode = '23514'; end if;

  -- Only the questions of the form are kept, each checked against its type.
  for f in select * from jsonb_array_elements(v_form -> 'fields') loop
    v := nullif(btrim(coalesce(p_answers ->> (f ->> 'k'), '')), '');
    if v is null then
      if coalesce((f ->> 'r')::boolean, false) then raise exception 'an answer is missing' using errcode = '23514'; end if;
      continue;
    end if;
    if f ->> 't' = 'n' then
      if v !~ '^\d{1,6}$' then raise exception 'invalid number' using errcode = '23514'; end if;
      v_answers := v_answers || jsonb_build_object(f ->> 'k', v::integer);
    elsif f ->> 't' = 'y' then v_answers := v_answers || jsonb_build_object(f ->> 'k', v = 'true');
    elsif not (v_form ->> 'discreet')::boolean then v_answers := v_answers || jsonb_build_object(f ->> 'k', left(v, 500));
    end if;
  end loop;

  if p_report is not null then
    select * into old from public.service_reports where id = p_report and sent_by = (select auth.uid()) and ministry_id = m.id for update;
    if not found then raise exception 'not allowed' using errcode = '42501'; end if;
    if old.status = 'approved' or old.target = 'offering' then raise exception 'an approved report is not changed' using errcode = '42501'; end if;
  end if;
  if v_target <> 'none' then
    -- One count per service: two people cannot report the same one.
    perform pg_advisory_xact_lock(hashtextextended(m.id::text || v_branch::text || p_held_on::text || lower(v_occasion), 0));
    if exists (select 1 from public.service_reports r where r.ministry_id = m.id and r.branch_id = v_branch and r.held_on = p_held_on and lower(r.occasion) = lower(v_occasion)
                 and r.id is distinct from p_report and app.service_state(r) <> 'rejected') then
      raise exception 'already reported' using errcode = '23505';
    end if;
  end if;

  if v_target = 'offering' then
    if v_witness is null then raise exception 'a second counter is required' using errcode = '23514'; end if;
    -- The local church's general cash box, else its oldest one.
    select a.id into v_account from public.fin_accounts a where a.organization_id = m.organization_id and a.branch_id = v_branch and a.archived_at is null and a.kind = 'cash'
    order by (a.name ilike '%général%') desc, a.created_at limit 1;
    if v_account is null then raise exception 'no cash account' using errcode = 'P0002'; end if;
    if jsonb_typeof(p_answers -> 'lines') is distinct from 'array' then raise exception 'no amount entered' using errcode = '23514'; end if;
    for l in select * from jsonb_array_elements(p_answers -> 'lines') loop
      if coalesce(l ->> 'amount', '') !~ '^\d{1,10}(\.\d{1,2})?$' or coalesce(l ->> 'currency', '') not in ('USD', 'CDF')
         or coalesce(l ->> 'category', '') not in ('Dîme', 'Offrande', 'Action de grâce', 'Offrande spéciale', 'Construction', 'Offrande spéciale construction', 'Don', 'Autre contribution') then
        raise exception 'invalid amount' using errcode = '23514';
      end if;
      n := (l ->> 'amount')::numeric;
      if n > 0 then v_lines := v_lines || jsonb_build_object('category', l ->> 'category', 'currency', l ->> 'currency', 'amount', n); end if;
    end loop;
    if jsonb_array_length(v_lines) not between 1 and 16 then raise exception 'no amount entered' using errcode = '23514'; end if;
    insert into public.fin_collections (organization_id, branch_id, account_id, received_on, occasion, witness, handed_by, recorded_by, recorded_by_name)
    values (m.organization_id, v_branch, v_account, p_held_on, case when extract(dow from p_held_on) = 0 then 'Culte du dimanche' else 'Culte de semaine' end,
            v_witness, left('Mon service · ' || v_occasion, 160), (select auth.uid()), app.my_name()) returning id into v_collection;
    insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, service_label, note, collection_id)
    select m.organization_id, v_branch, v_account, p_held_on, 'in', x ->> 'currency', (x ->> 'amount')::numeric, x ->> 'category', v_occasion,
           'Compté par ' || app.my_name() || ' et ' || v_witness, v_collection
    from jsonb_array_elements(v_lines) x;
    v_answers := v_answers || jsonb_build_object('lines', v_lines);
  elsif v_target = 'attendance' then
    select s.id, s.status = 'closed' into v_session, v_closed from public.attendance_sessions s
    where s.organization_id = m.organization_id and s.branch_id = v_branch and s.held_on = p_held_on and lower(btrim(s.title)) = lower(v_occasion) order by s.created_at limit 1;
    if v_closed then raise exception 'service closed' using errcode = 'P0003'; end if;
    if v_session is null then
      insert into public.attendance_sessions (organization_id, branch_id, kind, title, held_on, starts_at)
      values (m.organization_id, v_branch, 'service', v_occasion, p_held_on,
        (select s.start_time from public.service_schedules s where s.organization_id = m.organization_id and s.weekday = extract(dow from p_held_on) and lower(s.label ->> 'fr') = lower(v_occasion) limit 1))
      returning id into v_session;
    end if;
    update public.attendance_sessions set count_men = coalesce((v_answers ->> 'men')::integer, count_men), count_women = coalesce((v_answers ->> 'women')::integer, count_women),
      count_children = coalesce((v_answers ->> 'children')::integer, count_children), count_first_time = coalesce((v_answers ->> 'first_time')::integer, count_first_time) where id = v_session;
  end if;

  if p_report is not null then
    -- A count sent for the wrong service leaves that service empty again.
    if old.session_id is distinct from v_session then
      update public.attendance_sessions set count_men = null, count_women = null, count_children = null, count_first_time = null where id = old.session_id and status = 'open';
    end if;
    update public.service_reports set held_on = p_held_on, occasion = v_occasion, answers = v_answers, form = v_form -> 'fields', note = v_note, witness = v_witness, session_id = v_session,
      status = 'sent', sent_at = now(), client_ref = p_client_ref where id = p_report;
    return p_report;
  end if;
  insert into public.service_reports (organization_id, ministry_id, branch_id, target, held_on, occasion, answers, form, note, witness, sent_by, sent_by_name, client_ref, session_id, collection_id)
  values (m.organization_id, m.id, v_branch, v_target, p_held_on, v_occasion, v_answers, v_form -> 'fields', v_note, v_witness, (select auth.uid()), app.my_name(), p_client_ref, v_session, v_collection)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- The management app
-- ---------------------------------------------------------------------------
-- Approve, or send back with a word. Overseers of departments, or the
-- department's leader for somebody else's report. Offerings are decided in Finances.
create function public.service_decide(p_report uuid, p_decision text, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.service_reports; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_name text;
begin
  select * into r from public.service_reports where id = p_report for update;
  if not found or not app.is_active() or not (r.ministry_id = any (app.overseen_ministry_ids('ministries.manage'))
      or (r.sent_by <> (select auth.uid()) and r.ministry_id = any (app.my_ministry_ids(array['leader', 'assistant'])))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if r.target = 'offering' then raise exception 'offerings are validated in finance' using errcode = '42501'; end if;
  if p_decision not in ('approved', 'returned') or r.status <> 'sent' then raise exception 'already decided' using errcode = '23514'; end if;
  if p_decision = 'returned' and v_note is null then raise exception 'say what to correct' using errcode = '23514'; end if;
  update public.service_reports set status = p_decision, decided_by = (select auth.uid()), decided_by_name = app.my_name(), decided_at = now(), decision_note = v_note where id = r.id;
  if p_decision = 'returned' then
    select name into v_name from public.ministries where id = r.ministry_id;
    perform set_config('app.comm_flow', 'on', true);
    insert into public.notifications (organization_id, profile_id, topic, title, body, link, source_kind)
    values (r.organization_id, r.sent_by, 'operations', left('Rapport à corriger : ' || v_name, 200), v_note, '/me/service', 'service_report');
  end if;
  return p_decision;
end $$;

-- The week, department by department: what came in and what is missing.
create function public.service_week(p_organization_id uuid, p_from date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o uuid := p_organization_id; v_view uuid[]; v_lead uuid[]; v_manage uuid[]; v_fin uuid[];
begin
  if not (app.is_active() and o = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  v_view := app.overseen_ministry_ids('ministries.view'); v_manage := app.overseen_ministry_ids('ministries.manage');
  v_lead := app.my_ministry_ids(array['leader', 'assistant']); v_fin := app.branch_ids('finance.view');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'target', app.service_target(m.code), 'can_edit', m.id = any (v_manage),
      'people', (select count(*) from public.ministry_members mm where mm.ministry_id = m.id and mm.left_on is null),
      'logins', (select count(*) from public.ministry_members mm join public.persons p on p.id = mm.person_id where mm.ministry_id = m.id and mm.left_on is null and p.profile_id is not null),
      'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'held_on', r.held_on, 'occasion', r.occasion, 'state', app.service_state(r), 'sent_by_name', r.sent_by_name, 'sent_at', r.sent_at,
            'branch_name', b.name, 'form', r.form, 'decision_note', r.decision_note, 'decided_by_name', r.decided_by_name,
            'note', case when r.target <> 'offering' or r.branch_id = any (v_fin) then r.note end,
            'answers', case when r.target <> 'offering' or r.branch_id = any (v_fin) then r.answers end,
            'can_decide', r.target <> 'offering' and r.status = 'sent' and (m.id = any (v_manage) or (r.sent_by <> (select auth.uid()) and m.id = any (v_lead))))
            order by r.held_on, r.sent_at), '[]'::jsonb)
          from public.service_reports r join public.branches b on b.id = r.branch_id where r.ministry_id = m.id and r.held_on between p_from and p_from + 6))
      order by m.name), '[]'::jsonb)
    from public.ministries m where m.organization_id = o and m.status = 'active' and (m.id = any (v_view) or m.id = any (v_lead)
      or (app.service_target(m.code) = 'offering' and cardinality(v_fin) > 0)));
end $$;

create function public.service_form_get(p_ministry uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.service_form(m.id) || jsonb_build_object('name', m.name) from public.ministries m where m.id = p_ministry and app.is_active() and m.id = any (app.overseen_ministry_ids('ministries.manage'))
$$;

-- Saves a department's own questions; null brings back the ready-made form. A
-- discreet department stays discreet, and the attendance counts stay, because
-- "Cultes et présences" is filled from them.
create function public.service_form_save(p_ministry uuid, p_fields jsonb, p_who text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.ministries; v_base jsonb;
begin
  select * into m from public.ministries where id = p_ministry;
  if not found or not app.is_active() or not (m.id = any (app.overseen_ministry_ids('ministries.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_fields is null then delete from public.service_forms where ministry_id = m.id; return; end if;
  v_base := app.service_default(m.code);
  if app.service_target(m.code) = 'attendance' and exists (select 1 from jsonb_array_elements(v_base -> 'fields') b
      where not exists (select 1 from jsonb_array_elements(p_fields) f where f ->> 'k' = b ->> 'k' and f ->> 't' = 'n')) then
    raise exception 'the attendance counts are needed' using errcode = '23514';
  end if;
  if (v_base ->> 'discreet')::boolean and exists (select 1 from jsonb_array_elements(p_fields) f where f ->> 't' = 't') then
    raise exception 'numbers only for this department' using errcode = '23514';
  end if;
  insert into public.service_forms (ministry_id, organization_id, fields, discreet, who) values (m.id, m.organization_id, p_fields, (v_base ->> 'discreet')::boolean, p_who)
  on conflict (ministry_id) do update set fields = excluded.fields, who = excluded.who;
end $$;

revoke all on function public.my_service(uuid), public.service_send(uuid, date, text, jsonb, text, text, uuid, uuid), public.service_decide(uuid, text, text),
  public.service_week(uuid, date), public.service_form_get(uuid), public.service_form_save(uuid, jsonb, text) from public, anon;
grant execute on function public.my_service(uuid), public.service_send(uuid, date, text, jsonb, text, text, uuid, uuid), public.service_decide(uuid, text, text),
  public.service_week(uuid, date), public.service_form_get(uuid), public.service_form_save(uuid, jsonb, text) to authenticated;
