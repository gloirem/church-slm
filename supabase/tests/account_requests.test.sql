-- CHURCH OS · "Créer mon compte". Alpha is an active member of B1.
create function tests.ask_account(p_first text, p_last text, p_phone text) returns text
language sql as $$ select public.request_account('org1', jsonb_build_object('first_name', p_first, 'last_name', p_last, 'phone', p_phone)) $$;
create function tests.account_row(p_first text) returns jsonb
language sql as $$ select r from jsonb_array_elements(public.account_requests_waiting(tests.org('org1'))) r where r ->> 'first_name' = p_first limit 1 $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == AR. Account requests
begin;
select tests.membership_setup();
update public.persons set phone = '+243 991 000 111', first_name = 'Alpha', last_name = 'Mukendi', profile_id = null where id = tests.person('Alpha');
create temp table who as select id from public.persons where phone = '+243 991 000 111'; grant select on who to anon, authenticated;
select tests.anon();
select tests.affects('AR01 [+] a member asks for an account', $q$ select tests.ask_account('Alpha', 'Mukendi', '0991 000 111') $q$, 1);
select tests.row_count('AR02 [+] an unknown person gets the same answer', $q$ select 1 where tests.ask_account('Inconnu', 'Personne', '+260 97 123 4567') = 'sent' and tests.ask_account('Alpha', 'Mukendi', '+243991000111') = 'sent' $q$, 1);
select tests.rejects('AR03 [-] a wrong number is refused', $q$ select tests.ask_account('Alpha', 'Mukendi', '12') $q$, '22023');
select tests.rejects('AR04 [-] a name with a tag is refused', $q$ select tests.ask_account('<b>x', 'Mukendi', '0991000111') $q$, '22023');
select tests.rejects('AR05 [-] an unknown church is refused', $q$ select public.request_account('nowhere', '{"first_name":"Alpha","last_name":"Mukendi","phone":"0991000111"}') $q$, '22023');
select tests.rejects('AR06 [-] a visitor cannot list the requests', $q$ select public.account_requests_waiting(tests.org('org1')) $q$);
select tests.rejects('AR07 [-] … nor read the table', $q$ select 1 from public.account_requests $q$);
select tests.rejects('AR08 [-] … nor mark one', $q$ select public.mark_account_request(gen_random_uuid(), true) $q$);
select tests.owner();
select tests.row_count('AR09 [+] one request for Alpha, and no account was created', $q$ select 1 from public.account_requests where phone = '243991000111' and not exists (select 1 from public.login_phones where phone = '243991000111') $q$, 1);

select tests.login('b1_admin');
select tests.row_count('AR10 [+] the office sees Alpha''s record', $q$ select 1 where tests.account_row('Alpha') #>> '{person,id}' = (select id::text from who) $q$, 1);
select tests.row_count('AR11 [+] the to-do list counts it', $q$ select 1 where (public.my_todo(tests.org('org1')) ->> 'applications')::int >= 1 $q$, 1);
select tests.login('b2_admin');
select tests.row_count('AR12 [-] another local church does not see it', $q$ select 1 where tests.account_row('Alpha') is not null $q$, 0);
select tests.login('member1');
select tests.row_count('AR13 [-] a member sees none', $q$ select 1 from jsonb_array_elements(public.account_requests_waiting(tests.org('org1'))) $q$, 0);
select tests.owner();
create temp table ar as select id, first_name from public.account_requests; grant select on ar to authenticated;
select tests.login('b2_admin');
select tests.rejects('AR14 [-] … nor marks it', $q$ select public.mark_account_request((select id from ar where first_name = 'Alpha'), true) $q$);
select tests.login('b1_admin');
select tests.affects('AR15 [+] the link is sent', $q$ select public.mark_account_request((select id from ar where first_name = 'Alpha'), false) $q$, 1);
select tests.row_count('AR16 [+] … still in view, as sent', $q$ select 1 where tests.account_row('Alpha') ->> 'link_sent_at' is not null $q$, 1);
select tests.anon();
select tests.affects('AR17 [+] asking again after the link was sent', $q$ select tests.ask_account('Alpha', 'Mukendi', '0991000111') $q$, 1);
select tests.login('b1_admin');
select tests.row_count('AR18 [+] … replaces the first request', $q$ select 1 from jsonb_array_elements(public.account_requests_waiting(tests.org('org1'))) r where r ->> 'first_name' = 'Alpha' and r ->> 'link_sent_at' is null $q$, 1);
select tests.anon();
select tests.affects('AR19 [+] the right number under another name', $q$ select tests.ask_account('Curieux', 'Voisin', '0991000111') $q$, 1);
select tests.owner();
select tests.row_count('AR20 [-] … is matched to nobody', $q$ select 1 where app.bible_person(tests.org('org1'), '0991000111', 'Voisin Curieux', 1.6) is not null $q$, 0);
select tests.anon();
do $$ begin for i in 1..5 loop begin perform tests.ask_account('Alpha' || chr(96 + i), 'Autre', '0991000222'); exception when others then null; end; end loop; end $$;
select tests.rejects('AR21 [-] five requests a day for one number', $q$ select tests.ask_account('Zed', 'Autre', '0991000222') $q$, '54000');
rollback;

\echo
\echo == AM. … the link leaves by e-mail
begin;
select tests.membership_setup();
update public.persons set phone = '+243 991 000 111', first_name = 'Alpha', last_name = 'Mukendi', email = 'Alpha@example.test', profile_id = null where id = tests.person('Alpha');
create temp table who as select id from public.persons where phone = '+243 991 000 111'; grant select on who to anon, authenticated;
create function pg_temp.mails() returns bigint language sql security definer as $$ select count(*) from public.comm_deliveries where kind = 'invitation' and to_email = 'alpha@example.test' $$;
create function pg_temp.again() returns void language sql security definer as $$ delete from public.login_attempts; delete from public.account_requests; update public.audit_logs set occurred_at = occurred_at where false $$;
select tests.cexec($q$ update public.comm_deliveries set status = 'skipped', skip_reason = 'cancelled' where status = 'queued' $q$);
select tests.cexec($q$ delete from public.comm_settings where organization_id = tests.org('org1') $q$);
select tests.anon();
select tests.row_count('AM01 [+] e-mail not set up: the page falls back', $q$ select 1 where public.request_password_mail('org1', 'alpha@example.test') = 'off' $q$, 1);
select tests.affects('AM02 [+] … and the request waits for the office', $q$ select tests.ask_account('Alpha', 'Mukendi', '0991000111') $q$, 1);
select tests.owner();
select tests.row_count('AM03 [+] nothing was queued', $q$ select 1 where pg_temp.mails() = 0 and exists (select 1 from public.account_requests where link_sent_at is null) $q$, 1);
select tests.cexec($q$ insert into public.comm_settings (organization_id, sender_name, from_email, site_url, email_enabled) values (tests.org('org1'), 'Église test', 'contact@eglise.test', 'https://eglise.test', true) $q$);
select tests.row_count('AM04 [-] an address changed this week is not trusted', $q$ select 1 where app.account_mail(tests.org('org1'), (select id from who)) $q$, 0);
alter table public.audit_logs disable trigger user;
update public.audit_logs set occurred_at = now() - interval '8 days' where table_name = 'persons';
alter table public.audit_logs enable trigger user;
select pg_temp.again();
select tests.anon();
select tests.affects('AM05 [+] the member asks: the link leaves at once', $q$ select tests.ask_account('Alpha', 'Mukendi', '0991000111') $q$, 1);
select tests.owner();
select tests.row_count('AM06 [+] … one e-mail to the address on the record, with a link that opens an invitation',
  $q$ select 1 from public.comm_deliveries d join public.invitations i on i.token_hash = encode(sha256(convert_to(regexp_replace(d.link, '^https://eglise.test/fr/invitation/', ''), 'UTF8')), 'hex')
      where d.kind = 'invitation' and d.to_email = 'alpha@example.test' and i.person_id = (select id from who) and i.status = 'pending' and i.phone = '243991000111' and char_length(regexp_replace(d.link, '^.*/', '')) = 43 $q$, 1);
select tests.login('b1_admin');
select tests.row_count('AM07 [+] the office sees it left by e-mail', $q$ select 1 where tests.account_row('Alpha') ->> 'link_channel' = 'email' $q$, 1);
select tests.owner();
update public.persons set email = 'alpha@example.test' where id = (select id from public.persons where organization_id = tests.org('org1') and archived_at is null and id <> (select id from who) limit 1);
select tests.row_count('AM08 [-] an address shared by two people is left to the office', $q$ select 1 where app.account_mail(tests.org('org1'), (select id from who)) $q$, 0);
update public.persons set email = null where email = 'alpha@example.test' and id <> (select id from who);
select tests.row_count('AM09 [+] three links an hour at most', $q$ select 1 where app.account_mail(tests.org('org1'), (select id from who)) and app.account_mail(tests.org('org1'), (select id from who)) and not app.account_mail(tests.org('org1'), (select id from who)) $q$, 1);
select tests.row_count('AM10 [+] only the last link is open', $q$ select 1 from public.invitations where person_id = (select id from who) and status = 'pending' $q$, 1);
select tests.anon();
select tests.row_count('AM11 [+] known or unknown address: the same answer', $q$ select 1 where public.request_password_mail('org1', 'personne@example.test') = 'sent' and public.request_password_mail('org1', 'alpha@example.test') = 'sent' $q$, 1);
select tests.rejects('AM12 [-] a visitor cannot call the sender itself', $q$ select app.account_mail(tests.org('org1'), (select id from who)) $q$);
select tests.owner();
-- An account that holds rights, with an internal address: only the office, whatever the record says.
create temp table boss as select tests.uid('b1_admin') as id;
update auth.users set email = 'pabc@tel.church-platform-slm.netlify.app', email_confirmed_at = now() where id = (select id from boss);
update public.persons set profile_id = (select id from boss) where id = (select id from who);
delete from public.login_attempts;
select tests.row_count('AM13 [-] an account with rights is never reopened through the record''s address', $q$ select 1 where app.account_mail(tests.org('org1'), (select id from who)) $q$, 0);
update auth.users set email = 'chef@example.test' where id = (select id from boss);
select tests.row_count('AM14 [+] its own address receives the link', $q$ select 1 where app.account_mail(tests.org('org1'), (select id from who)) $q$, 1);
select tests.row_count('AM15 [+] … a new-password link', $q$ select 1 from public.comm_deliveries where to_email = 'chef@example.test' and link like '%/fr/reset-password/%' $q$, 1);
rollback;
