-- The church's yearly calendar of activities and its link with finance. Fixtures as in finance_ops.test.sql:
-- b1_admin = branch administrator (events.manage in B1), b2_admin the same in B2, overseer = senior pastor (events.approve),
-- outsider = treasurer, invitee = finance officer, member1 = a member, org2_admin = another church.
create function tests.act(p_title text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.church_activities where title = p_title order by starts_on limit 1 $$;
create function tests.act_task(p_activity uuid, p_label text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.activity_tasks where activity_id = p_activity and label ilike p_label limit 1 $$;
create function tests.act_line(p_label text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.activity_lines where label = p_label limit 1 $$;
grant execute on all functions in schema tests to anon, authenticated;
\echo
\echo == AK. Activities calendar
begin;
select tests.finops_setup();
select tests.login('b1_admin');
select tests.affects('AK01 [+] a branch administrator adds an activity', $q$ select public.act_save(null, tests.branch('B1'),
  jsonb_build_object('title', 'Retraite', 'category', 'retraite', 'starts_on', current_date + 100, 'ends_on', current_date + 103, 'expected', '80',
    'speakers', jsonb_build_array(jsonb_build_object('name', 'Samson', 'from_on', current_date + 100, 'to_on', current_date + 101), jsonb_build_object('name', 'Damas')))) $q$, 1);
select tests.row_count('AK02 [+] … with the 9 usual actions, dated from the first or the last day', $q$ select 1 from public.activity_tasks t join public.church_activities a on a.id = t.activity_id
  where (t.label like 'Valider les dates%' and t.due_on = a.starts_on - 90) or (t.label like 'Faire le bilan%' and t.due_on = a.ends_on + 14) or t.label like 'Remettre%' or t.label like 'Confirmer%' or t.label like 'Introduire%'
     or t.label like 'Réserver%' or t.label like 'Lancer%' or t.label like 'Arrêter%' or t.label like 'Vérifier%' $q$, 9);
select tests.affects('AK03 [+] an activity that is close', $q$ select public.act_save(null, tests.branch('B1'), jsonb_build_object('title', 'Montée', 'category', 'culte', 'starts_on', current_date + 10)) $q$, 1);
select tests.row_count('AK04 [+] … has no action due before today', $q$ select 1 from public.activity_tasks where activity_id = tests.act('Montée') and due_on < current_date $q$, 0);
select tests.rejects('AK05 [-] the end is not before the start', $q$ select public.act_save(null, tests.branch('B1'), jsonb_build_object('title', 'Faux', 'category', 'culte', 'starts_on', current_date + 5, 'ends_on', current_date)) $q$, '23514');
select tests.rejects('AK06 [-] a speaker''s period stays inside the activity', $q$ select public.act_save(null, tests.branch('B1'), jsonb_build_object('title', 'Faux', 'category', 'culte', 'starts_on', current_date + 5,
  'speakers', jsonb_build_array(jsonb_build_object('name', 'X', 'from_on', current_date + 6)))) $q$, '22023');
select tests.rejects('AK07 [-] not in another branch', $q$ select public.act_save(null, tests.branch('B2'), jsonb_build_object('title', 'Ailleurs', 'category', 'culte', 'starts_on', current_date + 5)) $q$);
select tests.affects('AK08 [+] an action is ticked', $q$ select public.act_task_done(tests.act_task(tests.act('Retraite'), 'Valider les dates%'), true) $q$, 1);
select tests.affects('AK09 [+] the retreat moves ten days later', $q$ select public.act_save(tests.act('Retraite'), null, jsonb_build_object('title', 'Retraite', 'category', 'retraite', 'starts_on', current_date + 110, 'ends_on', current_date + 113,
  'speakers', jsonb_build_array(jsonb_build_object('name', 'Samson', 'from_on', current_date + 100, 'to_on', current_date + 101), jsonb_build_object('name', 'Damas')))) $q$, 1);
select tests.row_count('AK10 [+] … actions not done and the speaker''s period follow, a finished action keeps its date', $q$ select 1 where
  (select due_on from public.activity_tasks where id = tests.act_task(tests.act('Retraite'), 'Confirmer%')) = current_date + 50
  and (select due_on from public.activity_tasks where id = tests.act_task(tests.act('Retraite'), 'Valider%')) = current_date + 10
  and (select from_on from public.activity_speakers where name = 'Samson') = current_date + 110 $q$, 1);
select tests.affects('AK11 [+] a budget line', $q$ select public.act_line_save(tests.act('Retraite'), null, 'out', 'Transport', 400) $q$, 1);
select tests.affects('AK12 [+] another', $q$ select public.act_line_save(tests.act('Retraite'), null, 'out', 'Repas', 250.5) $q$, 1);
select tests.affects('AK13 [+] an expected contribution', $q$ select public.act_line_save(tests.act('Retraite'), null, 'in', 'Participations', 200) $q$, 1);
select tests.rejects('AK14 [-] no negative amount', $q$ select public.act_line_save(tests.act('Retraite'), null, 'out', 'Rien', -5) $q$, '23514');
select tests.rejects('AK15 [-] nothing is written directly', $q$ update public.church_activities set title = 'X' $q$);
select tests.rejects('AK16 [-] … nor lines', $q$ insert into public.activity_lines (organization_id, activity_id, direction, label, amount) select organization_id, id, 'out', 'X', 1 from public.church_activities $q$);
select tests.row_count('AK17 [+] the budget sees 650.50 out and 200 in', $q$ select 1 from public.act_budget(tests.org('org1'), extract(year from current_date + 110)::int) where title = 'Retraite' and expense = 650.5 and income = 200 $q$, 1);
select tests.rejects('AK18 [-] no closing before it starts', $q$ select public.act_results(tests.act('Retraite'), null, 'done') $q$, '23514');
select tests.row_count('AK19 [+] the history says who did what', $q$ select 1 from public.activity_log where action in ('added', 'changed', 'task_done', 'line_added') $q$, 7);
select tests.affects('AK20 [+] an action is added', $q$ select public.act_task_save(tests.act('Montée'), null, 'Prévoir les chants', 'Chorale', current_date + 5) $q$, 1);
select tests.affects('AK21 [+] … and removed', $q$ select public.act_task_remove(tests.act_task(tests.act('Montée'), 'Prévoir les chants')) $q$, 1);
select tests.affects('AK22 [+] a line is corrected', $q$ select public.act_line_save(tests.act('Retraite'), tests.act_line('Repas'), 'out', 'Repas', 300) $q$, 1);
select tests.affects('AK23 [+] … and removed', $q$ select public.act_line_remove(tests.act_line('Participations')) $q$, 1);

-- Finance
select tests.affects('AK24 [+] the coordinator asks for the advance', $q$ select public.act_request_funds(tests.act('Retraite'), tests.account('Caisse test'), 'USD', 400, current_date + 65, 'Avance Retraite', 'Transport des participants à la retraite') $q$, 1);
select tests.row_count('AK25 [+] … the request follows the usual circuit under "Programmes spéciaux"', $q$ select 1 from public.act_finance(tests.org('org1')) where activity_id = tests.act('Retraite') and usd = 400 and status = 'in_progress' $q$, 1);
select tests.row_count('AK26 [+] … and the matching action is ticked with its number', $q$ select 1 from public.activity_tasks where activity_id = tests.act('Retraite') and label like 'Introduire%' and done_on = current_date and reference like 'DD-%' $q$, 1);
select tests.rejects('AK27 [-] an activity with a request is not deleted', $q$ select public.act_remove(tests.act('Retraite')) $q$, '23514');
select tests.affects('AK28 [+] an activity without one is', $q$ select public.act_remove(tests.act('Montée')) $q$, 1);
select tests.login('b2_admin');
select tests.rejects('AK29 [-] another branch cannot change it', $q$ select public.act_task_done(tests.act_task(tests.act('Retraite'), 'Confirmer%'), true) $q$);
select tests.login('outsider');
select tests.row_count('AK30 [+] the treasurer sees the activities'' budget', $q$ select 1 from public.act_budget(tests.org('org1'), extract(year from current_date + 110)::int) where title = 'Retraite' $q$, 1);
select tests.rejects('AK31 [-] … but does not run the calendar', $q$ select public.act_line_save(tests.act('Retraite'), null, 'out', 'X', 1) $q$);
select tests.login('member1');
select tests.sees_nothing('AK32 [-] a member sees no activity sheet', $q$ select 1 from public.church_activities union all select 1 from public.activity_lines union all select 1 from public.activity_tasks union all select 1 from public.activity_log union all select 1 from public.activity_speakers $q$);
select tests.sees_nothing('AK33 [-] … no money', $q$ select 1 from public.act_finance(tests.org('org1')) $q$);
select tests.sees_nothing('AK34 [-] … no budget', $q$ select 1 from public.act_budget(tests.org('org1'), extract(year from current_date + 110)::int) $q$);
select tests.rejects('AK35 [-] … and asks for nothing', $q$ select public.act_request_funds(tests.act('Retraite'), tests.account('Caisse test'), 'USD', 40, null, 'Avance', 'Transport des participants à la retraite') $q$);
select tests.login('org2_admin');
select tests.sees_nothing('AK36 [-] another church sees nothing', $q$ select 1 from public.church_activities where organization_id = tests.org('org1') union all select 1 from public.act_budget(tests.org('org1'), extract(year from current_date + 110)::int) x union all select 1 from public.act_finance(tests.org('org1')) $q$);
select tests.anon();
select tests.rejects('AK37 [-] a visitor reads nothing', $q$ select 1 from public.church_activities $q$);
select tests.rejects('AK38 [-] a visitor calls nothing', $q$ select public.act_budget(tests.org('org1'), 2027) $q$);

-- The year
select tests.owner();
insert into public.church_activities (organization_id, branch_id, title, category, starts_on, ends_on, proposed) values
  (tests.org('org1'), tests.branch('B1'), 'Vieille', 'priere', make_date(2020, 2, 3), make_date(2020, 2, 5), true), (tests.org('org1'), tests.branch('B1'), 'Annulée', 'priere', make_date(2020, 5, 3), make_date(2020, 5, 5), false);
update public.church_activities set status = 'cancelled' where title = 'Annulée';
insert into public.activity_lines (organization_id, activity_id, direction, label, amount) values (tests.org('org1'), tests.act('Vieille'), 'out', 'Sono', 90);
select tests.login('b1_admin');
select tests.rejects('AK39 [-] the coordinator does not validate the calendar', $q$ select public.act_validate_year(tests.org('org1'), 2020) $q$);
select tests.login('overseer');
select tests.affects('AK40 [+] the pastor does', $q$ select public.act_validate_year(tests.org('org1'), 2020) $q$, 1);
select tests.login('b1_admin');
select tests.row_count('AK41 [+] nothing is a proposal any more', $q$ select 1 from public.church_activities where proposed $q$, 0);
select tests.affects('AK42 [+] the empty year takes last year''s calendar', $q$ select public.act_copy_year(tests.org('org1'), 2021) $q$, 1);
select tests.row_count('AK43 [+] … one year later, proposed, to be confirmed, with its budget; the cancelled one stays behind', $q$ select 1 from public.church_activities a where extract(year from a.starts_on) = 2021 and a.starts_on = make_date(2021, 2, 3)
  and a.proposed and a.dates_to_confirm and (select sum(amount) from public.activity_lines where activity_id = a.id) = 90 and (select count(*) from public.activity_tasks where activity_id = a.id) = 9 $q$, 1);
select tests.rejects('AK44 [-] not twice', $q$ select public.act_copy_year(tests.org('org1'), 2021) $q$, '23514');
select tests.affects('AK45 [+] what is over is closed at once', $q$ select public.act_close_past(tests.org('org1'), 2020) $q$, 1);
select tests.row_count('AK46 [+] … the cancelled one stays cancelled', $q$ select 1 from public.church_activities where extract(year from starts_on) = 2020 and ((title = 'Vieille' and status = 'done') or (title = 'Annulée' and status = 'cancelled')) $q$, 2);
select tests.affects('AK47 [+] the results are written afterwards', $q$ select public.act_results(tests.act('Vieille'), '{"participants": "120", "new": "7", "cost": "85.5", "good": "Belle affluence"}', null) $q$, 1);
select tests.affects('AK48 [+] and it can be reopened', $q$ select public.act_results(tests.act('Vieille'), null, 'planned') $q$, 1);
select tests.row_count('AK49 [+] … keeping its results', $q$ select 1 from public.church_activities where title = 'Vieille' and extract(year from starts_on) = 2020 and status = 'planned' and result_participants = 120 and result_cost = 85.5 and closed_on is null $q$, 1);
rollback;
