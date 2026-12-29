-- CHURCH OS · "Devenir membre" from the church's website. Beta is a visitor of B2, Alpha an active member of B1.
create function tests.request(p_last text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.membership_requests where last_name = upper(p_last) order by created_at desc limit 1 $$;
create function tests.ask(p_first text, p_last text, p_phone text, p_branch uuid default null, p_more jsonb default '{}') returns text
language sql as $$ select public.submit_membership_request('org1', jsonb_build_object('first_name', p_first, 'last_name', p_last, 'phone', p_phone, 'branch', p_branch) || p_more) $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == MR. Membership requests from the website
begin;
select tests.membership_setup();
update public.persons set phone = '+243 991 000 111' where id = tests.person('Alpha');
select tests.anon();
select tests.affects('MR01 [+] a visitor asks to become a member', $q$ select tests.ask('Jean', 'Kalonji', '+243974280960', tests.branch('B2'), '{"email":"Jean@Example.org","message":"Je viens depuis mars"}') $q$, 1);
select tests.affects('MR02 [+] pressing twice is accepted quietly', $q$ select tests.ask('jean', 'KALONJI', '0974 280 960') $q$, 1);
select tests.rejects('MR03 [-] a telephone is required', $q$ select tests.ask('Jean', 'Kalonji', '') $q$, '22023');
select tests.rejects('MR04 [-] a name with a tag is refused', $q$ select tests.ask('<b>x', 'Kalonji', '+243974280960') $q$, '22023');
select tests.rejects('MR05 [-] a wrong e-mail is refused', $q$ select tests.ask('Jean', 'Mbuyi', '+243974280960', null, '{"email":"jean"}') $q$, '22023');
select tests.rejects('MR06 [-] an unknown church is refused', $q$ select public.submit_membership_request('nowhere', '{"first_name":"Jean","last_name":"Kalonji","phone":"+243974280960"}') $q$, '22023');
select tests.affects('MR07 [+] a branch of another church is ignored', $q$ select tests.ask('Marie', 'Ngoy', '+243974280961', gen_random_uuid()) $q$, 1);
select tests.affects('MR08 [+] Alpha asks with the number the church knows', $q$ select tests.ask('Alpha', 'Autre', '0991000111', tests.branch('B1')) $q$, 1);
select tests.sees_nothing('MR09 [-] a visitor reads no request', $q$ select 1 from public.membership_requests $q$);
select tests.rejects('MR10 [-] … cannot list what waits', $q$ select public.membership_requests_waiting(tests.org('org1')) $q$);
select tests.rejects('MR11 [-] … nor decide', $q$ select public.decide_membership_request(tests.request('Kalonji'), true) $q$);
select tests.owner();
select tests.row_count('MR12 [+] one request for Jean, in the church he chose, and nobody was created',
  $q$ select 1 from public.membership_requests where last_name = 'KALONJI' and branch_id = tests.branch('B2') and email = 'jean@example.org'
       and not exists (select 1 from public.persons where last_name = 'KALONJI') $q$, 1);

select tests.login('b1_admin');
select tests.row_count('MR13 [-] another branch does not see it', $q$ select 1 from public.membership_requests where last_name = 'KALONJI' $q$, 0);
select tests.rejects('MR14 [-] … nor decides it', $q$ select public.decide_membership_request(tests.request('Kalonji'), true) $q$);
select tests.row_count('MR15 [+] Alpha''s request shows the record with the same number',
  $q$ select 1 from jsonb_array_elements(public.membership_requests_waiting(tests.org('org1'))) r where r ->> 'last_name' = 'AUTRE' and r #>> '{matches,0,person_id}' = tests.person('Alpha')::text and r #>> '{matches,0,status}' = 'active' $q$, 1);
select tests.affects('MR16 [+] recognised as Alpha: closed without a second member', $q$ select public.decide_membership_request(tests.request('Autre'), true, tests.person('Alpha')) $q$, 1);
select tests.rejects('MR17 [-] nobody writes the table directly', $q$ update public.membership_requests set status = 'accepted' $q$);

select tests.login('b2_admin');
select tests.row_count('MR18 [+] the to-do list counts it', $q$ select 1 where (public.my_todo(tests.org('org1')) ->> 'applications')::int = 1 $q$, 1);
select tests.affects('MR19 [+] the B2 office accepts Jean', $q$ select public.decide_membership_request(tests.request('Kalonji'), true) $q$, 1);
select tests.row_count('MR20 [+] … an active member of B2, with a number and an approved application',
  $q$ select 1 from public.persons p join public.members m on m.person_id = p.id join public.membership_applications a on a.person_id = p.id
       where p.last_name = 'KALONJI' and p.person_type = 'member' and m.status = 'active' and m.branch_id = tests.branch('B2') and m.member_number is not null and a.status = 'approved' and a.note = 'Je viens depuis mars' $q$, 1);
select tests.rejects('MR21 [-] a request is decided once', $q$ select public.decide_membership_request(tests.request('Kalonji'), false) $q$, '23514');
select tests.rejects('MR22 [-] a person of a branch out of reach cannot be used', $q$ select public.decide_membership_request(tests.request('Ngoy'), true, tests.person('Alpha')) $q$);
select tests.login('member1');
select tests.sees_nothing('MR23 [-] a member reads no request', $q$ select 1 from public.membership_requests $q$);
select tests.owner();
select tests.row_count('MR24 [+] Alpha still has one member record', $q$ select 1 from public.members where person_id = tests.person('Alpha') $q$, 1);
insert into public.membership_requests (organization_id, branch_id, first_name, last_name, phone) select tests.org('org1'), tests.branch('B2'), 'Zoe', 'BETA', '+243974280970';
select tests.login('b2_admin');
select tests.affects('MR25 [+] a visitor already recorded becomes the member', $q$ select public.decide_membership_request(tests.request('Beta'), true, tests.person('Beta')) $q$, 1);
select tests.row_count('MR26 [+] … on the same record', $q$ select 1 from public.members where person_id = tests.person('Beta') and status = 'active' $q$, 1);
select tests.owner();
insert into public.membership_requests (organization_id, branch_id, first_name, last_name, phone) select tests.org('org1'), tests.branch('B2'), 'Refus', 'TEST', '+243974280971';
select tests.login('b2_admin');
select tests.affects('MR27 [+] a request is refused', $q$ select public.decide_membership_request(tests.request('Test'), false) $q$, 1);
select tests.row_count('MR28 [+] … and creates nobody', $q$ select 1 from public.persons where first_name = 'Refus' $q$, 0);
select tests.anon();
do $$ begin for i in 1..20 loop begin perform tests.ask('Prenom', 'Nom' || chr(96 + i), '+24397500' || lpad(i::text, 4, '0')); exception when others then null; end; end loop; end $$;
select tests.rejects('MR29 [-] too many requests at once are refused', $q$ select tests.ask('Encore', 'Quelquun', '+243975009999') $q$, '54000');
rollback;

\echo
\echo == MR. … with the whole member form
begin;
select tests.membership_setup();
select tests.anon();
select tests.row_count('MR30 [+] a visitor reads the empty form', $q$ select 1 where jsonb_typeof(public.public_member_form('org1') -> 'fields') = 'array' and jsonb_typeof(public.public_member_form('org1') -> 'departments') = 'array' $q$, 1);
select tests.row_count('MR31 [-] … nothing for an unknown church', $q$ select 1 where public.public_member_form('nowhere') is not null $q$, 0);
select tests.affects('MR32 [+] a short request', $q$ select tests.ask('Lydie', 'Mwamba', '+260971234567', tests.branch('B2')) $q$, 1);
select tests.affects('MR33 [+] the whole form sent afterwards', $q$ select tests.ask('Lydie', 'Mwamba', '+260971234567', tests.branch('B2'), '{"details":{"other_names":"Kapya","gender":"female","cf_etat_civil":"Célibataire","child_0_first":"Ruth"}}') $q$, 1);
select tests.rejects('MR34 [-] an unknown name of field is refused', $q$ select tests.ask('Luc', 'Mwila', '+243974280999', null, '{"details":{"status":"active"}}') $q$, '22023');
select tests.rejects('MR35 [-] anything but a text is refused', $q$ select tests.ask('Luc', 'Mwila', '+243974280999', null, '{"details":{"gender":{"a":1}}}') $q$, '22023');
select tests.rejects('MR36 [-] a text too long is refused', $q$ select tests.ask('Luc', 'Mwila', '+243974280999', null, jsonb_build_object('details', jsonb_build_object('address', repeat('a', 301)))) $q$, '22023');
select tests.login('b2_admin');
select tests.row_count('MR37 [+] one request, completed, and the office reads the form',
  $q$ select 1 from jsonb_array_elements(public.membership_requests_waiting(tests.org('org1'))) r where r ->> 'last_name' = 'MWAMBA' and r #>> '{details,other_names}' = 'Kapya' $q$, 1);
select tests.affects('MR38 [+] refused', $q$ select public.decide_membership_request(tests.request('Mwamba'), false) $q$, 1);
select tests.row_count('MR39 [+] … and the rest of the form is erased', $q$ select 1 from public.membership_requests where last_name = 'MWAMBA' and details = '{}' $q$, 1);
select tests.owner();
select tests.row_count('MR40 [+] the change history holds no copy of the form', $q$ select 1 from public.audit_logs where table_name = 'membership_requests' and (new_values ? 'details' or old_values ? 'details') $q$, 0);
rollback;
