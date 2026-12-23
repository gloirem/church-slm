-- "Mon service": each department's short report, from the member app.
create function tests.service_setup() returns void language plpgsql as $fn$
begin
  insert into public.persons (organization_id, primary_branch_id, profile_id, person_type, first_name, last_name)
  values (tests.org('org1'), tests.branch('B1'), tests.uid('delegate'), 'member', 'Test', 'Leader');
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by) values
    (tests.org('org1'), tests.uid('invitee'), tests.role('finance_officer'), 'organization', tests.uid('org1_admin'));
  insert into public.fin_accounts (organization_id, branch_id, name, kind) values (tests.org('org1'), tests.branch('B1'), 'Caisse générale', 'cash');
  insert into public.ministries (organization_id, code, name) values
    (tests.org('org1'), 'protocole_t', 'Protocole'), (tests.org('org1'), 'finances_t', 'Finances'), (tests.org('org1'), 'social_t', 'Social'),
    (tests.org('org1'), 'louange_t', 'Louange'), (tests.org('org1'), 'projet_t', 'Projet');
  insert into public.ministry_members (organization_id, ministry_id, person_id, role)
  select tests.org('org1'), m.id, x.person, x.role from public.ministries m
  join (values ('protocole_t', tests.person('Member1'), 'member'), ('finances_t', tests.person('Member1'), 'member'), ('social_t', tests.person('Member1'), 'member'), ('projet_t', tests.person('Member1'), 'member'),
               ('protocole_t', tests.person('Leader'), 'leader'), ('finances_t', tests.person('Leader'), 'leader')) x(code, person, role) on x.code = m.code;
end $fn$;
create function tests.sm(p_code text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.ministries where code = p_code $$;
create function tests.sr(p_code text) returns uuid language sql stable security definer set search_path = '' as $$ select r.id from public.service_reports r join public.ministries m on m.id = r.ministry_id where m.code = p_code order by r.created_at desc, r.id limit 1 $$;
create function tests.sunday() returns date language sql stable as $$ select current_date - extract(dow from current_date)::integer $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == MS. Mon service
begin;
select tests.service_setup();
select tests.login('member1');
select tests.row_count('MS01 [+] a person sees the departments they serve in, no others', $q$ select 1 from jsonb_array_elements(public.my_service(tests.org('org1')) -> 'departments') d where d ->> 'name' in ('Protocole', 'Finances', 'Social', 'Projet', 'Louange') $q$, 4);
select tests.row_count('MS02 [+] ushers get the four counts at once, without set-up', $q$ select 1 from jsonb_array_elements(public.my_service(tests.org('org1')) -> 'departments') d where d ->> 'name' = 'Protocole' and jsonb_array_length(d -> 'form' -> 'fields') = 4 and d -> 'form' ->> 'target' = 'attendance' $q$, 1);
select tests.affects('MS03 [+] an usher sends the counts', $q$ select public.service_send(tests.sm('protocole_t'), tests.sunday(), 'Premier culte', '{"men":"40","women":"65","children":"30","first_time":"4","hack":"1"}', 'RAS', null, '11111111-1111-4111-8111-111111111111') $q$, 1);
select tests.affects('MS04 [+] … the same report sent twice by the phone', $q$ select public.service_send(tests.sm('protocole_t'), tests.sunday(), 'Premier culte', '{"men":"40","women":"65","children":"30"}', null, null, '11111111-1111-4111-8111-111111111111') $q$, 1);
select tests.row_count('MS05 [+] … counts once, without the unknown answer', $q$ select 1 from public.service_reports where not (answers ? 'hack') and (answers ->> 'women')::int = 65 $q$, 1);
select tests.rejects('MS06 [-] an answer that is not a number', $q$ select public.service_send(tests.sm('protocole_t'), tests.sunday(), 'Autre culte', '{"men":"beaucoup","women":"1","children":"1"}', null, null, gen_random_uuid()) $q$, '23514');
select tests.rejects('MS07 [-] a missing count', $q$ select public.service_send(tests.sm('protocole_t'), tests.sunday(), 'Autre culte', '{"men":"3"}', null, null, gen_random_uuid()) $q$, '23514');
select tests.rejects('MS08 [-] a department the person does not serve in', $q$ select public.service_send(tests.sm('louange_t'), tests.sunday(), null, '{"team":"3"}', null, null, gen_random_uuid()) $q$);
select tests.rejects('MS09 [-] a report is not written directly', $q$ insert into public.service_reports (organization_id, ministry_id, branch_id, held_on, sent_by, sent_by_name, client_ref) values (tests.org('org1'), tests.sm('protocole_t'), tests.branch('B1'), current_date, tests.uid('member1'), 'x', gen_random_uuid()) $q$);
select tests.sees_nothing('MS10 [-] an usher still reads nothing of the attendance register', $q$ select 1 from public.attendance_sessions $q$);
select tests.login('delegate');
select tests.rejects('MS11 [-] a second count of the same service', $q$ select public.service_send(tests.sm('protocole_t'), tests.sunday(), 'premier CULTE', '{"men":"41","women":"65","children":"30"}', null, null, gen_random_uuid()) $q$, '23505');
select tests.login('org1_admin');
select tests.row_count('MS12 [+] the service in Cultes et présences is filled', $q$ select 1 from public.attendance_sessions where title = 'Premier culte' and count_men = 40 and count_women = 65 and count_children = 30 and count_first_time = 4 and status = 'open' $q$, 1);
select tests.login('member1');
select tests.rejects('MS13 [-] the sender does not approve', $q$ select public.service_decide(tests.sr('protocole_t'), 'approved', null) $q$);
select tests.login('delegate');
select tests.rejects('MS14 [-] a report is not sent back without a reason', $q$ select public.service_decide(tests.sr('protocole_t'), 'returned', ' ') $q$, '23514');
select tests.affects('MS15 [+] the department''s leader sends it back', $q$ select public.service_decide(tests.sr('protocole_t'), 'returned', 'Recomptez les enfants') $q$, 1);
select tests.login('member1');
select tests.row_count('MS16 [+] … the sender is told', $q$ select 1 from public.notifications where link = '/me/service' and body = 'Recomptez les enfants' $q$, 1);
select tests.affects('MS17 [+] … and corrects it, for another service', $q$ select public.service_send(tests.sm('protocole_t'), tests.sunday(), 'Deuxième culte', '{"men":"40","women":"65","children":"28"}', null, null, gen_random_uuid(), tests.sr('protocole_t')) $q$, 1);
select tests.login('org1_admin');
select tests.row_count('MS18 [+] … the first service is empty again, the second one filled', $q$ select 1 from public.attendance_sessions where (title = 'Premier culte' and count_men is null) or (title = 'Deuxième culte' and count_children = 28) $q$, 2);
select tests.affects('MS19 [+] the administrator approves', $q$ select public.service_decide(tests.sr('protocole_t'), 'approved', null) $q$, 1);
select tests.login('member1');
select tests.rejects('MS20 [-] an approved report is not changed', $q$ select public.service_send(tests.sm('protocole_t'), tests.sunday(), 'Deuxième culte', '{"men":"1","women":"1","children":"1"}', null, null, gen_random_uuid(), tests.sr('protocole_t')) $q$);

-- Offerings
select tests.rejects('MS21 [-] an offering without a second counter', $q$ select public.service_send(tests.sm('finances_t'), tests.sunday(), 'Premier culte', '{"lines":[{"category":"Dîme","currency":"USD","amount":"120.50"}]}', null, null, gen_random_uuid()) $q$, '23514');
select tests.rejects('MS22 [-] … or without an amount', $q$ select public.service_send(tests.sm('finances_t'), tests.sunday(), 'Premier culte', '{"lines":[{"category":"Dîme","currency":"USD","amount":"0"}]}', null, 'Témoin', gen_random_uuid()) $q$, '23514');
select tests.affects('MS23 [+] the counter sends the offering', $q$ select public.service_send(tests.sm('finances_t'), tests.sunday(), 'Premier culte', '{"lines":[{"category":"Dîme","currency":"USD","amount":"120.50"},{"category":"Offrande","currency":"CDF","amount":"85000"}]}', null, 'Témoin', gen_random_uuid()) $q$, 1);
select tests.sees_nothing('MS24 [-] … and still reads nothing of the journal', $q$ select 1 from public.fin_entries union all select 1 from public.fin_accounts $q$);
select tests.row_count('MS25 [+] … but follows their own report', $q$ select 1 from jsonb_array_elements(public.my_service(tests.org('org1')) -> 'reports') r where r ->> 'target' = 'offering' and r ->> 'state' = 'sent' $q$, 1);
select tests.rejects('MS26 [-] … sent only once', $q$ select public.service_send(tests.sm('finances_t'), tests.sunday(), 'Premier culte', '{"lines":[{"category":"Dîme","currency":"USD","amount":"120.50"}]}', null, 'Témoin', gen_random_uuid()) $q$, '23505');
select tests.login('delegate');
select tests.row_count('MS27 [-] the department''s leader without a finance role reads no amount', $q$ select 1 from public.service_reports where target = 'offering' $q$, 0);
select tests.row_count('MS28 [-] … in the week either', $q$ select 1 from jsonb_array_elements(public.service_week(tests.org('org1'), tests.sunday())) d, jsonb_array_elements(d -> 'reports') r where d ->> 'target' = 'offering' and jsonb_typeof(r -> 'answers') <> 'null' $q$, 0);
select tests.rejects('MS29 [-] nobody approves money here', $q$ select public.service_decide(tests.sr('finances_t'), 'approved', null) $q$);
select tests.login('invitee');
select tests.row_count('MS30 [+] finance finds two pending entries under the counter''s name', $q$ select 1 from public.fin_entries where status = 'pending' and entered_by = tests.uid('member1') and service_label = 'Premier culte' $q$, 2);
select tests.row_count('MS31 [+] … sees the amounts in the week', $q$ select 1 from jsonb_array_elements(public.service_week(tests.org('org1'), tests.sunday())) d, jsonb_array_elements(d -> 'reports') r where r -> 'answers' -> 'lines' -> 0 ->> 'amount' = '120.50' $q$, 1);
select tests.affects('MS32 [+] … and validates them', $q$ update public.fin_entries set status = 'validated' where status = 'pending' $q$, 2);
select tests.login('member1');
select tests.row_count('MS33 [+] the counter sees it is approved', $q$ select 1 from jsonb_array_elements(public.my_service(tests.org('org1')) -> 'reports') r where r ->> 'target' = 'offering' and r ->> 'state' = 'approved' $q$, 1);

-- Discreet departments, own questions
select tests.affects('MS34 [+] a social report', $q$ select public.service_send(tests.sm('social_t'), current_date, null, '{"families":"3"}', 'Mme Untel est malade', null, gen_random_uuid()) $q$, 1);
select tests.row_count('MS35 [+] … keeps numbers only: the note is dropped', $q$ select 1 from public.service_reports where ministry_id = tests.sm('social_t') and note is null $q$, 1);
select tests.rejects('MS36 [-] a member does not change the questions', $q$ select public.service_form_save(tests.sm('projet_t'), '[{"k":"a","t":"n","l":{"fr":"A"}}]', 'all') $q$);
select tests.login('org1_admin');
select tests.rejects('MS37 [-] no free text for a discreet department', $q$ select public.service_form_save(tests.sm('social_t'), '[{"k":"a","t":"t","l":{"fr":"Raconter"}}]', 'all') $q$, '23514');
select tests.rejects('MS38 [-] the attendance counts cannot be removed', $q$ select public.service_form_save(tests.sm('protocole_t'), '[{"k":"a","t":"n","l":{"fr":"A"}}]', 'all') $q$, '23514');
select tests.affects('MS39 [+] the administrator sets a department''s own questions, leaders only', $q$ select public.service_form_save(tests.sm('projet_t'), '[{"k":"etape","t":"t","l":{"fr":"Étape"},"r":true}]', 'leaders') $q$, 1);
select tests.login('member1');
select tests.row_count('MS40 [+] … an ordinary member no longer reports for it', $q$ select 1 from jsonb_array_elements(public.my_service(tests.org('org1')) -> 'departments') d where d ->> 'name' in ('Protocole', 'Finances', 'Social', 'Projet', 'Louange') $q$, 3);
select tests.login('org2_admin');
select tests.rejects('MS41 [-] another church reads nothing', $q$ select public.service_week(tests.org('org1'), current_date) $q$);
select tests.sees_nothing('MS42 [-] … at all', $q$ select 1 from public.service_reports union all select 1 from public.service_forms $q$);
select tests.anon();
select tests.rejects('MS43 [-] nor does a visitor', $q$ select public.my_service(tests.org('org1')) $q$);
rollback;
