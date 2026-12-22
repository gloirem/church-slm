-- EYANO Church OS · Student portal: register with a number, be recognised, receive access.
-- delegate = Academy director of org1; capped = registrar of B2; member1 = a member with a login;
-- outsider and invitee = accounts that belong to nobody yet.

create function tests.sp_app(p_first text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.academy_applications where first_name = p_first order by created_at desc limit 1 $$;
create function tests.sp_student(p_first text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.academy_students where first_name = p_first $$;
grant execute on function tests.sp_app(text), tests.sp_student(text) to anon, authenticated;

\echo
\echo == SP. Student portal
begin;
select tests.owner();
insert into auth.users (email, email_confirmed_at) values ('sp_new@example.test', now());
update public.persons set phone = '0817 000 111' where last_name = 'Member1';
insert into public.academy_settings (organization_id, applications_open) values (tests.org('org1'), true) on conflict (organization_id) do update set applications_open = true;
insert into public.academy_schools (organization_id, code, name) values (tests.org('org1'), 'sp', 'École SP');
insert into public.academy_courses (organization_id, school_id, code, title, open_to_external, status) select tests.org('org1'), id, 'SP1', 'Cours SP', true, 'published' from public.academy_schools where code = 'sp';
insert into public.academy_modules (organization_id, course_id, title) values (tests.org('org1'), tests.acourse('SP1'), 'Séance SP');
insert into public.academy_lessons (organization_id, course_id, module_id, title, kind, body, published)
  select tests.org('org1'), tests.acourse('SP1'), id, x.t, 'text', 'Corps secret', x.p from public.academy_modules, (values ('Visible SP', true), ('Brouillon SP', false)) x(t, p) where title = 'Séance SP';
insert into public.academy_classes (organization_id, course_id, branch_id, title, pace, delivery, self_enrol, status) values (tests.org('org1'), tests.acourse('SP1'), tests.branch('B1'), 'Classe SP', 'self_paced', 'online', true, 'open');

select tests.anon();
select tests.row_count('SP01 [+] the website reads the programme of the course: the published lesson, its module, the open class', $q$
  select 1 from jsonb_array_elements(public.academy_public_catalogue('org1') -> 'courses') c
  where c ->> 'code' = 'SP1' and (c ->> 'lessons')::int = 1 and c #>> '{modules,0,lessons,0}' = 'Visible SP' and c #>> '{class,title}' = 'Classe SP' $q$, 1);
select tests.row_count('SP02 [-] … never the text of a lesson nor a draft', $q$ select 1 where public.academy_public_catalogue('org1')::text ~ 'Corps secret|Brouillon SP' $q$, 0);
select tests.rejects('SP03 [-] neither number nor address', $q$ select public.submit_academy_application('org1', 'Sans', 'Contact', null, null, null, null, tests.acourse('SP1'), null, null) $q$, '22023');
select tests.rejects('SP04 [-] a number that opens nothing, without an address', $q$ select public.submit_academy_application('org1', 'Court', 'Numero', '123 4567', null, null, null, tests.acourse('SP1'), null, null) $q$, '22023');
select tests.rejects('SP05 [-] an internal address is refused', $q$ select public.submit_academy_application('org1', 'Faux', 'Interne', null, 'px@tel.church-platform-slm.netlify.app', null, null, tests.acourse('SP1'), null, null) $q$, '22023');
select tests.affects('SP06 [+] a newcomer registers with a number only', $q$ select public.submit_academy_application('org1', 'Nouvelle', 'Venue', '0899 111 222', null, 'Kolwezi', null, tests.acourse('SP1'), null, null) $q$, 1);
select tests.affects('SP07 [+] … sending twice is accepted', $q$ select public.submit_academy_application('org1', 'NOUVELLE', 'Venue', '+243899111222', null, null, null, tests.acourse('SP1'), null, null) $q$, 1);
select tests.affects('SP08 [+] … and a relative with the same telephone registers too', $q$ select public.submit_academy_application('org1', 'Frere', 'Venue', '0899111222', null, null, null, tests.acourse('SP1'), null, null) $q$, 1);
select tests.owner();
select set_config('sp.member', (select first_name from public.persons where last_name = 'Member1'), true);
select tests.anon();
select tests.affects('SP09 [+] a member registers with the number of their record', $q$ select public.submit_academy_application('org1', current_setting('sp.member'), 'Member1', '817000111', null, null, null, tests.acourse('SP1'), null, null) $q$, 1);
select tests.rejects('SP10 [-] a visitor cannot ask who an application is', $q$ select * from public.academy_application_matches(tests.org('org1')) $q$);
select tests.rejects('SP11 [-] … nor make an access link', $q$ select public.academy_student_link(gen_random_uuid(), '0899111222', tests.sha('sp')) $q$);

select tests.login('member1');
select tests.sees_nothing('SP12 [-] a member without Academy rights learns nothing about applications', $q$ select 1 from public.academy_application_matches(tests.org('org1')) $q$);
select tests.login('org2_admin');
select tests.sees_nothing('SP13 [-] nor does another church', $q$ select 1 from public.academy_application_matches(tests.org('org1')) $q$);
select tests.login('delegate');
select tests.row_count('SP14 [+] three applications are waiting (the double is one)', $q$ select 1 from public.academy_applications where course_id = tests.acourse('SP1') $q$, 3);
select tests.row_count('SP15 [+] the member is recognised with certainty', $q$ select 1 from public.academy_application_matches(tests.org('org1')) where application_id = tests.sp_app(current_setting('sp.member')) and sure and has_login $q$, 1);
select tests.row_count('SP16 [-] the newcomer is not', $q$ select 1 from public.academy_application_matches(tests.org('org1')) where application_id = tests.sp_app('Nouvelle') $q$, 0);
select tests.rejects('SP17 [-] a person of another church cannot be chosen', $q$
  select public.academy_decide_application(tests.sp_app(current_setting('sp.member')), 'accepted', tests.branch('B1'), null, (tests.aval('select id::text from public.persons where organization_id = tests.org(''org2'') limit 1'))::uuid) $q$);
select tests.affects('SP18 [+] accepted as the member', $q$
  select public.academy_decide_application(tests.sp_app(current_setting('sp.member')), 'accepted', tests.branch('B1'), null, (select person_id from public.academy_application_matches(tests.org('org1')) where application_id = tests.sp_app(current_setting('sp.member')) and sure)) $q$, 1);
select tests.affects('SP19 [+] the newcomer is accepted', $q$ select public.academy_decide_application(tests.sp_app('Nouvelle'), 'accepted', tests.branch('B1'), null) $q$, 1);
select tests.row_count('SP20 [+] both are in the open class at once', $q$ select 1 from public.academy_enrolments e join public.academy_classes c on c.id = e.class_id where c.title = 'Classe SP' and e.status = 'enrolled' $q$, 2);
select tests.row_count('SP21 [+] the member student is linked to the record and login; the newcomer is external', $q$
  select 1 from public.academy_students where (first_name = current_setting('sp.member') and not external and profile_id = tests.uid('member1')) or (first_name = 'Nouvelle' and external and profile_id is null) $q$, 2);
select tests.rejects('SP22 [-] a member student receives the member invitation, not this link', $q$ select public.academy_student_link(tests.sp_student(current_setting('sp.member')), '0817000111', tests.sha('sp')) $q$, '23514');
select tests.rejects('SP23 [-] a number that opens somebody''s account is refused', $q$ select public.academy_student_link(tests.sp_student('Nouvelle'), '0817000111', tests.sha('sp')) $q$, '23505');
select tests.login('capped');
select tests.rejects('SP24 [-] the registrar of another branch cannot make the link', $q$ select public.academy_student_link(tests.sp_student('Nouvelle'), '0899111222', tests.sha('sp')) $q$);
select tests.login('delegate');
select tests.row_count('SP25 [+] the first link is an invitation', $q$ select 1 where public.academy_student_link(tests.sp_student('Nouvelle'), '0899111222', tests.sha('sp-token')) = 'invitation' $q$, 1);

select tests.anon();
select tests.row_count('SP26 [+] the link names the number', $q$ select 1 where public.invitation_phone('sp-token') ->> 'phone' = '243899111222' and public.invitation_phone('sp-token') ->> 'email' like 'p%@tel.church-platform-slm.netlify.app' $q$, 1);
select tests.row_count('SP27 [-] another token answers nothing', $q$ select 1 where public.invitation_phone('sp-other') is null $q$, 1);
select tests.login('outsider');
select tests.rejects('SP28 [-] another account cannot use the link', $q$ select public.academy_accept_invitation('sp-token') $q$);
select tests.owner();
update public.academy_students set invite_email = 'sp_new@example.test' where first_name = 'Nouvelle';
update auth.users set encrypted_password = extensions.crypt('Bonne-phrase-1', extensions.gen_salt('bf', 4)) where id = tests.uid('sp_new');
select tests.login('sp_new');
select tests.row_count('SP29 [+] the student opens the account', $q$ select 1 where public.academy_accept_invitation('sp-token') = 'student' $q$, 1);
select tests.row_count('SP30 [+] … reads the published lesson of the course, not the draft', $q$ select 1 from public.academy_lessons where course_id = tests.acourse('SP1') $q$, 1);
select tests.sees_nothing('SP31 [-] … and nothing of the church''s register', $q$ select 1 from public.persons union all select 1 from public.members $q$);
select tests.anon();
select tests.row_count('SP32 [+] … and signs in with the number and password', $q$ select 1 where public.phone_login('0899 111 222', 'Bonne-phrase-1') ->> 'status' = 'ok' $q$, 1);
select tests.login('delegate');
select tests.row_count('SP33 [+] a forgotten password: the same button gives a new-password link', $q$ select 1 where public.academy_student_link(tests.sp_student('Nouvelle'), '0899111222', tests.sha('sp-new')) = 'password' $q$, 1);
select tests.owner();
select tests.row_count('SP34 [+] … kept for that account', $q$ select 1 from public.password_links where profile_id = tests.uid('sp_new') and token_hash = tests.sha('sp-new') $q$, 1);
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by) values (tests.org('org1'), tests.uid('sp_new'), tests.role('finance_officer'), 'organization', tests.uid('org1_admin'));
select tests.login('delegate');
select tests.rejects('SP35 [-] once the account holds a church role, the Academy cannot reset it', $q$ select public.academy_student_link(tests.sp_student('Nouvelle'), '0899111222', tests.sha('sp-3')) $q$);
rollback;
