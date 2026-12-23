-- EYANO Church OS · Sign in with a telephone number, invitations by number,
-- and a new password without e-mail.

\echo
\echo == PH. Telephone sign-in
begin;
select tests.membership_setup();
select tests.owner();
update auth.users set encrypted_password = extensions.crypt('Bonne-phrase-1', extensions.gen_salt('bf', 4)) where id in (tests.uid('member1'), tests.uid('b1_admin'), tests.uid('org1_admin'));
update public.persons set phone = '0817 000 111' where last_name = 'Member1';
select tests.row_count('PH01 [+] correcting the number of a linked record gives the account its login number', $q$ select 1 from public.login_phones where profile_id = tests.uid('member1') and phone = '243817000111' $q$, 1);
select tests.anon();
select tests.row_count('PH02 [+] the number and the right password name the account, however the number is written',
  $q$ select 1 from unnest(array['+243 817 000 111', '0817000111', '817000111', '00243817000111']) n where public.phone_login(n, 'Bonne-phrase-1') ->> 'email' = 'member1@example.test' $q$, 4);
select tests.row_count('PH03 [-] a wrong password and an unknown number get the very same answer',
  $q$ select 1 where public.phone_login('0817000111', 'x') = '{"status": "invalid"}' and public.phone_login('0899999999', 'x') = '{"status": "invalid"}' $q$, 1);
select tests.row_count('PH04 [-] nonsense is refused quietly', $q$ select 1 where public.phone_login('abc', 'x') = '{"status": "invalid"}' and public.phone_login(null, null) = '{"status": "invalid"}' $q$, 1);
select count(public.phone_login('0817000111', 'wrong' || i)) from generate_series(1, 7) i;
select tests.row_count('PH05 [-] after eight wrong tries even the right password waits', $q$ select 1 where public.phone_login('0817000111', 'Bonne-phrase-1') = '{"status": "locked"}' $q$, 1);
select tests.rejects('PH06 [-] a visitor cannot read the numbers', $q$ select * from public.login_phones $q$);
select tests.rejects('PH07 [-] … nor the attempts', $q$ select * from public.login_attempts $q$);
select tests.rejects('PH08 [-] … nor set a number', $q$ select public.set_login_phone(tests.org('org1'), tests.uid('member1'), '0817000222') $q$);
select tests.owner();
update public.login_attempts set failed_at = now() - interval '16 minutes';
select tests.anon();
select tests.row_count('PH09 [+] fifteen minutes later the number opens again', $q$ select 1 where public.phone_login('0817000111', 'Bonne-phrase-1') ->> 'status' = 'ok' $q$, 1);

select tests.login('member1');
select tests.rejects('PH10 [-] a signed-in member cannot read the numbers either', $q$ select * from public.login_phones $q$);
select tests.rejects('PH11 [-] … nor the links for a new password', $q$ select * from public.password_links $q$);
select tests.row_count('PH12 [+] a member changes their own login number', $q$ select 1 from (select public.set_login_phone(tests.org('org1'), tests.uid('member1'), '0817000222')) x $q$, 1);
select tests.rejects('PH13 [-] … not somebody else''s', $q$ select public.set_login_phone(tests.org('org1'), tests.uid('b1_admin'), '0817000333') $q$);
select tests.rejects('PH14 [-] … nor asks for a link for somebody else', $q$ select public.create_password_link(tests.org('org1'), tests.uid('b1_admin'), tests.sha('t')) $q$);
select tests.login('org1_admin');
select tests.rejects('PH15 [-] a number that opens another account is refused', $q$ select public.set_login_phone(tests.org('org1'), tests.uid('org1_admin'), '+243817000222') $q$, '23505');
select tests.rejects('PH16 [-] something that is not a number is refused', $q$ select public.set_login_phone(tests.org('org1'), tests.uid('org1_admin'), '12') $q$, '22023');
select tests.row_count('PH17 [+] the administrator sees the login numbers of the church', $q$ select 1 from public.admin_logins(tests.org('org1')) where phone = '243817000222' and can_help $q$, 1);
select tests.login('org2_admin');
select tests.sees_nothing('PH18 [-] another church does not', $q$ select 1 from public.admin_logins(tests.org('org1')) $q$);
select tests.rejects('PH19 [-] … and cannot help the account', $q$ select public.create_password_link(tests.org('org2'), tests.uid('member1'), tests.sha('t')) $q$);

\echo
\echo == PI. A new password without e-mail
select tests.login('b1_admin');
select tests.rejects('PI01 [-] a branch administrator cannot take over the church administrator''s account', $q$ select public.create_password_link(tests.org('org1'), tests.uid('org1_admin'), tests.sha('t1')) $q$);
select tests.login('org1_admin');
select tests.rejects('PI02 [-] nobody makes a link for their own account', $q$ select public.create_password_link(tests.org('org1'), tests.uid('org1_admin'), tests.sha('t1')) $q$);
select tests.row_count('PI03 [+] the administrator makes a link for a member', $q$ select 1 from (select public.create_password_link(tests.org('org1'), tests.uid('member1'), tests.sha('link-1'))) x $q$, 1);
select tests.rejects('PI04 [-] the link''s account is not readable by a login, even the administrator', $q$ select public.password_link_account('link-1', false) $q$);
select tests.owner();
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type) values (tests.org('org1'), tests.uid('member1'), tests.role('senior_pastor'), 'organization');
select tests.login('org1_admin');
select tests.rejects('PI05 [-] (confidential) an administrator cannot take over a pastor''s account', $q$ select public.create_password_link(tests.org('org1'), tests.uid('member1'), tests.sha('link-2')) $q$);
select tests.owner();
select tests.row_count('PI06 [+] the server function reads the account behind a valid link', $q$ select 1 where public.password_link_account('link-1', false) ->> 'email' = 'member1@example.test' $q$, 1);
select tests.row_count('PI07 [+] … and uses it', $q$ select 1 where public.password_link_account('link-1', true) is not null $q$, 1);
select tests.row_count('PI08 [-] a link works once', $q$ select 1 where public.password_link_account('link-1', false) is null and public.password_link_account('nothing', true) is null $q$, 1);

\echo
\echo == PJ. Invitation by telephone number
select tests.login('org1_admin');
select tests.affects('PJ01 [+] an invitation carries a number instead of an address',
  $q$ insert into public.invitations (organization_id, email, phone, role_id, scope_type, person_id, token_hash, invited_by)
      values (tests.org('org1'), 'phone@pending', '0899 000 444', tests.role('member'), 'organization', tests.person('Alpha'), tests.sha('inv-phone'), tests.uid('org1_admin')) $q$, 1);
select tests.rejects('PJ02 [-] a number that already opens an account is refused',
  $q$ insert into public.invitations (organization_id, email, phone, role_id, scope_type, token_hash, invited_by)
      values (tests.org('org1'), 'phone@pending', '0817000222', tests.role('member'), 'organization', tests.sha('inv-2'), tests.uid('org1_admin')) $q$, '23505');
select tests.rejects('PJ03 [-] an internal address cannot be used without its number',
  $q$ insert into public.invitations (organization_id, email, role_id, scope_type, token_hash, invited_by)
      values (tests.org('org1'), 'p1@tel.church-platform-slm.netlify.app', tests.role('member'), 'organization', tests.sha('inv-3'), tests.uid('org1_admin')) $q$, '23514');
select tests.anon();
select tests.row_count('PJ04 [+] the link''s holder learns the number and the internal address', $q$ select 1 where public.invitation_phone('inv-phone') ->> 'phone' = '243899000444' and public.invitation_phone('inv-phone') ->> 'email' like 'p%@tel.%' $q$, 1);
select tests.row_count('PJ05 [-] another token answers nothing', $q$ select 1 where public.invitation_phone('nope') is null $q$, 1);
select tests.row_count('PJ10 [+] an unused link is open, for its own address only', $q$ select 1 where public.invitation_state('inv-phone') ->> 'state' = 'open' and not (public.invitation_state('inv-phone', 'autre@example.test') ->> 'email_ok')::boolean and (public.invitation_state('inv-phone', public.invitation_phone('inv-phone') ->> 'email') ->> 'email_ok')::boolean $q$, 1);
select tests.row_count('PJ11 [-] a link that does not exist', $q$ select 1 where public.invitation_state('nope') ->> 'state' = 'unknown' $q$, 1);
select tests.owner();
insert into auth.users (email, email_confirmed_at, encrypted_password) select email, now(), extensions.crypt('Bonne-phrase-2', extensions.gen_salt('bf', 4)) from public.invitations where phone = '243899000444';
select set_config('request.jwt.claims', jsonb_build_object('sub', (select u.id from auth.users u join public.invitations i on i.email = u.email where i.phone = '243899000444'), 'role', 'authenticated')::text, true);
set local role authenticated;
select tests.row_count('PJ06 [+] the invited person accepts', $q$ select 1 where public.accept_invitation('inv-phone') is not null $q$, 1);
select tests.anon();
select tests.row_count('PJ07 [+] … and signs in with the number', $q$ select 1 where public.phone_login('0899000444', 'Bonne-phrase-2') ->> 'status' = 'ok' $q$, 1);
select tests.owner();
select tests.row_count('PJ08 [+] … linked to their member record', $q$ select 1 from public.persons p join public.login_phones l on l.profile_id = p.profile_id where p.last_name = 'Alpha' and l.phone = '243899000444' $q$, 1);
select tests.anon();
select tests.row_count('PJ12 [+] the same link opened again says it was used, and names only the end of the number', $q$ select 1 where public.invitation_state('inv-phone') ->> 'state' = 'used' and public.invitation_state('inv-phone') ->> 'phone_end' = '444' and public.invitation_state('inv-phone')::text !~ '243899|@' $q$, 1);
select tests.login('org1_admin');
select tests.rejects('PJ09 [-] an account without an e-mail keeps its number', $q$ select public.set_login_phone(tests.org('org1'), (select profile_id from public.persons where last_name = 'Alpha'), '') $q$, '23514');
rollback;
