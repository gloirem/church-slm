-- EYANO Church OS · Division 09, Communications & Engagement: acceptance tests.
-- org1_admin = organisation administrator (view, send, approve, manage); delegate = Communications Officer (view, send, manage);
-- overseer = senior pastor (view, approve); b1_admin / b2_admin = branch administrators (view, send, approve in their branch);
-- member1 = member with a login (person Member1, B1); rolemgr = a login with no person in org1; invitee = external Academy student (login only).

create function tests.comm_setup() returns void language plpgsql as $fn$
begin
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by) values
    (tests.org('org1'), tests.uid('delegate'), tests.role('communications_officer'), 'organization', null, tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('overseer'), tests.role('senior_pastor'), 'organization', null, tests.uid('org1_admin'));
  insert into public.academy_students (organization_id, external, first_name, last_name, email, branch_id, profile_id)
  select tests.org('org1'), true, 'Test', 'Externe', 'externe@example.test', tests.branch('B1'), tests.uid('invitee')
  where not exists (select 1 from public.academy_students s where s.organization_id = tests.org('org1') and s.profile_id = tests.uid('invitee'));
  insert into public.ministries (organization_id, code, name) values (tests.org('org1'), 'comm_test', 'Ministère test communication');
  insert into public.ministry_members (organization_id, ministry_id, person_id, role)
  select tests.org('org1'), m.id, tests.person('Member1'), 'leader' from public.ministries m where m.code = 'comm_test';
  insert into public.ministry_members (organization_id, ministry_id, person_id, role)
  select tests.org('org1'), m.id, tests.person('Alpha'), 'member' from public.ministries m where m.code = 'comm_test';
  insert into public.ministries (organization_id, code, name) values (tests.org('org1'), 'comm_other', 'Autre ministère');
  update public.persons set email = 'member1@example.test' where id = tests.person('Member1');
  update public.persons set email = 'alpha@example.test' where id = tests.person('Alpha');
end $fn$;
create function tests.cval(p_sql text) returns text language plpgsql security definer set search_path = '' as $$ declare v text; begin execute p_sql into v; return v; end $$;
create function tests.cexec(p_sql text) returns void language plpgsql security definer set search_path = '' as $$
begin perform set_config('app.comm_flow', 'on', true); execute p_sql; perform set_config('app.comm_flow', 'off', true); end $$;
create function tests.cmsg(p_subject text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.comm_messages where subject = p_subject $$;
grant execute on all functions in schema tests to anon, authenticated;

begin;
select tests.comm_setup();
commit;

\echo
\echo == CA. Settings
begin;
select tests.login('member1');
select tests.rejects('CA01 [-] a member does not change communication settings', $q$ select public.comm_save_settings(tests.org('org1'), 'SLM', null, null, null, false, 100) $q$);
select tests.login('delegate');
select tests.rejects('CA02 [-] e-mail is not switched on without a sender address and a site address', $q$
  select public.comm_save_settings(tests.org('org1'), 'Église test', null, null, null, true, 100) $q$, '23514');
select tests.rejects('CA03 [-] a site address must be https', $q$
  select public.comm_save_settings(tests.org('org1'), 'Église test', 'contact@eglise.test', null, 'http://eglise.test', true, 100) $q$, '23514');
select tests.affects('CA04 [+] the Communications Officer sets the sender and switches e-mail on', $q$
  select public.comm_save_settings(tests.org('org1'), 'Église test', 'Contact@Eglise.test', 'pasteur@eglise.test', 'https://eglise.test/', true, 100) $q$, 1);
select tests.row_count('CA05 [+] … stored in lower case, without the trailing slash', $q$
  select 1 from public.comm_settings where organization_id = tests.org('org1') and from_email = 'contact@eglise.test' and site_url = 'https://eglise.test' $q$, 1);
select tests.rejects('CA06 [-] settings are not written directly', $q$ update public.comm_settings set daily_email_cap = 5 $q$);
select tests.login('org2_admin');
select tests.sees_nothing('CA07 [-] another church does not see these settings', $q$ select 1 from public.comm_settings where organization_id = tests.org('org1') $q$);
commit;

\echo
\echo == CB. Consent
begin;
select tests.login('member1');
select tests.row_count('CB01 [+] a member sees the eight topics, none chosen yet', $q$
  select 1 from public.comm_my_preferences(tests.org('org1')) where not granted and channel = 'email' $q$, 8);
select tests.affects('CB02 [+] … opts in to announcements by e-mail', $q$ select public.comm_set_my_consent(tests.org('org1'), 'announcements', 'email', true) $q$, 1);
select tests.affects('CB03 [+] … opts in to Academy news too', $q$ select public.comm_set_my_consent(tests.org('org1'), 'academy', 'email', true) $q$, 1);
select tests.affects('CB04 [+] … and to the service rota', $q$ select public.comm_set_my_consent(tests.org('org1'), 'service', 'email', true) $q$, 1);
select public.comm_set_my_consent(tests.org('org1'), 'announcements', 'email', true);
select tests.row_count('CB05 [+] asking twice records nothing new', $q$ select 1 from public.comm_consents where person_id = tests.person('Member1') and topic = 'announcements' $q$, 1);
select tests.rejects('CB06 [-] SMS is not offered yet', $q$ select public.comm_set_my_consent(tests.org('org1'), 'announcements', 'sms', true) $q$, '23514');
select tests.rejects('CB07 [-] consent rows are not written directly', $q$
  insert into public.comm_consents (organization_id, person_id, topic, channel, status, captured_via, policy_version)
  values (tests.org('org1'), tests.person('Alpha'), 'events', 'email', 'granted', 'self_service', 'v1') $q$);
select public.comm_set_my_consent(tests.org('org1'), 'events', 'email', true);
select public.comm_set_my_consent(tests.org('org1'), 'events', 'email', false);
select tests.row_count('CB08 [+] withdrawing keeps the history: two rows, current answer no', $q$
  select 1 from public.comm_my_preferences(tests.org('org1')) where topic = 'events' and not granted
  and (select count(*) from public.comm_consents where person_id = tests.person('Member1') and topic = 'events') = 2 $q$, 1);
select tests.rejects('CB09 [-] a member does not record someone else''s consent', $q$
  select public.comm_record_consent(tests.person('Alpha'), 'announcements', 'email', true, 'paper_form') $q$);
select tests.login('b2_admin');
select tests.rejects('CB10 [-] a branch administrator without the manage right does not record paper consent', $q$
  select public.comm_record_consent(tests.person('Alpha'), 'announcements', 'email', true, 'paper_form') $q$);
select tests.login('delegate');
select tests.rejects('CB11 [-] a paper consent says how it was given', $q$
  select public.comm_record_consent(tests.person('Alpha'), 'announcements', 'email', true, 'self_service') $q$, '23514');
select tests.affects('CB12 [+] the officer records Alpha''s paper form', $q$
  select public.comm_record_consent(tests.person('Alpha'), 'announcements', 'email', true, 'paper_form') $q$, 1);
select tests.row_count('CB13 [+] … with the officer''s name and the policy version', $q$
  select 1 from public.comm_consents where person_id = tests.person('Alpha') and captured_via = 'paper_form' and recorded_by_name is not null and policy_version = 'v1' $q$, 1);
select tests.login('rolemgr');
select tests.rejects('CB14 [-] a login with no place in the church has no preferences to set', $q$
  select public.comm_set_my_consent(tests.org('org1'), 'announcements', 'email', true) $q$);
select tests.login('invitee');
select tests.affects('CB15 [+] an external Academy student opts in to Academy news on their login', $q$
  select public.comm_set_my_consent(tests.org('org1'), 'academy', 'email', true) $q$, 1);
select tests.row_count('CB16 [+] … recorded on the login, not on a person', $q$
  select 1 from public.comm_consents where profile_id = tests.uid('invitee') and person_id is null and topic = 'academy' $q$, 1);
select tests.login('org2_admin');
select tests.sees_nothing('CB17 [-] another church sees none of these consents', $q$ select 1 from public.comm_consents where organization_id = tests.org('org1') $q$);
commit;

\echo
\echo == CC. Messages and approval
begin;
select tests.login('member1');
select tests.rejects('CC01 [-] a member does not write to the whole church', $q$
  select public.comm_save_message(null, tests.org('org1'), 'church', null, null, null, null, null, 'announcements', 'Hack', 'Texte', array['in_app'], null, null) $q$);
select tests.login('delegate');
select tests.affects('CC02 [+] the officer drafts a church-wide message, in-app and e-mail', $q$
  select public.comm_save_message(null, tests.org('org1'), 'church', null, null, null, null, array['member', 'staff'], 'announcements', 'Culte de Noël',
    'Culte à 9 h.', array['in_app', 'email'], null, null) $q$, 1);
select tests.rejects('CC03 [-] a message is not changed directly', $q$ update public.comm_messages set subject = 'X' where id = tests.cmsg('Culte de Noël') $q$);
select tests.login('org1_admin');
select tests.sees_nothing('CC04 [-] a draft belongs to its author alone', $q$ select 1 from public.comm_messages where id = tests.cmsg('Culte de Noël') $q$);
select tests.login('delegate');
select tests.row_count('CC05 [+] submitting a church-wide message asks for approval', $q$ select 1 where public.comm_submit_message(tests.cmsg('Culte de Noël')) = 'submitted' $q$, 1);
select tests.rejects('CC06 [-] a submitted message is no longer edited', $q$
  select public.comm_save_message(tests.cmsg('Culte de Noël'), tests.org('org1'), 'church', null, null, null, null, null, 'announcements', 'Culte de Noël', 'Autre', array['in_app'], null, null) $q$, '23514');
select tests.login('b1_admin');
select tests.rejects('CC07 [-] a branch administrator does not approve a church-wide message', $q$ select public.comm_decide_message(tests.cmsg('Culte de Noël'), 'approved', null) $q$);
select tests.login('overseer');
select tests.rejects('CC08 [-] returning a message needs a reason', $q$ select public.comm_decide_message(tests.cmsg('Culte de Noël'), 'returned', ' ') $q$, '23514');
select tests.row_count('CC09 [+] the senior pastor returns it with a reason', $q$ select 1 where public.comm_decide_message(tests.cmsg('Culte de Noël'), 'returned', 'Ajoutez l''adresse') = 'returned' $q$, 1);
select tests.login('delegate');
select tests.affects('CC10 [+] the officer corrects the returned message', $q$
  select public.comm_save_message(tests.cmsg('Culte de Noël'), tests.org('org1'), 'church', null, null, null, null, array['member', 'staff'], 'announcements', 'Culte de Noël',
    'Culte à 9 h, avenue de la Paix.', array['in_app', 'email'], null, null) $q$, 1);
select public.comm_submit_message(tests.cmsg('Culte de Noël'));
select tests.login('overseer');
select tests.row_count('CC11 [+] the senior pastor approves: the message goes out at once', $q$ select 1 where public.comm_decide_message(tests.cmsg('Culte de Noël'), 'approved', null) = 'sent' $q$, 1);
select tests.row_count('CC12 [+] … every member and staff person of the church is a recipient (visitors are not)', $q$
  select 1 from public.comm_messages m where m.id = tests.cmsg('Culte de Noël') and m.recipients =
    (select count(*) from public.persons p where p.organization_id = tests.org('org1') and p.archived_at is null and p.person_type in ('member', 'staff')) $q$, 1);
select tests.row_count('CC13 [+] … Member1 (with a login) gets it in the inbox', $q$
  select 1 where tests.cval(format('select count(*) from public.notifications where profile_id = %L and message_id = %L', tests.uid('member1'), tests.cmsg('Culte de Noël')))::int = 1 $q$, 1);
select tests.row_count('CC14 [+] … Alpha (no login) is counted as "no login" for in-app', $q$
  select 1 from public.comm_deliveries where message_id = tests.cmsg('Culte de Noël') and person_id = tests.person('Alpha') and channel = 'in_app' and skip_reason = 'no_login' $q$, 1);
select tests.row_count('CC15 [+] … and the e-mails wait in the outbox', $q$
  select 1 from public.comm_deliveries where message_id = tests.cmsg('Culte de Noël') and person_id = tests.person('Member1') and channel = 'email' and status = 'queued' $q$, 1);
select tests.row_count('CC16 [+] … nobody of the B2 visitor kind was reached', $q$
  select 1 from public.comm_deliveries where message_id = tests.cmsg('Culte de Noël') and person_id = tests.person('Beta') $q$, 0);
select tests.login('member1');
select tests.row_count('CC17 [+] Member1 reads the message in the inbox', $q$ select 1 from public.notifications where message_id = tests.cmsg('Culte de Noël') $q$, 1);
select tests.sees_nothing('CC18 [-] … but not the outbox', $q$ select 1 from public.comm_deliveries where message_id = tests.cmsg('Culte de Noël') $q$);
select tests.login('b1_admin');
select tests.sees_nothing('CC19 [-] nobody reads another person''s inbox', $q$ select 1 from public.notifications where profile_id = tests.uid('member1') $q$);
select tests.affects('CC20 [+] a branch administrator drafts a message for branch B1', $q$
  select public.comm_save_message(null, tests.org('org1'), 'branch', tests.branch('B1'), null, null, null, array['member'], 'events', 'Réunion B1', 'Mardi 18 h.', array['in_app'], null, null) $q$, 1);
select public.comm_submit_message(tests.cmsg('Réunion B1'));
select tests.rejects('CC21 [-] nobody approves their own message', $q$ select public.comm_decide_message(tests.cmsg('Réunion B1'), 'approved', null) $q$);
select tests.rejects('CC22 [-] a branch administrator does not write to another branch', $q$
  select public.comm_save_message(null, tests.org('org1'), 'branch', tests.branch('B2'), null, null, null, null, 'events', 'Réunion B2', 'Texte', array['in_app'], null, null) $q$);
select tests.login('b2_admin');
select tests.rejects('CC23 [-] the B2 administrator does not approve a B1 message', $q$ select public.comm_decide_message(tests.cmsg('Réunion B1'), 'approved', null) $q$);
select tests.login('org1_admin');
select tests.row_count('CC24 [+] the organisation administrator approves the B1 message', $q$ select 1 where public.comm_decide_message(tests.cmsg('Réunion B1'), 'approved', null) = 'sent' $q$, 1);
select tests.row_count('CC25 [+] … only B1 members were reached', $q$
  select 1 from public.comm_deliveries d join public.persons p on p.id = d.person_id where d.message_id = tests.cmsg('Réunion B1') and p.primary_branch_id <> tests.branch('B1') $q$, 0);
select tests.login('b1_admin');
select tests.affects('CC26 [+] chosen people: a B1 administrator picks Beta of B2', $q$
  select public.comm_save_message(null, tests.org('org1'), 'people', null, null, null, null, null, 'events', 'Invitation Beta', 'Texte', array['in_app'], null, array[tests.person('Beta')]) $q$, 1);
select tests.rejects('CC27 [-] … but cannot submit a message to someone outside the branch', $q$ select public.comm_submit_message(tests.cmsg('Invitation Beta')) $q$);
select tests.affects('CC28 [+] the author cancels a draft', $q$ select public.comm_cancel_message(tests.cmsg('Invitation Beta')) $q$, 1);
select tests.rejects('CC29 [-] a cancelled message is not submitted', $q$ select public.comm_submit_message(tests.cmsg('Invitation Beta')) $q$, '23514');
select tests.login('delegate');
select tests.affects('CC30 [+] a message scheduled for later', $q$
  select public.comm_save_message(null, tests.org('org1'), 'church', null, null, null, null, null, 'events', 'Annonce programmée', 'Plus tard.', array['in_app'], now() + interval '2 days', null) $q$, 1);
select public.comm_submit_message(tests.cmsg('Annonce programmée'));
select tests.login('overseer');
select tests.row_count('CC31 [+] once approved it waits for its time', $q$ select 1 where public.comm_decide_message(tests.cmsg('Annonce programmée'), 'approved', null) = 'approved' $q$, 1);
select tests.row_count('CC32 [+] … nothing delivered yet', $q$ select 1 from public.notifications where message_id = tests.cmsg('Annonce programmée') $q$, 0);
select tests.cexec(format('update public.comm_messages set scheduled_for = now() - interval ''1 minute'' where id = %L', tests.cmsg('Annonce programmée')));
select tests.cexec('select app.comm_tick()');
select tests.row_count('CC33 [+] the scheduler sends it when its time comes', $q$ select 1 from public.comm_messages where id = tests.cmsg('Annonce programmée') and status = 'sent' $q$, 1);
select tests.rejects('CC34 [-] the scheduler is not callable by users', $q$ select app.comm_tick() $q$);
commit;

\echo
\echo == CD. Leaders write to their own people
begin;
select tests.login('member1');
select tests.affects('CD01 [+] a ministry leader drafts a message to the ministry', $q$
  select public.comm_save_message(null, tests.org('org1'), 'ministry', null, (select id from public.ministries where code = 'comm_test'), null, null, null,
    'ministries', 'Répétition', 'Samedi 15 h.', array['in_app', 'email'], null, null) $q$, 1);
select tests.row_count('CD02 [+] … and sends it without approval', $q$ select 1 where public.comm_submit_message(tests.cmsg('Répétition')) = 'sent' $q$, 1);
select tests.row_count('CD03 [+] … both members of the ministry are recipients', $q$ select 1 from public.comm_messages where id = tests.cmsg('Répétition') and recipients = 2 $q$, 1);
select tests.rejects('CD04 [-] … but not to a ministry they do not lead', $q$
  select public.comm_save_message(null, tests.org('org1'), 'ministry', null, (select id from public.ministries where code = 'comm_other'), null, null, null,
    'ministries', 'Pas à moi', 'Texte', array['in_app'], null, null) $q$);
commit;

\echo
\echo == CE. Automatic notices
begin;
select tests.cexec($q$ insert into public.attendance_sessions (organization_id, branch_id, title) values (tests.org('org1'), tests.branch('B1'), 'Culte comm test') $q$);
select tests.cexec($q$ insert into public.service_assignments (organization_id, branch_id, session_id, role, person_id)
  select tests.org('org1'), tests.branch('B1'), id, 'usher', tests.person('Member1') from public.attendance_sessions where title = 'Culte comm test' $q$);
select tests.row_count('CE01 [+] a rota assignment notifies the person in-app', $q$
  select 1 from public.notifications where profile_id = tests.uid('member1') and source_kind = 'service_assignment' $q$, 1);
select tests.row_count('CE02 [+] … and queues an e-mail (sent only with consent)', $q$
  select 1 from public.comm_deliveries where kind = 'notice' and person_id = tests.person('Member1') and topic = 'service' and status = 'queued' $q$, 1);
select tests.cexec($q$ insert into public.reading_encouragements (organization_id, branch_id, person_id, body) values (tests.org('org1'), tests.branch('B1'), tests.person('Member1'), 'Courage !') $q$);
select tests.row_count('CE03 [+] a reading encouragement is announced in-app, in neutral words', $q$
  select 1 from public.notifications where profile_id = tests.uid('member1') and source_kind = 'reading_encouragement' and body is null $q$, 1);
select tests.row_count('CE04 [+] … never by e-mail', $q$ select 1 from public.comm_deliveries where topic = 'reading' $q$, 0);
select tests.cexec($q$ insert into public.care_reminders (organization_id, branch_id, trigger, person_id, due_on, source_type, source_id, assigned_profile_id)
  values (tests.org('org1'), tests.branch('B1'), 'comm_test', tests.person('Alpha'), current_date, 'comm_test', gen_random_uuid(), tests.uid('b1_admin')) $q$);
select tests.row_count('CE05 [+] a follow-up assigned to staff appears in their inbox, without any pastoral detail', $q$
  select 1 from public.notifications where profile_id = tests.uid('b1_admin') and source_kind = 'care_reminder' and body is null and title not like '%Alpha%' $q$, 1);
select tests.row_count('CE06 [+] … and is never e-mailed', $q$ select 1 from public.comm_deliveries where profile_id = tests.uid('b1_admin') $q$, 0);
commit;

\echo
\echo == CF. Inbox
begin;
select tests.login('member1');
select tests.row_count('CF01 [+] the member marks everything as read', $q$ select 1 where public.comm_mark_read(null) >= 3 $q$, 1);
select tests.row_count('CF02 [+] … nothing unread remains', $q$ select 1 from public.notifications where read_at is null $q$, 0);
select tests.rejects('CF03 [-] notifications are not changed directly', $q$ update public.notifications set title = 'X' $q$);
select tests.login('b1_admin');
select tests.row_count('CF04 [+] marking as read never touches another person''s inbox', $q$
  select 1 where public.comm_mark_read(array(select id from public.notifications)) = 1 $q$, 1);
commit;

\echo
\echo == CG. Sending e-mail
begin;
select tests.row_count('CG01 [+] without the provider key nothing leaves: e-mails stay queued', $q$ select 1 where app.comm_dispatch() = 0 $q$, 1);
-- A stand-in for the Vault and for pg_net, as on the live database.
create schema if not exists vault;
create table if not exists vault.decrypted_secrets (name text, decrypted_secret text);
insert into vault.decrypted_secrets values ('resend_api_key', 're_test_key');
create schema if not exists net;
create table if not exists net.requests (id bigserial primary key, url text, body jsonb, headers jsonb);
create table if not exists net._http_response (id bigint, status_code integer, content text, timed_out boolean, error_msg text);
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000)
returns bigint language sql as $$ insert into net.requests (url, body, headers) values (url, body, headers) returning id $$;
grant usage on schema vault, net to public;
grant select on vault.decrypted_secrets to public;
grant all on net.requests, net._http_response to public;
grant usage on all sequences in schema net to public;
grant execute on function net.http_post(text, jsonb, jsonb, jsonb, integer) to public;
select tests.row_count('CG02 [+] with the key, consenting recipients with an address are sent', $q$ select 1 where (select sum(app.comm_dispatch()) from generate_series(1, 6)) = 3 $q$, 1);
select tests.row_count('CG03 [+] … Member1 (opted in, has an address) is being sent', $q$
  select 1 from public.comm_deliveries where message_id = tests.cmsg('Culte de Noël') and person_id = tests.person('Member1') and channel = 'email' and status = 'sending' $q$, 1);
select tests.row_count('CG04 [+] … Alpha''s paper consent counts', $q$
  select 1 from public.comm_deliveries where message_id = tests.cmsg('Culte de Noël') and person_id = tests.person('Alpha') and channel = 'email' and status = 'sending' $q$, 1);
select tests.row_count('CG05 [+] … the ministry message is skipped for want of consent', $q$
  select 1 from public.comm_deliveries where message_id = tests.cmsg('Répétition') and channel = 'email' and status = 'skipped' and skip_reason = 'no_consent' $q$, 2);
select tests.row_count('CG06 [+] … each e-mail names the church, carries the opt-out link and goes to Resend', $q$
  select 1 from net.requests where url = 'https://api.resend.com/emails' and body ->> 'from' = 'Église test <contact@eglise.test>'
  and body ->> 'text' like '%https://eglise.test/unsubscribe/%' and body -> 'headers' ->> 'List-Unsubscribe' like '<https://eglise.test/unsubscribe/%' and body ->> 'reply_to' = 'pasteur@eglise.test' $q$, 3);
select tests.row_count('CG07 [+] … the key travels only in the request header', $q$
  select 1 from net.requests where headers ->> 'Authorization' = 'Bearer re_test_key' and body::text not like '%re_test_key%' $q$, 3);
insert into net._http_response (id, status_code, content)
  select r.id, case when r.body -> 'to' ->> 0 = 'alpha@example.test' then 500 else 200 end, '{"id":"prov-' || r.id || '"}' from net.requests r;
select app.comm_collect();
select tests.row_count('CG08 [+] a 200 answer marks the e-mail sent with the provider''s reference', $q$
  select 1 from public.comm_deliveries where person_id = tests.person('Member1') and channel = 'email' and status = 'sent' and provider_ref like 'prov-%' $q$, 2);
select tests.row_count('CG09 [+] a provider error puts the e-mail back in the queue for later', $q$
  select 1 from public.comm_deliveries where person_id = tests.person('Alpha') and channel = 'email' and status = 'queued' and next_attempt_at > now() and last_error is not null $q$, 1);
select tests.anon();
select tests.row_count('CG10 [-] an unknown opt-out code changes nothing', $q$ select 1 where public.comm_unsubscribe('0123456789abcdef0123456789abcdef', false) ->> 'status' = 'not_found' $q$, 1);
commit;

begin;
-- Opt-out with the real code of Member1's e-mail.
select tests.cexec($q$ update public.comm_deliveries set unsubscribe_hash = encode(sha256(convert_to('aaaabbbbccccddddeeeeffff00001111', 'UTF8')), 'hex')
  where id = (select id from public.comm_deliveries where person_id = tests.person('Member1') and channel = 'email' and status = 'sent' and topic = 'announcements' limit 1) $q$);
select tests.anon();
select tests.row_count('CG11 [+] the opt-out link works without signing in', $q$
  select 1 where public.comm_unsubscribe('aaaabbbbccccddddeeeeffff00001111', false) ->> 'status' = 'done' $q$, 1);
select tests.login('member1');
select tests.row_count('CG12 [+] … the member''s announcements e-mails are now refused', $q$
  select 1 from public.comm_my_preferences(tests.org('org1')) where topic = 'announcements' and not granted $q$, 1);
select tests.row_count('CG13 [+] … recorded as an opt-out from the e-mail link', $q$
  select 1 from public.comm_consents where person_id = tests.person('Member1') and captured_via = 'email_link' and status = 'withdrawn' $q$, 1);
commit;

begin;
select tests.login('delegate');
select public.comm_save_settings(tests.org('org1'), 'Église test', 'contact@eglise.test', null, 'https://eglise.test', true, 1);
select tests.cexec($q$ update public.comm_deliveries set next_attempt_at = now() where status = 'queued' $q$);
select tests.row_count('CG14 [+] the church''s daily cap is respected', $q$ select 1 where tests.cval('select app.comm_dispatch()')::int = 0 $q$, 1);
select public.comm_save_settings(tests.org('org1'), 'Église test', 'contact@eglise.test', null, 'https://eglise.test', true, 100);
rollback;

\echo
\echo == CH. Invitation e-mails
begin;
select tests.login('org1_admin');
select tests.affects('CH01 [+] an administrator creates a staff invitation', $q$
  insert into public.invitations (organization_id, email, role_id, scope_type, branch_id, token_hash, invited_by)
  values (tests.org('org1'), 'nouveau@example.test', tests.role('branch_administrator'), 'branch', tests.branch('B1'),
          encode(sha256(convert_to('TokenDeTestPourInvitation_123', 'UTF8')), 'hex'), tests.uid('org1_admin')) $q$, 1);
select tests.rejects('CH02 [-] the link must be the invitation''s own', $q$
  select public.comm_email_invitation('staff', 'TokenDeTestPourInvitation_123', 'https://evil.test/fr/invitation/AutreToken_12345678901') $q$, '22023');
select tests.affects('CH03 [+] the inviter has the platform e-mail the link', $q$
  select public.comm_email_invitation('staff', 'TokenDeTestPourInvitation_123', 'https://eglise.test/fr/invitation/TokenDeTestPourInvitation_123') $q$, 1);
select tests.row_count('CH04 [+] … to the invited address, with the link in the text', $q$
  select 1 where tests.cval($s$select count(*) from public.comm_deliveries where kind = 'invitation' and to_email = 'nouveau@example.test' and body like '%/invitation/TokenDeTestPourInvitation_123%'$s$)::int = 1 $q$, 1);
select tests.row_count('CH04b [-] nobody reads a secret link in the queue', $q$ select 1 from public.comm_deliveries where kind = 'invitation' $q$, 0);
select tests.login('b1_admin');
select tests.rejects('CH05 [-] someone else holding the token cannot send it', $q$
  select public.comm_email_invitation('staff', 'TokenDeTestPourInvitation_123', 'https://eglise.test/fr/invitation/TokenDeTestPourInvitation_123') $q$);
select tests.rejects('CH06 [-] an unknown token sends nothing', $q$
  select public.comm_email_invitation('staff', 'TokenInconnu_000000000000', 'https://eglise.test/fr/invitation/TokenInconnu_000000000000') $q$);
select tests.login('org1_admin');
select tests.cexec('select app.comm_dispatch()');
insert into net._http_response (id, status_code, content)
  select tests.cval($s$select d.request_id from public.comm_deliveries d where d.kind = 'invitation' and d.status = 'sending'$s$)::bigint, 200, '{"id":"inv-1"}';
select tests.cexec('select app.comm_collect()');
select tests.row_count('CH07 [+] once sent, the address and the link are wiped from the outbox', $q$
  select 1 where tests.cval($s$select count(*) from public.comm_deliveries where kind = 'invitation' and status = 'sent' and to_email is null and body is null and link is null$s$)::int = 1 $q$, 1);
commit;

\echo
\echo == CI. Dashboard and isolation
begin;
select tests.login('org1_admin');
select tests.row_count('CI01 [+] the dashboard counts messages, deliveries and opt-ins', $q$
  select 1 from (select public.comm_dashboard(tests.org('org1')) d) x where (d ->> 'provider_ready')::boolean and (d -> 'opt_ins' ->> 'academy')::int >= 1
  and (d -> 'deliveries' ->> 'email:sent')::int >= 2 $q$, 1);
select tests.login('member1');
select tests.row_count('CI02 [-] a member has no dashboard', $q$ select 1 where public.comm_dashboard(tests.org('org1')) is null $q$, 1);
select tests.login('org2_admin');
select tests.row_count('CI03 [-] another church gets nothing', $q$ select 1 where public.comm_dashboard(tests.org('org1')) is null $q$, 1);
select tests.sees_nothing('CI04 [-] … and sees none of the messages', $q$ select 1 from public.comm_messages where organization_id = tests.org('org1') $q$);
select tests.sees_nothing('CI05 [-] … nor the outbox', $q$ select 1 from public.comm_deliveries where organization_id = tests.org('org1') $q$);
select tests.anon();
select tests.rejects('CI06 [-] visitors without an account cannot read the dashboard', $q$ select public.comm_dashboard(tests.org('org1')) $q$);
select tests.rejects('CI07 [-] … nor the outbox', $q$ select 1 from public.comm_deliveries $q$);
commit;
