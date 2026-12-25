-- EYANO Church OS · The church's Bible reader and the members database.

\echo
\echo == BA. A reader who is in the database is recognised
begin;
select tests.membership_setup();
select tests.owner();
insert into public.reading_plans (organization_id, title, starts_on, status, reader_app) values (tests.org('org1'), 'Bible 365', current_date + 10, 'draft', 'bible-2027');
insert into public.reading_plan_days (organization_id, plan_id, day_number, reference) select tests.org('org1'), p.id, n, 'Genèse ' || n from public.reading_plans p, generate_series(1, 20) n where p.title = 'Bible 365';
update public.reading_plans set status = 'published' where title = 'Bible 365';
insert into public.persons (organization_id, primary_branch_id, first_name, last_name, other_names, phone, person_type) values
  (tests.org('org1'), tests.branch('B1'), 'Reagan', 'MASELA', 'Kito', '0817 111 111', 'member'),
  (tests.org('org1'), tests.branch('B1'), 'Hélène', 'MASELA', null, '0817 111 111', 'member'),
  (tests.org('org1'), tests.branch('B1'), 'Sansnum', 'TSHALA', null, null, 'member'),
  (tests.org('org2'), (select id from public.branches where organization_id = tests.org('org2') limit 1), 'Autre', 'EGLISE', null, '0817 222 222', 'member');
create function tests.ba_done(p_last text, p_first text) returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from public.reading_completions c join public.reading_enrollments e on e.id = c.enrollment_id join public.persons p on p.id = e.person_id where p.last_name = p_last and p.first_name = p_first $$;
create function tests.ba_reader(p_first text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.bible_readers where first_name = p_first $$;
grant execute on function tests.ba_done(text, text), tests.ba_reader(text) to anon, authenticated;
select tests.anon();
select tests.row_count('BA01 [+] number and name find the record, whatever the accents and the order', $q$ select 1 where public.bible_member('org1', '+243817111111', 'helene', 'Masela') #>> '{membre,prenom}' = 'Hélène' $q$, 1);
select tests.row_count('BA02 [+] another spelling finds it too, for the reader to confirm', $q$ select 1 where public.bible_member('org1', '0817111111', 'Masela', 'Reagen') #>> '{membre,prenom}' = 'Reagan' $q$, 1);
select tests.row_count('BA03 [-] the answer holds the name, the number and the local church, nothing else', $q$ select 1 from jsonb_object_keys(public.bible_member('org1', '0817111111', 'MASELA', 'Reagan') -> 'membre') k where k not in ('prenom', 'nom', 'postnom', 'eglise', 'numero', 'membre') $q$, 0);
select tests.row_count('BA04 [-] the family name alone is not enough; unknown number, wrong name and another church answer the same',
  $q$ select 1 where public.bible_member('org1', '0817111111', 'MASELA', 'Joseph') = '{"statut": "inconnu"}' and public.bible_member('org1', '0899999999', 'MASELA', 'Reagan') = '{"statut": "inconnu"}'
                 and public.bible_member('org1', '0817222222', 'EGLISE', 'Autre') = '{"statut": "inconnu"}' and public.bible_member('nowhere', '0817111111', 'MASELA', 'Reagan') = '{"statut": "inconnu"}' $q$, 1);
reset role;
insert into public.members (organization_id, branch_id, person_id, status) select organization_id, primary_branch_id, id, 'active' from public.persons where last_name in ('MASELA', 'TSHALA') and not exists (select 1 from public.members m where m.person_id = persons.id);
insert into public.persons (organization_id, primary_branch_id, first_name, last_name, date_of_birth, person_type) values (tests.org('org1'), tests.branch('B1'), 'Reaganette', 'MASELA', current_date - interval '9 years', 'member');
insert into public.members (organization_id, branch_id, person_id, status) select organization_id, primary_branch_id, id, 'active' from public.persons where first_name = 'Reaganette';
create function tests.ba_fiche(p_first text) returns uuid[] language sql stable security definer set search_path = '' as $$ select array[id] from public.persons where first_name = p_first and last_name = 'MASELA' $$;
grant execute on function tests.ba_fiche(text) to anon, authenticated;
select tests.anon();
select tests.row_count('BN01 [+] three letters bring the first name, with initials only for the rest; no child', $q$ select 1 where public.bible_names('org1', 'rea') #>> '{noms,0,nom}' = 'Reagan M. K.' and jsonb_array_length(public.bible_names('org1', 'rea') -> 'noms') = 1 $q$, 1);
select tests.row_count('BN02 [+] what is typed of the surname appears, no more', $q$ select 1 where public.bible_names('org1', 'Reagan Mas') #>> '{noms,0,nom}' = 'Reagan MAS… K.' and public.bible_names('org1', 'masela reagan') #>> '{noms,0,nom}' = 'Reagan MASELA K.' $q$, 1);
select tests.row_count('BN03 [+] accents do not matter', $q$ select 1 where public.bible_names('org1', 'helene') #>> '{noms,0,nom}' = 'Hélène M.' $q$, 1);
select tests.row_count('BN04 [-] two letters, another church, no such name', $q$ select 1 where public.bible_names('org1', 're') -> 'noms' = '[]' and public.bible_names('org1', 'egl') -> 'noms' = '[]' and public.bible_names('nowhere', 'reagan') -> 'noms' = '[]' $q$, 1);
select tests.row_count('BN05 [-] the list holds a label and a key, never a number', $q$ select 1 where public.bible_names('org1', 'masela')::text !~ '817|@' $q$, 1);
select tests.row_count('BN06 [+] the line touched and the right number open the record', $q$ select 1 where public.bible_confirm('org1', tests.ba_fiche('Reagan'), '0817 111 111') #>> '{membre,nom}' = 'MASELA' $q$, 1);
select tests.row_count('BN07 [-] another number, or a record of another church, does not', $q$ select 1 where public.bible_confirm('org1', tests.ba_fiche('Reagan'), '0899 999 999') = '{"statut": "inconnu"}' and public.bible_confirm('org2', tests.ba_fiche('Reagan'), '0817 111 111') = '{"statut": "inconnu"}' $q$, 1);
select count(public.bible_names('org1', 'zzz' || i)) from generate_series(1, 600) i;
select tests.row_count('BN08 [-] a machine that reads the list is stopped', $q$ select 1 where public.bible_names('org1', 'reagan') ->> 'statut' = 'plus_tard' $q$, 1);
select count(public.bible_member('org1', '0817111111', 'x' || i, 'y')) from generate_series(1, 8) i;
select tests.row_count('BA05 [-] after eight wrong names the number waits', $q$ select 1 where public.bible_member('org1', '0817111111', 'MASELA', 'Reagan') = '{"statut": "plus_tard"}' $q$, 1);

\echo
\echo == BB. The days read arrive in the plan
select tests.row_count('BB01 [+] the call the app has always made still works, and recognises the member',
  $q$ select 1 where public.bible_sync(p_device => 'bb-device-1', p_prenom => 'Reagan', p_nom => 'Masela', p_postnom => '', p_telephone => '+243817111111', p_eglise => 'SLM', p_jours => '{1,2,3}', p_church => 'org1') ->> 'statut' = 'lie' $q$, 1);
select tests.row_count('BB02 [+] three readings, before the plan''s first date', $q$ select 1 where tests.ba_done('MASELA', 'Reagan') = 3 $q$, 1);
select tests.row_count('BB03 [+] sent again with one more day and its date: four', $q$ select public.bible_sync('bb-device-1', 'Reagan', 'Masela', '', '+243817111111', 'SLM', '{1,2,3,4,99}', jsonb_build_object('4', to_char(current_date - 3, 'YYYY-MM-DD'), 'x', 'y', '3', '2026-02-31'), p_church => 'org1') $q$, 1);
select tests.row_count('BB04 [+] … a day outside the plan is left out', $q$ select 1 where tests.ba_done('MASELA', 'Reagan') = 4 $q$, 1);
select tests.row_count('BB05 [-] a device not opened from an account never gets the days read by the person', $q$ select 1 where public.bible_sync('bb-device-2', 'Reagan', 'Masela', '', '0817111111', '', '{7}', p_church => 'org1') -> 'jours' = 'null' $q$, 1);
select tests.row_count('BB06 [+] somebody unknown waits', $q$ select 1 where public.bible_sync('bb-device-3', 'Sansnum', 'Tshala', '', '0817333333', 'SLM', '{1,2}', null, '{"sexe": "Femme", "quartier": "Dilala", "naissance": "1990-02-30"}', p_church => 'org1') = '{"statut": "attente", "membre": null, "compte": false, "jours": null}' $q$, 1);
select tests.row_count('BB07 [-] without a name or a number nothing is kept', $q$ select 1 where public.bible_sync('bb-device-4', '', '', '', '0817333333', '', '{}', p_church => 'org1') ->> 'statut' = 'incomplet' and public.bible_sync('bb-device-4', 'A', 'B', '', 'zz', '', '{}', p_church => 'org1') ->> 'statut' = 'incomplet' $q$, 1);
select tests.rejects('BB08 [-] a visitor cannot read the readers', $q$ select * from public.bible_readers $q$);
select tests.rejects('BB09 [-] … nor the waiting list', $q$ select * from public.bible_readers_waiting(tests.org('org1')) $q$);
select tests.owner();
select tests.row_count('BB10 [+] the day keeps the date it was read', $q$ select 1 from public.reading_completions where day_number = 4 and completed_at::date = current_date - 3 $q$, 1);
select tests.row_count('BB11 [-] the device''s identifier is not stored', $q$ select 1 from public.bible_readers b where to_jsonb(b)::text like '%bb-device%' $q$, 0);
select tests.anon();
select tests.row_count('BB12 [+] another person takes the device: another record, the first keeps its readings', $q$ select 1 where public.bible_sync('bb-device-2', 'Hélène', 'Masela', '', '0817111111', '', '{5}', p_church => 'org1') #>> '{membre,prenom}' = 'Hélène' $q$, 1);
select tests.row_count('BB13 [+] … each with their own days', $q$ select 1 where tests.ba_done('MASELA', 'Hélène') = 1 and tests.ba_done('MASELA', 'Reagan') = 5 $q$, 1);

\echo
\echo == BC. The office attaches the others
select tests.login('member1');
select tests.sees_nothing('BC01 [-] a member does not see the waiting list', $q$ select 1 from public.bible_readers_waiting(tests.org('org1')) $q$);
select tests.rejects('BC02 [-] … nor attaches anybody', $q$ select public.bible_reader_link(tests.ba_reader('Sansnum'), tests.person('TSHALA')) $q$);
select tests.login('org2_admin');
select tests.sees_nothing('BC03 [-] another church sees nothing', $q$ select 1 from public.bible_readers_waiting(tests.org('org1')) $q$);
select tests.rejects('BC04 [-] … and attaches nobody', $q$ select public.bible_reader_link(tests.ba_reader('Sansnum'), tests.person('TSHALA')) $q$);
select tests.login('org1_admin');
select tests.row_count('BC05 [+] the office sees the reader and the record it could be', $q$ select 1 from public.bible_readers_waiting(tests.org('org1')) w where w.done = 2 and w.suggestions -> 0 ->> 'id' = tests.person('TSHALA')::text $q$, 1);
select tests.rejects('BC06 [-] not to a record of another church', $q$ select public.bible_reader_link(tests.ba_reader('Sansnum'), tests.person('EGLISE')) $q$);
select tests.row_count('BC07 [+] attached: the days follow', $q$ select 1 from (select public.bible_reader_link(tests.ba_reader('Sansnum'), tests.person('TSHALA'))) x $q$, 1);
select tests.row_count('BC08 [+] … and the record has its number', $q$ select 1 from public.persons where last_name = 'TSHALA' and phone = '+243817333333' and tests.ba_done('TSHALA', 'Sansnum') = 2 $q$, 1);
select tests.anon();
select tests.row_count('BC09 [+] at its next opening the app receives the record''s name', $q$ select 1 where public.bible_sync('bb-device-3', 'Sansnum', 'Tshala', '', '0817333333', 'SLM', '{1,2}', p_church => 'org1') #>> '{membre,nom}' = 'TSHALA' $q$, 1);
select count(public.bible_sync('bb-device-5', 'Nouvelle', 'PERSONNE', '', '0817444444', 'Autre église', '{1}', p_church => 'org1'));
select count(public.bible_sync('bb-device-6', 'Pas', 'DICI', '', '0817555555', 'Autre église', '{1}', p_church => 'org1'));
select tests.login('org1_admin');
select tests.row_count('BC10 [+] a new record, as a visitor', $q$ select 1 from (select public.bible_reader_create(tests.ba_reader('Nouvelle'), tests.branch('B1'))) x $q$, 1);
select tests.row_count('BC11 [+] … it is there, with its reading', $q$ select 1 from public.persons where last_name = 'PERSONNE' and person_type = 'visitor' and tests.ba_done('PERSONNE', 'Nouvelle') = 1 $q$, 1);
select tests.row_count('BC12 [+] somebody from elsewhere is set aside', $q$ select 1 from (select public.bible_reader_ignore(tests.ba_reader('Pas'))) x $q$, 1);
select tests.sees_nothing('BC13 [+] the list is empty', $q$ select 1 from public.bible_readers_waiting(tests.org('org1')) $q$);

\echo
\echo == BD. Opened from the member space
select tests.owner();
update public.persons set profile_id = tests.uid('invitee') where last_name = 'MASELA' and first_name = 'Reagan';
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by) values (tests.org('org1'), tests.uid('invitee'), tests.role('member'), 'organization', tests.uid('org1_admin'));
create table tests.ba_token (t text); grant all on tests.ba_token to anon, authenticated;
select tests.login('invitee');
insert into tests.ba_token select public.bible_app_link(tests.org('org1'));
select tests.anon();
select tests.rejects('BD01 [-] a visitor cannot ask for the opening', $q$ select public.bible_app_link(tests.org('org1')) $q$);
select tests.row_count('BD02 [+] a new phone opened from the account knows the person and the five days', $q$ select 1 from (select public.bible_sync('bb-device-7', '', '', '', '', '', '{}', p_lien => (select t from tests.ba_token), p_church => 'org1') x) y where x ->> 'statut' = 'lie' and (select count(*) from jsonb_object_keys(x -> 'jours')) = 5 $q$, 1);
select tests.row_count('BD03 [-] the opening works once', $q$ select 1 where public.bible_sync('bb-device-8', '', '', '', '', '', '{}', p_lien => (select t from tests.ba_token), p_church => 'org1') ->> 'statut' = 'incomplet' $q$, 1);
select tests.row_count('BD04 [+] the phone stays linked afterwards', $q$ select 1 where public.bible_sync('bb-device-7', 'Reagan', 'MASELA', '', '', '', '{6}', p_church => 'org1') ->> 'statut' = 'lie' $q$, 1);
select tests.row_count('BD05 [+] … and its reading counts', $q$ select 1 where tests.ba_done('MASELA', 'Reagan') = 6 $q$, 1);
rollback;
