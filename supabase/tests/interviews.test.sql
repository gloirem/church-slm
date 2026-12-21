-- CHURCH OS · Pastoral interviews as in SLM App v7.5. Uses tests.care_setup()
-- from care.test.sql: delegate and overseer are Pastoral Counselors of B1 (the
-- overseer is also a Senior Pastor), 'outsider' becomes a plain counsellor of B1,
-- b2_admin is also Senior Pastor of org1 (care.interviews.all), org1_admin and
-- b1_admin hold no care permission, member1 is the person Member1 of B1.
create function tests.interview(p_place text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.pastoral_interviews where sheet ->> 'lieu' = p_place $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == PI. Interviews: who writes, who reads
begin;
select tests.care_setup();
select tests.login('delegate');
select tests.affects('PI01 [+] a counsellor records an interview with Alpha, with its sheet',
  $q$ insert into public.pastoral_interviews (organization_id, branch_id, person_id, interview_on, interview_time, counselor_name,
                                              counselor_profile_id, next_followup_on, notes, sheet, source)
      values (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), date '2026-12-20', time '10:30', 'Pasteur Délégué',
              tests.uid('delegate'), date '2027-01-10', 'confidentiel',
              '{"lieu":"Bureau A","demande":"…","orientation":["Aucune"],"suite":["Nouveau rendez-vous"]}', 'slm_75') $q$, 1);
select tests.row_count('PI02 [+] … it is the counsellor''s, from Church OS whatever was sent, and they read it back',
  $q$ select 1 from public.pastoral_interviews where id = tests.interview('Bureau A') and source = 'church_os'
      and created_by = tests.uid('delegate') and notes = 'confidentiel' $q$, 1);
select tests.affects('PI03 [+] an interview with someone outside the church, by name',
  $q$ insert into public.pastoral_interviews (organization_id, branch_id, external_name, interview_on, counselor_profile_id, sheet)
      values (tests.org('org1'), tests.branch('B1'), 'Visiteur de passage', date '2026-12-21', tests.uid('delegate'), '{"lieu":"Bureau B"}') $q$, 1);
select tests.rejects('PI04 [-] … but never without anyone received',
  $q$ insert into public.pastoral_interviews (organization_id, branch_id, interview_on) values (tests.org('org1'), tests.branch('B1'), date '2026-12-21') $q$, '23514');
select tests.rejects('PI05 [-] the person and the branch of an interview are fixed',
  $q$ update public.pastoral_interviews set person_id = tests.person('Member1') where id = tests.interview('Bureau A') $q$);
select tests.affects('PI06 [+] the counsellor completes the sheet',
  $q$ update public.pastoral_interviews set sheet = sheet || '{"points":"Revoir la prière"}' where id = tests.interview('Bureau A') $q$, 1);

select tests.owner();
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id)
values (tests.org('org1'), tests.uid('outsider'), tests.role('pastoral_counselor'), 'branch', tests.branch('B1'));
select tests.login('outsider');
select tests.sees_nothing('PI07 [-] another counsellor of the same church does not see it', $q$ select 1 from public.pastoral_interviews $q$);
select tests.affects('PI08 [-] … nor change it', $q$ update public.pastoral_interviews set notes = 'x' where id = tests.interview('Bureau A') $q$, 0);
select tests.login('b2_admin');
select tests.row_count('PI09 [+] the senior pastor sees both interviews', $q$ select 1 from public.pastoral_interviews $q$, 2);
select tests.login('org1_admin');
select tests.sees_nothing('PI10 [-] the church administrator sees none', $q$ select 1 from public.pastoral_interviews $q$);
select tests.rejects('PI11 [-] … and cannot write one',
  $q$ insert into public.pastoral_interviews (organization_id, branch_id, person_id, interview_on) values (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), current_date) $q$);
select tests.login('b1_admin');
select tests.sees_nothing('PI12 [-] the branch administrator sees none', $q$ select 1 from public.pastoral_interviews $q$);
select tests.login('member1');
select tests.sees_nothing('PI13 [-] a member sees none', $q$ select 1 from public.pastoral_interviews $q$);
select tests.rejects('PI14 [-] … and cannot write one about themself',
  $q$ insert into public.pastoral_interviews (organization_id, branch_id, person_id, interview_on) values (tests.org('org1'), tests.branch('B1'), tests.person('Member1'), current_date) $q$);
select tests.login('org2_admin');
select tests.sees_nothing('PI15 [-] another church sees none', $q$ select 1 from public.pastoral_interviews $q$);
select tests.anon();
select tests.sees_nothing('PI16 [-] not signed in: nothing', $q$ select 1 from public.pastoral_interviews $q$);
select tests.login('delegate');
select tests.affects('PI17 [+] the counsellor archives an interview written by mistake',
  $q$ update public.pastoral_interviews set archived_at = now() where id = tests.interview('Bureau B') $q$, 1);
select tests.owner();
select tests.row_count('PI18 [+] … the archive says who did it, and nothing reached the general audit log',
  $q$ select 1 where exists (select 1 from public.pastoral_interviews where id = tests.interview('Bureau B') and archived_by = tests.uid('delegate'))
                 and not exists (select 1 from public.audit_logs where table_name = 'pastoral_interviews') $q$, 1);
rollback;

\echo
\echo == PJ. Interviews from SLM App v7.5
begin;
select tests.care_setup();
select tests.login('org1_admin');
select public.v75_stage(tests.org('org1'), 'membres', '[{"id":"m1","nom":"Kalala","prenom":"Josué","statut":"Actif"}]');
select public.v75_stage(tests.org('org1'), 'consultations', '[
  {"id":"c1","date":"2026-11-02","heure":"09:00","membre":"m1","conseiller":"Pasteur Samuel","motif":"Conseil spirituel","statut":"Effectuée",
   "prochainSuivi":"2026-11-20","notes":"confidentiel 1","fiche":{"lieu":"Bureau pastoral","demande":"…","suite":["Nouveau rendez-vous"],"majLe":"2026-11-02T10:00:00Z"}},
  {"id":"c2","date":"2026-11-05","nomExterne":"Personne de passage","conseiller":"Pasteur Samuel","notes":"confidentiel 2"},
  {"id":"c3","nomExterne":"Sans date"}]');
select count(*) from public.v75_apply(tests.org('org1'));
select tests.row_count('PJ01 [+] 2 interviews come across (one with a member, one by name); one without a date is left out',
  $q$ select 1 from public.v75_apply_interviews(tests.org('org1')) where created = 2 and skipped = 1 $q$, 1);
select tests.sees_nothing('PJ02 [-] the administrator who imported them cannot read them', $q$ select 1 from public.pastoral_interviews $q$);
select tests.sees_nothing('PJ03 [-] … nor the kept 7.5 records of the interviews', $q$ select 1 from public.v75_records where collection = 'consultations' $q$);
select tests.row_count('PJ04 [+] … while the kept member records stay readable for the import', $q$ select 1 from public.v75_records where collection = 'membres' $q$, 1);
select tests.login('b2_admin');
select tests.row_count('PJ05 [+] the senior pastor reads them: Josué''s, with its sheet (without 7.5''s save stamp), counsellor, follow-up and former motif',
  $q$ select 1 from public.pastoral_interviews i join public.persons p on p.id = i.person_id
      where p.first_name = 'Josué' and i.source = 'slm_75' and i.interview_on = date '2026-11-02' and i.interview_time = time '09:00'
        and i.counselor_name = 'Pasteur Samuel' and i.next_followup_on = date '2026-11-20' and i.topic = 'Conseil spirituel'
        and i.status = 'Effectuée' and i.sheet ->> 'lieu' = 'Bureau pastoral' and not i.sheet ? 'majLe' $q$, 1);
select tests.row_count('PJ06 [+] … and the one by name', $q$ select 1 from public.pastoral_interviews where external_name = 'Personne de passage' $q$, 1);
select tests.login('delegate');
select tests.sees_nothing('PJ07 [-] a counsellor does not see interviews that are not theirs', $q$ select 1 from public.pastoral_interviews $q$);
select tests.login('org1_admin');
select tests.row_count('PJ08 [+] importing again updates, never duplicates',
  $q$ select 1 from public.v75_apply_interviews(tests.org('org1')) where created = 0 and updated = 2 $q$, 1);
select tests.login('b1_admin');
select tests.rejects('PJ09 [-] a branch administrator cannot bring interviews across', $q$ select * from public.v75_apply_interviews(tests.org('org1')) $q$);
rollback;
