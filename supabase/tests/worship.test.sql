-- Worship department: rehearsals, presence, songs, lists approved by the leader.
create function tests.wo_setup() returns void language plpgsql as $fn$
begin
  insert into public.persons (organization_id, primary_branch_id, profile_id, person_type, first_name, last_name)
  values (tests.org('org1'), tests.branch('B1'), tests.uid('delegate'), 'member', 'Test', 'Choirmaster'), (tests.org('org1'), tests.branch('B1'), tests.uid('invitee'), 'member', 'Test', 'Secretary');
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by) values (tests.org('org1'), tests.uid('invitee'), tests.role('finance_officer'), 'organization', tests.uid('org1_admin'));
  insert into public.ministries (organization_id, code, name) values (tests.org('org1'), 'louange_w', 'Louange'), (tests.org('org1'), 'jeunes_w', 'Jeunesse');
  insert into public.ministry_members (organization_id, ministry_id, person_id, role)
  select tests.org('org1'), m.id, x.person, x.role from public.ministries m
  join (values ('louange_w', tests.person('Choirmaster'), 'leader'), ('louange_w', tests.person('Secretary'), 'secretary'), ('louange_w', tests.person('Member1'), 'member'), ('jeunes_w', tests.person('Secretary'), 'leader')) x(code, person, role) on x.code = m.code;
  insert into public.worship_slots (id, organization_id, ministry_id, weekday, starts_at, from_on) select '00000000-0000-4000-8000-0000000000a1', organization_id, id, 6, '15:00', '2027-01-01' from public.ministries where code = 'louange_w';
  insert into public.worship_songs (id, organization_id, ministry_id, title, lyrics) select x.id::uuid, organization_id, m.id, x.title, 'PAROLES' from public.ministries m,
    (values ('00000000-0000-4000-8000-0000000000b1', 'Chant A'), ('00000000-0000-4000-8000-0000000000b2', 'Chant B')) x(id, title) where m.code = 'louange_w';
  insert into public.worship_song_files (id, organization_id, ministry_id, song_id, title, mime, storage_path)
  select '00000000-0000-4000-8000-0000000000f1', organization_id, ministry_id, id, 'Partition', 'application/pdf', organization_id || '/' || id || '/00000000-0000-4000-8000-0000000000f1.pdf' from public.worship_songs where title = 'Chant A';
  insert into public.worship_programmes (id, organization_id, ministry_id, title, held_on) select '00000000-0000-4000-8000-0000000000c1', organization_id, id, 'Culte', '2027-01-10' from public.ministries where code = 'louange_w';
end $fn$;
create function tests.wm(p_code text default 'louange_w') returns uuid language sql stable security definer set search_path = '' as $$ select id from public.ministries where code = p_code $$;
create function tests.wpath() returns text language sql stable security definer set search_path = '' as $$ select storage_path from public.worship_song_files limit 1 $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == WO. Worship department
begin;
select tests.wo_setup();
select tests.login('invitee');
select tests.affects('WO01 [+] the secretary opens the presence list of a weekly rehearsal', $q$ select public.worship_rehearsal_open('00000000-0000-4000-8000-0000000000a1', '2027-01-09') $q$, 1);
select tests.row_count('WO02 [+] … twice is once', $q$ select 1 where public.worship_rehearsal_open('00000000-0000-4000-8000-0000000000a1', '2027-01-09') = (select id from public.worship_rehearsals) $q$, 1);
select tests.rejects('WO03 [-] a day without rehearsal', $q$ select public.worship_rehearsal_open('00000000-0000-4000-8000-0000000000a1', '2027-01-10') $q$, '22023');
select tests.affects('WO04 [+] marks who came', $q$ insert into public.worship_attendance (organization_id, ministry_id, rehearsal_id, person_id, state) select organization_id, ministry_id, id, p, s from public.worship_rehearsals, (values (tests.person('Member1'), 'present'), (tests.person('Choirmaster'), 'excused')) x(p, s) $q$, 2);
select tests.affects('WO05 [+] puts a song on the list', $q$ insert into public.worship_programme_songs (organization_id, ministry_id, programme_id, song_id) values (tests.org('org1'), tests.wm(), '00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1') $q$, 1);
select tests.rejects('WO06 [-] a song cannot enter another department''s list', $q$ insert into public.worship_practice (organization_id, ministry_id, song_id) values (tests.org('org1'), tests.wm('jeunes_w'), '00000000-0000-4000-8000-0000000000b1') $q$, '23503');
select tests.rejects('WO07 [-] the decision is not written directly', $q$ update public.worship_programmes set status = 'approved' $q$);
select tests.affects('WO08 [+] the list is sent for approval', $q$ select public.worship_programme_act('00000000-0000-4000-8000-0000000000c1', 'submit') $q$, 1);
select tests.rejects('WO09 [-] the secretary does not approve', $q$ select public.worship_programme_act('00000000-0000-4000-8000-0000000000c1', 'approve') $q$);
select tests.rejects('WO10 [-] a sent list is not changed', $q$ delete from public.worship_programme_songs $q$, '23514');
select tests.rejects('WO11 [-] the secretary does not choose who approves', $q$ insert into public.worship_settings (organization_id, ministry_id, approver) values (tests.org('org1'), tests.wm(), 'either') $q$);
select tests.login('member1');
select tests.sees_nothing('WO12 [-] the choir sees no song before the approval', $q$ select 1 from public.worship_songs $q$);
select tests.sees_nothing('WO13 [-] … nor the list', $q$ select 1 from public.worship_programmes $q$);
select tests.sees_nothing('WO14 [-] … nor a score', $q$ select 1 from public.worship_song_files $q$);
select tests.row_count('WO15 [+] … but the rehearsal times', $q$ select 1 from public.worship_slots $q$, 1);
select tests.row_count('WO16 [+] … and their own presence only', $q$ select 1 from public.worship_attendance $q$, 1);
select tests.rejects('WO17 [-] … writes no song', $q$ insert into public.worship_songs (organization_id, ministry_id, title) values (tests.org('org1'), tests.wm(), 'X') $q$);
select tests.affects('WO18 [-] … changes no presence', $q$ update public.worship_attendance set state = 'present' $q$, 0);
select tests.rejects('WO19 [-] … decides nothing', $q$ select public.worship_programme_act('00000000-0000-4000-8000-0000000000c1', 'approve') $q$);
select tests.login('org1_admin');
select tests.rejects('WO20 [-] with a leader in place, an administrator does not approve either', $q$ select public.worship_programme_act('00000000-0000-4000-8000-0000000000c1', 'approve') $q$);
select tests.login('delegate');
select tests.row_count('WO21 [+] the leader is told', $q$ select 1 from public.notifications where title = 'Chants à approuver' $q$, 1);
select tests.rejects('WO22 [-] sends back only with a reason', $q$ select public.worship_programme_act('00000000-0000-4000-8000-0000000000c1', 'return', ' ') $q$, '22023');
select tests.affects('WO23 [+] sends back with one', $q$ select public.worship_programme_act('00000000-0000-4000-8000-0000000000c1', 'return', 'Plus lent') $q$, 1);
select tests.login('invitee');
select tests.row_count('WO24 [+] the secretary reads the reason', $q$ select 1 from public.worship_programmes where status = 'returned' and decision_note = 'Plus lent' $q$, 1);
select tests.affects('WO25 [+] … and sends again', $q$ select public.worship_programme_act('00000000-0000-4000-8000-0000000000c1', 'submit') $q$, 1);
select tests.login('delegate');
select tests.affects('WO26 [+] the leader approves', $q$ select public.worship_programme_act('00000000-0000-4000-8000-0000000000c1', 'approve') $q$, 1);
select tests.owner();
select tests.affects('WO27 [+] (the score file exists)', $q$ insert into storage.objects (bucket_id, name) values ('worship-scores', tests.wpath()) $q$, 1);
select tests.login('member1');
select tests.row_count('WO28 [+] the choir now reads the chosen song and its words, not the other', $q$ select 1 from public.worship_songs where lyrics = 'PAROLES' and title = 'Chant A' $q$, 1);
select tests.row_count('WO29 [+] … only that one', $q$ select 1 from public.worship_songs $q$, 1);
select tests.row_count('WO30 [+] … opens the score', $q$ select 1 from storage.objects where bucket_id = 'worship-scores' $q$, 1);
select tests.row_count('WO31 [+] … and is told', $q$ select 1 from public.notifications where title = 'Les chants sont choisis' $q$, 1);
select tests.rejects('WO32 [-] … puts no file', $q$ insert into storage.objects (bucket_id, name) values ('worship-scores', tests.wpath()) $q$);
select tests.login('invitee');
select tests.affects('WO33 [+] the list is reopened to change it', $q$ select public.worship_programme_act('00000000-0000-4000-8000-0000000000c1', 'reopen') $q$, 1);
select tests.login('member1');
select tests.sees_nothing('WO34 [-] … and closes to the choir until approved again', $q$ select 1 from public.worship_songs $q$);
select tests.sees_nothing('WO35 [-] … the score too', $q$ select 1 from storage.objects where bucket_id = 'worship-scores' $q$);
select tests.login('b2_admin');
select tests.row_count('WO36 [-] another branch''s administrator has no business here', $q$ select 1 where public.worship_access(tests.wm()) is null $q$, 1);
select tests.sees_nothing('WO37 [-] … and sees nothing', $q$ select 1 from public.worship_slots $q$);
select tests.login('org1_admin');
select tests.sees_nothing('WO38 [-] the change history holds no lyrics', $q$ select 1 from public.audit_logs a where a::text ~ 'PAROLES' $q$);
select tests.affects('WO39 [+] those who manage departments let the pastors approve too', $q$ insert into public.worship_settings (organization_id, ministry_id, approver) values (tests.org('org1'), tests.wm(), 'either') $q$, 1);
select tests.affects('WO40 [+] … and approve', $q$ select public.worship_programme_act('00000000-0000-4000-8000-0000000000c1', 'approve') $q$, 1);
select tests.anon();
select tests.rejects('WO41 [-] a visitor', $q$ select public.worship_access(tests.wm()) $q$);
rollback;
begin;
select tests.wo_setup();
update public.ministry_members set role = 'member' where person_id = tests.person('Choirmaster');
insert into public.worship_programme_songs (organization_id, ministry_id, programme_id, song_id) values (tests.org('org1'), tests.wm(), '00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1');
select tests.login('org1_admin');
select tests.affects('WO42 [+] no leader appointed yet: those who manage departments stand in', $q$ select public.worship_programme_act('00000000-0000-4000-8000-0000000000c1', 'approve') $q$, 1);
rollback;
