-- Student portal (owner, 22 Dec 2026): register for a course with a telephone
-- number, be recognised as a member, and receive access by a WhatsApp link.
-- An application still gives nothing by itself: the Academy accepts it, and the
-- link goes to the number that applied, so a number cannot be borrowed.

alter table public.academy_applications alter column email drop not null;
alter table public.academy_applications add constraint academy_applications_contact check (email is not null or phone is not null);
alter table public.academy_students add column invite_phone text check (invite_phone ~ '^[1-9]\d{8,14}$');

create or replace function public.submit_academy_application(p_slug text, p_first_name text, p_last_name text, p_phone text, p_email text, p_city text,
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
  if v_email is null and v_phone is null then raise exception 'invalid_phone' using errcode = '22023'; end if;
  if v_email is not null and (length(v_email) > 200 or v_email !~ '^[^@[:space:][:cntrl:]]+@[^@[:space:][:cntrl:]]+\.[^@[:space:][:cntrl:]]+$' or app.is_internal_email(v_email)) then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if v_phone is not null and (length(v_phone) > 40 or v_phone !~ '^\+?[0-9][0-9 ().-]{5,30}$') then raise exception 'invalid_phone' using errcode = '22023'; end if;
  -- Without an e-mail address the number is the only way to give access.
  if v_email is null and app.login_phone(v_phone) is null then raise exception 'invalid_phone' using errcode = '22023'; end if;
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
  -- One open application per address, or per number, first name and choice (a
  -- family may share a telephone): a second send is accepted silently.
  if exists (select 1 from public.academy_applications a where a.organization_id = o.id and a.status = 'submitted'
               and (a.email = v_email
                    or (v_email is null and app.login_phone(a.phone) = app.login_phone(v_phone) and app.plain_name(a.first_name) = app.plain_name(v_first)
                        and a.course_id is not distinct from p_course and a.programme_id is not distinct from p_programme))) then return; end if;
  perform app.academy_flow(true);
  insert into public.academy_applications (organization_id, first_name, last_name, phone, email, city, programme_id, course_id, motivation, church_background)
  values (o.id, v_first, v_last, v_phone, v_email, v_city, p_programme, p_course, v_text, v_bg);
  perform app.academy_flow(false);
end $$;

-- Who an open application may be in the register: same number and one word of
-- the name, or two words of the name. Shown to whoever may accept it.
create function public.academy_application_matches(p_organization_id uuid)
returns table (application_id uuid, person_id uuid, name text, branch_id uuid, has_login boolean, same_phone boolean, sure boolean)
language sql stable security definer set search_path = '' as $$
  select x.application_id, x.person_id, x.name, x.branch_id, x.has_login, x.same_phone, x.same_phone and x.score >= 1.6
  from (
    select a.id as application_id, p.id as person_id, concat_ws(' ', p.first_name, p.other_names, p.last_name) as name, p.primary_branch_id as branch_id,
           p.profile_id is not null as has_login, coalesce(app.login_phone(p.phone) = app.login_phone(a.phone), false) as same_phone,
           app.name_score(concat_ws(' ', a.first_name, a.last_name), p) as score,
           row_number() over (partition by a.id order by coalesce(app.login_phone(p.phone) = app.login_phone(a.phone), false) desc, app.name_score(concat_ws(' ', a.first_name, a.last_name), p) desc, p.id) as n
    from public.academy_applications a join public.persons p on p.organization_id = a.organization_id and p.archived_at is null
    where a.organization_id = p_organization_id and a.status = 'submitted'
      and (p_organization_id = any (app.academy_catalogue_org_ids()) or p.primary_branch_id = any (app.branch_ids('academy.manage')))
  ) x
  where x.n <= 4 and ((x.same_phone and x.score >= 0.6) or x.score >= 2)
$$;

-- Accepting: a member becomes a member student, anybody else an external one.
-- With a course, the student enters its open class at once.
drop function public.academy_decide_application(uuid, text, uuid, text);
create function public.academy_decide_application(p_application uuid, p_decision text, p_branch uuid, p_note text, p_person uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.academy_applications; p public.persons; v_student uuid; v_class uuid; v_enrolment uuid;
begin
  select * into a from public.academy_applications where id = p_application for update;
  if not found or not (p_branch = any (app.branch_ids('academy.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.branches b where b.id = p_branch and b.organization_id = a.organization_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.status <> 'submitted' then raise exception 'already decided' using errcode = '23514'; end if;
  if p_decision not in ('accepted', 'declined') then raise exception 'unknown decision' using errcode = '23514'; end if;
  if p_decision = 'declined' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
  if p_person is not null then
    select * into p from public.persons where id = p_person and organization_id = a.organization_id and archived_at is null
      and (organization_id = any (app.academy_catalogue_org_ids()) or primary_branch_id = any (app.branch_ids('academy.manage')));
    if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  end if;
  perform app.academy_flow(true);
  if p_decision = 'accepted' then
    if p.id is not null then
      select s.id into v_student from public.academy_students s where s.organization_id = a.organization_id and s.person_id = p.id;
      if v_student is null then
        insert into public.academy_students (organization_id, person_id, profile_id, external, first_name, last_name, phone, email, branch_id)
        values (a.organization_id, p.id, p.profile_id, false, p.first_name, p.last_name, coalesce(p.phone, a.phone), nullif(lower(btrim(coalesce(p.email, ''))), ''), p.primary_branch_id)
        returning id into v_student;
      end if;
    else
      select s.id into v_student from public.academy_students s
      where s.organization_id = a.organization_id and s.external
        and (s.email = a.email or s.invite_email = a.email
             or (app.login_phone(s.phone) = app.login_phone(a.phone) and app.plain_name(s.first_name) = app.plain_name(a.first_name) and app.plain_name(s.last_name) = app.plain_name(a.last_name)))
      order by s.created_at limit 1;
      if v_student is null then
        insert into public.academy_students (organization_id, external, first_name, last_name, phone, email, city, branch_id)
        values (a.organization_id, true, a.first_name, a.last_name, a.phone, a.email, a.city, p_branch) returning id into v_student;
      end if;
    end if;
    if a.programme_id is not null then
      insert into public.academy_programme_enrolments (organization_id, student_id, programme_id) values (a.organization_id, v_student, a.programme_id)
      on conflict (student_id, programme_id) do nothing;
    end if;
    if a.course_id is not null and not exists (select 1 from public.academy_enrolments e where e.student_id = v_student and e.course_id = a.course_id and e.status in ('requested', 'enrolled', 'completed')) then
      select c.id into v_class from public.academy_classes c
      where c.course_id = a.course_id and c.status in ('open', 'running') and c.self_enrol and c.id = any (app.academy_class_manage_ids())
      order by (c.branch_id = p_branch) desc, c.starts_on nulls first, c.created_at limit 1;
      if v_class is not null then
        insert into public.academy_enrolments (organization_id, student_id, class_id, course_id, status) values (a.organization_id, v_student, v_class, a.course_id, 'requested')
        on conflict (student_id, class_id) do update set status = 'requested' where public.academy_enrolments.status in ('withdrawn', 'declined')
        returning id into v_enrolment;
        -- A full class or a missing course leaves the request waiting in the class.
        if v_enrolment is not null then
          begin
            perform app.academy_admit(v_enrolment, null);
          exception when check_violation then null;
          end;
        end if;
      end if;
    end if;
  end if;
  update public.academy_applications set status = p_decision, decided_by_name = app.my_name(), decided_at = now(),
    decision_note = nullif(left(btrim(coalesce(p_note, '')), 1000), ''), student_id = v_student where id = a.id;
  perform app.academy_flow(false);
  return v_student;
end $$;

-- One button, "Lien d'accès", for a student who is not a member: the first link
-- opens the account, a later one chooses a new password. Answers which.
create function public.academy_student_link(p_student uuid, p_phone text, p_token_hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare s public.academy_students; v_phone text := app.login_phone(p_phone);
begin
  select * into s from public.academy_students where id = p_student for update;
  if not found or not (s.branch_id = any (app.branch_ids('academy.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not s.external then raise exception 'a member student receives the member invitation' using errcode = '23514'; end if;
  if s.status = 'withdrawn' then raise exception 'this student has left' using errcode = '23514'; end if;
  if p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid invitation' using errcode = '22023'; end if;
  if s.profile_id is not null then
    -- Only an account that is nothing else than a student here.
    if s.profile_id = (select auth.uid())
       or exists (select 1 from public.role_assignments ra where ra.profile_id = s.profile_id and ra.revoked_at is null)
       or exists (select 1 from public.persons p where p.profile_id = s.profile_id)
       or exists (select 1 from public.academy_students x where x.profile_id = s.profile_id and x.id <> s.id)
       or exists (select 1 from public.academy_instructors i where i.profile_id = s.profile_id) then
      raise exception 'this account belongs to the church office' using errcode = '42501';
    end if;
    update public.password_links set expires_at = now() where profile_id = s.profile_id and used_at is null and expires_at > now();
    insert into public.password_links (organization_id, profile_id, token_hash, created_by) values (s.organization_id, s.profile_id, p_token_hash, (select auth.uid()));
    return 'password';
  end if;
  if v_phone is null then raise exception 'not a telephone number' using errcode = '22023'; end if;
  if exists (select 1 from public.login_phones l where l.phone = v_phone) then raise exception 'this number opens an account already' using errcode = '23505'; end if;
  perform app.academy_flow(true);
  update public.academy_students set invite_phone = v_phone, invite_email = 'p' || replace(gen_random_uuid()::text, '-', '') || '@tel.church-platform-slm.netlify.app',
    invite_token_hash = p_token_hash, invite_expires_at = now() + interval '14 days', phone = coalesce(phone, p_phone) where id = s.id;
  perform app.academy_flow(false);
  return 'invitation';
end $$;

-- An invitation by e-mail after one by telephone forgets the number.
create or replace function public.academy_invite_student(p_student uuid, p_email text, p_token_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.academy_students;
begin
  select * into s from public.academy_students where id = p_student for update;
  if not found or not (s.branch_id = any (app.branch_ids('academy.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if s.profile_id is not null then raise exception 'this student already has a login' using errcode = '23514'; end if;
  if not s.external then raise exception 'a member student receives the member invitation' using errcode = '23514'; end if;
  if p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or app.is_internal_email(lower(btrim(p_email))) or p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid invitation' using errcode = '22023'; end if;
  perform app.academy_flow(true);
  update public.academy_students set invite_email = lower(btrim(p_email)), invite_phone = null, invite_token_hash = p_token_hash, invite_expires_at = now() + interval '14 days' where id = s.id;
  perform app.academy_flow(false);
end $$;

create or replace function public.invitation_phone(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with t as (select encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') as hash)
  select jsonb_build_object('phone', i.phone, 'email', i.email)
  from public.invitations i, t
  where i.token_hash = t.hash and i.status = 'pending' and i.expires_at > now() and i.phone is not null
  union all
  select jsonb_build_object('phone', s.invite_phone, 'email', s.invite_email)
  from public.academy_students s, t
  where s.invite_token_hash = t.hash and s.invite_expires_at > now() and s.invite_phone is not null and s.profile_id is null
  limit 1
$$;

create or replace function public.academy_accept_invitation(p_token text) returns text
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
    if s.invite_phone is not null and not app.claim_login_phone(v_uid, s.invite_phone) then raise exception 'this number opens another account' using errcode = '23505'; end if;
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

-- The church's website shows the programme of each course (titles only).
create or replace function public.academy_public_catalogue(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when o.id is null then null else jsonb_build_object(
    'church', o.name,
    'open', coalesce(s.applications_open, false),
    'programmes', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'code', p.code, 'title', p.title, 'description', p.description, 'school', sc.name) order by sc.name, p.title)
                            from public.academy_programmes p join public.academy_schools sc on sc.id = p.school_id
                            where p.organization_id = o.id and p.status = 'published' and p.open_to_external), '[]'::jsonb),
    'courses', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'code', c.code, 'title', c.title, 'description', c.description, 'school', sc.name,
                                                             'duration_hours', c.duration_hours, 'objectives', c.objectives,
                                                             'lessons', (select count(*) from public.academy_lessons l where l.course_id = c.id and l.published),
                                                             'modules', coalesce((select jsonb_agg(jsonb_build_object('title', m.title, 'lessons',
                                                                 (select jsonb_agg(l.title order by l.sort_order, l.title) from public.academy_lessons l where l.module_id = m.id and l.published)) order by m.sort_order, m.title)
                                                               from public.academy_modules m where m.course_id = c.id
                                                                 and exists (select 1 from public.academy_lessons l where l.module_id = m.id and l.published)), '[]'::jsonb),
                                                             'class', (select jsonb_build_object('title', k.title, 'pace', k.pace, 'delivery', k.delivery, 'starts_on', k.starts_on, 'place', k.place)
                                                                       from public.academy_classes k where k.course_id = c.id and k.self_enrol and k.status in ('open', 'running')
                                                                       order by k.starts_on nulls first, k.created_at limit 1)) order by sc.name, c.title)
                         from public.academy_courses c join public.academy_schools sc on sc.id = c.school_id
                         where c.organization_id = o.id and c.status = 'published' and c.open_to_external), '[]'::jsonb)) end
  from (select 1) one
  left join public.organizations o on o.slug = lower(btrim(coalesce(p_slug, ''))) and o.status = 'active' and app._module_enabled(o.id, 'academy')
  left join public.academy_settings s on s.organization_id = o.id
$$;

revoke all on function public.academy_application_matches(uuid), public.academy_decide_application(uuid, text, uuid, text, uuid), public.academy_student_link(uuid, text, text) from public, anon;
grant execute on function public.academy_application_matches(uuid), public.academy_decide_application(uuid, text, uuid, text, uuid), public.academy_student_link(uuid, text, text) to authenticated;
