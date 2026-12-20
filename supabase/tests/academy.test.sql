-- EYANO Church OS · Division 05, Church Academy & LMS: acceptance tests.
-- delegate = Academy director (org1: view, manage, finance, certify); capped = Academy registrar of B2;
-- b1_admin = branch administrator (academy.view at B1); rolemgr = finance officer (validates income);
-- member1 = member who becomes a student; outsider = external student (no church role at all);
-- invitee = central instructor; expired = branch instructor of B2 (both log in through Academy invitations).

create function tests.academy_setup() returns void language plpgsql as $fn$
begin
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by) values
    (tests.org('org1'), tests.uid('delegate'), tests.role('academy_director'), 'organization', null, tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('capped'), tests.role('academy_registrar'), 'branch', tests.branch('B2'), tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('rolemgr'), tests.role('finance_officer'), 'organization', null, tests.uid('org1_admin'));
  insert into public.fin_accounts (organization_id, branch_id, name, kind) values (tests.org('org1'), tests.branch('B1'), 'Caisse académie', 'cash');
end $fn$;
create function tests.acourse(p_code text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.academy_courses where code = p_code $$;
create function tests.aclass(p_title text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.academy_classes where title = p_title $$;
create function tests.astudent(p_last text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.academy_students where last_name = p_last $$;
create function tests.ainstr(p_last text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.academy_instructors where last_name = p_last $$;
create function tests.aassess(p_title text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.academy_assessments where title = p_title $$;
create function tests.alesson(p_title text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.academy_lessons where title = p_title $$;
create function tests.aenrol(p_last text, p_class text) returns uuid language sql stable security definer set search_path = '' as $$
  select e.id from public.academy_enrolments e join public.academy_students s on s.id = e.student_id join public.academy_classes c on c.id = e.class_id
  where s.last_name = p_last and c.title = p_class $$;
create function tests.aexec(p_sql text) returns void language plpgsql security definer set search_path = '' as $$ begin execute p_sql; end $$;
create function tests.aval(p_sql text) returns text language plpgsql security definer set search_path = '' as $$ declare v text; begin execute p_sql into v; return v; end $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == AA. Set-up and catalogue
begin;
select tests.academy_setup();
select tests.login('member1');
select tests.rejects('AA01 [-] a member does not set up the Academy', $q$ select public.academy_setup(tests.org('org1')) $q$);
select tests.login('delegate');
select tests.affects('AA02 [+] the director sets up the Academy: eight schools', $q$ select public.academy_setup(tests.org('org1')) $q$, 1);
select tests.row_count('AA03 [+] … the eight configurable schools exist', $q$ select 1 from public.academy_schools where organization_id = tests.org('org1') $q$, 8);
select tests.affects('AA04 [+] the director creates courses (one published and open to external students, one draft)', $q$
  insert into public.academy_courses (organization_id, school_id, code, title, objectives, duration_hours, pass_mark, min_lesson_percent, min_attendance_percent, open_to_external, status)
  select tests.org('org1'), s.id, x.c, x.t, 'Objectifs ' || x.c, 20, 60, 50, 50, x.e, x.st from public.academy_schools s,
    (values ('BIB101', 'Introduction à la Bible', true, 'published'), ('BIB102', 'Le Pentateuque', false, 'published'), ('BIB900', 'Cours en préparation', false, 'draft')) x(c, t, e, st)
  where s.code = 'bible' $q$, 3);
select tests.affects('AA05 [+] … BIB102 requires BIB101', $q$ insert into public.academy_prerequisites (organization_id, course_id, required_course_id) values (tests.org('org1'), tests.acourse('BIB102'), tests.acourse('BIB101')) $q$, 1);
select tests.affects('AA06 [+] … a programme (diploma) groups both courses', $q$
  with p as (insert into public.academy_programmes (organization_id, school_id, code, title, open_to_external, status)
             select tests.org('org1'), id, 'DIP-BIB', 'Diplôme biblique', true, 'published' from public.academy_schools where code = 'bible' returning id)
  insert into public.academy_programme_courses (organization_id, programme_id, course_id, sort_order) select tests.org('org1'), p.id, c.id, c.n from p,
    (values (tests.acourse('BIB101'), 1), (tests.acourse('BIB102'), 2)) c(id, n) $q$, 2);
select tests.affects('AA07 [+] modules and lessons (text, video link, PDF; one unpublished)', $q$
  with m as (insert into public.academy_modules (organization_id, course_id, title, sort_order) values (tests.org('org1'), tests.acourse('BIB101'), 'Module 1', 1) returning id)
  insert into public.academy_lessons (organization_id, course_id, module_id, title, kind, body, video_url, sort_order, published)
  select tests.org('org1'), tests.acourse('BIB101'), m.id, x.t, x.k, 'Contenu', x.v, x.n, x.p from m,
    (values ('Leçon 1', 'text', null, 1, true), ('Leçon 2', 'video', 'https://www.youtube.com/watch?v=abc', 2, true), ('Leçon 3', 'pdf', null, 3, true), ('Leçon brouillon', 'text', null, 4, false)) x(t, k, v, n, p) $q$, 4);
select tests.rejects('AA08 [-] a video lesson must link to YouTube or Vimeo', $q$
  insert into public.academy_lessons (organization_id, course_id, module_id, title, kind, video_url)
  select tests.org('org1'), tests.acourse('BIB101'), id, 'Mauvaise vidéo', 'video', 'http://example.test/v.mp4' from public.academy_modules limit 1 $q$, '23514');
select tests.rejects('AA09 [-] a resource file path must sit under its own course', $q$
  insert into public.academy_resources (organization_id, course_id, title, kind, mime_type, storage_path)
  values (tests.org('org1'), tests.acourse('BIB101'), 'Mauvais chemin', 'pdf', 'application/pdf', tests.org('org1')::text || '/' || tests.acourse('BIB102')::text || '/' || gen_random_uuid()::text || '/x.pdf') $q$, '23514');
select tests.affects('AA10 [+] … a PDF resource under its course', $q$
  insert into public.academy_resources (organization_id, course_id, lesson_id, title, kind, mime_type, storage_path)
  values (tests.org('org1'), tests.acourse('BIB101'), tests.alesson('Leçon 3'), 'Support', 'pdf', 'application/pdf',
          tests.org('org1')::text || '/' || tests.acourse('BIB101')::text || '/00000000-0000-4000-8000-000000000001/support.pdf') $q$, 1);
select tests.affects('AA11 [+] fees: registration and course', $q$
  insert into public.academy_fees (organization_id, kind, course_id, label, amount, currency) values
    (tests.org('org1'), 'registration', null, 'Inscription', 10, 'USD'), (tests.org('org1'), 'course', tests.acourse('BIB101'), 'Frais BIB101', 25, 'USD') $q$, 2);
select tests.login('member1');
select tests.rejects('AA12 [-] a member does not create a course', $q$
  insert into public.academy_courses (organization_id, school_id, code, title) select tests.org('org1'), id, 'X100', 'Cours pirate' from public.academy_schools limit 1 $q$);
select tests.row_count('AA13 [+] a member sees the published courses only (not the draft)', $q$ select 1 from public.academy_courses $q$, 2);
select tests.row_count('AA14 [-] … and no lesson of a course they are not enrolled in', $q$ select 1 from public.academy_lessons $q$, 0);
select tests.row_count('AA15 [-] … and no fee-paying record, application or student', $q$
  select 1 from public.academy_applications union all select 1 from public.academy_students union all select 1 from public.academy_charges $q$, 0);
commit;

\echo
\echo == AB. External applications, invitations, member students
begin;
select tests.anon();
select tests.row_count('AB01 [+] the public catalogue lists what is open to external students', $q$
  select 1 where jsonb_array_length(public.academy_public_catalogue('org1') -> 'courses') = 1 and jsonb_array_length(public.academy_public_catalogue('org1') -> 'programmes') = 1 $q$, 1);
select tests.rejects('AB02 [-] applications are closed until the Academy opens them', $q$
  select public.submit_academy_application('org1', 'Ext', 'Etudiant', '+243 900 000 001', 'outsider@example.test', 'Kolwezi', null, tests.acourse('BIB101'), 'Je veux apprendre', null) $q$, '22023');
select tests.aexec($s$ update public.academy_settings set applications_open = true where organization_id = (select id from public.organizations where slug = 'org1') $s$);
select tests.rejects('AB03 [-] a course closed to external students cannot be chosen', $q$
  select public.submit_academy_application('org1', 'Ext', 'Etudiant', null, 'outsider@example.test', null, null, tests.acourse('BIB102'), null, null) $q$, '22023');
select tests.rejects('AB04 [-] an invalid e-mail is refused', $q$
  select public.submit_academy_application('org1', 'Ext', 'Etudiant', null, 'pas-une-adresse', null, null, tests.acourse('BIB101'), null, null) $q$, '22023');
select tests.affects('AB05 [+] an external person applies online (anonymous)', $q$
  select public.submit_academy_application('org1', 'Ext', 'Etudiant', '+243 900 000 001', 'Outsider@Example.test', 'Kolwezi', null, tests.acourse('BIB101'), 'Je veux apprendre', 'Autre église') $q$, 1);
select tests.affects('AB06 [+] a robot (hidden field filled) is accepted silently and nothing is kept', $q$
  select public.submit_academy_application('org1', 'Bot', 'Robot', null, 'bot@example.test', null, null, tests.acourse('BIB101'), null, null, 'http://spam') $q$, 1);
select tests.affects('AB07 [+] a second application declining a programme, from someone else', $q$
  select public.submit_academy_application('org1', 'Prog', 'Candidat', null, 'prog@example.test', null, tests.aval('select id::text from public.academy_programmes where code = ''DIP-BIB''')::uuid, null, null, null) $q$, 1);
select tests.rejects('AB08 [-] the public cannot read applications', $q$ select 1 from public.academy_applications $q$);
select tests.login('member1');
select tests.row_count('AB09 [-] a member without Academy rights sees no application', $q$ select 1 from public.academy_applications $q$, 0);
select tests.login('delegate');
select tests.row_count('AB10 [+] the director sees the two real applications (not the robot)', $q$ select 1 from public.academy_applications where organization_id = tests.org('org1') $q$, 2);
select tests.rejects('AB11 [-] declining needs a reason', $q$
  select public.academy_decide_application((select id from public.academy_applications where email = 'prog@example.test'), 'declined', tests.branch('B1'), null) $q$, '23514');
select tests.affects('AB12 [+] … declined with a reason', $q$
  select public.academy_decide_application((select id from public.academy_applications where email = 'prog@example.test'), 'declined', tests.branch('B1'), 'Programme complet') $q$, 1);
select tests.affects('AB13 [+] the director accepts the external applicant: a student record is created', $q$
  select public.academy_decide_application((select id from public.academy_applications where email = 'outsider@example.test'), 'accepted', tests.branch('B1'), null) $q$, 1);
select tests.row_count('AB14 [+] … external, with a student number from the database', $q$
  select 1 from public.academy_students where last_name = 'Etudiant' and external and person_id is null and student_number = 'STU-00001' $q$, 1);
select tests.rejects('AB15 [-] an invitation token must be a hash', $q$ select public.academy_invite_student(tests.astudent('Etudiant'), 'outsider@example.test', 'abc') $q$, '22023');
select tests.affects('AB16 [+] the director invites the student (link shared by the Academy)', $q$
  select public.academy_invite_student(tests.astudent('Etudiant'), 'outsider@example.test', tests.sha('t-ab16')) $q$, 1);
select tests.rejects('AB17 [-] staff cannot set a login on a student record directly', $q$
  update public.academy_students set profile_id = tests.uid('delegate') where last_name = 'Etudiant' $q$);
select tests.login('invitee');
select tests.rejects('AB18 [-] somebody else with the link, under another address, is refused', $q$ select public.academy_accept_invitation('t-ab16') $q$);
select tests.row_count('AB19 [+] a token that is not an Academy one returns nothing (the church invitation is tried next)', $q$ select 1 where public.academy_accept_invitation('t-unknown') is null $q$, 1);
select tests.login('outsider');
select tests.row_count('AB20 [+] the external student accepts', $q$ select 1 where public.academy_accept_invitation('t-ab16') = 'student' $q$, 1);
select tests.row_count('AB21 [+] … and sees their own student record only', $q$ select 1 from public.academy_students $q$, 1);
select tests.row_count('AB22 [-] … has no church role: no person, member, ministry, branch or HR record is visible', $q$
  select 1 from public.persons union all select 1 from public.members union all select 1 from public.ministries union all select 1 from public.hr_departments
  union all select 1 from public.hr_employees union all select 1 from public.fin_entries $q$, 0);
select tests.row_count('AB23 [+] … but sees the published catalogue of the Academy', $q$ select 1 from public.academy_courses $q$, 2);
select tests.row_count('AB24 [+] the link works once (afterwards it is unknown)', $q$ select 1 where public.academy_accept_invitation('t-ab16') is null $q$, 1);
select tests.affects('AB25 [-] a student cannot change their own record', $q$ update public.academy_students set first_name = 'Autre' $q$, 0);
select tests.login('member1');
select tests.row_count('AB26 [+] a member opens their own student record from the portal', $q$ select 1 where public.academy_join(tests.org('org1')) is not null $q$, 1);
select tests.row_count('AB27 [+] … linked to their member record and login, not external', $q$
  select 1 from public.academy_students where last_name = 'Member1' and not external and person_id = tests.person('Member1') and profile_id = tests.uid('member1') $q$, 1);
select tests.login('delegate');
select tests.rejects('AB28 [-] a member student cannot be marked external', $q$
  insert into public.academy_students (organization_id, person_id, external, first_name, last_name, branch_id) values (tests.org('org1'), tests.person('Alpha'), true, 'Test', 'Alpha', tests.branch('B1')) $q$, '23514');
select tests.affects('AB29 [+] staff register a member as student (Alpha, no login yet)', $q$
  insert into public.academy_students (organization_id, person_id, first_name, last_name, branch_id) values (tests.org('org1'), tests.person('Alpha'), 'Test', 'Alpha', tests.branch('B1')) $q$, 1);
select tests.login('capped');
select tests.rejects('AB30 [-] the B2 registrar does not register students in B1', $q$
  insert into public.academy_students (organization_id, external, first_name, last_name, branch_id) values (tests.org('org1'), true, 'Autre', 'Branche', tests.branch('B1')) $q$);
select tests.affects('AB31 [+] … but does in B2', $q$
  insert into public.academy_students (organization_id, external, first_name, last_name, branch_id) values (tests.org('org1'), true, 'Ext', 'Deux', tests.branch('B2')) $q$, 1);
select tests.row_count('AB32 [+] … and sees only B2 students', $q$ select 1 from public.academy_students $q$, 1);
commit;

\echo
\echo == AC. Instructors: central and branch-approved
begin;
select tests.login('delegate');
select tests.affects('AC01 [+] the director adds a central instructor (status forced to pending)', $q$
  insert into public.academy_instructors (organization_id, kind, first_name, last_name, qualifications, status) values (tests.org('org1'), 'central', 'Prof', 'Central', 'Master en théologie', 'approved') $q$, 1);
select tests.row_count('AC02 [+] … pending until approved', $q$ select 1 from public.academy_instructors where last_name = 'Central' and status = 'pending' $q$, 1);
select tests.affects('AC03 [+] … invited to log in', $q$ select public.academy_invite_instructor(tests.ainstr('Central'), 'invitee@example.test', tests.sha('t-ac03')) $q$, 1);
select tests.login('invitee');
select tests.row_count('AC04 [+] the instructor accepts the invitation', $q$ select 1 where public.academy_accept_invitation('t-ac03') = 'instructor' $q$, 1);
select tests.rejects('AC05 [-] an instructor does not approve themselves', $q$ select public.academy_set_instructor_status(tests.ainstr('Central'), 'approved') $q$);
select tests.login('delegate');
select tests.affects('AC06 [+] the director approves the central instructor', $q$ select public.academy_set_instructor_status(tests.ainstr('Central'), 'approved') $q$, 1);
select tests.login('capped');
select tests.rejects('AC07 [-] the B2 registrar cannot add a central instructor', $q$
  insert into public.academy_instructors (organization_id, kind, first_name, last_name) values (tests.org('org1'), 'central', 'X', 'Pirate') $q$);
select tests.rejects('AC08 [-] … nor a branch instructor for B1', $q$
  insert into public.academy_instructors (organization_id, kind, branch_id, first_name, last_name) values (tests.org('org1'), 'branch', tests.branch('B1'), 'X', 'Ailleurs') $q$);
select tests.affects('AC09 [+] … but adds a branch instructor for B2', $q$
  insert into public.academy_instructors (organization_id, kind, branch_id, first_name, last_name) values (tests.org('org1'), 'branch', tests.branch('B2'), 'Prof', 'Branche') $q$, 1);
select tests.affects('AC09b [+] … invites and approves them', $q$
  select public.academy_invite_instructor(tests.ainstr('Branche'), 'expired@example.test', tests.sha('t-ac09')), public.academy_set_instructor_status(tests.ainstr('Branche'), 'approved') $q$, 1);
select tests.rejects('AC10 [-] the registrar cannot approve a central instructor', $q$ select public.academy_set_instructor_status(tests.ainstr('Central'), 'suspended') $q$);
select tests.login('expired');
select tests.row_count('AC11 [+] the branch instructor accepts', $q$ select 1 where public.academy_accept_invitation('t-ac09') = 'instructor' $q$, 1);
commit;

\echo
\echo == AD. Classes, enrolment, delivery, progress, attendance
begin;
select tests.login('delegate');
select tests.affects('AD01 [+] the director opens two classes in B1 (instructor-led, hybrid) and one in B2', $q$
  insert into public.academy_classes (organization_id, course_id, branch_id, title, pace, delivery, place, meeting_url, capacity, status, starts_on, ends_on) values
    (tests.org('org1'), tests.acourse('BIB101'), tests.branch('B1'), 'BIB101 Kolwezi', 'instructor_led', 'hybrid', 'Salle 1', 'https://meet.example.test/a', 3, 'open', current_date, current_date + 60),
    (tests.org('org1'), tests.acourse('BIB102'), tests.branch('B1'), 'BIB102 Kolwezi', 'instructor_led', 'physical', 'Salle 2', null, 1, 'open', current_date, current_date + 60),
    (tests.org('org1'), tests.acourse('BIB101'), tests.branch('B2'), 'BIB101 Branche', 'self_paced', 'online', null, null, null, 'open', current_date, null) $q$, 3);
select tests.rejects('AD02 [-] a pending or branch instructor of B2 cannot teach in B1', $q$
  insert into public.academy_class_instructors (organization_id, class_id, instructor_id) values (tests.org('org1'), tests.aclass('BIB101 Kolwezi'), tests.ainstr('Branche')) $q$, '23514');
select tests.affects('AD03 [+] the central instructor leads both B1 classes; the branch one teaches in B2', $q$
  insert into public.academy_class_instructors (organization_id, class_id, instructor_id, role) values
    (tests.org('org1'), tests.aclass('BIB101 Kolwezi'), tests.ainstr('Central'), 'lead'), (tests.org('org1'), tests.aclass('BIB102 Kolwezi'), tests.ainstr('Central'), 'lead'),
    (tests.org('org1'), tests.aclass('BIB101 Branche'), tests.ainstr('Branche'), 'lead') $q$, 3);
select tests.login('outsider');
select tests.rejects('AD04 [-] a student cannot request a class that is not open to requests', $q$ select public.academy_request_enrolment(tests.aclass('BIB101 Kolwezi')) $q$, '23514');
select tests.aexec($s$ update public.academy_classes set self_enrol = true where title = 'BIB101 Kolwezi' $s$);
select tests.rejects('AD05 [-] a student cannot write an enrolment directly', $q$
  insert into public.academy_enrolments (organization_id, student_id, class_id, course_id, status) values (tests.org('org1'), tests.astudent('Etudiant'), tests.aclass('BIB101 Kolwezi'), tests.acourse('BIB101'), 'enrolled') $q$);
select tests.row_count('AD06 [+] the external student requests a place', $q$ select 1 where public.academy_request_enrolment(tests.aclass('BIB101 Kolwezi')) is not null $q$, 1);
select tests.row_count('AD07 [-] … and sees no lesson before being admitted', $q$ select 1 from public.academy_lessons $q$, 0);
select tests.login('capped');
select tests.rejects('AD08 [-] the B2 registrar cannot admit into a B1 class', $q$ select public.academy_decide_enrolment(tests.aenrol('Etudiant', 'BIB101 Kolwezi'), 'enrolled', null) $q$);
select tests.login('delegate');
select tests.affects('AD09 [+] the director admits the request', $q$ select public.academy_decide_enrolment(tests.aenrol('Etudiant', 'BIB101 Kolwezi'), 'enrolled', null) $q$, 1);
select tests.row_count('AD10 [+] … registration and course fees are charged once each', $q$
  select 1 from public.academy_charges where student_id = tests.astudent('Etudiant') and kind = 'fee' $q$, 2);
select tests.affects('AD11 [+] the director enrols the member student in BIB101', $q$ select public.academy_enrol(tests.astudent('Member1'), tests.aclass('BIB101 Kolwezi'), null, null) $q$, 1);
select tests.rejects('AD12 [-] prerequisites are enforced (BIB102 needs BIB101)', $q$ select public.academy_enrol(tests.astudent('Member1'), tests.aclass('BIB102 Kolwezi'), null, null) $q$, '23514');
select tests.affects('AD13 [+] … unless waived with a written reason', $q$ select public.academy_enrol(tests.astudent('Member1'), tests.aclass('BIB102 Kolwezi'), null, 'Équivalence reconnue') $q$, 1);
select tests.rejects('AD14 [-] a full class takes no one else (capacity 1)', $q$ select public.academy_enrol(tests.astudent('Alpha'), tests.aclass('BIB102 Kolwezi'), null, 'Équivalence') $q$, '23514');
select tests.login('outsider');
select tests.row_count('AD15 [+] the admitted student sees the published lessons only', $q$ select 1 from public.academy_lessons $q$, 3);
select tests.row_count('AD16 [+] … and the PDF of a published lesson', $q$ select 1 from public.academy_resources $q$, 1);
select tests.row_count('AD17 [+] … whose stored file they may open', $q$
  select 1 where app.academy_content_readable(tests.org('org1')::text || '/' || tests.acourse('BIB101')::text || '/00000000-0000-4000-8000-000000000001/support.pdf') $q$, 1);
select tests.row_count('AD18 [+] opening a lesson records nothing: progress only when the student marks it', $q$ select 1 from public.academy_lesson_progress $q$, 0);
select tests.affects('AD19 [+] … the student marks two lessons done', $q$
  select public.academy_mark_lesson(tests.aenrol('Etudiant', 'BIB101 Kolwezi'), id, true) from public.academy_lessons where title in ('Leçon 1', 'Leçon 2') $q$, 2);
select tests.rejects('AD20 [-] … an unpublished lesson cannot be marked', $q$ select public.academy_mark_lesson(tests.aenrol('Etudiant', 'BIB101 Kolwezi'), tests.alesson('Leçon brouillon'), true) $q$, '23514');
select tests.rejects('AD21 [-] … nor somebody else''s enrolment', $q$ select public.academy_mark_lesson(tests.aenrol('Member1', 'BIB101 Kolwezi'), tests.alesson('Leçon 1'), true) $q$);
select tests.login('member1');
select tests.row_count('AD22 [-] another student cannot open the external student''s file', $q$
  select 1 where app.academy_content_readable(tests.org('org1')::text || '/' || tests.acourse('BIB102')::text || '/00000000-0000-4000-8000-000000000001/support.pdf') $q$, 0);
select tests.login('invitee');
select tests.affects('AD23 [+] the instructor schedules and holds two sessions', $q$
  insert into public.academy_sessions (organization_id, class_id, kind, topic, starts_at, status) values
    (tests.org('org1'), tests.aclass('BIB101 Kolwezi'), 'physical', 'Séance 1', now() - interval '2 days', 'held'),
    (tests.org('org1'), tests.aclass('BIB101 Kolwezi'), 'live', 'Séance 2', now() - interval '1 day', 'held') $q$, 2);
select tests.affects('AD24 [+] … and records attendance', $q$
  insert into public.academy_attendance (organization_id, session_id, enrolment_id, status)
  select tests.org('org1'), s.id, e.id, case when s.topic = 'Séance 2' and e.id = tests.aenrol('Member1', 'BIB101 Kolwezi') then 'absent' else 'present' end
  from public.academy_sessions s cross join public.academy_enrolments e where s.class_id = tests.aclass('BIB101 Kolwezi') and e.class_id = s.class_id $q$, 4);
select tests.row_count('AD25 [+] the instructor sees the students of their classes', $q$ select 1 from public.academy_students $q$, 2);
select tests.login('expired');
select tests.rejects('AD26 [-] an instructor of another class cannot record attendance here', $q$
  insert into public.academy_attendance (organization_id, session_id, enrolment_id, status)
  values (tests.org('org1'), tests.aval('select id::text from public.academy_sessions limit 1')::uuid, tests.aenrol('Etudiant', 'BIB101 Kolwezi'), 'absent') $q$);
select tests.row_count('AD27 [-] … and sees none of those students', $q$ select 1 from public.academy_students $q$, 0);
select tests.login('outsider');
select tests.affects('AD28 [-] a student cannot change attendance', $q$ update public.academy_attendance set status = 'present' $q$, 0);
select tests.row_count('AD29 [+] … and sees their own attendance only', $q$ select 1 from public.academy_attendance $q$, 2);
commit;

\echo
\echo == AE. Assessments, auto-grading, instructor grading
begin;
select tests.login('invitee');
select tests.affects('AE01 [+] the instructor creates a quiz (weight 40)', $q$
  insert into public.academy_assessments (organization_id, course_id, kind, title, max_score, weight, max_attempts, published)
  values (tests.org('org1'), tests.acourse('BIB101'), 'quiz', 'Quiz 1', 10, 40, 1, true) $q$, 1);
select tests.affects('AE01b [+] … with three auto-graded questions', $q$
  insert into public.academy_questions (organization_id, assessment_id, kind, prompt, options, answer_key, points, sort_order)
  select tests.org('org1'), tests.aassess('Quiz 1'), q.k, q.p, q.o, q.ans, 1, q.n from (values
    ('single', 'Combien de livres dans la Bible ?', '[{"id": "a", "text": "66"}, {"id": "b", "text": "72"}]'::jsonb, '["a"]'::jsonb, 1),
    ('multiple', 'Évangiles synoptiques ?', '[{"id": "a", "text": "Matthieu"}, {"id": "b", "text": "Jean"}, {"id": "c", "text": "Marc"}]'::jsonb, '["a", "c"]'::jsonb, 2),
    ('short', 'Premier livre ?', null, '["Genèse", "Genese"]'::jsonb, 3)) q(k, p, o, ans, n) $q$, 3);
select tests.affects('AE02 [+] … an essay assignment (weight 60, file allowed) and a practical assessment (weight 0)', $q$
  insert into public.academy_assessments (organization_id, course_id, kind, title, max_score, weight, file_allowed, published, required) values
    (tests.org('org1'), tests.acourse('BIB101'), 'essay', 'Dissertation', 20, 60, true, true, true),
    (tests.org('org1'), tests.acourse('BIB101'), 'practical', 'Pratique', 10, 0, false, true, false) $q$, 2);
select tests.login('outsider');
select tests.row_count('AE03 [-] students never read the questions table (answer keys)', $q$ select 1 from public.academy_questions $q$, 0);
select tests.row_count('AE04 [+] starting the quiz returns the questions without their answers', $q$
  select 1 where jsonb_array_length(public.academy_take(tests.aassess('Quiz 1'), tests.aenrol('Etudiant', 'BIB101 Kolwezi')) -> 'questions') = 3
         and public.academy_take(tests.aassess('Quiz 1'), tests.aenrol('Etudiant', 'BIB101 Kolwezi'))::text not like '%answer_key%'
         and public.academy_take(tests.aassess('Quiz 1'), tests.aenrol('Etudiant', 'BIB101 Kolwezi'))::text not like '%Genese%' $q$, 1);
select tests.row_count('AE05 [+] submitting is graded automatically (2 of 3 right → 6.67/10)', $q$
  select 1 where public.academy_submit((select id from public.academy_submissions where status = 'in_progress' limit 1),
    jsonb_build_object(tests.aval('select id::text from public.academy_questions where sort_order = 1'), 'a',
                       tests.aval('select id::text from public.academy_questions where sort_order = 2'), jsonb_build_array('a', 'c'),
                       tests.aval('select id::text from public.academy_questions where sort_order = 3'), 'Exode'), null, null) = 'graded' $q$, 1);
select tests.row_count('AE06 [+] … score recorded', $q$ select 1 from public.academy_submissions where score = 6.67 and graded_by_name = 'auto' $q$, 1);
select tests.rejects('AE07 [-] no attempt left (one allowed)', $q$ select public.academy_take(tests.aassess('Quiz 1'), tests.aenrol('Etudiant', 'BIB101 Kolwezi')) $q$, '23514');
select tests.rejects('AE08 [-] a practical assessment is not taken by the student', $q$ select public.academy_take(tests.aassess('Pratique'), tests.aenrol('Etudiant', 'BIB101 Kolwezi')) $q$, '23514');
select tests.row_count('AE09 [+] the essay: the student may upload to their own folder only', $q$
  select 1 where app.academy_submission_writable(tests.org('org1')::text || '/' || tests.aassess('Dissertation')::text || '/' || tests.astudent('Etudiant')::text || '/00000000-0000-4000-8000-000000000002/essai.pdf')
         and not app.academy_submission_writable(tests.org('org1')::text || '/' || tests.aassess('Dissertation')::text || '/' || tests.astudent('Member1')::text || '/00000000-0000-4000-8000-000000000002/essai.pdf') $q$, 1);
select tests.rejects('AE10 [-] … and cannot attach somebody else''s file path', $q$
  select public.academy_submit((public.academy_take(tests.aassess('Dissertation'), tests.aenrol('Etudiant', 'BIB101 Kolwezi')) ->> 'submission_id')::uuid, null, 'Texte',
    tests.org('org1')::text || '/' || tests.aassess('Dissertation')::text || '/' || tests.astudent('Member1')::text || '/00000000-0000-4000-8000-000000000002/essai.pdf') $q$, '22023');
select tests.row_count('AE11 [+] the essay is submitted with text and file, waiting for the instructor', $q$
  select 1 where public.academy_submit((public.academy_take(tests.aassess('Dissertation'), tests.aenrol('Etudiant', 'BIB101 Kolwezi')) ->> 'submission_id')::uuid, null, 'Mon texte',
    tests.org('org1')::text || '/' || tests.aassess('Dissertation')::text || '/' || tests.astudent('Etudiant')::text || '/00000000-0000-4000-8000-000000000002/essai.pdf') = 'submitted' $q$, 1);
select tests.rejects('AE12 [-] a student cannot grade', $q$ select public.academy_grade((select id from public.academy_submissions where status = 'submitted'), 20, null) $q$);
select tests.login('expired');
select tests.rejects('AE13 [-] an instructor of another class cannot grade', $q$ select public.academy_grade((select s.id from public.academy_submissions s where s.status = 'submitted'), 15, null) $q$);
select tests.login('invitee');
select tests.rejects('AE14 [-] a score above the maximum is refused', $q$ select public.academy_grade((select id from public.academy_submissions where status = 'submitted'), 25, null) $q$, '23514');
select tests.affects('AE15 [+] the instructor grades the essay with feedback', $q$ select public.academy_grade((select id from public.academy_submissions where status = 'submitted'), 16, 'Bon travail') $q$, 1);
select tests.affects('AE16 [+] … and records the practical assessment', $q$ select public.academy_record_practical(tests.aassess('Pratique'), tests.aenrol('Etudiant', 'BIB101 Kolwezi'), 8, 'Prédication observée') $q$, 1);
select tests.row_count('AE17 [+] the instructor sees the submissions of the class (not the answer of other classes)', $q$ select 1 from public.academy_submissions $q$, 3);
select tests.login('member1');
select tests.row_count('AE18 [-] another student sees none of these submissions', $q$ select 1 from public.academy_submissions $q$, 0);
select tests.row_count('AE19 [-] … nor can read the essay file', $q$
  select 1 where app.academy_submission_readable(tests.org('org1')::text || '/' || tests.aassess('Dissertation')::text || '/' || tests.astudent('Etudiant')::text || '/00000000-0000-4000-8000-000000000002/essai.pdf') $q$, 0);
select tests.login('invitee');
select tests.aexec($s$ insert into public.academy_assessments (organization_id, course_id, kind, title, max_score, weight, max_attempts, time_limit_minutes, published, required)
  values ((select id from public.organizations where slug = 'org1'), (select id from public.academy_courses where code = 'BIB101'), 'exam', 'Examen chrono', 10, 0, 1, 30, true, false) $s$);
select tests.aexec($s$ insert into public.academy_questions (organization_id, assessment_id, kind, prompt, answer_key) select organization_id, id, 'short', 'Auteur des Actes ?', '["Luc"]' from public.academy_assessments where title = 'Examen chrono' $s$);
select tests.login('member1');
select tests.row_count('AE21 [+] the member starts the timed exam', $q$ select 1 where public.academy_take(tests.aassess('Examen chrono'), tests.aenrol('Member1', 'BIB101 Kolwezi')) ->> 'deadline_at' is not null $q$, 1);
select tests.aexec($s$ select set_config('app.academy_flow', 'on', true) $s$);
select tests.aexec($s$ update public.academy_submissions set deadline_at = now() - interval '10 minutes' where status = 'in_progress' $s$);
select tests.aexec($s$ select set_config('app.academy_flow', 'off', true) $s$);
select tests.rejects('AE22 [-] … submitting after the deadline is refused', $q$
  select public.academy_submit((select id from public.academy_submissions where status = 'in_progress'), '{}'::jsonb, null, null) $q$, '23514');
commit;

\echo
\echo == AF. Results, completion, certificates, verification
begin;
select tests.login('outsider');
select tests.row_count('AF01 [+] the student reads their own result: lessons, attendance, weighted score', $q$
  select 1 from (select public.academy_course_result(tests.aenrol('Etudiant', 'BIB101 Kolwezi')) r) x
  where (r ->> 'lesson_percent')::int = 67 and (r ->> 'attendance_percent')::int = 100 and (r ->> 'score')::numeric = 74.68 and (r ->> 'eligible')::boolean $q$, 1);
select tests.rejects('AF02 [-] a student does not complete their own course', $q$ select public.academy_complete(tests.aenrol('Etudiant', 'BIB101 Kolwezi'), 'completed', null) $q$);
select tests.login('invitee');
select tests.affects('AF03 [+] the lead instructor completes the course (score and grade kept)', $q$ select public.academy_complete(tests.aenrol('Etudiant', 'BIB101 Kolwezi'), 'completed', null) $q$, 1);
select tests.row_count('AF04 [+] … final grade from the grading scale', $q$ select 1 from public.academy_enrolments where final_score = 74.68 and final_grade = 'C' and status = 'completed' $q$, 1);
select tests.rejects('AF05 [-] the member, missing the essay, cannot be completed without a written reason', $q$ select public.academy_complete(tests.aenrol('Member1', 'BIB101 Kolwezi'), 'completed', null) $q$, '23514');
select tests.rejects('AF06 [-] an instructor does not issue certificates', $q$ select public.academy_issue_certificate(tests.aenrol('Etudiant', 'BIB101 Kolwezi'), null) $q$);
select tests.login('member1');
select tests.rejects('AF07 [-] a member does not issue certificates', $q$ select public.academy_issue_certificate(tests.aenrol('Etudiant', 'BIB101 Kolwezi'), null) $q$);
select tests.login('delegate');
select tests.affects('AF08 [+] the director adds a signatory', $q$
  insert into public.academy_signatories (organization_id, name, title, signature_path, sort_order) values (tests.org('org1'), 'Directeur Test', 'Directeur de l''Académie',
    tests.org('org1')::text || '/signatures/00000000-0000-4000-8000-000000000003/sig.png', 1) $q$, 1);
select tests.rejects('AF09 [-] fees unpaid: no certificate when the Academy requires payment', $q$
  select public.academy_save_settings(tests.org('org1'), 'STU', 'ACA', 60, null, true, true, null), public.academy_issue_certificate(tests.aenrol('Etudiant', 'BIB101 Kolwezi'), null) $q$, '23514');
select tests.affects('AF10 [+] (payment not required) the director issues the course certificate', $q$
  select public.academy_save_settings(tests.org('org1'), 'STU', 'ACA', 60, null, true, false, null), public.academy_issue_certificate(tests.aenrol('Etudiant', 'BIB101 Kolwezi'), null) $q$, 1);
select tests.row_count('AF11 [+] … unique number, 10-character code, signatures and grade on it', $q$
  select 1 from public.academy_certificates where number = 'ACA-' || to_char(current_date, 'YYYY') || '-00001' and verification_code ~ '^[A-HJ-NP-Z2-9]{10}$'
    and jsonb_array_length(signatories) = 1 and student_name = 'Ext Etudiant' and final_grade = 'C' $q$, 1);
select tests.rejects('AF12 [-] the same course is not certified twice', $q$ select public.academy_issue_certificate(tests.aenrol('Etudiant', 'BIB101 Kolwezi'), null) $q$, '23505');
select tests.anon();
select tests.row_count('AF13 [+] anyone verifies the certificate with the code printed on it (public page)', $q$
  select 1 from (select public.academy_verify_certificate('org1', tests.aval('select verification_code from public.academy_certificates limit 1')) v) x
  where v ->> 'status' = 'valid' and v ->> 'student' = 'Ext Etudiant' and v ->> 'title' = 'Introduction à la Bible' $q$, 1);
select tests.row_count('AF14 [-] a wrong code shows nothing about anyone', $q$
  select 1 where public.academy_verify_certificate('org1', 'ABCDEFGHJK') - 'church' = '{"status": "not_found"}'::jsonb $q$, 1);
select tests.rejects('AF15 [-] the public cannot read certificates directly', $q$ select 1 from public.academy_certificates $q$);
select tests.login('outsider');
select tests.row_count('AF16 [+] the student sees their certificate, and may open the signature image for printing', $q$
  select 1 from public.academy_certificates where app.academy_content_readable(tests.org('org1')::text || '/signatures/00000000-0000-4000-8000-000000000003/sig.png') $q$, 1);
select tests.login('delegate');
select tests.rejects('AF17 [-] revoking needs a reason', $q$ select public.academy_revoke_certificate((select id from public.academy_certificates limit 1), ' ') $q$, '23514');
select tests.affects('AF18 [+] the director reissues it (name corrected): the old one is superseded', $q$
  select public.academy_reissue_certificate((select id from public.academy_certificates limit 1), 'Nom corrigé') $q$, 1);
select tests.row_count('AF19 [+] … verifying the old code points to the new number', $q$
  select 1 where public.academy_verify_certificate('org1', tests.aval('select verification_code from public.academy_certificates where status = ''superseded''')) ->> 'replaced_by'
               = tests.aval('select number from public.academy_certificates where status = ''valid''') $q$, 1);
select tests.affects('AF20 [+] the director revokes the new certificate with a reason', $q$
  select public.academy_revoke_certificate((select id from public.academy_certificates where status = 'valid'), 'Fraude constatée') $q$, 1);
select tests.row_count('AF21 [+] … verification now says revoked', $q$
  select 1 where public.academy_verify_certificate('org1', tests.aval('select verification_code from public.academy_certificates where status = ''revoked''')) ->> 'status' = 'revoked' $q$, 1);
select tests.row_count('AF22 [+] the history keeps every step (issued, superseded, reissued, revoked)', $q$ select 1 from public.academy_certificate_events $q$, 4);
select tests.rejects('AF23 [-] the history cannot be rewritten', $q$ update public.academy_certificate_events set reason = 'effacé' $q$);
select tests.row_count('AF24 [+] verifications are logged for the Academy', $q$ select 1 from public.academy_verifications $q$, 4);
commit;

\echo
\echo == AG. Programme certificate and HR training
begin;
select tests.aexec($s$ insert into public.hr_employees (organization_id, person_id, first_name, last_name, branch_id, category, start_date)
  values ((select id from public.organizations where slug = 'org1'), (select id from public.persons where last_name = 'Member1'), 'Test', 'Member1', (select id from public.branches where code = 'B1'), 'full_time', current_date - 100) $s$);
select tests.aexec($s$ insert into public.hr_training_requirements (organization_id, title, kind, applies_to, course_id)
  values ((select id from public.organizations where slug = 'org1'), 'Bible de base', 'mandatory', 'all', (select id from public.academy_courses where code = 'BIB101')) $s$);
select tests.login('delegate');
select tests.affects('AG01 [+] the member enrols in the diploma programme', $q$ select public.academy_enrol_programme(tests.astudent('Member1'), (select id from public.academy_programmes where code = 'DIP-BIB')) $q$, 1);
select tests.aexec($s$ select set_config('app.academy_flow', 'on', true) $s$);
select tests.aexec($s$ update public.academy_enrolments set programme_enrolment_id = (select id from public.academy_programme_enrolments limit 1) where student_id = (select id from public.academy_students where last_name = 'Member1') $s$);
select tests.aexec($s$ select set_config('app.academy_flow', 'off', true) $s$);
select tests.affects('AG02 [+] the director completes BIB101 for the member despite the missing essay, with a written reason', $q$
  select public.academy_complete(tests.aenrol('Member1', 'BIB101 Kolwezi'), 'completed', 'Dispense accordée par le conseil') $q$, 1);
select tests.affects('AG03 [+] … then BIB102', $q$ select public.academy_complete(tests.aenrol('Member1', 'BIB102 Kolwezi'), 'completed', 'Évaluation orale') $q$, 1);
select tests.row_count('AG04 [+] the programme is complete when every required course is', $q$ select 1 from public.academy_programme_enrolments where status = 'completed' $q$, 1);
select tests.affects('AG05 [+] the course certificate records the staff member''s HR training as done', $q$ select public.academy_issue_certificate(tests.aenrol('Member1', 'BIB101 Kolwezi'), null) $q$, 1);
select tests.row_count('AG06 [+] … HR training completed, linked to the requirement and the course', $q$
  select 1 where tests.aval($x$ select count(*)::text from public.hr_training t join public.hr_training_requirements r on r.id = t.requirement_id
                                where t.status = 'completed' and t.course_id = (select id from public.academy_courses where code = 'BIB101') $x$) = '1' $q$, 1);
select tests.affects('AG07 [+] the programme certificate', $q$ select public.academy_issue_certificate(null, (select id from public.academy_programme_enrolments limit 1)) $q$, 1);
select tests.row_count('AG08 [+] … kind programme, titled with the programme', $q$ select 1 from public.academy_certificates where kind = 'programme' and title = 'Diplôme biblique' $q$, 1);
select tests.login('member1');
select tests.rejects('AG09 [-] nobody certifies themselves (the member, even with the right, could not)', $q$ select public.academy_issue_certificate(tests.aenrol('Member1', 'BIB102 Kolwezi'), null) $q$);
rollback;

\echo
\echo == AH. Fees, scholarships, payments posted once to finance
begin;
select tests.login('member1');
select tests.rejects('AH01 [-] a member does not record payments', $q$ select public.academy_record_payment(tests.astudent('Etudiant'), 10, 'USD', current_date, 'cash', null) $q$);
select tests.login('delegate');
select tests.rejects('AH02 [-] no payment before the finance account is chosen', $q$ select public.academy_record_payment(tests.astudent('Etudiant'), 10, 'USD', current_date, 'cash', null) $q$, '23514');
select tests.row_count('AH03a [+] the director lists the finance accounts by name (no balances)', $q$ select 1 from public.academy_finance_accounts(tests.org('org1')) where name = 'Caisse académie' $q$, 1);
select tests.login('member1');
select tests.row_count('AH03b [-] a member lists none', $q$ select 1 from public.academy_finance_accounts(tests.org('org1')) $q$, 0);
select tests.login('delegate');
select tests.affects('AH03 [+] the director chooses the finance account', $q$
  select public.academy_save_settings(tests.org('org1'), 'STU', 'ACA', 60, null, true, false, tests.aval('select id::text from public.fin_accounts where name = ''Caisse académie''')::uuid) $q$, 1);
select tests.rejects('AH04 [-] a scholarship needs a reason', $q$
  insert into public.academy_charges (organization_id, student_id, kind, label, amount, currency) values (tests.org('org1'), tests.astudent('Etudiant'), 'scholarship', 'Bourse', 5, 'USD') $q$, '23514');
select tests.affects('AH05 [+] a sponsored scholarship of 5 USD', $q$
  insert into public.academy_charges (organization_id, student_id, kind, label, amount, currency, sponsor, reason) values (tests.org('org1'), tests.astudent('Etudiant'), 'scholarship', 'Bourse', 5, 'USD', 'Sponsor Test', 'Besoin') $q$, 1);
select tests.affects('AH06 [+] a mobile-money payment of 20 USD is recorded', $q$ select public.academy_record_payment(tests.astudent('Etudiant'), 20, 'USD', current_date, 'mobile_money', 'MM-123') $q$, 1);
select tests.row_count('AH07 [+] … one finance income entry, pending, and one Academy receipt pointing to it (no duplicate)', $q$
  select 1 where tests.aval($x$ select count(*)::text from public.academy_payments p join public.fin_entries f on f.id = p.fin_entry_id
    where f.direction = 'in' and f.status = 'pending' and f.category = 'Académie' and f.amount = 20 and p.receipt_number = 'ACR-' || to_char(current_date, 'YYYY') || '-00001' $x$) = '1'
    and tests.aval($x$ select count(*)::text from public.fin_entries where category = 'Académie' $x$) = '1' $q$, 1);
select tests.row_count('AH08 [+] balance: 35 charged, 5 scholarship, 20 pending, 10 due', $q$
  select 1 where public.academy_balance(tests.astudent('Etudiant')) -> 'USD' = '{"charged": 35, "scholarships": 5, "paid": 0, "pending": 20, "due": 10}'::jsonb $q$, 1);
select tests.rejects('AH09 [-] Academy staff cannot write payment rows directly', $q$
  insert into public.academy_payments (organization_id, student_id, fin_entry_id, receipt_number, amount, currency, received_on, method)
  select tests.org('org1'), tests.astudent('Etudiant'), id, 'ACR-X', 1, 'USD', current_date, 'cash' from public.fin_entries limit 1 $q$);
select tests.rejects('AH10 [-] … nor edit a charge (cancel and replace instead)', $q$ update public.academy_charges set amount = 1 where kind = 'scholarship' $q$);
select tests.login('rolemgr');
select tests.affects('AH11 [+] finance validates the income entry (another person)', $q$ update public.fin_entries set status = 'validated' where category = 'Académie' $q$, 1);
select tests.login('outsider');
select tests.row_count('AH12 [+] the student sees the payment validated and 10 USD due', $q$
  select 1 from public.academy_payments where fin_status = 'validated' and (public.academy_balance(student_id) -> 'USD' ->> 'due')::numeric = 10 $q$, 1);
select tests.row_count('AH13 [+] … and their own charges', $q$ select 1 from public.academy_charges $q$, 3);
select tests.login('member1');
select tests.row_count('AH14 [-] another student sees none of it', $q$ select 1 from public.academy_payments union all select 1 from public.academy_charges where student_id = tests.astudent('Etudiant') $q$, 0);
select tests.rejects('AH15 [-] … nor the balance', $q$ select public.academy_balance(tests.astudent('Etudiant')) $q$);
select tests.login('capped');
select tests.rejects('AH16 [-] the B2 registrar does not take payments for a B1 student', $q$ select public.academy_record_payment(tests.astudent('Etudiant'), 5, 'USD', current_date, 'cash', null) $q$);
commit;

\echo
\echo == AI. Announcements, reports, isolation
begin;
select tests.login('invitee');
select tests.affects('AI01 [+] the instructor posts to their class', $q$
  insert into public.academy_announcements (organization_id, class_id, title, body) values (tests.org('org1'), tests.aclass('BIB101 Kolwezi'), 'Examen', 'Examen vendredi') $q$, 1);
select tests.rejects('AI02 [-] … not to the whole Academy', $q$
  insert into public.academy_announcements (organization_id, title, body) values (tests.org('org1'), 'Tous', 'Message à tous') $q$);
select tests.row_count('AI03 [+] … and gets the class report (one line per student)', $q$
  select 1 where jsonb_array_length(public.academy_class_report(tests.aclass('BIB101 Kolwezi')) -> 'students') = 2 $q$, 1);
select tests.rejects('AI04 [-] … but not the report of a class they do not teach', $q$ select public.academy_class_report(tests.aclass('BIB101 Branche')) $q$);
select tests.login('outsider');
select tests.row_count('AI05 [+] the enrolled student sees the class announcement', $q$ select 1 from public.academy_announcements $q$, 1);
select tests.row_count('AI06 [-] … and gets no Academy dashboard', $q$ select 1 where public.academy_dashboard(tests.org('org1')) is null $q$, 1);
select tests.login('expired');
select tests.row_count('AI07 [-] the B2 instructor sees nothing of the B1 class', $q$
  select 1 from public.academy_announcements union all select 1 from public.academy_enrolments where class_id = tests.aclass('BIB101 Kolwezi') $q$, 0);
select tests.login('delegate');
select tests.row_count('AI08 [+] the director''s dashboard: enrolment, completion, instructors, certificates', $q$
  select 1 from (select public.academy_dashboard(tests.org('org1')) d) x
  where (d ->> 'students')::int = 4 and (d ->> 'completed_year')::int = 1 and jsonb_array_length(d -> 'instructors') = 2 and (d ->> 'certificates_year')::int = 1 $q$, 1);
select tests.login('b1_admin');
select tests.row_count('AI09 [+] a branch administrator counts B1 only', $q$ select 1 where (public.academy_dashboard(tests.org('org1')) ->> 'students')::int = 3 $q$, 1);
select tests.row_count('AI10 [-] … and is not shown the money', $q$ select 1 where public.academy_dashboard(tests.org('org1')) -> 'payments' = 'null'::jsonb or public.academy_dashboard(tests.org('org1')) -> 'payments' is null $q$, 1);
select tests.login('org2_admin');
select tests.row_count('AI11 [-] another church sees nothing of this Academy', $q$
  select 1 from public.academy_students union all select 1 from public.academy_courses union all select 1 from public.academy_certificates
  union all select 1 from public.academy_classes union all select 1 from public.academy_enrolments $q$, 0);
select tests.anon();
select tests.rejects('AI12 [-] the public reads no Academy table', $q$ select 1 from public.academy_courses $q$);
rollback;
