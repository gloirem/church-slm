-- Evangelism, the rest of the church's tool. overseer = senior pastor, b1_admin and b2_admin = coordinators, member1 = in the team, outsider = worker, invitee = plain member.
\echo
\echo == EV. Evangelism tools
begin;
select tests.evangelism_setup();
select tests.login('b1_admin');
select tests.affects('EV01 [+] an outing to a hospital', $q$ insert into public.evangelism_campaigns (organization_id, branch_id, title, category, starts_on, ends_on) values (tests.org('org1'), tests.branch('B1'), 'Hôpital Mwangeji', 'hospital', current_date, current_date) $q$, 1);
select tests.rejects('EV02 [-] a draft is not postponed', $q$ select public.evangelism_postpone(tests.ecamp('Campagne brouillon'), 'Pluie') $q$, '23514');
select tests.rejects('EV03 [-] postponing gives the reason', $q$ select public.evangelism_postpone(tests.ecamp('Campagne approuvée'), '') $q$, '23514');
select tests.affects('EV04 [+] the approved outing is postponed', $q$ select public.evangelism_postpone(tests.ecamp('Campagne approuvée'), 'Pluie') $q$, 1);
select tests.rejects('EV05 [-] nothing is reported meanwhile', $q$ insert into public.outreach_activities (organization_id, campaign_id, activity_on, people_reached, client_ref) values (tests.org('org1'), tests.ecamp('Campagne approuvée'), current_date, 5, gen_random_uuid()) $q$, '23514');
select tests.rejects('EV06 [-] nor its details changed', $q$ update public.evangelism_campaigns set title = 'Autre' where title = 'Campagne approuvée' $q$);
select tests.rejects('EV07 [-] new dates are not in the past', $q$ select public.evangelism_reschedule(tests.ecamp('Campagne approuvée'), current_date - 3, current_date) $q$, '23514');
select tests.login('b2_admin');
select tests.rejects('EV08 [-] the coordinator of another branch does not reschedule it', $q$ select public.evangelism_reschedule(tests.ecamp('Campagne approuvée'), current_date, current_date + 2) $q$);
select tests.login('b1_admin');
select tests.affects('EV09 [+] new dates, and it is approved again', $q$ select public.evangelism_reschedule(tests.ecamp('Campagne approuvée'), current_date, current_date + 2) $q$, 1);
select tests.row_count('EV10 [+] … both are in its history', $q$ select 1 from public.evangelism_approvals where decision in ('postponed', 'rescheduled') $q$, 2);

select tests.login('member1');
select tests.rejects('EV11 [-] no more decisions than people reached', $q$ insert into public.outreach_activities (organization_id, campaign_id, activity_on, people_reached, decisions, client_ref) values (tests.org('org1'), tests.ecamp('Campagne approuvée'), current_date, 5, 6, gen_random_uuid()) $q$, '23514');
select tests.affects('EV12 [+] the results of the day', $q$ insert into public.outreach_activities (organization_id, campaign_id, activity_on, people_reached, decisions, reconciliations, tracts, bibles, testimony, cost, client_ref)
  values (tests.org('org1'), tests.ecamp('Campagne approuvée'), current_date, 80, 6, 2, 100, 4, 'Une famille réconciliée', 35, gen_random_uuid()) $q$, 1);
select tests.affects('EV13 [+] a person met: needs, age, reconciliation', $q$ insert into public.gospel_responses (organization_id, branch_id, campaign_id, responded_on, requests, full_name, phone, consent_follow_up, needs, sex, age_group, place, client_ref)
  values (tests.org('org1'), tests.branch('B1'), tests.ecamp('Campagne approuvée'), current_date - 10, '{reconciliation}', 'Jean Test', '+243 111', true, 'Travail', 'M', 'young', 'Suivi A', gen_random_uuid()) $q$, 1);
select tests.affects('EV14 [+] another, without consent', $q$ insert into public.gospel_responses (organization_id, branch_id, campaign_id, requests, place, client_ref) values (tests.org('org1'), tests.branch('B1'), tests.ecamp('Campagne approuvée'), '{churched}', 'Suivi B', gen_random_uuid()) $q$, 1);
select tests.row_count('EV15 [+] needs stay out of the audit log', $q$ select 1 where tests.ecount($s$ select count(*) from public.audit_logs where table_name = 'gospel_responses' and new_values ? 'needs' $s$) = 0 $q$, 1);
select tests.rejects('EV16 [-] whoever recorded the person does not tick the steps', $q$ select public.evangelism_step(tests.eresp('Suivi A'), 'call', current_date) $q$);

select tests.login('invitee');
select tests.rejects('EV16b [-] nor does anyone close, stop or register the follow-up of someone given to nobody', $q$ select public.evangelism_set_followup(tests.eresp('Suivi A'), 'closed') $q$);
select tests.rejects('EV16c [-] …', $q$ select public.evangelism_withdraw(tests.eresp('Suivi A')) $q$);
select tests.rejects('EV16d [-] …', $q$ select public.evangelism_connect(tests.eresp('Suivi A'), tests.branch('B1')) $q$);
select tests.login('b1_admin');
select tests.affects('EV17 [+] a worker is given', $q$ select public.evangelism_assign(tests.eresp('Suivi A'), tests.person('Worker')) $q$, 1);
select tests.login('outsider');
select tests.rejects('EV18 [-] a step is not before the meeting', $q$ select public.evangelism_step(tests.eresp('Suivi A'), 'call', current_date - 11) $q$, '23514');
select tests.affects('EV19 [+] the worker ticks the call', $q$ select public.evangelism_step(tests.eresp('Suivi A'), 'call', current_date - 8) $q$, 1);
select tests.row_count('EV20 [+] … contacted, next the visit, 7 days after the meeting', $q$ select 1 from public.gospel_responses where place = 'Suivi A' and follow_up_status = 'contacted' and due_on = responded_on + 7 $q$, 1);
select tests.affects('EV21 [+] a recorded visit ticks its step', $q$ insert into public.follow_up_interactions (organization_id, response_id, kind, happened_on, outcome) values (tests.org('org1'), tests.eresp('Suivi A'), 'visit', current_date - 2, 'Reçu chez lui') $q$, 1);
select tests.row_count('EV22 [+] …', $q$ select 1 from public.evangelism_steps where step = 'visit' and done_on = current_date - 2 $q$, 1);
select tests.affects('EV23 [+] the class begins', $q$ select public.evangelism_step(tests.eresp('Suivi A'), 'class', current_date) $q$, 1);
select tests.affects('EV24 [+] a step ticked by mistake is cleared', $q$ select public.evangelism_step(tests.eresp('Suivi A'), 'class', null) $q$, 1);
select tests.affects('EV25 [+] the person joins the church', $q$ select public.evangelism_connect(tests.eresp('Suivi A'), tests.branch('B1')) $q$, 1);
select tests.row_count('EV26 [+] … which ticks the last step', $q$ select 1 from public.evangelism_steps where step = 'joined' $q$, 1);
select tests.login('b1_admin');
select tests.rejects('EV27 [-] no step without consent', $q$ select public.evangelism_step(tests.eresp('Suivi B'), 'call', current_date) $q$, '23514');
select tests.login('invitee');
select tests.sees_nothing('EV28 [-] a member sees no step', $q$ select 1 from public.evangelism_steps $q$);

-- Team
select tests.login('b1_admin');
select tests.affects('EV29 [+] the team: the worker, from the members', $q$ insert into public.evangelism_team (organization_id, branch_id, person_id, name, role) values (tests.org('org1'), tests.branch('B1'), tests.person('Member1'), 'Test Member1', 'evangelist') $q$, 1);
select tests.affects('EV30 [+] … and someone who is not in the register', $q$ insert into public.evangelism_team (organization_id, branch_id, name, role, phone) values (tests.org('org1'), tests.branch('B1'), 'Maman Chantre', 'singer', '+243 1') $q$, 1);
select tests.row_count('EV31 [+] outings are counted from the teams sent', $q$ select 1 from public.evangelism_team_numbers(tests.org('org1'), extract(year from current_date)::int) where outings = 1 $q$, 1);
select tests.login('b2_admin');
select tests.rejects('EV32 [-] the coordinator of B2 does not touch the team of B1', $q$ insert into public.evangelism_team (organization_id, branch_id, name, role) values (tests.org('org1'), tests.branch('B1'), 'Intrus', 'other') $q$);
select tests.sees_nothing('EV33 [-] … nor sees it', $q$ select 1 from public.evangelism_team $q$);

-- Budget
select tests.rejects('EV34 [-] a branch coordinator does not set the church''s budget', $q$ insert into public.evangelism_budget_lines (organization_id, year, line, planned_usd) values (tests.org('org1'), 2027, 'transport', 500) $q$);
select tests.login('overseer');
select tests.affects('EV35 [+] whoever leads evangelism does', $q$ insert into public.evangelism_budget_lines (organization_id, year, line, planned_usd) values (tests.org('org1'), extract(year from current_date)::int, 'transport', 500) $q$, 1);
select tests.login('b1_admin');
select tests.affects('EV36 [+] transport is asked for the outing', $q$ select public.evangelism_submit_request(tests.ecamp('Campagne approuvée'), 'Transport de l''équipe', 'Chauffeur', 'USD', 80, current_date, 'Deux bus pour le quartier Joli Site', 'transport') $q$, 1);
select tests.affects('EV37 [+] tracts are asked without an outing', $q$ select public.evangelism_request_funds(tests.branch('B1'), 'literature', 'Tracts de l''année', null, 'USD', 120, null, 'Impression de cinq mille tracts') $q$, 1);
select tests.rejects('EV38 [-] the due date has not passed', $q$ select public.evangelism_request_funds(tests.branch('B1'), 'literature', 'Tracts de l''année', null, 'USD', 120, current_date - 1, 'Impression de cinq mille tracts') $q$, '23514');
select tests.rejects('EV39 [-] nor for another branch', $q$ select public.evangelism_request_funds(tests.branch('B2'), 'literature', 'Tracts de l''année', null, 'USD', 120, null, 'Impression de cinq mille tracts') $q$);
select tests.login('overseer');
select tests.row_count('EV40 [+] planned, requested, paid by line', $q$ select 1 from (select public.evangelism_budget(tests.org('org1'), extract(year from current_date)::int) b) x
  where b -> 'lines' @> '[{"line": "transport", "planned": 500, "requested": 80, "paid": 0}]' and b -> 'lines' @> '[{"line": "literature", "requested": 120}]' and jsonb_array_length(b -> 'requests') = 2 $q$, 1);
select tests.row_count('EV41 [+] the monthly report', $q$ select 1 from (select public.evangelism_report(tests.org('org1'), extract(year from current_date)::int) r) x, jsonb_array_elements(r -> 'months') m
  where (m ->> 'outings')::int = 1 and (m ->> 'reached')::int = 80 and (m ->> 'decisions')::int = 6 and (m ->> 'reconciliations')::int = 2 and (m ->> 'literature')::int = 104 and (m ->> 'spent_usd')::numeric = 35 and (m ->> 'joined')::int = 1 $q$, 1);
select tests.row_count('EV42 [-] … with no name in it', $q$ select 1 where public.evangelism_report(tests.org('org1'), extract(year from current_date)::int)::text not like '%Jean%' $q$, 1);
select tests.login('invitee');
select tests.row_count('EV43 [-] a member reads neither budget nor report', $q$ select 1 where public.evangelism_budget(tests.org('org1'), 2027) is null and public.evangelism_report(tests.org('org1'), 2027) is null $q$, 1);
select tests.login('org2_admin');
select tests.sees_nothing('EV44 [-] another church sees nothing', $q$ select 1 from public.evangelism_team union all select 1 from public.evangelism_steps union all select 1 from public.evangelism_budget_lines $q$);
rollback;
