-- EYANO Church OS · Division 14, evangelism (core).
-- overseer = senior pastor (view, manage, approve, whole church); b1_admin = evangelism coordinator of B1;
-- b2_admin = evangelism coordinator of B2; org1_admin = sees counts only; member1 = in the evangelism team;
-- outsider = follow-up worker (a login, not in the team); invitee = a plain member.

create function tests.evangelism_setup() returns void language plpgsql as $fn$
declare m uuid;
begin
  insert into public.persons (organization_id, primary_branch_id, profile_id, person_type, first_name, last_name) values
    (tests.org('org1'), tests.branch('B1'), tests.uid('outsider'), 'member', 'Test', 'Worker');
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by) values
    (tests.org('org1'), tests.uid('b1_admin'), tests.role('evangelism_coordinator'), 'branch', tests.branch('B1'), tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('b2_admin'), tests.role('evangelism_coordinator'), 'branch', tests.branch('B2'), tests.uid('org1_admin'));
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by) values
    (tests.org('org1'), tests.uid('overseer'), tests.role('senior_pastor'), 'organization', tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('outsider'), tests.role('member'), 'organization', tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('invitee'), tests.role('member'), 'organization', tests.uid('org1_admin'));
  insert into public.ministries (organization_id, branch_id, code, name) values (tests.org('org1'), tests.branch('B1'), 'evang_t', 'Évangélisation test') returning id into m;
  insert into public.ministry_members (organization_id, ministry_id, person_id, role) values (tests.org('org1'), m, tests.person('Member1'), 'member');
  insert into public.fin_accounts (organization_id, branch_id, name, kind) values (tests.org('org1'), tests.branch('B1'), 'Caisse évangélisation', 'cash');
  insert into public.evangelism_strategies (organization_id, year, title, status) values (tests.org('org1'), 2027, 'Stratégie test', 'approved');
  insert into public.evangelism_campaigns (organization_id, branch_id, title, category, starts_on, ends_on, status)
  values (tests.org('org1'), tests.branch('B1'), 'Campagne approuvée', 'street', current_date - 10, current_date + 10, 'approved'),
         (tests.org('org1'), tests.branch('B1'), 'Campagne brouillon', 'door_to_door', current_date, current_date + 3, 'draft');
  insert into public.evangelism_assignments (organization_id, campaign_id, ministry_id)
  select tests.org('org1'), c.id, m from public.evangelism_campaigns c where c.title in ('Campagne approuvée', 'Campagne brouillon');
end $fn$;
create function tests.ecamp(p_title text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.evangelism_campaigns where title = p_title $$;
create function tests.eresp(p_place text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.gospel_responses where place = p_place $$;
create function tests.eexec(p_sql text) returns void language plpgsql security definer set search_path = '' as $$ begin execute p_sql; end $$;
create function tests.ecount(p_sql text) returns bigint language plpgsql security definer set search_path = '' as $$ declare n bigint; begin execute p_sql into n; return n; end $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == EA. Strategy, plans, campaigns and their approval
begin;
select tests.evangelism_setup();
select tests.login('org1_admin');
select tests.rejects('EA01 [-] the administrator (counts only) does not write the strategy', $q$ insert into public.evangelism_strategies (organization_id, year, title) values (tests.org('org1'), 2028, 'Stratégie 2028') $q$);
select tests.login('overseer');
select tests.affects('EA02 [+] the senior pastor drafts the 2028 strategy', $q$ insert into public.evangelism_strategies (organization_id, year, title, target_reached) values (tests.org('org1'), 2028, 'Stratégie 2028', 5000) $q$, 1);
select tests.rejects('EA03 [-] a strategy starts as a draft', $q$ insert into public.evangelism_strategies (organization_id, year, title, status) values (tests.org('org1'), 2029, 'Stratégie 2029', 'approved') $q$, '23514');
select tests.login('b1_admin');
select tests.rejects('EA04 [-] a branch coordinator does not write the church''s strategy', $q$ insert into public.evangelism_strategies (organization_id, year, title) values (tests.org('org1'), 2030, 'Stratégie 2030') $q$);
select tests.affects('EA05 [+] … but the branch''s quarterly plan', $q$ insert into public.evangelism_plans (organization_id, strategy_id, branch_id, period, title) select tests.org('org1'), id, tests.branch('B1'), 'q1', 'Plan T1 B1' from public.evangelism_strategies where year = 2027 $q$, 1);
select tests.affects('EA06 [+] … and a campaign with children involved', $q$ insert into public.evangelism_campaigns (organization_id, branch_id, title, category, starts_on, ends_on, minors_involved) values (tests.org('org1'), tests.branch('B1'), 'Campagne école', 'community', current_date, current_date + 2, true) $q$, 1);
select tests.rejects('EA07 [-] a campaign with minors is not submitted without its safeguarding arrangements', $q$ select public.evangelism_submit('campaign', tests.ecamp('Campagne école')) $q$, '23514');
update public.evangelism_campaigns set safeguarding_note = 'Toujours deux adultes, accord des parents' where title = 'Campagne école';
select tests.affects('EA08 [+] … with them, it is', $q$ select public.evangelism_submit('campaign', tests.ecamp('Campagne école')) $q$, 1);
select tests.rejects('EA09 [-] a submitted campaign is not changed', $q$ update public.evangelism_campaigns set title = 'Autre titre' where title = 'Campagne école' $q$);
select tests.rejects('EA10 [-] the coordinator does not approve it', $q$ select public.evangelism_decide('campaign', tests.ecamp('Campagne école'), 'approved', null) $q$);
select tests.login('overseer');
select tests.rejects('EA11 [-] returning it gives the reason', $q$ select public.evangelism_decide('campaign', tests.ecamp('Campagne école'), 'returned', '') $q$, '23514');
select tests.affects('EA12 [+] the senior pastor returns it', $q$ select public.evangelism_decide('campaign', tests.ecamp('Campagne école'), 'returned', 'Préciser le transport') $q$, 1);
select tests.login('b1_admin');
select tests.affects('EA13 [+] the coordinator corrects it', $q$ update public.evangelism_campaigns set logistics = 'Bus de l''église' where title = 'Campagne école' $q$, 1);
select tests.affects('EA14 [+] … and submits it again', $q$ select public.evangelism_submit('campaign', tests.ecamp('Campagne école')) $q$, 1);
select tests.login('overseer');
select tests.affects('EA15 [+] the senior pastor approves', $q$ select public.evangelism_decide('campaign', tests.ecamp('Campagne école'), 'approved', null) $q$, 1);
select tests.row_count('EA16 [+] the approval history is kept', $q$ select 1 from public.evangelism_approvals where object_id = tests.ecamp('Campagne école') $q$, 4);
select tests.rejects('EA17 [-] … and not rewritten', $q$ update public.evangelism_approvals set note = 'x' $q$);
select tests.login('b2_admin');
select tests.sees_nothing('EA18 [-] B2''s coordinator does not see B1''s campaigns', $q$ select 1 from public.evangelism_campaigns $q$);
select tests.login('org1_admin');
select tests.row_count('EA19 [+] the administrator sees the campaigns', $q$ select 1 from public.evangelism_campaigns $q$, 3);
select tests.login('org2_admin');
select tests.sees_nothing('EA20 [-] another church sees nothing', $q$ select 1 from public.evangelism_campaigns union all select 1 from public.evangelism_strategies $q$);
select tests.login('b1_admin');
select tests.rejects('EA21 [-] closing a campaign needs its evaluation', $q$ select public.evangelism_decide('campaign', tests.ecamp('Campagne école'), 'completed', '') $q$, '23514');
select tests.affects('EA22 [+] the coordinator closes it with its evaluation', $q$ select public.evangelism_decide('campaign', tests.ecamp('Campagne école'), 'completed', 'Bonne participation') $q$, 1);
rollback;

\echo
\echo == EB. Teams and the field
begin;
select tests.evangelism_setup();
select tests.login('b1_admin');
select tests.affects('EB01 [+] the coordinator adds a place to the campaign', $q$ insert into public.campaign_locations (organization_id, campaign_id, name) values (tests.org('org1'), tests.ecamp('Campagne approuvée'), 'Marché Mzee') $q$, 1);
select tests.login('member1');
select tests.row_count('EB02 [+] a team member sees the campaigns the team is sent to', $q$ select 1 from public.evangelism_campaigns $q$, 2);
select tests.row_count('EB02b [+] … listed as their field work', $q$ select 1 from public.evangelism_my_campaigns() $q$, 2);
select tests.affects('EB03 [+] … reports the day''s outreach', $q$ insert into public.outreach_activities (organization_id, campaign_id, activity_on, people_reached, prayers, decisions, client_ref)
  values (tests.org('org1'), tests.ecamp('Campagne approuvée'), current_date, 120, 14, 3, '00000000-0000-4000-8000-0000000000e1') $q$, 1);
select tests.affects('EB04 [+] … and the same report sent again after a lost connection is ignored', $q$ insert into public.outreach_activities (organization_id, campaign_id, activity_on, people_reached, client_ref)
  values (tests.org('org1'), tests.ecamp('Campagne approuvée'), current_date, 120, '00000000-0000-4000-8000-0000000000e1') on conflict (organization_id, client_ref) do nothing $q$, 0);
select tests.rejects('EB05 [-] not dated in the future', $q$ insert into public.outreach_activities (organization_id, campaign_id, activity_on, client_ref) values (tests.org('org1'), tests.ecamp('Campagne approuvée'), current_date + 1, gen_random_uuid()) $q$, '23514');
select tests.rejects('EB06 [-] nothing is reported on a campaign not yet approved', $q$ insert into public.outreach_activities (organization_id, campaign_id, activity_on, client_ref) values (tests.org('org1'), tests.ecamp('Campagne brouillon'), current_date, gen_random_uuid()) $q$, '23514');
select tests.rejects('EB07 [-] reports are not rewritten', $q$ update public.outreach_activities set people_reached = 999 $q$);
select tests.affects('EB08 [+] a team member writes the daily report', $q$ insert into public.campaign_reports (organization_id, campaign_id, kind, report_on, summary) values (tests.org('org1'), tests.ecamp('Campagne approuvée'), 'daily', current_date, 'Bonne journée au marché') $q$, 1);
select tests.login('invitee');
select tests.sees_nothing('EB09 [-] someone outside the team sees no campaign', $q$ select 1 from public.evangelism_campaigns union all select 1 from public.outreach_activities $q$);
select tests.rejects('EB10 [-] … and reports nothing', $q$ insert into public.outreach_activities (organization_id, campaign_id, activity_on, client_ref) values (tests.org('org1'), tests.ecamp('Campagne approuvée'), current_date, gen_random_uuid()) $q$);
rollback;

\echo
\echo == EC. Gospel responses and consent
begin;
select tests.evangelism_setup();
select tests.login('member1');
select tests.affects('EC01 [+] someone asks for prayer and leaves no name', $q$ insert into public.gospel_responses (organization_id, branch_id, campaign_id, requests, place, client_ref)
  values (tests.org('org1'), tests.branch('B1'), tests.ecamp('Campagne approuvée'), '{prayer}', 'Anonyme marché', gen_random_uuid()) $q$, 1);
select tests.row_count('EC02 [+] … numbered, with no follow-up since no consent', $q$ select 1 from public.gospel_responses where reference like 'GR-%-0001' and follow_up_status is null and full_name is null $q$, 1);
select tests.rejects('EC03 [-] a phone number is not kept without consent to follow-up', $q$ insert into public.gospel_responses (organization_id, branch_id, campaign_id, requests, phone, place, client_ref)
  values (tests.org('org1'), tests.branch('B1'), tests.ecamp('Campagne approuvée'), '{information}', '+243 000', 'Sans accord', gen_random_uuid()) $q$, '23514');
select tests.affects('EC04 [+] someone decides to follow Christ and agrees to be contacted', $q$ insert into public.gospel_responses (organization_id, branch_id, campaign_id, requests, full_name, phone, channel, consent_follow_up, place, client_ref)
  values (tests.org('org1'), tests.branch('B1'), tests.ecamp('Campagne approuvée'), '{decision,follow_up}', 'Jean Kabila', '+243 111', 'whatsapp', true, 'Avec accord', gen_random_uuid()) $q$, 1);
select tests.row_count('EC05 [+] … waiting for a worker, to contact within 3 days, recorded as a request (not as a convert)', $q$ select 1 from public.gospel_responses where place = 'Avec accord' and follow_up_status = 'awaiting_assignment' and due_on = responded_on + 3 and consent_at is not null and person_id is null $q$, 1);
select tests.rejects('EC06 [-] a minor''s contact details need a guardian''s consent', $q$ insert into public.gospel_responses (organization_id, branch_id, campaign_id, requests, phone, consent_follow_up, age_band, place, client_ref)
  values (tests.org('org1'), tests.branch('B1'), tests.ecamp('Campagne approuvée'), '{follow_up}', '+243 222', true, 'minor', 'Mineur', gen_random_uuid()) $q$, '23514');
select tests.rejects('EC07 [-] a response is not invented as "member" or anything else', $q$ insert into public.gospel_responses (organization_id, branch_id, campaign_id, requests, place, client_ref)
  values (tests.org('org1'), tests.branch('B1'), tests.ecamp('Campagne approuvée'), '{member}', 'Inventé', gen_random_uuid()) $q$, '23514');
select tests.row_count('EC08 [+] the team member sees the two responses they recorded', $q$ select 1 from public.gospel_responses $q$, 2);
select tests.affects('EC09 [-] … but does not move their follow-up', $q$ update public.gospel_responses set follow_up_status = 'connected' $q$, 0);
select tests.login('invitee');
select tests.sees_nothing('EC10 [-] another member sees no response', $q$ select 1 from public.gospel_responses $q$);
select tests.login('org1_admin');
select tests.sees_nothing('EC11 [-] the administrator sees no individual response', $q$ select 1 from public.gospel_responses $q$);
select tests.row_count('EC12 [+] … only the counts, with no name in them', $q$ select 1 from (select public.evangelism_dashboard(tests.org('org1'), extract(year from current_date)::int) d) x
  where (x.d ->> 'responses')::int = 2 and (x.d ->> 'consented')::int = 1 and (x.d ->> 'reached')::int = 0 and x.d::text not like '%Kabila%' and x.d::text not like '%+243%' $q$, 1);
select tests.login('b2_admin');
select tests.sees_nothing('EC13 [-] B2''s coordinator sees no B1 response', $q$ select 1 from public.gospel_responses $q$);
select tests.login('b1_admin');
select tests.row_count('EC14 [+] B1''s coordinator sees both', $q$ select 1 from public.gospel_responses $q$, 2);
select tests.row_count('EC15 [+] names and phones stay out of the audit log', $q$ select 1 where tests.ecount($s$select count(*) from public.audit_logs where table_name = 'gospel_responses' and (new_values ? 'full_name' or new_values ? 'phone')$s$) = 0
  and tests.ecount($s$select count(*) from public.audit_logs where table_name = 'gospel_responses'$s$) = 2 $q$, 1);
rollback;

\echo
\echo == ED. Follow-up, discipleship, joining a church, withdrawal
begin;
select tests.evangelism_setup();
select tests.login('member1');
insert into public.gospel_responses (organization_id, branch_id, campaign_id, requests, place, client_ref) values (tests.org('org1'), tests.branch('B1'), tests.ecamp('Campagne approuvée'), '{prayer}', 'Anonyme', gen_random_uuid());
insert into public.gospel_responses (organization_id, branch_id, campaign_id, requests, full_name, phone, channel, consent_follow_up, place, client_ref)
values (tests.org('org1'), tests.branch('B1'), tests.ecamp('Campagne approuvée'), '{decision,follow_up}', 'Jean Kabila', '+243 111', 'phone', true, 'Jean', gen_random_uuid()),
       (tests.org('org1'), tests.branch('B1'), tests.ecamp('Campagne approuvée'), '{follow_up}', 'Marie Ngoy', '+243 333', 'sms', true, 'Marie', gen_random_uuid());
select tests.login('b1_admin');
select tests.rejects('EDa [-] no worker is assigned without consent', $q$ select public.evangelism_assign(tests.eresp('Anonyme'), tests.person('Worker')) $q$, '23514');
select tests.rejects('EDb [-] a worker needs a login', $q$ select public.evangelism_assign(tests.eresp('Jean'), tests.person('Alpha')) $q$, '23514');
select tests.affects('ED01 [+] the coordinator assigns a follow-up worker', $q$ select public.evangelism_assign(tests.eresp('Jean'), tests.person('Worker')) $q$, 1);
select tests.affects('ED02 [+] … and another', $q$ select public.evangelism_assign(tests.eresp('Marie'), tests.person('Worker')) $q$, 1);
select tests.login('outsider');
select tests.row_count('ED03 [+] the worker sees only the people given to them', $q$ select 1 from public.gospel_responses $q$, 2);
select tests.affects('ED04 [+] a first call without answer', $q$ insert into public.follow_up_interactions (organization_id, response_id, kind, outcome) values (tests.org('org1'), tests.eresp('Jean'), 'attempt', 'Pas de réponse') $q$, 1);
select tests.row_count('ED05 [+] … first contact pending', $q$ select 1 from public.gospel_responses where place = 'Jean' and follow_up_status = 'first_contact_pending' $q$, 1);
select tests.affects('ED06 [+] then a call, with a visit planned', $q$ insert into public.follow_up_interactions (organization_id, response_id, kind, outcome, notes, next_on) values (tests.org('org1'), tests.eresp('Jean'), 'call', 'Joint, content', 'Souhaite étudier la Bible', current_date + 5) $q$, 1);
select tests.row_count('ED07 [+] … scheduled', $q$ select 1 from public.gospel_responses where place = 'Jean' and follow_up_status = 'scheduled' and due_on = current_date + 5 $q$, 1);
select tests.rejects('ED08 [-] a referral to discipleship needs the person''s consent', $q$ insert into public.discipleship_referrals (organization_id, response_id, target, consent_confirmed) values (tests.org('org1'), tests.eresp('Jean'), 'new_believers', false) $q$, '23514');
select tests.affects('ED09 [+] with it, the worker refers him to the new believers'' class', $q$ insert into public.discipleship_referrals (organization_id, response_id, target, target_label, consent_confirmed) values (tests.org('org1'), tests.eresp('Jean'), 'new_believers', 'Classe des nouveaux', true) $q$, 1);
select tests.affects('ED10 [+] … and marks the invitation', $q$ select public.evangelism_set_followup(tests.eresp('Jean'), 'discipleship_invited') $q$, 1);
select tests.affects('ED11 [+] Jean chooses to join the church at B1', $q$ select public.evangelism_connect(tests.eresp('Jean'), tests.branch('B1')) $q$, 1);
select tests.row_count('ED12 [+] … a visitor record now exists for him, and the follow-up says connected', $q$ select 1 where tests.ecount($s$select count(*) from public.persons where first_name = 'Jean' and last_name = 'Kabila' and person_type = 'visitor'$s$) = 1
  and exists (select 1 from public.gospel_responses where place = 'Jean' and follow_up_status = 'connected' and person_id is not null) $q$, 1);
select tests.rejects('ED13 [-] the worker does not set "connected" by hand', $q$ select public.evangelism_set_followup(tests.eresp('Marie'), 'connected') $q$, '23514');
select tests.affects('ED14 [+] Marie asks not to be contacted again', $q$ select public.evangelism_withdraw(tests.eresp('Marie')) $q$, 1);
select tests.row_count('ED15 [+] … her phone is erased and follow-up declined', $q$ select 1 from public.gospel_responses where place = 'Marie' and phone is null and channel is null and follow_up_status = 'declined' and consent_withdrawn_at is not null $q$, 1);
select tests.rejects('ED16 [-] … no further contact is recorded', $q$ insert into public.follow_up_interactions (organization_id, response_id, kind, outcome) values (tests.org('org1'), tests.eresp('Marie'), 'call', 'Rappel') $q$, '23514');
select tests.login('b1_admin');
select tests.rejects('ED17 [-] … and nobody is assigned to her again', $q$ select public.evangelism_assign(tests.eresp('Marie'), tests.person('Worker')) $q$, '23514');
select tests.login('invitee');
select tests.sees_nothing('ED18 [-] a member sees no follow-up notes', $q$ select 1 from public.follow_up_interactions union all select 1 from public.discipleship_referrals $q$);
select tests.login('org1_admin');
select tests.row_count('ED19 [+] the dashboard counts follow-up, discipleship, joining and withdrawal', $q$ select 1 from (select public.evangelism_dashboard(tests.org('org1'), extract(year from current_date)::int) d) x
  where (x.d ->> 'assigned')::int = 2 and (x.d ->> 'contacted')::int = 1 and (x.d ->> 'discipleship')::int = 1 and (x.d ->> 'connected')::int = 1 and (x.d ->> 'withdrawn')::int = 1 $q$, 1);
rollback;

\echo
\echo == EE. Overdue follow-up, money, retention
begin;
select tests.evangelism_setup();
select tests.login('member1');
insert into public.gospel_responses (organization_id, branch_id, campaign_id, requests, full_name, consent_follow_up, place, client_ref)
values (tests.org('org1'), tests.branch('B1'), tests.ecamp('Campagne approuvée'), '{follow_up}', 'Paul Ilunga', true, 'Paul', gen_random_uuid());
insert into public.gospel_responses (organization_id, branch_id, campaign_id, requests, full_name, responded_on, place, client_ref)
values (tests.org('org1'), tests.branch('B1'), tests.ecamp('Campagne approuvée'), '{prayer}', 'Ancien Nom', current_date - 400, 'Ancien', gen_random_uuid());
select tests.login('b1_admin');
select public.evangelism_assign(tests.eresp('Paul'), tests.person('Worker'));
select tests.eexec($s$select set_config('app.evangelism_flow', 'on', true)$s$);
select tests.eexec($s$update public.gospel_responses set due_on = current_date - 1 where place = 'Paul'$s$);
select tests.eexec($s$select set_config('app.evangelism_flow', 'off', true)$s$);
select tests.login('overseer');
select tests.row_count('EE01 [+] an overdue first contact shows on the coordinators'' dashboard', $q$ select 1 where (public.evangelism_dashboard(tests.org('org1'), extract(year from current_date)::int) ->> 'overdue')::int = 1 $q$, 1);
select tests.login('b1_admin');
select tests.rejects('EE02 [-] money is asked only for an approved campaign', $q$ select public.evangelism_submit_request(tests.ecamp('Campagne brouillon'), 'Sono', null, 'USD', 80, null, 'Location de sonorisation pour le marché') $q$, '23514');
select tests.affects('EE03 [+] the coordinator asks finance for the campaign''s sound system', $q$ select public.evangelism_submit_request(tests.ecamp('Campagne approuvée'), 'Sonorisation', 'Loueur', 'USD', 80, null, 'Location de sonorisation pour le marché') $q$, 1);
select tests.row_count('EE04 [+] … the request carries the campaign and follows finance''s circuit', $q$ select 1 where tests.ecount($s$select count(*) from public.fin_requests where campaign_id is not null and status = 'in_progress' and subject like '[Campagne approuvée]%'$s$) = 1 $q$, 1);
select tests.login('member1');
select tests.rejects('EE05 [-] a team member does not ask for money', $q$ select public.evangelism_submit_request(tests.ecamp('Campagne approuvée'), 'Eau', null, 'USD', 10, null, 'Eau pour l''équipe sur le terrain') $q$);
select tests.login('b1_admin');
select tests.rejects('EE05b [-] a coordinator of one branch does not set the church''s retention', $q$ select public.evangelism_save_settings(tests.org('org1'), 3, 12) $q$);
select tests.login('overseer');
select tests.affects('EE05c [+] the senior pastor keeps responses 12 months', $q$ select public.evangelism_save_settings(tests.org('org1'), 3, 12) $q$, 1);
select tests.login('org1_admin');
select tests.rejects('EE06 [-] the administrator does not purge responses', $q$ select public.evangelism_purge(tests.org('org1')) $q$);
select tests.login('overseer');
select tests.row_count('EE07 [+] after the retention period, old responses without follow-up lose their name', $q$ select 1 where public.evangelism_purge(tests.org('org1')) = 1 $q$, 1);
select tests.row_count('EE08 [+] … the count stays, the person does not', $q$ select 1 from public.gospel_responses where place is null and full_name is null and anonymised_at is not null $q$, 1);
select tests.row_count('EE09 [+] … and a follow-up in progress is left alone', $q$ select 1 from public.gospel_responses where full_name = 'Paul Ilunga' $q$, 1);
select tests.login('org2_admin');
select tests.sees_nothing('EE10 [-] another church sees no response, interaction or referral', $q$ select 1 from public.gospel_responses union all select 1 from public.follow_up_interactions union all select 1 from public.discipleship_referrals $q$);
select tests.row_count('EE11 [-] … and gets no dashboard of this church', $q$ select 1 where public.evangelism_dashboard(tests.org('org1'), 2027) is null $q$, 1);
rollback;
