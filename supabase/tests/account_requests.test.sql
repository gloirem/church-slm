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
