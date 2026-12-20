-- EYANO Church OS · Division 14, evangelism extensions: missions, prayer, digital.
-- Uses tests.evangelism_setup() from evangelism.test.sql (same roles).

create function tests.mission(p_title text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.mission_projects where title = p_title $$;
create function tests.pcamp(p_title text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.prayer_campaigns where title = p_title $$;
create function tests.ecode(p_title text) returns text language sql stable security definer set search_path = '' as $$ select public_code from public.evangelism_campaigns where title = p_title $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == EF. Missions: preparation, safeguarding, approval, reports, money
begin;
select tests.evangelism_setup();
select tests.login('member1');
select tests.rejects('EF01 [-] a team member does not create a mission', $q$ insert into public.mission_projects (organization_id, branch_id, title, scope, destination, starts_on, ends_on) values (tests.org('org1'), tests.branch('B1'), 'Mission X', 'local', 'Village', current_date, current_date + 3) $q$);
select tests.login('b1_admin');
select tests.affects('EF02 [+] the coordinator records a host church', $q$ insert into public.mission_partners (organization_id, name, kind, city) values (tests.org('org1'), 'Église hôte test', 'host_church', 'Likasi') $q$, 1);
select tests.affects('EF03 [+] … and prepares a mission there', $q$ insert into public.mission_projects (organization_id, branch_id, title, scope, destination, host_partner_id, starts_on, ends_on)
  select tests.org('org1'), tests.branch('B1'), 'Mission Likasi', 'regional', 'Likasi', id, current_date, current_date + 5 from public.mission_partners where name = 'Église hôte test' $q$, 1);
select tests.rejects('EF04 [-] a mission starts as a draft', $q$ insert into public.mission_projects (organization_id, branch_id, title, scope, destination, starts_on, ends_on, status) values (tests.org('org1'), tests.branch('B1'), 'Mission Y', 'local', 'Village', current_date, current_date, 'approved') $q$, '23514');
select tests.rejects('EF05 [-] it is not submitted without its leader', $q$ select public.evangelism_submit('mission', tests.mission('Mission Likasi')) $q$, '23514');
update public.mission_projects set leader_person_id = tests.person('Member1') where title = 'Mission Likasi';
select tests.rejects('EF06 [-] … nor without its emergency plan', $q$ select public.evangelism_submit('mission', tests.mission('Mission Likasi')) $q$, '23514');
update public.mission_projects set emergency_plan = 'Hôpital de référence et numéro du responsable' where title = 'Mission Likasi';
select tests.rejects('EF07 [-] a minor does not join a mission not declared as involving minors', $q$ insert into public.mission_participants (organization_id, mission_id, person_id, is_minor, guardian_consent, guardian_name) values (tests.org('org1'), tests.mission('Mission Likasi'), tests.person('Beta'), true, true, 'Parent Beta') $q$, '23514');
update public.mission_projects set minors_involved = true where title = 'Mission Likasi';
select tests.rejects('EF08 [-] a minor needs a named guardian''s consent', $q$ insert into public.mission_participants (organization_id, mission_id, person_id, is_minor) values (tests.org('org1'), tests.mission('Mission Likasi'), tests.person('Beta'), true) $q$, '23514');
select tests.affects('EF09 [+] … with it, the minor joins', $q$ insert into public.mission_participants (organization_id, mission_id, person_id, is_minor, guardian_consent, guardian_name, emergency_contact) values (tests.org('org1'), tests.mission('Mission Likasi'), tests.person('Beta'), true, true, 'Parent Beta', '+243 000 000 010') $q$, 1);
select tests.affects('EF10 [+] the leader joins too', $q$ insert into public.mission_participants (organization_id, mission_id, person_id, role) values (tests.org('org1'), tests.mission('Mission Likasi'), tests.person('Member1'), 'leader') $q$, 1);
select tests.rejects('EF11 [-] with minors, the safeguarding arrangements are required', $q$ select public.evangelism_submit('mission', tests.mission('Mission Likasi')) $q$, '23514');
update public.mission_projects set safeguarding_note = 'Chambres séparées, deux adultes, accord écrit des parents' where title = 'Mission Likasi';
select tests.rejects('EF12 [-] … and at least one vetted adult', $q$ select public.evangelism_submit('mission', tests.mission('Mission Likasi')) $q$, '23514');
select tests.rejects('EF13 [-] a minor is never the vetted adult', $q$ update public.mission_participants set safeguarding_checked = true where person_id = tests.person('Beta') $q$, '23514');
update public.mission_participants set safeguarding_checked = true where person_id = tests.person('Member1');
select tests.affects('EF14 [+] now the mission is submitted', $q$ select public.evangelism_submit('mission', tests.mission('Mission Likasi')) $q$, 1);
select tests.rejects('EF15 [-] a submitted mission is not changed', $q$ update public.mission_projects set destination = 'Kambove' where title = 'Mission Likasi' $q$);
select tests.affects('EF16 [+] … but its team still is (the vetted adult leaves)', $q$ update public.mission_participants set safeguarding_checked = false where person_id = tests.person('Member1') $q$, 1);
select tests.login('overseer');
select tests.rejects('EF17 [-] the senior pastor cannot approve a mission that no longer meets the safeguards', $q$ select public.evangelism_decide('mission', tests.mission('Mission Likasi'), 'approved', null) $q$, '23514');
select tests.login('b1_admin');
update public.mission_participants set safeguarding_checked = true where person_id = tests.person('Member1');
select tests.login('overseer');
select tests.affects('EF18 [+] … once it does, it is approved', $q$ select public.evangelism_decide('mission', tests.mission('Mission Likasi'), 'approved', null) $q$, 1);
select tests.login('member1');
select tests.row_count('EF19 [+] a participant sees the mission', $q$ select 1 from public.mission_projects where title = 'Mission Likasi' $q$, 1);
select tests.row_count('EF19b [+] … and its approval history', $q$ select 1 from public.evangelism_approvals where object_id = tests.mission('Mission Likasi') $q$, 2);
select tests.row_count('EF20 [+] … and only their own line of the team', $q$ select 1 from public.mission_participants $q$, 1);
select tests.affects('EF21 [+] … and writes a field report', $q$ insert into public.mission_reports (organization_id, mission_id, kind, report_on, summary, people_reached) values (tests.org('org1'), tests.mission('Mission Likasi'), 'field', current_date, 'Culte en plein air et visites', 80) $q$, 1);
select tests.rejects('EF22 [-] a report is not changed afterwards', $q$ update public.mission_reports set people_reached = 800 $q$);
select tests.login('invitee');
select tests.sees_nothing('EF23 [-] a plain member does not see the mission or its team', $q$ select 1 from public.mission_projects union all select 1 from public.mission_participants union all select 1 from public.mission_reports $q$);
select tests.rejects('EF24 [-] … and does not report on it', $q$ insert into public.mission_reports (organization_id, mission_id, kind, report_on, summary) values (tests.org('org1'), tests.mission('Mission Likasi'), 'field', current_date, 'Rapport inventé') $q$);
select tests.login('b1_admin');
select tests.affects('EF25 [+] the coordinator asks finance for the travel', $q$ select public.mission_submit_request(tests.mission('Mission Likasi'), 'Transport', 'Agence de bus', 'USD', 120, null, 'Aller-retour de l''équipe pour la mission') $q$, 1);
select tests.row_count('EF26 [+] … the request is tied to the mission and shown to its coordinator', $q$ select 1 where jsonb_array_length(public.mission_summary(tests.mission('Mission Likasi')) -> 'requests') = 1
                                                                                                         and public.mission_summary(tests.mission('Mission Likasi')) -> 'requests' -> 0 ->> 'status' = 'in_progress' $q$, 1);
select tests.row_count('EF27 [+] the mission summary counts the team and the report', $q$ select 1 where (public.mission_summary(tests.mission('Mission Likasi')) ->> 'participants')::int = 2 and (public.mission_summary(tests.mission('Mission Likasi')) ->> 'reached')::int = 80 $q$, 1);
select tests.rejects('EF28 [-] closing the mission needs its evaluation', $q$ select public.evangelism_decide('mission', tests.mission('Mission Likasi'), 'completed', ' ') $q$, '23514');
select tests.affects('EF29 [+] the coordinator closes it with the evaluation', $q$ select public.evangelism_decide('mission', tests.mission('Mission Likasi'), 'completed', 'Bonne mission, revoir le transport') $q$, 1);
select tests.rejects('EF30 [-] the team of a closed mission is not changed', $q$ delete from public.mission_participants where person_id = tests.person('Beta') $q$, '23514');
select tests.row_count('EF30b [+] the coordinator reads the team''s names (without contact details)', $q$ select 1 from public.evangelism_person_names(tests.org('org1'), array[tests.person('Member1'), tests.person('Beta')]) $q$, 2);
select tests.row_count('EF30e [+] … and the church''s logins to choose a follow-up worker', $q$ select 1 from public.evangelism_workers(tests.org('org1')) where name = 'Test Worker' $q$, 1);
select tests.login('invitee');
select tests.row_count('EF30f [-] a plain member gets no list of logins', $q$ select 1 from public.evangelism_workers(tests.org('org1')) $q$, 0);
select tests.row_count('EF30c [-] a plain member reads no name', $q$ select 1 from public.evangelism_person_names(tests.org('org1'), array[tests.person('Member1')]) $q$, 0);
select tests.login('org2_admin');
select tests.row_count('EF30d [-] another church reads no name', $q$ select 1 from public.evangelism_person_names(tests.org('org1'), array[tests.person('Member1')]) $q$, 0);
select tests.sees_nothing('EF31 [-] another church sees no mission, partner, team or report', $q$ select 1 from public.mission_projects union all select 1 from public.mission_partners union all select 1 from public.mission_participants union all select 1 from public.mission_reports $q$);
rollback;

\echo
\echo == EG. Prayer campaigns
begin;
select tests.evangelism_setup();
select tests.login('member1');
select tests.rejects('EG01 [-] a member does not create a prayer campaign', $q$ insert into public.prayer_campaigns (organization_id, branch_id, title, starts_on, ends_on) values (tests.org('org1'), tests.branch('B1'), 'Prière X', current_date, current_date + 7) $q$);
select tests.login('b1_admin');
select tests.affects('EG02 [+] the coordinator opens one with its prayer points', $q$ insert into public.prayer_campaigns (organization_id, branch_id, campaign_id, title, starts_on, ends_on, schedule, prayer_points) values (tests.org('org1'), tests.branch('B1'), tests.ecamp('Campagne approuvée'), '21 jours de prière', current_date - 1, current_date + 20, 'Chaque matin 5h-6h', 'Pour le quartier Est') $q$, 1);
select tests.login('outsider');
select tests.row_count('EG03 [+] any member of the church sees it', $q$ select 1 from public.prayer_campaigns where title = '21 jours de prière' $q$, 1);
select tests.affects('EG04 [+] … and commits to pray', $q$ insert into public.prayer_commitments (organization_id, prayer_campaign_id, person_id, slot_on, slot_label) select tests.org('org1'), tests.pcamp('21 jours de prière'), p.id, current_date, '05:00' from public.persons p where p.profile_id = tests.uid('outsider') $q$, 1);
select tests.rejects('EG05 [-] … not for someone else', $q$ insert into public.prayer_commitments (organization_id, prayer_campaign_id, person_id, slot_on) values (tests.org('org1'), tests.pcamp('21 jours de prière'), tests.person('Member1'), current_date) $q$);
select tests.rejects('EG06 [-] … not outside the campaign''s dates', $q$ insert into public.prayer_commitments (organization_id, prayer_campaign_id, person_id, slot_on) select tests.org('org1'), tests.pcamp('21 jours de prière'), p.id, current_date + 60 from public.persons p where p.profile_id = tests.uid('outsider') $q$, '23514');
select tests.affects('EG07 [+] the member marks it prayed', $q$ update public.prayer_commitments set prayed = true where slot_on = current_date $q$, 1);
select tests.rejects('EG08 [-] … but cannot move it to another day', $q$ update public.prayer_commitments set slot_on = current_date + 1 $q$);
select tests.affects('EG09 [+] a member sends a private prayer request for the campaign (kept in pastoral care)', $q$ insert into public.prayer_requests (organization_id, branch_id, person_id, title, confidentiality, prayer_campaign_id) select tests.org('org1'), tests.branch('B1'), p.id, 'Pour ma famille', 'private', tests.pcamp('21 jours de prière') from public.persons p where p.profile_id = tests.uid('outsider') $q$, 1);
select tests.login('member1');
select tests.sees_nothing('EG10 [-] another member sees neither the commitment nor the request', $q$ select 1 from public.prayer_commitments union all select 1 from public.prayer_requests where prayer_campaign_id is not null $q$);
select tests.row_count('EG11 [+] … but the participation counts, without names', $q$ select 1 where (public.prayer_campaign_summary(tests.pcamp('21 jours de prière')) ->> 'prayed')::int = 1 and (public.prayer_campaign_summary(tests.pcamp('21 jours de prière')) ->> 'requests')::int = 1 $q$, 1);
select tests.login('b1_admin');
select tests.row_count('EG12 [+] the coordinator sees who committed (to organise the schedule)', $q$ select 1 from public.prayer_commitments $q$, 1);
select tests.sees_nothing('EG13 [-] … but not the private request', $q$ select 1 from public.prayer_requests where prayer_campaign_id is not null $q$);
select tests.affects('EG14 [+] the coordinator closes the campaign', $q$ update public.prayer_campaigns set status = 'closed' where title = '21 jours de prière' $q$, 1);
select tests.login('outsider');
select tests.rejects('EG15 [-] no new commitment on a closed campaign', $q$ insert into public.prayer_commitments (organization_id, prayer_campaign_id, person_id, slot_on) select tests.org('org1'), tests.pcamp('21 jours de prière'), p.id, current_date + 1 from public.persons p where p.profile_id = tests.uid('outsider') $q$, '23514');
select tests.login('org2_admin');
select tests.sees_nothing('EG16 [-] another church sees no prayer campaign', $q$ select 1 from public.prayer_campaigns union all select 1 from public.prayer_commitments $q$);
select tests.row_count('EG17 [-] … and gets no summary of it', $q$ select 1 where public.prayer_campaign_summary(tests.pcamp('21 jours de prière')) is null $q$, 1);
rollback;

\echo
\echo == EH. Digital: content library and the online response form
begin;
select tests.evangelism_setup();
select tests.login('b1_admin');
select tests.affects('EH01 [+] the coordinator adds a video to the library', $q$ insert into public.evangelism_resources (organization_id, title, kind, language, url) values (tests.org('org1'), 'Qui est Jésus ?', 'video', 'fr', 'https://example.test/video') $q$, 1);
select tests.rejects('EH02 [-] a resource link must be https', $q$ insert into public.evangelism_resources (organization_id, title, kind, url) values (tests.org('org1'), 'Lien', 'link', 'http://example.test') $q$, '23514');
select tests.login('invitee');
select tests.row_count('EH03 [+] members of the church see the library', $q$ select 1 from public.evangelism_resources $q$, 1);
select tests.rejects('EH04 [-] … but do not add to it', $q$ insert into public.evangelism_resources (organization_id, title, kind, url) values (tests.org('org1'), 'Autre', 'link', 'https://example.test/autre') $q$);
select tests.login('b1_admin');
select tests.rejects('EH05 [-] the online form opens only on an approved campaign', $q$ select public.evangelism_set_online_form(tests.ecamp('Campagne brouillon'), true) $q$, '23514');
select tests.affects('EH06 [+] the coordinator opens it on the approved one', $q$ select public.evangelism_set_online_form(tests.ecamp('Campagne approuvée'), true) $q$, 1);
select tests.row_count('EH07 [+] … which gets a public code', $q$ select 1 from public.evangelism_campaigns where title = 'Campagne approuvée' and public_code ~ '^[a-z0-9]{8}$' and online_form $q$, 1);
select tests.login('member1');
select tests.rejects('EH08 [-] a team member does not open or close the form', $q$ select public.evangelism_set_online_form(tests.ecamp('Campagne approuvée'), false) $q$);
select tests.anon();
select tests.row_count('EH09 [+] a visitor sees the open form', $q$ select 1 where (public.public_campaign_form('org1', tests.ecode('Campagne approuvée')) ->> 'open')::boolean $q$, 1);
select tests.row_count('EH10 [-] … not with a wrong code or another church', $q$ select 1 where public.public_campaign_form('org1', 'zzzzzzzz') is null and public.public_campaign_form('org2', tests.ecode('Campagne approuvée')) is null $q$, 1);
select tests.affects('EH11 [+] a visitor asks for prayer, without leaving a name', $q$ select public.submit_gospel_response('org1', tests.ecode('Campagne approuvée'), null, array['prayer'], false, null, null, null, 'fr', 'adult', 'Pour mon travail', 'facebook') $q$, 1);
select tests.affects('EH12 [+] a visitor asks to be contacted, with consent', $q$ select public.submit_gospel_response('org1', tests.ecode('Campagne approuvée'), 'Visiteur En Ligne', array['decision', 'follow_up'], true, '+243 000 000 020', null, 'whatsapp', 'fr', 'adult', null, 'website') $q$, 1);
select tests.rejects('EH13 [-] consent without any way to reach them is refused', $q$ select public.submit_gospel_response('org1', tests.ecode('Campagne approuvée'), 'Sans contact', array['follow_up'], true, null, null, null, 'fr', 'adult', null, null) $q$, '22023');
select tests.affects('EH14 [+] a minor''s answer is kept without follow-up or contact details', $q$ select public.submit_gospel_response('org1', tests.ecode('Campagne approuvée'), 'Jeune', array['follow_up'], true, '+243 000 000 021', null, 'phone', 'fr', 'minor', null, 'tiktok') $q$, 1);
select tests.affects('EH15 [+] a robot filling the hidden field is accepted silently, and nothing is kept', $q$ select public.submit_gospel_response('org1', tests.ecode('Campagne approuvée'), 'Robot', array['prayer'], false, null, null, null, null, 'adult', null, null, 'http://spam') $q$, 1);
select tests.rejects('EH16 [-] the same contact cannot flood the form', $q$ select public.submit_gospel_response('org1', tests.ecode('Campagne approuvée'), 'Visiteur En Ligne', array['follow_up'], true, '+243 000 000 020', null, 'whatsapp', 'fr', 'adult', null, 'website'),
                                                                              public.submit_gospel_response('org1', tests.ecode('Campagne approuvée'), 'Visiteur En Ligne', array['follow_up'], true, '+243 000 000 020', null, 'whatsapp', 'fr', 'adult', null, 'website') $q$, 'PT429');
select tests.rejects('EH17 [-] a visitor cannot read any response', $q$ select 1 from public.gospel_responses $q$);
select tests.rejects('EH18 [-] … nor write one directly', $q$ insert into public.gospel_responses (organization_id, branch_id, reference, requests, client_ref) values (tests.org('org1'), tests.branch('B1'), 'x', array['prayer'], gen_random_uuid()) $q$);
select tests.login('b1_admin');
select tests.row_count('EH19 [+] the coordinator sees the three online answers, marked as online', $q$ select 1 from public.gospel_responses where source = 'online' $q$, 3);
select tests.row_count('EH20 [+] … the minor''s without phone or follow-up', $q$ select 1 from public.gospel_responses where source = 'online' and age_band = 'minor' and phone is null and not consent_follow_up and follow_up_status is null $q$, 1);
select tests.row_count('EH21 [+] … the consenting adult waiting for a worker', $q$ select 1 from public.gospel_responses where source = 'online' and full_name = 'Visiteur En Ligne' and follow_up_status = 'awaiting_assignment' and due_on is not null $q$, 1);
select tests.affects('EH22 [+] a field response recorded by a coordinator stays a field response', $q$ insert into public.gospel_responses (organization_id, branch_id, reference, campaign_id, requests, client_ref, source, referral_source) values (tests.org('org1'), tests.branch('B1'), 'x', tests.ecamp('Campagne approuvée'), array['prayer'], gen_random_uuid(), 'online', 'facebook') $q$, 1);
select tests.row_count('EH23 [+] … (source forced to field)', $q$ select 1 from public.gospel_responses where source = 'online' $q$, 3);
select tests.login('overseer');
select tests.row_count('EH24 [+] the dashboard counts online answers by source', $q$ select 1 where (public.evangelism_dashboard(tests.org('org1'), extract(year from current_date)::int) ->> 'online')::int = 3
                                                                                   and (public.evangelism_dashboard(tests.org('org1'), extract(year from current_date)::int) -> 'by_source' ->> 'facebook')::int = 1 $q$, 1);
select tests.login('b1_admin');
select tests.affects('EH25 [+] the coordinator closes the form', $q$ select public.evangelism_set_online_form(tests.ecamp('Campagne approuvée'), false) $q$, 1);
select tests.anon();
select tests.rejects('EH26 [-] a closed form takes no answer', $q$ select public.submit_gospel_response('org1', tests.ecode('Campagne approuvée'), null, array['prayer'], false, null, null, null, 'fr', 'adult', null, null) $q$, '22023');
select tests.rejects('EH27 [-] a visitor does not open a form', $q$ select public.evangelism_set_online_form(tests.ecamp('Campagne approuvée'), true) $q$);
rollback;
