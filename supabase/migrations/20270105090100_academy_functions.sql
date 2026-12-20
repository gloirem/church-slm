-- =============================================================================
-- Division 05 — Church Academy & LMS: actions.
-- Every change to enrolments, progress, submissions, certificates and payments
-- goes through these functions, which check the caller's rights themselves.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Set-up and settings
-- ---------------------------------------------------------------------------
create function public.academy_setup(p_organization_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (p_organization_id = any (app.academy_catalogue_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.academy_settings (organization_id) values (p_organization_id) on conflict (organization_id) do nothing;
  insert into public.academy_schools (organization_id, code, name) values
    (p_organization_id, 'bible', 'École biblique'),
    (p_organization_id, 'leadership', 'Académie de leadership'),
    (p_organization_id, 'ministry', 'Formation au ministère'),
    (p_organization_id, 'discipleship', 'École de discipolat'),
    (p_organization_id, 'counselling', 'Relation d''aide chrétienne'),
    (p_organization_id, 'missions', 'Évangélisation et missions'),
    (p_organization_id, 'family', 'Mariage et famille'),
    (p_organization_id, 'kingdom_business', 'Affaires et leadership du Royaume')
  on conflict (organization_id, code) do nothing;
end $$;

create function public.academy_save_settings(p_organization_id uuid, p_student_prefix text, p_certificate_prefix text, p_pass_mark integer,
  p_grade_bands jsonb, p_applications_open boolean, p_requires_payment boolean, p_finance_account uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (p_organization_id = any (app.academy_catalogue_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_finance_account is not null and not exists (select 1 from public.fin_accounts a where a.id = p_finance_account and a.organization_id = p_organization_id
                                                   and a.archived_at is null and a.kind <> 'project') then
    raise exception 'unknown finance account' using errcode = '23503';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_grade_bands, '[]'::jsonb)) b
             where jsonb_typeof(b -> 'min') <> 'number' or (b ->> 'min')::numeric not between 0 and 100
                or jsonb_typeof(b -> 'label') <> 'string' or char_length(b ->> 'label') not between 1 and 10) then
    raise exception 'each band needs a minimum from 0 to 100 and a short label' using errcode = '23514';
  end if;
  insert into public.academy_settings (organization_id) values (p_organization_id) on conflict (organization_id) do nothing;
  update public.academy_settings set student_prefix = upper(btrim(p_student_prefix)), certificate_prefix = upper(btrim(p_certificate_prefix)),
    default_pass_mark = p_pass_mark, grade_bands = coalesce(p_grade_bands, grade_bands), applications_open = coalesce(p_applications_open, false),
    certificate_requires_payment = coalesce(p_requires_payment, false), finance_account_id = p_finance_account
  where organization_id = p_organization_id;
end $$;

-- The finance accounts an Academy manager may choose for payments (names only; balances stay in finance).
create function public.academy_finance_accounts(p_organization_id uuid) returns table (id uuid, name text, kind text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.name, a.kind from public.fin_accounts a
  where a.organization_id = p_organization_id and a.archived_at is null and a.kind <> 'project' and p_organization_id = any (app.academy_catalogue_org_ids())
  order by a.name
$$;

create function app.academy_grade_label(p_org uuid, p_score numeric) returns text
language sql stable security definer set search_path = '' as $$
  select b ->> 'label' from public.academy_settings s, jsonb_array_elements(s.grade_bands) b
  where s.organization_id = p_org and p_score >= (b ->> 'min')::numeric
  order by (b ->> 'min')::numeric desc limit 1
$$;

create function app.academy_flow(p_on boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform set_config('app.academy_flow', case when p_on then 'on' else 'off' end, true);
end $$;

-- ---------------------------------------------------------------------------
-- People: members join, invitations, instructors
-- ---------------------------------------------------------------------------
create function public.academy_find_people(p_organization_id uuid, p_query text)
returns table (id uuid, name text, branch_id uuid, has_login boolean, phone text, email text)
language sql stable security definer set search_path = '' as $$
  select p.id, concat_ws(' ', p.first_name, p.other_names, p.last_name), p.primary_branch_id, p.profile_id is not null, p.phone, p.email
  from public.persons p
  where p.organization_id = p_organization_id and p.archived_at is null
    and (p_organization_id = any (app.academy_catalogue_org_ids()) or p.primary_branch_id = any (app.branch_ids('academy.manage')))
    and char_length(btrim(coalesce(p_query, ''))) >= 2 and concat_ws(' ', p.first_name, p.other_names, p.last_name) ilike '%' || btrim(p_query) || '%'
  order by p.last_name, p.first_name limit 20
$$;

-- A signed-in member opens their own student record.
create function public.academy_join(p_organization_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.persons; v_id uuid;
begin
  select * into p from public.persons x where x.organization_id = p_organization_id and x.profile_id = (select auth.uid()) and x.archived_at is null limit 1;
  if not found then raise exception 'no member record for this account' using errcode = '42501'; end if;
  if not app._module_enabled(p_organization_id, 'academy') then raise exception 'not offered' using errcode = '42501'; end if;
  select s.id into v_id from public.academy_students s where s.organization_id = p_organization_id and s.person_id = p.id;
  if v_id is not null then return v_id; end if;
  perform app.academy_flow(true);
  insert into public.academy_students (organization_id, person_id, profile_id, external, first_name, last_name, phone, email, branch_id)
  values (p_organization_id, p.id, p.profile_id, false, p.first_name, p.last_name, p.phone, nullif(lower(btrim(coalesce(p.email, ''))), ''), p.primary_branch_id)
  returning id into v_id;
  perform app.academy_flow(false);
  return v_id;
end $$;

-- Invitation links for external students and instructors. The token never reaches the database, only its hash.
create function public.academy_invite_student(p_student uuid, p_email text, p_token_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.academy_students;
begin
  select * into s from public.academy_students where id = p_student for update;
  if not found or not (s.branch_id = any (app.branch_ids('academy.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if s.profile_id is not null then raise exception 'this student already has a login' using errcode = '23514'; end if;
  if not s.external then raise exception 'a member student receives the member invitation' using errcode = '23514'; end if;
  if p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid invitation' using errcode = '22023'; end if;
  perform app.academy_flow(true);
  update public.academy_students set invite_email = lower(btrim(p_email)), invite_token_hash = p_token_hash, invite_expires_at = now() + interval '14 days' where id = s.id;
  perform app.academy_flow(false);
end $$;

create function public.academy_invite_instructor(p_instructor uuid, p_email text, p_token_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.academy_instructors;
begin
  select * into i from public.academy_instructors where id = p_instructor for update;
  if not found or not (i.organization_id = any (app.academy_catalogue_org_ids()) or (i.kind = 'branch' and i.branch_id = any (app.branch_ids('academy.manage')))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if i.profile_id is not null then raise exception 'this instructor already has a login' using errcode = '23514'; end if;
  if p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid invitation' using errcode = '22023'; end if;
  perform app.academy_flow(true);
  update public.academy_instructors set invite_email = lower(btrim(p_email)), invite_token_hash = p_token_hash, invite_expires_at = now() + interval '14 days' where id = i.id;
  perform app.academy_flow(false);
end $$;

-- Accepts an Academy invitation for the signed-in, confirmed e-mail. Returns 'student', 'instructor' or null (not an Academy token).
create function public.academy_accept_invitation(p_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_email text; v_hash text := encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
        s public.academy_students; i public.academy_instructors;
begin
  if v_uid is null then raise exception 'sign-in required' using errcode = '42501'; end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_uid and u.email_confirmed_at is not null;
  select * into s from public.academy_students where invite_token_hash = v_hash for update;
  if found then
    if s.invite_expires_at < now() or v_email is null or s.invite_email <> v_email then
      raise exception 'invitation is invalid, expired or addressed to another account' using errcode = '42501';
    end if;
    perform app.academy_flow(true);
    update public.academy_students set profile_id = v_uid, invite_token_hash = null, invite_expires_at = null where id = s.id;
    perform app.academy_flow(false);
    return 'student';
  end if;
  select * into i from public.academy_instructors where invite_token_hash = v_hash for update;
  if found then
    if i.invite_expires_at < now() or v_email is null or i.invite_email <> v_email then
      raise exception 'invitation is invalid, expired or addressed to another account' using errcode = '42501';
    end if;
    perform app.academy_flow(true);
    update public.academy_instructors set profile_id = v_uid, invite_token_hash = null, invite_expires_at = null where id = i.id;
    perform app.academy_flow(false);
    return 'instructor';
  end if;
  return null;
end $$;

-- Approval: central instructors by the Academy, branch instructors by their branch.
create function public.academy_set_instructor_status(p_instructor uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.academy_instructors;
begin
  select * into i from public.academy_instructors where id = p_instructor for update;
  if not found or not (i.organization_id = any (app.academy_catalogue_org_ids()) or (i.kind = 'branch' and i.branch_id = any (app.branch_ids('academy.manage')))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_status not in ('approved', 'suspended', 'retired') then raise exception 'unknown status' using errcode = '23514'; end if;
  if i.id = any (app.my_instructor_ids()) or (i.profile_id is not null and i.profile_id = (select auth.uid())) then
    raise exception 'nobody approves themselves' using errcode = '42501';
  end if;
  perform app.academy_flow(true);
  update public.academy_instructors set status = p_status,
    approved_by_name = case when p_status = 'approved' then app.my_name() else approved_by_name end,
    approved_at = case when p_status = 'approved' then now() else approved_at end
  where id = i.id;
  perform app.academy_flow(false);
end $$;

-- ---------------------------------------------------------------------------
-- Public: catalogue, application form, certificate verification (anonymous)
-- ---------------------------------------------------------------------------
create function public.academy_public_catalogue(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when o.id is null then null else jsonb_build_object(
    'church', o.name,
    'open', coalesce(s.applications_open, false),
    'programmes', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'code', p.code, 'title', p.title, 'description', p.description, 'school', sc.name) order by sc.name, p.title)
                            from public.academy_programmes p join public.academy_schools sc on sc.id = p.school_id
                            where p.organization_id = o.id and p.status = 'published' and p.open_to_external), '[]'::jsonb),
    'courses', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'code', c.code, 'title', c.title, 'description', c.description, 'school', sc.name,
                                                             'duration_hours', c.duration_hours) order by sc.name, c.title)
                         from public.academy_courses c join public.academy_schools sc on sc.id = c.school_id
                         where c.organization_id = o.id and c.status = 'published' and c.open_to_external), '[]'::jsonb)) end
  from (select 1) one
  left join public.organizations o on o.slug = lower(btrim(coalesce(p_slug, ''))) and o.status = 'active' and app._module_enabled(o.id, 'academy')
  left join public.academy_settings s on s.organization_id = o.id
$$;

create function public.submit_academy_application(p_slug text, p_first_name text, p_last_name text, p_phone text, p_email text, p_city text,
  p_programme uuid, p_course uuid, p_motivation text, p_background text, p_trap text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.organizations;
  v_first text := nullif(btrim(regexp_replace(coalesce(p_first_name, ''), '[[:space:]]+', ' ', 'g')), '');
  v_last  text := nullif(btrim(regexp_replace(coalesce(p_last_name, ''), '[[:space:]]+', ' ', 'g')), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_city  text := nullif(btrim(coalesce(p_city, '')), '');
  v_text  text := nullif(btrim(coalesce(p_motivation, '')), '');
  v_bg    text := nullif(btrim(coalesce(p_background, '')), '');
begin
  select o0.* into o from public.organizations o0 where o0.slug = lower(btrim(coalesce(p_slug, ''))) and o0.status = 'active' and app._module_enabled(o0.id, 'academy');
  if not found or not coalesce((select s.applications_open from public.academy_settings s where s.organization_id = o.id), false) then
    raise exception 'form_closed' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_trap, '')), '') is not null then return; end if;
  if v_first is null or v_last is null or length(v_first) > 80 or length(v_last) > 80 or v_first ~ '[[:cntrl:]]' or v_last ~ '[[:cntrl:]]' then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if v_email is null or length(v_email) > 200 or v_email !~ '^[^@[:space:][:cntrl:]]+@[^@[:space:][:cntrl:]]+\.[^@[:space:][:cntrl:]]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9][0-9 ().-]{5,30}$' then raise exception 'invalid_phone' using errcode = '22023'; end if;
  if v_city is not null and (length(v_city) > 120 or v_city ~ '[[:cntrl:]]') then raise exception 'invalid_city' using errcode = '22023'; end if;
  if v_text is not null and (length(v_text) > 2000 or v_text ~ '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]') then raise exception 'invalid_motivation' using errcode = '22023'; end if;
  if v_bg is not null and (length(v_bg) > 300 or v_bg ~ '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]') then raise exception 'invalid_background' using errcode = '22023'; end if;
  if (p_programme is null) = (p_course is null) then raise exception 'choose_one' using errcode = '22023'; end if;
  if p_programme is not null and not exists (select 1 from public.academy_programmes p where p.id = p_programme and p.organization_id = o.id and p.status = 'published' and p.open_to_external) then
    raise exception 'invalid_choice' using errcode = '22023';
  end if;
  if p_course is not null and not exists (select 1 from public.academy_courses c where c.id = p_course and c.organization_id = o.id and c.status = 'published' and c.open_to_external) then
    raise exception 'invalid_choice' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('academy_apply:' || o.id::text, 0));
  if (select count(*) from public.academy_applications a where a.organization_id = o.id and a.created_at > now() - interval '1 minute') >= 10
     or (select count(*) from public.academy_applications a where a.organization_id = o.id and a.created_at > now() - interval '1 day') >= 300 then
    raise exception 'too_many' using errcode = '22023';
  end if;
  -- One open application per address: a second send replaces nothing and is accepted silently.
  if exists (select 1 from public.academy_applications a where a.organization_id = o.id and a.email = v_email and a.status = 'submitted') then return; end if;
  perform app.academy_flow(true);
  insert into public.academy_applications (organization_id, first_name, last_name, phone, email, city, programme_id, course_id, motivation, church_background)
  values (o.id, v_first, v_last, v_phone, v_email, v_city, p_programme, p_course, v_text, v_bg);
  perform app.academy_flow(false);
end $$;

-- Accepting creates the external student (or reuses an existing one with this address) and, for a programme, its enrolment.
create function public.academy_decide_application(p_application uuid, p_decision text, p_branch uuid, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.academy_applications; v_student uuid;
begin
  select * into a from public.academy_applications where id = p_application for update;
  if not found or not (p_branch = any (app.branch_ids('academy.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.branches b where b.id = p_branch and b.organization_id = a.organization_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.status <> 'submitted' then raise exception 'already decided' using errcode = '23514'; end if;
  if p_decision not in ('accepted', 'declined') then raise exception 'unknown decision' using errcode = '23514'; end if;
  if p_decision = 'declined' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
  perform app.academy_flow(true);
  if p_decision = 'accepted' then
    select s.id into v_student from public.academy_students s where s.organization_id = a.organization_id and (s.email = a.email or s.invite_email = a.email) limit 1;
    if v_student is null then
      insert into public.academy_students (organization_id, external, first_name, last_name, phone, email, city, branch_id)
      values (a.organization_id, true, a.first_name, a.last_name, a.phone, a.email, a.city, p_branch) returning id into v_student;
    end if;
    if a.programme_id is not null then
      insert into public.academy_programme_enrolments (organization_id, student_id, programme_id) values (a.organization_id, v_student, a.programme_id)
      on conflict (student_id, programme_id) do nothing;
    end if;
  end if;
  update public.academy_applications set status = p_decision, decided_by_name = app.my_name(), decided_at = now(),
    decision_note = nullif(left(btrim(coalesce(p_note, '')), 1000), ''), student_id = v_student where id = a.id;
  perform app.academy_flow(false);
  return v_student;
end $$;

create function public.academy_verify_certificate(p_slug text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.organizations; c public.academy_certificates; v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  select o0.* into o from public.organizations o0 where o0.slug = lower(btrim(coalesce(p_slug, ''))) and o0.status = 'active';
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  perform pg_advisory_xact_lock(hashtextextended('academy_verify:' || o.id::text, 0));
  if (select count(*) from public.academy_verifications v where v.organization_id = o.id and v.created_at > now() - interval '1 minute') >= 60 then
    return jsonb_build_object('status', 'busy');
  end if;
  if v_code ~ '^[A-HJ-NP-Z2-9]{10}$' then
    select * into c from public.academy_certificates x where x.organization_id = o.id and x.verification_code = v_code;
  end if;
  perform app.academy_flow(true);
  insert into public.academy_verifications (organization_id, certificate_id, found) values (o.id, c.id, c.id is not null);
  perform app.academy_flow(false);
  if c.id is null then return jsonb_build_object('status', 'not_found', 'church', o.name); end if;
  return jsonb_build_object('status', c.status, 'church', o.name, 'number', c.number, 'kind', c.kind, 'student', c.student_name, 'title', c.title,
                            'grade', c.final_grade, 'issued_on', c.issued_on,
                            'replaced_by', case when c.status = 'superseded' then (select n.number from public.academy_certificates n where n.reissued_from = c.id and n.status = 'valid' limit 1) end);
end $$;

-- ---------------------------------------------------------------------------
-- Enrolment
-- ---------------------------------------------------------------------------
create function app.academy_charge_fee(p_student uuid, p_kind text, p_ref uuid, p_enrolment uuid, p_programme_enrolment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.academy_students; f public.academy_fees;
begin
  select * into s from public.academy_students where id = p_student;
  for f in select * from public.academy_fees x where x.organization_id = s.organization_id and x.active and x.kind = p_kind
             and (p_kind = 'registration' or x.course_id = p_ref or x.programme_id = p_ref) and (not x.external_only or s.external) loop
    insert into public.academy_charges (organization_id, student_id, kind, fee_id, enrolment_id, programme_enrolment_id, label, amount, currency)
    values (s.organization_id, s.id, 'fee', f.id, p_enrolment, p_programme_enrolment, f.label, f.amount, f.currency)
    on conflict do nothing;
  end loop;
end $$;

-- Prerequisite courses not yet completed by the student.
create function app.academy_missing_prerequisites(p_student uuid, p_course uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c.code order by c.code), '{}') from public.academy_prerequisites p join public.academy_courses c on c.id = p.required_course_id
  where p.course_id = p_course and not exists (select 1 from public.academy_enrolments e where e.student_id = p_student and e.course_id = p.required_course_id and e.status = 'completed')
$$;

create function app.academy_admit(p_enrolment uuid, p_override text) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.academy_enrolments; c public.academy_classes; s public.academy_students; v_missing text[]; v_count integer; v_first boolean;
begin
  select * into e from public.academy_enrolments where id = p_enrolment for update;
  select * into c from public.academy_classes where id = e.class_id;
  select * into s from public.academy_students where id = e.student_id;
  if s.status <> 'active' then raise exception 'this student is not active' using errcode = '23514'; end if;
  if c.status in ('closed', 'cancelled') then raise exception 'this class is closed' using errcode = '23514'; end if;
  v_missing := app.academy_missing_prerequisites(s.id, e.course_id);
  if cardinality(v_missing) > 0 and nullif(btrim(coalesce(p_override, '')), '') is null then
    raise exception 'missing prerequisites: %', array_to_string(v_missing, ', ') using errcode = '23514';
  end if;
  if c.capacity is not null then
    select count(*) into v_count from public.academy_enrolments x where x.class_id = c.id and x.status = 'enrolled';
    if v_count >= c.capacity then raise exception 'this class is full' using errcode = '23514'; end if;
  end if;
  v_first := not exists (select 1 from public.academy_enrolments x where x.student_id = s.id and x.id <> e.id and x.status in ('enrolled', 'completed', 'failed'));
  update public.academy_enrolments set status = 'enrolled', enrolled_on = current_date, decided_by_name = app.my_name(),
    override_note = case when cardinality(v_missing) > 0 then left(btrim(p_override), 500) else override_note end
  where id = e.id;
  if v_first then perform app.academy_charge_fee(s.id, 'registration', null, null, null); end if;
  perform app.academy_charge_fee(s.id, 'course', e.course_id, e.id, null);
end $$;

-- A student asks for a place in a class open to self-enrolment.
create function public.academy_request_enrolment(p_class uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.academy_classes; co public.academy_courses; v_student uuid; v_id uuid; v_external boolean;
begin
  select * into c from public.academy_classes where id = p_class;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  select s.id, s.external into v_student, v_external from public.academy_students s where s.organization_id = c.organization_id and s.id = any (app.my_student_ids()) and s.status = 'active' limit 1;
  if v_student is null then raise exception 'not a student here' using errcode = '42501'; end if;
  select * into co from public.academy_courses where id = c.course_id;
  if not c.self_enrol or c.status not in ('open', 'running') or co.status <> 'published' or (v_external and not co.open_to_external) then
    raise exception 'this class is not open to requests' using errcode = '23514';
  end if;
  perform app.academy_flow(true);
  insert into public.academy_enrolments (organization_id, student_id, class_id, course_id, status)
  values (c.organization_id, v_student, c.id, c.course_id, 'requested')
  on conflict (student_id, class_id) do update set status = 'requested' where public.academy_enrolments.status in ('withdrawn', 'declined')
  returning id into v_id;
  perform app.academy_flow(false);
  if v_id is null then raise exception 'already enrolled or requested' using errcode = '23505'; end if;
  return v_id;
end $$;

-- Staff enrol a student directly (prerequisites can be waived with a written reason).
create function public.academy_enrol(p_student uuid, p_class uuid, p_programme_enrolment uuid, p_override text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.academy_classes; s public.academy_students; v_id uuid;
begin
  select * into c from public.academy_classes where id = p_class;
  select * into s from public.academy_students where id = p_student;
  if c.id is null or s.id is null or c.organization_id <> s.organization_id or not (c.branch_id = any (app.branch_ids('academy.manage'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_programme_enrolment is not null and not exists (select 1 from public.academy_programme_enrolments pe join public.academy_programme_courses pc on pc.programme_id = pe.programme_id
                                                       where pe.id = p_programme_enrolment and pe.student_id = s.id and pc.course_id = c.course_id) then
    raise exception 'this course is not part of that programme' using errcode = '23514';
  end if;
  perform app.academy_flow(true);
  insert into public.academy_enrolments (organization_id, student_id, class_id, course_id, programme_enrolment_id, status)
  values (c.organization_id, s.id, c.id, c.course_id, p_programme_enrolment, 'requested')
  on conflict (student_id, class_id) do update set status = 'requested', programme_enrolment_id = coalesce(excluded.programme_enrolment_id, public.academy_enrolments.programme_enrolment_id)
    where public.academy_enrolments.status in ('requested', 'withdrawn', 'declined')
  returning id into v_id;
  if v_id is null then raise exception 'already in this class' using errcode = '23505'; end if;
  perform app.academy_admit(v_id, p_override);
  perform app.academy_flow(false);
  return v_id;
end $$;

create function public.academy_decide_enrolment(p_enrolment uuid, p_decision text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.academy_enrolments;
begin
  select * into e from public.academy_enrolments where id = p_enrolment for update;
  if not found or not (e.class_id = any (app.academy_class_manage_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if e.status <> 'requested' then raise exception 'not waiting for a decision' using errcode = '23514'; end if;
  perform app.academy_flow(true);
  if p_decision = 'enrolled' then
    perform app.academy_admit(e.id, p_note);
  elsif p_decision = 'declined' then
    update public.academy_enrolments set status = 'declined', decided_by_name = app.my_name(), override_note = nullif(left(btrim(coalesce(p_note, '')), 500), '') where id = e.id;
  else
    raise exception 'unknown decision' using errcode = '23514';
  end if;
  perform app.academy_flow(false);
end $$;

create function public.academy_withdraw(p_enrolment uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.academy_enrolments;
begin
  select * into e from public.academy_enrolments where id = p_enrolment for update;
  if not found or not (e.id = any (app.my_enrolment_ids()) or e.class_id = any (app.academy_class_manage_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if e.status not in ('requested', 'enrolled') then raise exception 'not possible from this state' using errcode = '23514'; end if;
  perform app.academy_flow(true);
  update public.academy_enrolments set status = 'withdrawn', override_note = coalesce(nullif(left(btrim(coalesce(p_note, '')), 500), ''), override_note) where id = e.id;
  perform app.academy_flow(false);
end $$;

create function public.academy_enrol_programme(p_student uuid, p_programme uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.academy_students; v_id uuid;
begin
  select * into s from public.academy_students where id = p_student;
  if not found or not (s.branch_id = any (app.branch_ids('academy.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.academy_programmes p where p.id = p_programme and p.organization_id = s.organization_id and p.status = 'published') then
    raise exception 'this programme is not published' using errcode = '23514';
  end if;
  perform app.academy_flow(true);
  insert into public.academy_programme_enrolments (organization_id, student_id, programme_id) values (s.organization_id, s.id, p_programme)
  on conflict (student_id, programme_id) do update set status = 'active' where public.academy_programme_enrolments.status = 'withdrawn'
  returning id into v_id;
  if v_id is null then raise exception 'already in this programme' using errcode = '23505'; end if;
  perform app.academy_charge_fee(s.id, 'programme', p_programme, null, v_id);
  perform app.academy_flow(false);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Learning: lesson progress (marked by the student, never on opening)
-- ---------------------------------------------------------------------------
create function public.academy_mark_lesson(p_enrolment uuid, p_lesson uuid, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.academy_enrolments;
begin
  select * into e from public.academy_enrolments where id = p_enrolment;
  if not found or not (e.id = any (app.my_enrolment_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if e.status <> 'enrolled' then raise exception 'this enrolment is not running' using errcode = '23514'; end if;
  if not exists (select 1 from public.academy_lessons l where l.id = p_lesson and l.course_id = e.course_id and l.published) then
    raise exception 'unknown lesson' using errcode = '23514';
  end if;
  perform app.academy_flow(true);
  if p_done then
    insert into public.academy_lesson_progress (organization_id, enrolment_id, lesson_id) values (e.organization_id, e.id, p_lesson) on conflict (enrolment_id, lesson_id) do nothing;
  else
    delete from public.academy_lesson_progress where enrolment_id = e.id and lesson_id = p_lesson;
  end if;
  perform app.academy_flow(false);
end $$;

-- ---------------------------------------------------------------------------
-- Assessments: take, submit, auto-grade, grade
-- ---------------------------------------------------------------------------
-- Opens (or resumes) an attempt and returns the questions without their answers.
create function public.academy_take(p_assessment uuid, p_enrolment uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.academy_assessments; e public.academy_enrolments; v_sub public.academy_submissions; v_attempts integer;
begin
  select * into a from public.academy_assessments where id = p_assessment;
  select * into e from public.academy_enrolments where id = p_enrolment;
  if a.id is null or e.id is null or not (e.id = any (app.my_enrolment_ids())) or a.course_id <> e.course_id then raise exception 'not allowed' using errcode = '42501'; end if;
  if e.status <> 'enrolled' or not a.published or a.kind = 'practical' then raise exception 'this assessment is not open to you' using errcode = '23514'; end if;
  select * into v_sub from public.academy_submissions s where s.assessment_id = a.id and s.enrolment_id = e.id and s.status = 'in_progress';
  if v_sub.id is null then
    select count(*) into v_attempts from public.academy_submissions s where s.assessment_id = a.id and s.enrolment_id = e.id;
    if v_attempts >= a.max_attempts then raise exception 'no attempt left' using errcode = '23514'; end if;
    perform app.academy_flow(true);
    insert into public.academy_submissions (organization_id, assessment_id, enrolment_id, attempt, deadline_at)
    values (a.organization_id, a.id, e.id, v_attempts + 1, case when a.time_limit_minutes is not null then now() + make_interval(mins => a.time_limit_minutes) end)
    returning * into v_sub;
    perform app.academy_flow(false);
  end if;
  return jsonb_build_object('submission_id', v_sub.id, 'attempt', v_sub.attempt, 'deadline_at', v_sub.deadline_at, 'answers', v_sub.answers, 'text_answer', v_sub.text_answer,
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'prompt', q.prompt, 'options', q.options, 'points', q.points) order by q.sort_order, q.id)
                           from public.academy_questions q where q.assessment_id = a.id), '[]'::jsonb));
end $$;

-- Scores the automatically gradable questions; null when nothing is automatic.
create function app.academy_auto_score(p_assessment uuid, p_answers jsonb) returns table (points numeric, possible numeric, manual boolean)
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case
           when q.kind = 'single' then case when (p_answers -> q.id::text) ->> 0 is not null and jsonb_build_array((p_answers -> q.id::text) ->> 0) = q.answer_key then q.points
                                            when jsonb_typeof(p_answers -> q.id::text) = 'string' and jsonb_build_array(p_answers ->> q.id::text) = q.answer_key then q.points else 0 end
           when q.kind = 'multiple' then case when jsonb_typeof(p_answers -> q.id::text) = 'array'
                                                   and (select coalesce(array_agg(x order by x), '{}') from jsonb_array_elements_text(p_answers -> q.id::text) x)
                                                     = (select coalesce(array_agg(x order by x), '{}') from jsonb_array_elements_text(q.answer_key) x) then q.points else 0 end
           when q.kind = 'short' then case when exists (select 1 from jsonb_array_elements_text(q.answer_key) k
                                                        where lower(btrim(k)) = lower(btrim(coalesce(p_answers ->> q.id::text, '')))) then q.points else 0 end
           else 0 end) filter (where q.kind <> 'long'), 0),
         coalesce(sum(q.points), 0),
         coalesce(bool_or(q.kind = 'long'), false)
  from public.academy_questions q where q.assessment_id = p_assessment
$$;

create function public.academy_submit(p_submission uuid, p_answers jsonb, p_text text, p_file_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare v public.academy_submissions; a public.academy_assessments; e public.academy_enrolments; r record; v_status text; v_score numeric; v_text text := nullif(btrim(coalesce(p_text, '')), '');
begin
  select * into v from public.academy_submissions where id = p_submission for update;
  if not found or not (v.enrolment_id = any (app.my_enrolment_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v.status <> 'in_progress' then raise exception 'already submitted' using errcode = '23514'; end if;
  if v.deadline_at is not null and now() > v.deadline_at + interval '2 minutes' then raise exception 'time is over' using errcode = '23514'; end if;
  select * into a from public.academy_assessments where id = v.assessment_id;
  select * into e from public.academy_enrolments where id = v.enrolment_id;
  if p_answers is not null and jsonb_typeof(p_answers) <> 'object' then raise exception 'invalid answers' using errcode = '22023'; end if;
  if length(coalesce(p_answers::text, '')) > 60000 or length(coalesce(v_text, '')) > 30000 then raise exception 'too long' using errcode = '22023'; end if;
  if p_file_path is not null and (not a.file_allowed or p_file_path !~ ('^' || a.organization_id::text || '/' || a.id::text || '/' || e.student_id::text || '/[0-9a-f-]{36}/[A-Za-z0-9][A-Za-z0-9._-]{0,99}$')) then
    raise exception 'invalid file' using errcode = '22023';
  end if;
  select * into r from app.academy_auto_score(a.id, coalesce(p_answers, '{}'::jsonb));
  if a.kind in ('quiz', 'exam') and r.possible > 0 and not r.manual then
    v_status := 'graded'; v_score := round(r.points / r.possible * a.max_score, 2);
  else
    v_status := 'submitted'; v_score := null;
  end if;
  if v_status = 'submitted' and p_file_path is null and v_text is null and (p_answers is null or p_answers = '{}'::jsonb) then raise exception 'nothing to submit' using errcode = '22023'; end if;
  perform app.academy_flow(true);
  update public.academy_submissions set answers = coalesce(p_answers, '{}'::jsonb), text_answer = v_text, file_path = p_file_path, submitted_at = now(), status = v_status,
    auto_score = case when r.possible > 0 then round(r.points / r.possible * a.max_score, 2) end, score = v_score,
    graded_by_name = case when v_status = 'graded' then 'auto' end, graded_at = case when v_status = 'graded' then now() end
  where id = v.id;
  perform app.academy_flow(false);
  return v_status;
end $$;

create function public.academy_grade(p_submission uuid, p_score numeric, p_feedback text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.academy_submissions; a public.academy_assessments; e public.academy_enrolments;
begin
  select * into v from public.academy_submissions where id = p_submission for update;
  select * into e from public.academy_enrolments where id = v.enrolment_id;
  if v.id is null or not (e.class_id = any (app.academy_grading_class_ids()) or e.class_id = any (app.academy_class_manage_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if e.student_id = any (app.my_student_ids()) then raise exception 'nobody grades their own work' using errcode = '42501'; end if;
  select * into a from public.academy_assessments where id = v.assessment_id;
  if v.status = 'in_progress' then raise exception 'not submitted yet' using errcode = '23514'; end if;
  if p_score is null or p_score < 0 or p_score > a.max_score then raise exception 'score between 0 and the maximum' using errcode = '23514'; end if;
  perform app.academy_flow(true);
  update public.academy_submissions set score = round(p_score, 2), feedback = nullif(left(btrim(coalesce(p_feedback, '')), 4000), ''), status = 'graded',
    graded_by_name = app.my_name(), graded_at = now() where id = v.id;
  perform app.academy_flow(false);
end $$;

-- A practical ministry assessment is observed and scored by the instructor.
create function public.academy_record_practical(p_assessment uuid, p_enrolment uuid, p_score numeric, p_feedback text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.academy_assessments; e public.academy_enrolments; v_attempt integer; v_id uuid;
begin
  select * into a from public.academy_assessments where id = p_assessment;
  select * into e from public.academy_enrolments where id = p_enrolment;
  if a.id is null or e.id is null or a.course_id <> e.course_id or not (e.class_id = any (app.academy_grading_class_ids()) or e.class_id = any (app.academy_class_manage_ids())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if e.student_id = any (app.my_student_ids()) then raise exception 'nobody grades their own work' using errcode = '42501'; end if;
  if a.kind <> 'practical' then raise exception 'only a practical assessment is recorded this way' using errcode = '23514'; end if;
  if e.status <> 'enrolled' then raise exception 'this enrolment is not running' using errcode = '23514'; end if;
  if p_score is null or p_score < 0 or p_score > a.max_score then raise exception 'score between 0 and the maximum' using errcode = '23514'; end if;
  select count(*) + 1 into v_attempt from public.academy_submissions s where s.assessment_id = a.id and s.enrolment_id = e.id;
  if v_attempt > a.max_attempts then raise exception 'no attempt left' using errcode = '23514'; end if;
  perform app.academy_flow(true);
  insert into public.academy_submissions (organization_id, assessment_id, enrolment_id, attempt, status, submitted_at, score, feedback, graded_by_name, graded_at)
  values (a.organization_id, a.id, e.id, v_attempt, 'graded', now(), round(p_score, 2), nullif(left(btrim(coalesce(p_feedback, '')), 4000), ''), app.my_name(), now())
  returning id into v_id;
  perform app.academy_flow(false);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Results and completion
-- ---------------------------------------------------------------------------
create function public.academy_course_result(p_enrolment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e public.academy_enrolments; co public.academy_courses; c public.academy_classes; v_lessons integer; v_done integer; v_sessions integer; v_present integer;
        v_score numeric; v_weight integer; v_missing jsonb; v_pass integer;
begin
  select * into e from public.academy_enrolments where id = p_enrolment;
  if not found or not (e.id = any (app.my_enrolment_ids()) or e.class_id = any (app.academy_class_view_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into co from public.academy_courses where id = e.course_id;
  select * into c from public.academy_classes where id = e.class_id;
  select count(*) into v_lessons from public.academy_lessons l where l.course_id = co.id and l.published;
  select count(*) into v_done from public.academy_lesson_progress p join public.academy_lessons l on l.id = p.lesson_id where p.enrolment_id = e.id and l.published;
  select count(*) into v_sessions from public.academy_sessions s where s.class_id = c.id and s.status = 'held' and s.kind <> 'recorded';
  select count(*) into v_present from public.academy_attendance t join public.academy_sessions s on s.id = t.session_id
    where t.enrolment_id = e.id and s.status = 'held' and s.kind <> 'recorded' and t.status in ('present', 'late', 'excused');
  with best as (
    select a.id, a.weight, a.max_score, a.required,
           case a.retake_rule when 'best' then max(s.score) else (array_agg(s.score order by s.attempt desc) filter (where s.status = 'graded'))[1] end as score
    from public.academy_assessments a
    left join public.academy_submissions s on s.assessment_id = a.id and s.enrolment_id = e.id and s.status = 'graded'
    where a.course_id = co.id and a.published
    group by a.id, a.weight, a.max_score, a.required, a.retake_rule)
  select case when sum(weight) filter (where weight > 0) > 0 then round(sum(coalesce(score, 0) / max_score * 100 * weight) filter (where weight > 0) / sum(weight) filter (where weight > 0), 2) end,
         coalesce(sum(weight), 0)::int,
         coalesce(jsonb_agg(id) filter (where required and score is null), '[]'::jsonb)
  into v_score, v_weight, v_missing from best;
  v_pass := coalesce(co.pass_mark, (select s.default_pass_mark from public.academy_settings s where s.organization_id = co.organization_id), 60);
  return jsonb_build_object(
    'lessons', v_lessons, 'lessons_done', v_done, 'lesson_percent', case when v_lessons > 0 then round(v_done * 100.0 / v_lessons)::int end,
    'sessions', v_sessions, 'present', v_present, 'attendance_percent', case when v_sessions > 0 then round(v_present * 100.0 / v_sessions)::int end,
    'score', v_score, 'pass_mark', v_pass, 'grade', case when v_score is not null then app.academy_grade_label(co.organization_id, v_score) end,
    'missing_assessments', v_missing,
    'min_lesson_percent', co.min_lesson_percent, 'min_attendance_percent', co.min_attendance_percent,
    'eligible', (v_score is null or v_score >= v_pass) and jsonb_array_length(v_missing) = 0
                and (v_lessons = 0 or v_done * 100 >= co.min_lesson_percent * v_lessons)
                and (c.pace = 'self_paced' or v_sessions = 0 or v_present * 100 >= co.min_attendance_percent * v_sessions));
end $$;

create function public.academy_complete(p_enrolment uuid, p_decision text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.academy_enrolments; r jsonb; pe public.academy_programme_enrolments;
begin
  select * into e from public.academy_enrolments where id = p_enrolment for update;
  if not found or not (e.class_id = any (app.academy_class_manage_ids()) or exists (select 1 from public.academy_class_instructors ci
                         where ci.class_id = e.class_id and ci.role = 'lead' and ci.can_grade and ci.instructor_id = any (app.my_instructor_ids()))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if e.student_id = any (app.my_student_ids()) then raise exception 'nobody completes their own course' using errcode = '42501'; end if;
  if e.status <> 'enrolled' then raise exception 'this enrolment is not running' using errcode = '23514'; end if;
  if p_decision not in ('completed', 'failed') then raise exception 'unknown decision' using errcode = '23514'; end if;
  r := public.academy_course_result(e.id);
  if p_decision = 'completed' and not (r ->> 'eligible')::boolean and nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'requirements not met: give the reason to complete anyway' using errcode = '23514';
  end if;
  if p_decision = 'failed' and nullif(btrim(coalesce(p_note, '')), '') is null and (r ->> 'eligible')::boolean then
    raise exception 'give the reason' using errcode = '23514';
  end if;
  perform app.academy_flow(true);
  update public.academy_enrolments set status = p_decision, completed_on = current_date, final_score = (r ->> 'score')::numeric, final_grade = r ->> 'grade',
    lesson_percent = (r ->> 'lesson_percent')::int, attendance_percent = (r ->> 'attendance_percent')::int, decided_by_name = app.my_name(),
    override_note = coalesce(nullif(left(btrim(coalesce(p_note, '')), 500), ''), override_note)
  where id = e.id;
  -- A programme is complete when every required course is completed.
  if p_decision = 'completed' then
    for pe in select x.* from public.academy_programme_enrolments x join public.academy_programme_courses pc on pc.programme_id = x.programme_id
              where x.student_id = e.student_id and x.status = 'active' and pc.course_id = e.course_id loop
      if not exists (select 1 from public.academy_programme_courses pc where pc.programme_id = pe.programme_id and pc.required
                     and not exists (select 1 from public.academy_enrolments z where z.student_id = pe.student_id and z.course_id = pc.course_id and z.status = 'completed')) then
        update public.academy_programme_enrolments set status = 'completed', completed_on = current_date where id = pe.id;
      end if;
    end loop;
  end if;
  perform app.academy_flow(false);
end $$;

-- ---------------------------------------------------------------------------
-- Fees and payments
-- ---------------------------------------------------------------------------
create function public.academy_balance(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.academy_students;
begin
  select * into s from public.academy_students where id = p_student;
  if not found or not (s.id = any (app.my_student_ids()) or s.branch_id = any (app.branch_ids('academy.finance')) or s.organization_id = any (app.permission_org_ids('academy.certify'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return coalesce((select jsonb_object_agg(cur, jsonb_build_object('charged', charged, 'scholarships', schol, 'paid', paid, 'pending', pending, 'due', charged - schol - paid - pending))
    from (select cur, sum(charged) charged, sum(schol) schol, sum(paid) paid, sum(pending) pending from (
            select c.currency cur, case when c.kind = 'fee' then c.amount else 0 end charged, case when c.kind = 'scholarship' then c.amount else 0 end schol, 0 paid, 0 pending
            from public.academy_charges c where c.student_id = s.id and c.status = 'active'
            union all
            select p.currency, 0, 0, case when p.fin_status = 'validated' then p.amount else 0 end, case when p.fin_status = 'pending' then p.amount else 0 end
            from public.academy_payments p where p.student_id = s.id) x group by cur) y), '{}'::jsonb);
end $$;

-- One payment = one finance income entry (pending until finance validates it) + its Academy receipt.
create function public.academy_record_payment(p_student uuid, p_amount numeric, p_currency text, p_received_on date, p_method text, p_reference text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.academy_students; v_account uuid; v_entry uuid; v_id uuid; v_year text; v_seq integer;
begin
  select * into s from public.academy_students where id = p_student;
  if not found or not (s.branch_id = any (app.branch_ids('academy.finance'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then raise exception 'invalid amount' using errcode = '23514'; end if;
  if p_currency not in ('USD', 'CDF') or p_method not in ('cash', 'mobile_money', 'bank', 'other') then raise exception 'invalid payment' using errcode = '23514'; end if;
  if p_received_on is null or p_received_on > current_date then raise exception 'a payment is not recorded in advance' using errcode = '23514'; end if;
  select st.finance_account_id into v_account from public.academy_settings st where st.organization_id = s.organization_id;
  if v_account is null then raise exception 'choose the finance account in the Academy settings first' using errcode = '23514'; end if;
  v_year := to_char(p_received_on, 'YYYY');
  perform pg_advisory_xact_lock(hashtext('academy_receipt:' || s.organization_id::text || ':' || v_year));
  select coalesce(max(substring(p.receipt_number from '[0-9]+$')::integer), 0) + 1 into v_seq
  from public.academy_payments p where p.organization_id = s.organization_id and p.receipt_number like 'ACR-' || v_year || '-%';
  insert into public.fin_entries (organization_id, account_id, entry_date, direction, currency, amount, category, item_label, note, entered_by_name)
  values (s.organization_id, v_account, p_received_on, 'in', p_currency, round(p_amount, 2), 'Académie',
          'Frais académiques ' || s.student_number, left('Reçu ACR-' || v_year || '-' || lpad(v_seq::text, 5, '0') || ' · ' || p_method
                                                         || coalesce(' · ' || nullif(btrim(coalesce(p_reference, '')), ''), ''), 600), app.my_name())
  returning id into v_entry;
  perform app.academy_flow(true);
  insert into public.academy_payments (organization_id, student_id, fin_entry_id, receipt_number, amount, currency, received_on, method, reference, received_by_name)
  values (s.organization_id, s.id, v_entry, 'ACR-' || v_year || '-' || lpad(v_seq::text, 5, '0'), round(p_amount, 2), p_currency, p_received_on, p_method,
          nullif(left(btrim(coalesce(p_reference, '')), 120), ''), app.my_name())
  returning id into v_id;
  perform app.academy_flow(false);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Certificates
-- ---------------------------------------------------------------------------
create function app.academy_new_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; v_code text; v_bytes bytea;
begin
  loop
    v_bytes := decode(md5(gen_random_uuid()::text || clock_timestamp()::text), 'hex');
    v_code := '';
    for i in 0..9 loop v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1); end loop;
    exit when not exists (select 1 from public.academy_certificates c where c.verification_code = v_code);
  end loop;
  return v_code;
end $$;

create function app.academy_create_certificate(p_kind text, p_enrolment uuid, p_programme_enrolment uuid, p_reissued_from uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.academy_students; v_title text; v_grade text; v_org uuid; v_student uuid; v_year text := to_char(current_date, 'YYYY'); v_seq integer; v_prefix text; v_id uuid;
        v_course uuid; v_due numeric;
begin
  if p_kind = 'course' then
    select e.organization_id, e.student_id, co.title, e.final_grade, co.id into v_org, v_student, v_title, v_grade, v_course
    from public.academy_enrolments e join public.academy_courses co on co.id = e.course_id where e.id = p_enrolment and e.status = 'completed';
  else
    select pe.organization_id, pe.student_id, p.title into v_org, v_student, v_title
    from public.academy_programme_enrolments pe join public.academy_programmes p on p.id = pe.programme_id where pe.id = p_programme_enrolment and pe.status = 'completed';
  end if;
  if v_org is null then raise exception 'only a completed course or programme is certified' using errcode = '23514'; end if;
  if not (v_org = any (app.permission_org_ids('academy.certify'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v_student = any (app.my_student_ids()) then raise exception 'nobody certifies themselves' using errcode = '42501'; end if;
  select * into s from public.academy_students where id = v_student;
  if p_reissued_from is null and coalesce((select st.certificate_requires_payment from public.academy_settings st where st.organization_id = v_org), false) then
    select coalesce(sum(case when c.kind = 'fee' then c.amount else -c.amount end), 0) - coalesce((select sum(p.amount) from public.academy_payments p
           where p.student_id = s.id and p.fin_status = 'validated' and p.currency = 'USD'), 0)
    into v_due from public.academy_charges c where c.student_id = s.id and c.status = 'active' and c.currency = 'USD';
    if v_due > 0 or exists (select 1 from public.academy_charges c where c.student_id = s.id and c.status = 'active' and c.currency = 'CDF'
                            having sum(case when c.kind = 'fee' then c.amount else -c.amount end)
                                   - coalesce((select sum(p.amount) from public.academy_payments p where p.student_id = s.id and p.fin_status = 'validated' and p.currency = 'CDF'), 0) > 0) then
      raise exception 'fees are not settled' using errcode = '23514';
    end if;
  end if;
  select coalesce(st.certificate_prefix, 'ACA') into v_prefix from public.academy_settings st where st.organization_id = v_org;
  v_prefix := coalesce(v_prefix, 'ACA');
  perform pg_advisory_xact_lock(hashtext('academy_cert:' || v_org::text || ':' || v_year));
  select coalesce(max(substring(c.number from '[0-9]+$')::integer), 0) + 1 into v_seq from public.academy_certificates c where c.organization_id = v_org and c.number like v_prefix || '-' || v_year || '-%';
  insert into public.academy_certificates (organization_id, number, verification_code, kind, student_id, enrolment_id, programme_enrolment_id, student_name, title,
                                           final_grade, issued_on, signatories, reissued_from, issued_by_name)
  values (v_org, v_prefix || '-' || v_year || '-' || lpad(v_seq::text, 5, '0'), app.academy_new_code(), p_kind, s.id, p_enrolment, p_programme_enrolment,
          s.first_name || ' ' || s.last_name, v_title, v_grade, current_date,
          coalesce((select jsonb_agg(jsonb_build_object('name', g.name, 'title', g.title, 'signature_path', g.signature_path) order by g.sort_order, g.name)
                    from public.academy_signatories g where g.organization_id = v_org and g.active), '[]'::jsonb),
          p_reissued_from, app.my_name())
  returning id into v_id;
  insert into public.academy_certificate_events (organization_id, certificate_id, event, by_name) values (v_org, v_id, case when p_reissued_from is null then 'issued' else 'reissued' end, app.my_name());
  -- Integration with HR: a staff member's required training on this course is recorded as completed.
  if p_kind = 'course' and s.person_id is not null then
    insert into public.hr_training (organization_id, employee_id, requirement_id, course_id, title, kind, provider, completed_on, expires_on, status)
    select v_org, h.id, r.id, v_course, left(v_title, 160), r.kind, 'Académie', current_date,
           case when r.renew_months is not null then (current_date + make_interval(months => r.renew_months))::date end, 'completed'
    from public.hr_employees h join public.hr_training_requirements r on r.organization_id = h.organization_id and r.course_id = v_course and r.active
    where h.organization_id = v_org and h.person_id = s.person_id and h.status <> 'left'
      and not exists (select 1 from public.hr_training t where t.employee_id = h.id and t.requirement_id = r.id and t.completed_on = current_date);
  end if;
  return v_id;
end $$;

create function public.academy_issue_certificate(p_enrolment uuid, p_programme_enrolment uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if (p_enrolment is null) = (p_programme_enrolment is null) then raise exception 'one course or one programme' using errcode = '22023'; end if;
  perform app.academy_flow(true);
  v_id := app.academy_create_certificate(case when p_enrolment is not null then 'course' else 'programme' end, p_enrolment, p_programme_enrolment, null);
  perform app.academy_flow(false);
  return v_id;
end $$;

create function public.academy_revoke_certificate(p_certificate uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.academy_certificates;
begin
  select * into c from public.academy_certificates where id = p_certificate for update;
  if not found or not (c.organization_id = any (app.permission_org_ids('academy.certify'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if c.status <> 'valid' then raise exception 'not a valid certificate' using errcode = '23514'; end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
  perform app.academy_flow(true);
  update public.academy_certificates set status = 'revoked', status_reason = left(btrim(p_reason), 500) where id = c.id;
  insert into public.academy_certificate_events (organization_id, certificate_id, event, reason, by_name) values (c.organization_id, c.id, 'revoked', left(btrim(p_reason), 500), app.my_name());
  perform app.academy_flow(false);
end $$;

-- A reissue (corrected name, lost paper) supersedes the old certificate, which then points verifiers to the new one.
create function public.academy_reissue_certificate(p_certificate uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.academy_certificates; v_id uuid;
begin
  select * into c from public.academy_certificates where id = p_certificate for update;
  if not found or not (c.organization_id = any (app.permission_org_ids('academy.certify'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if c.status <> 'valid' then raise exception 'only a valid certificate is reissued' using errcode = '23514'; end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
  perform app.academy_flow(true);
  update public.academy_certificates set status = 'superseded', status_reason = left(btrim(p_reason), 500) where id = c.id;
  insert into public.academy_certificate_events (organization_id, certificate_id, event, reason, by_name) values (c.organization_id, c.id, 'superseded', left(btrim(p_reason), 500), app.my_name());
  v_id := app.academy_create_certificate(c.kind, c.enrolment_id, c.programme_enrolment_id, c.id);
  perform app.academy_flow(false);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------
create function public.academy_class_report(p_class uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.academy_classes;
begin
  select * into c from public.academy_classes where id = p_class;
  if not found or not (c.id = any (app.academy_class_view_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'sessions_held', (select count(*) from public.academy_sessions s where s.class_id = c.id and s.status = 'held'),
    'to_grade', (select count(*) from public.academy_submissions s join public.academy_enrolments e on e.id = s.enrolment_id where e.class_id = c.id and s.status = 'submitted'),
    'students', coalesce((select jsonb_agg(public.academy_course_result(e.id) || jsonb_build_object('enrolment_id', e.id, 'student_id', e.student_id, 'status', e.status) order by e.created_at)
                          from public.academy_enrolments e where e.class_id = c.id and e.status in ('enrolled', 'completed', 'failed')), '[]'::jsonb));
end $$;

create function public.academy_dashboard(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with b as (select x.id from public.branches x where x.organization_id = p_organization_id and x.id = any (app.academy_branch_view_ids())),
       st as (select s.* from public.academy_students s where s.organization_id = p_organization_id and s.branch_id in (select id from b)),
       cl as (select c.* from public.academy_classes c where c.organization_id = p_organization_id and c.branch_id in (select id from b)),
       en as (select e.* from public.academy_enrolments e where e.class_id in (select id from cl)),
       yr as (select date_trunc('year', current_date)::date d)
  select case when not exists (select 1 from b) then null else jsonb_build_object(
    'students', (select count(*) from st where status = 'active'),
    'external', (select count(*) from st where status = 'active' and external),
    'applications_waiting', (select count(*) from public.academy_applications a where a.organization_id = p_organization_id and a.status = 'submitted'),
    'requests_waiting', (select count(*) from en where status = 'requested'),
    'enrolled', (select count(*) from en where status = 'enrolled'),
    'completed_year', (select count(*) from en, yr where status = 'completed' and completed_on >= yr.d),
    'failed_year', (select count(*) from en, yr where status = 'failed' and completed_on >= yr.d),
    'average_score', (select round(avg(final_score), 1) from en where status in ('completed', 'failed') and final_score is not null),
    'average_attendance', (select round(avg(attendance_percent)) from en where attendance_percent is not null),
    'to_grade', (select count(*) from public.academy_submissions s join en on en.id = s.enrolment_id where s.status = 'submitted'),
    'by_school', coalesce((select jsonb_agg(jsonb_build_object('school', sc.name, 'enrolled', x.n_enrolled, 'completed', x.n_completed) order by sc.name)
                           from (select co.school_id, count(*) filter (where en.status = 'enrolled') n_enrolled, count(*) filter (where en.status = 'completed') n_completed
                                 from en join public.academy_courses co on co.id = en.course_id group by co.school_id) x
                           join public.academy_schools sc on sc.id = x.school_id), '[]'::jsonb),
    'courses', coalesce((select jsonb_agg(jsonb_build_object('course', co.code || ' ' || co.title, 'enrolled', x.n_enrolled, 'completed', x.n_completed, 'failed', x.n_failed,
                                                             'completion', case when x.n_completed + x.n_failed > 0 then round(x.n_completed * 100.0 / (x.n_completed + x.n_failed)) end) order by x.n_enrolled desc)
                         from (select en.course_id, count(*) filter (where en.status = 'enrolled') n_enrolled, count(*) filter (where en.status = 'completed') n_completed,
                                      count(*) filter (where en.status = 'failed') n_failed from en group by en.course_id) x
                         join public.academy_courses co on co.id = x.course_id), '[]'::jsonb),
    'instructors', coalesce((select jsonb_agg(jsonb_build_object('instructor_id', i.id, 'name', i.first_name || ' ' || i.last_name, 'kind', i.kind, 'classes', cardinality(x.cls),
                                                                 'students', (select count(*) from en where en.class_id = any (x.cls) and en.status = 'enrolled'),
                                                                 'sessions_held', (select count(*) from public.academy_sessions s where s.class_id = any (x.cls) and s.status = 'held'),
                                                                 'to_grade', (select count(*) from public.academy_submissions s join en on en.id = s.enrolment_id
                                                                              where en.class_id = any (x.cls) and s.status = 'submitted')) order by i.last_name, i.first_name)
                             from (select ci.instructor_id, array_agg(distinct ci.class_id) cls from public.academy_class_instructors ci
                                   where ci.class_id in (select id from cl) group by ci.instructor_id) x
                             join public.academy_instructors i on i.id = x.instructor_id), '[]'::jsonb),
    'certificates_year', (select count(*) from public.academy_certificates c, yr where c.organization_id = p_organization_id and c.student_id in (select id from st) and c.issued_on >= yr.d and c.status <> 'superseded'),
    'certificates_revoked', (select count(*) from public.academy_certificates c where c.organization_id = p_organization_id and c.student_id in (select id from st) and c.status = 'revoked'),
    'programmes', coalesce((select jsonb_agg(jsonb_build_object('programme', p.title, 'active', x.n_active, 'completed', x.n_completed) order by p.title)
                            from (select pe.programme_id, count(*) filter (where pe.status = 'active') n_active, count(*) filter (where pe.status = 'completed') n_completed
                                  from public.academy_programme_enrolments pe where pe.student_id in (select id from st) group by pe.programme_id) x
                            join public.academy_programmes p on p.id = x.programme_id), '[]'::jsonb),
    'payments', case when p_organization_id = any (app.permission_org_ids('academy.finance')) or exists (select 1 from b where b.id = any (app.branch_ids('academy.finance'))) then
                  coalesce((select jsonb_object_agg(currency, jsonb_build_object('validated', v, 'pending', pn))
                            from (select p.currency, sum(p.amount) filter (where p.fin_status = 'validated') v, sum(p.amount) filter (where p.fin_status = 'pending') pn
                                  from public.academy_payments p where p.student_id in (select id from st) group by p.currency) x), '{}'::jsonb) end
  ) end
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function app.academy_grade_label(uuid, numeric), app.academy_flow(boolean), app.academy_charge_fee(uuid, text, uuid, uuid, uuid),
  app.academy_missing_prerequisites(uuid, uuid), app.academy_admit(uuid, text), app.academy_auto_score(uuid, jsonb), app.academy_new_code(),
  app.academy_create_certificate(text, uuid, uuid, uuid) from public;
revoke all on function public.academy_setup(uuid), public.academy_save_settings(uuid, text, text, integer, jsonb, boolean, boolean, uuid), public.academy_finance_accounts(uuid),
  public.academy_find_people(uuid, text), public.academy_join(uuid), public.academy_invite_student(uuid, text, text), public.academy_invite_instructor(uuid, text, text),
  public.academy_accept_invitation(text), public.academy_set_instructor_status(uuid, text), public.academy_decide_application(uuid, text, uuid, text),
  public.academy_request_enrolment(uuid), public.academy_enrol(uuid, uuid, uuid, text), public.academy_decide_enrolment(uuid, text, text), public.academy_withdraw(uuid, text),
  public.academy_enrol_programme(uuid, uuid), public.academy_mark_lesson(uuid, uuid, boolean), public.academy_take(uuid, uuid), public.academy_submit(uuid, jsonb, text, text),
  public.academy_grade(uuid, numeric, text), public.academy_record_practical(uuid, uuid, numeric, text), public.academy_course_result(uuid), public.academy_complete(uuid, text, text),
  public.academy_balance(uuid), public.academy_record_payment(uuid, numeric, text, date, text, text), public.academy_issue_certificate(uuid, uuid),
  public.academy_revoke_certificate(uuid, text), public.academy_reissue_certificate(uuid, text), public.academy_class_report(uuid), public.academy_dashboard(uuid) from public, anon;
grant execute on function public.academy_setup(uuid), public.academy_save_settings(uuid, text, text, integer, jsonb, boolean, boolean, uuid), public.academy_finance_accounts(uuid),
  public.academy_find_people(uuid, text), public.academy_join(uuid), public.academy_invite_student(uuid, text, text), public.academy_invite_instructor(uuid, text, text),
  public.academy_accept_invitation(text), public.academy_set_instructor_status(uuid, text), public.academy_decide_application(uuid, text, uuid, text),
  public.academy_request_enrolment(uuid), public.academy_enrol(uuid, uuid, uuid, text), public.academy_decide_enrolment(uuid, text, text), public.academy_withdraw(uuid, text),
  public.academy_enrol_programme(uuid, uuid), public.academy_mark_lesson(uuid, uuid, boolean), public.academy_take(uuid, uuid), public.academy_submit(uuid, jsonb, text, text),
  public.academy_grade(uuid, numeric, text), public.academy_record_practical(uuid, uuid, numeric, text), public.academy_course_result(uuid), public.academy_complete(uuid, text, text),
  public.academy_balance(uuid), public.academy_record_payment(uuid, numeric, text, date, text, text), public.academy_issue_certificate(uuid, uuid),
  public.academy_revoke_certificate(uuid, text), public.academy_reissue_certificate(uuid, text), public.academy_class_report(uuid), public.academy_dashboard(uuid) to authenticated;
-- The three public functions: catalogue, application form, certificate verification.
revoke all on function public.academy_public_catalogue(text), public.submit_academy_application(text, text, text, text, text, text, uuid, uuid, text, text, text),
  public.academy_verify_certificate(text, text) from public;
grant execute on function public.academy_public_catalogue(text), public.submit_academy_application(text, text, text, text, text, text, uuid, uuid, text, text, text),
  public.academy_verify_certificate(text, text) to anon, authenticated;
