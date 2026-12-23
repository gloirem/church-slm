-- The marriage department: couples' files, locked course, documents, department page.
create function tests.cp_setup() returns void language plpgsql as $fn$
begin
  insert into public.persons (organization_id, primary_branch_id, profile_id, person_type, first_name, last_name)
  values (tests.org('org1'), tests.branch('B1'), tests.uid('delegate'), 'member', 'Test', 'Counsellor');
  insert into public.ministries (organization_id, code, name) values (tests.org('org1'), 'fiancailles_t', 'Fiançailles'), (tests.org('org1'), 'louange_t', 'Louange');
  insert into public.ministry_members (organization_id, ministry_id, person_id, role)
  select tests.org('org1'), m.id, x.person, x.role from public.ministries m
  join (values ('fiancailles_t', tests.person('Counsellor'), 'leader'), ('fiancailles_t', tests.person('Member1'), 'member'), ('louange_t', tests.person('Counsellor'), 'leader')) x(code, person, role) on x.code = m.code;
  insert into public.academy_schools (organization_id, code, name) values (tests.org('org1'), 'mft', 'Mariage et famille test');
  insert into public.couple_settings (ministry_id, organization_id, lessons) select id, organization_id,
    '[{"id":"s01","module":"Module 1 — Vision","titre":"Le mariage","objectif":"But","textes":"Gn 2","enseignement":["Un","Deux"],"echange":["Pourquoi"],"devoir":"Lire","ressources":[],"attention":"SECRET EQUIPE"},{"id":"s02","module":"Module 2 — Parler","titre":"Parler","objectif":"But","textes":"Jc 1","enseignement":["Un"],"echange":[],"devoir":"","ressources":["Livre"]}]'
    from public.ministries where code = 'fiancailles_t';
  insert into public.ministry_documents (organization_id, ministry_id, code, title, file_name, mime, content) select organization_id, id, 'manuel', 'Manuel', 'manuel.docx', 'application/x', 'abc'::bytea from public.ministries where code = 'fiancailles_t';
  perform app.couple_course_build(id) from public.ministries where code = 'fiancailles_t';
end $fn$;
create function tests.cm(p_code text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.ministries where code = p_code $$;
create function tests.cp_course() returns uuid language sql stable security definer set search_path = '' as $$ select course_id from public.couple_settings limit 1 $$;
create function tests.cp_doc() returns uuid language sql stable security definer set search_path = '' as $$ select id from public.ministry_documents limit 1 $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == CP. Couples and department pages
begin;
select tests.cp_setup();
select tests.row_count('CP01 [+] the course: two modules, two lessons, closed to enrolment and hidden from the website', $q$ select 1 from public.academy_courses c join public.academy_classes k on k.course_id = c.id
  where c.id = tests.cp_course() and c.status = 'published' and not c.open_to_external and not k.self_enrol and (select count(*) from public.academy_modules where course_id = c.id) = 2 and (select count(*) from public.academy_lessons where course_id = c.id and body !~ 'SECRET') = 2 $q$, 1);
select tests.login('delegate');
select tests.row_count('CP02 [+] the leader opens the tool', $q$ select 1 where jsonb_array_length(public.couples_open(tests.cm('fiancailles_t')) -> 'lessons') = 2 $q$, 1);
select tests.affects('CP03 [+] … and records a couple', $q$ select public.couple_save(tests.cm('fiancailles_t'), 'CPL-771', '{"id":"CPL-771","p1":{"nom":"Nouveau","prenom":"Paul","tel":"0990000111"},"p2":{"nom":"Nouvelle","prenom":"Ruth"}}', 0) $q$, 1);
select tests.rejects('CP04 [-] the same number twice', $q$ select public.couple_save(tests.cm('fiancailles_t'), 'CPL-771', '{"id":"CPL-771"}', 0) $q$, '23505');
select tests.rejects('CP05 [-] a file changed meanwhile by a colleague', $q$ select public.couple_save(tests.cm('fiancailles_t'), 'CPL-771', '{"id":"CPL-771"}', 7) $q$, '40001');
select tests.rejects('CP06 [-] a file number with signs', $q$ select public.couple_save(tests.cm('fiancailles_t'), 'a"><b', '{"id":"a\"><b"}', 0) $q$, '23514');
select tests.row_count('CP07 [-] another department has no such tool', $q$ select 1 where public.couples_open(tests.cm('louange_t')) is null $q$, 1);
select tests.affects('CP08 [+] the course is opened to one partner', $q$ select public.couple_course_set(tests.cm('fiancailles_t'), 'CPL-771', 'p1', true) $q$, 1);
select tests.row_count('CP09 [+] … who is enrolled, the other is not', $q$ select 1 from jsonb_array_elements(public.couple_course(tests.cm('fiancailles_t'), 'CPL-771')) x where (x ->> 'side' = 'p1' and x ->> 'status' = 'enrolled') or (x ->> 'side' = 'p2' and x ->> 'status' is null) $q$, 2);
select tests.affects('CP10 [+] … and closed again', $q$ select public.couple_course_set(tests.cm('fiancailles_t'), 'CPL-771', 'p1', false) $q$, 1);
select tests.affects('CP25 [+] a later save keeps who is enrolled', $q$ select public.couple_save(tests.cm('fiancailles_t'), 'CPL-771', '{"id":"CPL-771","p1":{"nom":"Nouveau","prenom":"Paul"},"p2":{"nom":"Nouvelle","prenom":"Ruth"},"cours":{"p1":"x"}}', 1) $q$, 1);
select tests.row_count('CP11 [+] … so the lessons are shut', $q$ select 1 from jsonb_array_elements(public.couple_course(tests.cm('fiancailles_t'), 'CPL-771')) x where x ->> 'status' = 'withdrawn' $q$, 1);
select tests.rejects('CP12 [-] a person whose name does not match the file', $q$ select public.couple_course_set(tests.cm('fiancailles_t'), 'CPL-771', 'p2', true, tests.person('Member1')) $q$);
select tests.affects('CP13 [+] a lesson completed by the leader', $q$ select public.couple_lesson_save(tests.cm('fiancailles_t'), 's01', '{"titre":"Le mariage selon la Bible","notes":"SECRET EQUIPE"}') $q$, 1);
select tests.rejects('CP14 [-] the tables are not read directly', $q$ select 1 from public.couple_files $q$);
select tests.row_count('CP15 [+] the team downloads its document', $q$ select 1 where public.ministry_document(tests.cp_doc()) ->> 'content' = 'YWJj' $q$, 1);
select tests.row_count('CP16 [+] the department page says so', $q$ select 1 where (public.ministry_home(tests.cm('fiancailles_t')) ->> 'couples')::boolean and jsonb_array_length(public.ministry_home(tests.cm('fiancailles_t')) -> 'documents') = 1 $q$, 1);
select tests.login('member1');
select tests.row_count('CP17 [-] an ordinary member of the department opens nothing', $q$ select 1 where public.couples_open(tests.cm('fiancailles_t')) is null and public.couple_course(tests.cm('fiancailles_t'), 'CPL-771') is null and public.ministry_document(tests.cp_doc()) is null $q$, 1);
select tests.rejects('CP18 [-] … and writes nothing', $q$ select public.couple_save(tests.cm('fiancailles_t'), 'CPL-772', '{"id":"CPL-772"}', 0) $q$);
select tests.row_count('CP19 [-] … sees no telephone number', $q$ select 1 where public.ministry_home(tests.cm('fiancailles_t')) -> 'phones' = '{}' and jsonb_array_length(public.ministry_home(tests.cm('fiancailles_t')) -> 'documents') = 0 $q$, 1);
select tests.sees_nothing('CP20 [-] … nor a lesson of the locked course', $q$ select 1 from public.academy_lessons where course_id = tests.cp_course() $q$);
select tests.login('org1_admin');
select tests.row_count('CP21 [-] an administrator without the pastor''s right opens nothing', $q$ select 1 where public.couples_open(tests.cm('fiancailles_t')) is null $q$, 1);
select tests.sees_nothing('CP22 [-] … and the audit log holds nothing of a couple', $q$ select 1 from public.audit_logs a where a::text ~ 'CPL-771|SECRET' $q$);
select tests.anon();
select tests.rejects('CP23 [-] a visitor', $q$ select public.couples_open(tests.cm('fiancailles_t')) $q$);
rollback;
begin;
select tests.cp_setup();
select tests.affects('CP24 [+] the lesson read by the couples follows the leader''s text', $q$ select app.couple_lesson_text('{"objectif":"x","enseignement":["a"],"attention":"SECRET"}') $q$, 1);
rollback;
