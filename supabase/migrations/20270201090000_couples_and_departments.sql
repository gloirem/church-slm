-- The marriage department's own tool, its locked course, and a department page
-- that opens on something useful.
--
-- A couple's file is one document (the same shape as in the old application).
-- Nobody reads the tables: the functions below answer only to the leader, the
-- assistants and coordinators of the department, and to the senior pastor's
-- right (care.interviews.all). Administrators get nothing, and the audit log
-- receives no content.

create table public.couple_files (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null references public.ministries (id),
  file_no         text not null check (file_no ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,19}$'),
  data            jsonb not null check (jsonb_typeof(data) = 'object' and char_length(data::text) <= 200000),
  version         integer not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (ministry_id, file_no)
);
create table public.couple_settings (
  ministry_id     uuid primary key references public.ministries (id),
  organization_id uuid not null references public.organizations (id),
  config          jsonb not null default '{}' check (jsonb_typeof(config) = 'object' and char_length(config::text) <= 100000),
  lessons         jsonb not null default '[]' check (jsonb_typeof(lessons) = 'array'),
  lesson_edits    jsonb not null default '{}' check (jsonb_typeof(lesson_edits) = 'object' and char_length(lesson_edits::text) <= 600000),
  course_id       uuid references public.academy_courses (id),
  updated_at      timestamptz not null default now(),
  updated_by      uuid
);
-- Reference documents of a department, for its team.
create table public.ministry_documents (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ministry_id     uuid not null references public.ministries (id),
  code            text not null check (code ~ '^[a-z0-9_]{2,40}$'),
  title           text not null check (char_length(btrim(title)) between 2 and 160),
  note            text check (note is null or char_length(note) <= 500),
  file_name       text not null check (char_length(file_name) between 3 and 160),
  mime            text not null,
  content         bytea not null check (octet_length(content) between 1 and 3000000),
  created_at      timestamptz not null default now(),
  unique (ministry_id, code)
);
do $$
declare t text;
begin
  foreach t in array array['couple_files', 'couple_settings', 'ministry_documents'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create policy %I on public.%I for select to authenticated using (false)', t || '_closed', t);
  end loop;
end $$;
create index couple_files_org_idx on public.couple_files (organization_id);
create index couple_settings_org_idx on public.couple_settings (organization_id);
create index couple_settings_course_idx on public.couple_settings (course_id);
create index ministry_documents_org_idx on public.ministry_documents (organization_id);

create function app.is_couples_ministry(p_code text) returns boolean
language sql immutable set search_path = '' as $$ select p_code ~ '^(fianc|mariage|marriage|couple)' $$;
create function app.may_counsel_couples(p_ministry uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active() and exists (select 1 from public.ministries m where m.id = p_ministry and m.status = 'active' and app.is_couples_ministry(m.code) and m.organization_id = any (app.org_ids()))
     and (p_ministry = any (app.my_ministry_ids(array['leader', 'assistant', 'coordinator'])) or p_ministry = any (app.overseen_ministry_ids('care.interviews.all')))
$$;

create function public.couples_open(p_ministry uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.may_counsel_couples(p_ministry) then return null; end if;
  return (select jsonb_build_object(
    'files', coalesce((select jsonb_agg(jsonb_build_object('data', f.data, 'version', f.version) order by f.file_no) from public.couple_files f where f.ministry_id = p_ministry), '[]'::jsonb),
    'config', coalesce(s.config, '{}'::jsonb), 'lessons', coalesce(s.lessons, '[]'::jsonb), 'edits', coalesce(s.lesson_edits, '{}'::jsonb), 'course', s.course_id,
    'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'code', d.code, 'title', d.title, 'note', d.note) order by d.title) from public.ministry_documents d where d.ministry_id = p_ministry), '[]'::jsonb))
    from (select 1) one left join public.couple_settings s on s.ministry_id = p_ministry);
end $$;

-- Two counsellors on the same file: the second one is told instead of erasing the first.
-- 'cours' (who is enrolled) belongs to couple_course_set and is never taken from the screen.
create function public.couple_save(p_ministry uuid, p_no text, p_data jsonb, p_version integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare v integer;
begin
  if not app.may_counsel_couples(p_ministry) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_data ->> 'id' is distinct from p_no then raise exception 'wrong file' using errcode = '23514'; end if;
  if coalesce(p_version, 0) = 0 then
    insert into public.couple_files (organization_id, ministry_id, file_no, data, created_by, updated_by)
    select m.organization_id, m.id, p_no, p_data - 'cours', (select auth.uid()), (select auth.uid()) from public.ministries m where m.id = p_ministry
    returning version into v;
    return v;
  end if;
  update public.couple_files set data = (p_data - 'cours') || case when data ? 'cours' then jsonb_build_object('cours', data -> 'cours') else '{}' end, version = version + 1, updated_at = now(), updated_by = (select auth.uid())
  where ministry_id = p_ministry and file_no = p_no and version = p_version returning version into v;
  if v is null then raise exception 'changed by somebody else' using errcode = '40001'; end if;
  return v;
end $$;

create function public.couple_config_save(p_ministry uuid, p_config jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.may_counsel_couples(p_ministry) then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.couple_settings (ministry_id, organization_id, config, updated_by) select m.id, m.organization_id, p_config, (select auth.uid()) from public.ministries m where m.id = p_ministry
  on conflict (ministry_id) do update set config = excluded.config, updated_at = now(), updated_by = excluded.updated_by;
end $$;

-- A lesson as the couple reads it. The pastoral warning and the leader's notes stay with the team.
create function app.couple_lesson_text(l jsonb) returns text
language sql immutable set search_path = '' as $$
  select left(concat_ws(E'\n',
    '# Objectif', l ->> 'objectif',
    '# À lire dans la Bible', l ->> 'textes',
    '# Enseignement', (select string_agg('- ' || x, E'\n') from jsonb_array_elements_text(coalesce(l -> 'enseignement', '[]')) x),
    '# À discuter à deux', (select string_agg('? ' || x, E'\n') from jsonb_array_elements_text(coalesce(l -> 'echange', '[]')) x),
    '# Devoir', '! ' || nullif(l ->> 'devoir', ''),
    '# Pour aller plus loin', (select string_agg('- ' || x, E'\n') from jsonb_array_elements_text(coalesce(l -> 'ressources', '[]')) x)), 20000)
$$;

-- The one course of the department in E-learning, made from its lessons: never
-- open to enrolment, never on the website. Only the department opens it.
create function app.couple_course_build(p_ministry uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.ministries; s public.couple_settings; v_school uuid; v_course uuid; v_module uuid; v_branch uuid; r record; l record;
begin
  select * into m from public.ministries where id = p_ministry;
  select * into s from public.couple_settings where ministry_id = p_ministry for update;
  if s.course_id is not null then return s.course_id; end if;
  select id into v_school from public.academy_schools where organization_id = m.organization_id order by (app.plain_name(name) ~ 'mariage') desc, name limit 1;
  select b.id into v_branch from public.branches b where b.organization_id = m.organization_id and (m.branch_id is null or b.id = m.branch_id) order by b.created_at, b.id limit 1;
  if v_school is null or v_branch is null or jsonb_array_length(s.lessons) = 0 then return null; end if;
  perform app.academy_flow(true);
  insert into public.academy_courses (organization_id, school_id, code, title, description, objectives, duration_hours, min_lesson_percent, min_attendance_percent, open_to_external, status)
  values (m.organization_id, v_school, 'MAR101', 'Préparation au mariage',
    'Le parcours des couples de fiancés : 24 séances en 8 modules, sur trois mois. Ce cours est ouvert à chaque couple par le département Fiançailles et Mariage.',
    'Comprendre le mariage selon la Bible, apprendre à communiquer, à gérer l''argent et les conflits, et préparer un foyer solide.', 48, 87, 0, false, 'published') returning id into v_course;
  for r in select x.value ->> 'module' as title, min(x.ordinality) as n from jsonb_array_elements(s.lessons) with ordinality x group by 1 order by 2 loop
    insert into public.academy_modules (organization_id, course_id, title, sort_order)
    values (m.organization_id, v_course, regexp_replace(r.title, '^Module\s+\d+\s+[—-]\s+', ''), (select count(*) + 1 from public.academy_modules where course_id = v_course)) returning id into v_module;
    for l in select x.value as v, x.ordinality as n from jsonb_array_elements(s.lessons) with ordinality x where x.value ->> 'module' = r.title order by 2 loop
      insert into public.academy_lessons (organization_id, course_id, module_id, title, kind, body, duration_minutes, sort_order, published)
      values (m.organization_id, v_course, v_module, l.v ->> 'titre', 'text', app.couple_lesson_text(l.v), 120, l.n, true);
    end loop;
  end loop;
  insert into public.academy_classes (organization_id, course_id, branch_id, title, pace, delivery, self_enrol, status)
  values (m.organization_id, v_course, v_branch, 'Couples accompagnés', 'self_paced', 'online', false, 'open');
  perform app.academy_flow(false);
  update public.couple_settings set course_id = v_course where ministry_id = p_ministry;
  return v_course;
end $$;

-- The leader completes a lesson (or returns to the original with null): the couples' lesson follows.
create function public.couple_lesson_save(p_ministry uuid, p_lesson text, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.couple_settings; v jsonb; n integer;
begin
  if not app.may_counsel_couples(p_ministry) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into s from public.couple_settings where ministry_id = p_ministry for update;
  select x.value, x.ordinality into v, n from jsonb_array_elements(s.lessons) with ordinality x where x.value ->> 'id' = p_lesson;
  if v is null then raise exception 'no such lesson' using errcode = '23514'; end if;
  if p_data is not null then
    if jsonb_typeof(p_data) <> 'object' or char_length(btrim(coalesce(p_data ->> 'titre', ''))) not between 2 and 160 or char_length(p_data::text) > 30000 then raise exception 'invalid lesson' using errcode = '23514'; end if;
    v := v || p_data;
  end if;
  update public.couple_settings set lesson_edits = case when p_data is null then lesson_edits - p_lesson else lesson_edits || jsonb_build_object(p_lesson, p_data) end,
    updated_at = now(), updated_by = (select auth.uid()) where ministry_id = p_ministry;
  if s.course_id is not null then
    perform app.academy_flow(true);
    update public.academy_lessons set title = left(v ->> 'titre', 160), body = app.couple_lesson_text(v) where course_id = s.course_id and sort_order = n;
    perform app.academy_flow(false);
  end if;
end $$;

-- Where each partner stands with the course, and who they may be in the register.
create function public.couple_course(p_ministry uuid, p_no text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f public.couple_files; s public.couple_settings; v_out jsonb := '[]'; v_side text; p jsonb; v_name text; v_student public.academy_students;
begin
  if not app.may_counsel_couples(p_ministry) then return null; end if;
  select * into f from public.couple_files where ministry_id = p_ministry and file_no = p_no;
  select * into s from public.couple_settings where ministry_id = p_ministry;
  if f.id is null or s.course_id is null then return null; end if;
  foreach v_side in array array['p1', 'p2'] loop
    p := coalesce(f.data -> v_side, '{}'); v_name := concat_ws(' ', p ->> 'prenom', p ->> 'nom', p ->> 'postnom'); v_student := null;
    select st.* into v_student from public.academy_students st where st.organization_id = f.organization_id and st.id::text = f.data -> 'cours' ->> v_side;
    v_out := v_out || jsonb_build_object('side', v_side, 'name', v_name, 'student', v_student.id, 'external', v_student.external, 'has_login', v_student.profile_id is not null,
      'status', (select e.status from public.academy_enrolments e where e.student_id = v_student.id and e.course_id = s.course_id order by e.created_at desc limit 1),
      'done', (select count(*) from public.academy_lesson_progress lp join public.academy_enrolments e on e.id = lp.enrolment_id where e.student_id = v_student.id and e.course_id = s.course_id),
      'people', case when v_student.id is null and length(btrim(v_name)) > 2 then (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.same desc, x.score desc), '[]'::jsonb) from (
          select z.*, row_number() over (order by z.same desc, z.score desc) as n from (
            select pe.id, concat_ws(' ', pe.first_name, pe.other_names, pe.last_name) as name, app.name_score(v_name, pe) as score, coalesce(app.login_phone(pe.phone) = app.login_phone(p ->> 'tel'), false) as same
            from public.persons pe where pe.organization_id = f.organization_id and pe.archived_at is null) z
          where z.score >= 2 or (z.same and z.score >= 0.6)) x where x.n <= 5) else '[]'::jsonb end);
  end loop;
  return v_out;
end $$;

-- Opens the course to one partner, or closes it. A member keeps their account; anybody else becomes an outside student.
create function public.couple_course_set(p_ministry uuid, p_no text, p_side text, p_open boolean, p_person uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare f public.couple_files; s public.couple_settings; k public.academy_classes; p jsonb; pe public.persons; v_student uuid; v_enrolment uuid; v_first text; v_last text;
begin
  if not app.may_counsel_couples(p_ministry) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_side not in ('p1', 'p2') then raise exception 'which partner' using errcode = '23514'; end if;
  select * into f from public.couple_files where ministry_id = p_ministry and file_no = p_no for update;
  select * into s from public.couple_settings where ministry_id = p_ministry;
  select * into k from public.academy_classes where course_id = s.course_id and status in ('open', 'running') order by created_at limit 1;
  if f.id is null or k.id is null then raise exception 'no course' using errcode = '23514'; end if;
  select st.id into v_student from public.academy_students st where st.organization_id = f.organization_id and st.id::text = f.data -> 'cours' ->> p_side;
  perform app.academy_flow(true);
  if not p_open then
    update public.academy_enrolments set status = 'withdrawn' where student_id = v_student and class_id = k.id and status in ('requested', 'enrolled');
    perform app.academy_flow(false);
    return;
  end if;
  if v_student is null then
    p := coalesce(f.data -> p_side, '{}');
    if p_person is not null then
      select * into pe from public.persons where id = p_person and organization_id = f.organization_id and archived_at is null
        and (app.name_score(concat_ws(' ', p ->> 'prenom', p ->> 'nom', p ->> 'postnom'), persons) >= 2
             or (app.login_phone(phone) = app.login_phone(p ->> 'tel') and app.name_score(concat_ws(' ', p ->> 'prenom', p ->> 'nom', p ->> 'postnom'), persons) >= 0.6));
      if not found then raise exception 'not allowed' using errcode = '42501'; end if;
      select id into v_student from public.academy_students where organization_id = f.organization_id and person_id = pe.id;
      if v_student is null then
        insert into public.academy_students (organization_id, person_id, profile_id, external, first_name, last_name, phone, email, branch_id)
        values (f.organization_id, pe.id, pe.profile_id, false, pe.first_name, pe.last_name, pe.phone, nullif(lower(btrim(coalesce(pe.email, ''))), ''), pe.primary_branch_id) returning id into v_student;
      end if;
    else
      v_first := left(coalesce(nullif(btrim(p ->> 'prenom'), ''), btrim(p ->> 'nom')), 80); v_last := left(btrim(concat_ws(' ', p ->> 'nom', p ->> 'postnom')), 80);
      if coalesce(v_first, '') = '' or coalesce(v_last, '') = '' then raise exception 'name missing' using errcode = '23514'; end if;
      insert into public.academy_students (organization_id, external, first_name, last_name, phone, branch_id)
      values (f.organization_id, true, v_first, v_last, nullif(left(btrim(split_part(coalesce(p ->> 'tel', ''), '/', 1)), 40), ''), k.branch_id) returning id into v_student;
    end if;
    update public.couple_files set data = jsonb_set(data, '{cours}', coalesce(data -> 'cours', '{}') || jsonb_build_object(p_side, v_student)), updated_at = now() where id = f.id;
  end if;
  insert into public.academy_enrolments (organization_id, student_id, class_id, course_id, status) values (f.organization_id, v_student, k.id, s.course_id, 'requested')
  on conflict (student_id, class_id) do update set status = 'requested' where public.academy_enrolments.status in ('withdrawn', 'declined') returning id into v_enrolment;
  if v_enrolment is not null then perform app.academy_admit(v_enrolment, null); end if;
  perform app.academy_flow(false);
end $$;

-- A department's document, for its team.
create function public.ministry_document(p_document uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('file_name', d.file_name, 'mime', d.mime, 'content', encode(d.content, 'base64')) from public.ministry_documents d
  where d.id = p_document and app.is_active() and (d.ministry_id = any (app.ministry_staff_ids() || app.my_ministry_ids(array['coordinator'])) or app.may_counsel_couples(d.ministry_id))
$$;

-- ---------------------------------------------------------------------------
-- A department's first page
-- ---------------------------------------------------------------------------
create function app.department_words(p_code text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_code ~ '^(fianc|mariage|marriage|couple)' then 'couple|mariage|fianc|foyer'
    when p_code ~ '^(jeun|youth)' then 'jeunesse|jeunes|youth'
    when p_code ~ '^hommes' then 'hommes'
    when p_code ~ '^(s.?urs|femmes|women)' then 'soeur|srs|femme|maman|women'
    when p_code ~ '^(ecodim|enfant|child)' then 'ecodim|enfant|ecoledudimanche|children'
    when p_code ~ '^bapt' then 'bapt'
    when p_code ~ '^(evangel|mission)' then 'evang|croisade|mission'
    when p_code ~ '^(interces|prayer)' then 'interces|veillee|priere|prayer'
    when p_code ~ '^(louange|worship|chorale|choir)' then 'louange|adoration|concert|worship'
    when p_code ~ '^(construction|projet)' then 'construction|travaux|chantier'
    when p_code ~ '^(corps_pastoral|anciens|diaconat)' then 'pasteur|pastoral|ancien|diacre|leader'
    when p_code ~ '^cellule' then 'cellule'
    when p_code ~ '^(cultes|social|visite)' then left(p_code, 6)
  end
$$;
create function public.ministry_home(p_ministry uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.ministries; v_staff boolean; v_member boolean; v_words text;
begin
  select * into m from public.ministries where id = p_ministry;
  if not found or not app.is_active() or not (p_ministry = any (app.ministry_read_ids())) then return null; end if;
  v_staff := p_ministry = any (app.ministry_staff_ids());
  v_member := p_ministry = any (app.my_ministry_ids(array['leader', 'assistant', 'secretary', 'treasurer', 'coordinator', 'member', 'volunteer']));
  v_words := app.department_words(m.code);
  return jsonb_build_object(
    'code', m.code, 'couples', app.may_counsel_couples(p_ministry), 'is_couples', app.is_couples_ministry(m.code),
    'phones', case when v_staff then coalesce((select jsonb_object_agg(p.id, p.phone) from public.ministry_members mm join public.persons p on p.id = mm.person_id
                                               where mm.ministry_id = p_ministry and mm.left_on is null and nullif(btrim(p.phone), '') is not null), '{}'::jsonb) else '{}'::jsonb end,
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'venue', e.venue, 'past', e.starts_at < now()) order by e.starts_at desc)
                        from (select * from public.events e where v_words is not null and e.organization_id = m.organization_id and e.status = 'published' and e.archived_at is null
                              and app.plain_name(e.title::text) ~ v_words order by e.starts_at desc limit 5) e), '[]'::jsonb),
    'reports', case when v_staff or v_member then coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'held_on', r.held_on, 'by', r.sent_by_name, 'state', r.status) order by r.held_on desc)
                        from (select * from public.service_reports r where r.ministry_id = p_ministry order by r.held_on desc limit 4) r), '[]'::jsonb) else '[]'::jsonb end,
    'documents', case when v_staff or app.may_counsel_couples(p_ministry) then coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'note', d.note) order by d.title) from public.ministry_documents d where d.ministry_id = p_ministry), '[]'::jsonb) else '[]'::jsonb end);
end $$;

-- ---------------------------------------------------------------------------
-- The two slow screens: rights are now worked out once, not once per row
-- ---------------------------------------------------------------------------
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ministries_overview(uuid,integer)'::regprocedure);
  n := replace(d, 'any (app.overseen_ministry_ids(''ministries.view''))', 'any ((select app.overseen_ministry_ids(''ministries.view''))::uuid[])');
  if n = d then raise exception 'overview not found'; end if;
  execute n;
  d := pg_get_functiondef('public.ministry_dashboard(uuid,integer)'::regprocedure);
  n := replace(d, 'app.ministry_staff_ids()', '(select staff from o)::uuid[]');
  n := replace(n, 'app.ministry_lead_ids()', '(select lead from o)::uuid[]');
  n := replace(n, 'app.overseen_ministry_ids(''ministries.manage'')', '(select manage from o)::uuid[]');
  n := replace(n, 'app.overseen_ministry_ids(''ministries.view'')', '(select view from o)::uuid[]');
  n := replace(n, 'app.my_ministry_ids(array[''leader'', ''assistant'', ''treasurer''])', '(select money from o)::uuid[]');
  n := regexp_replace(n, 'with m as', 'with o as materialized (select x.manage, x.view, app.my_ministry_ids(array[''leader'', ''assistant'', ''secretary'', ''treasurer'']) || x.manage as staff,
      app.my_ministry_ids(array[''leader'', ''assistant'']) || x.manage as lead, app.my_ministry_ids(array[''leader'', ''assistant'', ''treasurer'']) as money
    from (select app.overseen_ministry_ids(''ministries.manage'') as manage, app.overseen_ministry_ids(''ministries.view'') as view) x), m as');
  if n = d then raise exception 'dashboard not found'; end if;
  execute n;
end $$;

revoke all on function app.is_couples_ministry(text), app.may_counsel_couples(uuid), app.couple_lesson_text(jsonb), app.couple_course_build(uuid), app.department_words(text) from public, anon, authenticated;
revoke all on function public.couples_open(uuid), public.couple_save(uuid, text, jsonb, integer), public.couple_config_save(uuid, jsonb), public.couple_lesson_save(uuid, text, jsonb), public.couple_course(uuid, text),
  public.couple_course_set(uuid, text, text, boolean, uuid), public.ministry_document(uuid), public.ministry_home(uuid) from public, anon;
grant execute on function public.couples_open(uuid), public.couple_save(uuid, text, jsonb, integer), public.couple_config_save(uuid, jsonb), public.couple_lesson_save(uuid, text, jsonb), public.couple_course(uuid, text),
  public.couple_course_set(uuid, text, text, boolean, uuid), public.ministry_document(uuid), public.ministry_home(uuid) to authenticated;
