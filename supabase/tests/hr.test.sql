-- EYANO Church OS · Division 10, human resources: acceptance tests.
-- delegate = HR officer (view, manage, payroll); overseer = senior pastor (also approves);
-- org1_admin = organisation administrator (staff records, no pay); b2_admin = branch administrator of B2 (view B2 only);
-- staff with logins: outsider (director) ← member1 (officer) ← invitee (assistant): each supervises the next.

create function tests.hr_setup() returns void language plpgsql as $fn$
begin
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by) values
    (tests.org('org1'), tests.uid('delegate'), tests.role('hr_officer'), 'organization', tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('overseer'), tests.role('senior_pastor'), 'organization', tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('outsider'), tests.role('member'), 'organization', tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('invitee'), tests.role('member'), 'organization', tests.uid('org1_admin'));
  insert into public.fin_accounts (organization_id, branch_id, name, kind) values (tests.org('org1'), tests.branch('B1'), 'Caisse siège', 'cash');
end $fn$;
create function tests.emp(p_last text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.hr_employees where last_name = p_last $$;
create function tests.hpos(p_title text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.hr_positions where title = p_title $$;
create function tests.hleave(p_code text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.hr_leave_types where code = p_code and organization_id = tests.org('org1') $$;
create function tests.hexec(p_sql text) returns void language plpgsql security definer set search_path = '' as $$ begin execute p_sql; end $$;
create function tests.hcount(p_sql text) returns bigint language plpgsql security definer set search_path = '' as $$ declare n bigint; begin execute p_sql into n; return n; end $$;
create function tests.hval(p_sql text) returns text language plpgsql security definer set search_path = '' as $$ declare v text; begin execute p_sql into v; return v; end $$;
-- A Monday at least two weeks ahead, so leave days are predictable.
create function tests.next_monday() returns date language sql stable as $$ select (current_date + 14 + ((8 - extract(isodow from current_date + 14)::int) % 7))::date $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == HA. Structure, registration, reporting lines
begin;
select tests.hr_setup();
select tests.login('member1');
select tests.rejects('HA01 [-] a member does not create a department', $q$ insert into public.hr_departments (organization_id, name) values (tests.org('org1'), 'Département X') $q$);
select tests.login('org1_admin');
select tests.affects('HA02 [+] the administrator creates the departments', $q$ insert into public.hr_departments (organization_id, name) values (tests.org('org1'), 'Administration'), (tests.org('org1'), 'Pastorale') $q$, 2);
select tests.affects('HA03 [+] … and the positions, with reporting lines and a leadership post', $q$
  insert into public.hr_positions (organization_id, department_id, title, is_leadership, job_description)
  select tests.org('org1'), d.id, x.t, x.l, 'Description du poste ' || x.t from public.hr_departments d, (values ('Directeur', true), ('Agent', false), ('Assistant', false), ('Chef de service', true)) x(t, l)
  where d.name = 'Administration' $q$, 4);
update public.hr_positions set reports_to_position_id = tests.hpos('Directeur') where title in ('Agent', 'Chef de service');
update public.hr_positions set reports_to_position_id = tests.hpos('Agent') where title = 'Assistant';
select tests.login('delegate');
select tests.affects('HA04 [+] HR registers the director (with a login)', $q$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, position_id, category, start_date)
  values (tests.org('org1'), tests.uid('outsider'), 'Test', 'Director', tests.branch('B1'), tests.hpos('Directeur'), 'full_time', current_date - 400) $q$, 1);
select tests.affects('HA05 [+] … the officer under the director', $q$ insert into public.hr_employees (organization_id, profile_id, person_id, first_name, last_name, branch_id, position_id, supervisor_employee_id, category, start_date)
  values (tests.org('org1'), tests.uid('member1'), tests.person('Member1'), 'Test', 'Officer', tests.branch('B1'), tests.hpos('Agent'), tests.emp('Director'), 'full_time', current_date - 300) $q$, 1);
select tests.affects('HA06 [+] … and the assistant under the officer', $q$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, position_id, supervisor_employee_id, category, start_date, status)
  values (tests.org('org1'), tests.uid('invitee'), 'Test', 'Assistant', tests.branch('B1'), tests.hpos('Assistant'), tests.emp('Officer'), 'part_time', current_date - 60, 'probation') $q$, 1);
select tests.affects('HA07 [+] … and a staff member in branch B2, without a login', $q$ insert into public.hr_employees (organization_id, first_name, last_name, branch_id, category, start_date)
  values (tests.org('org1'), 'Test', 'Branchtwo', tests.branch('B2'), 'ministry_worker', current_date - 100) $q$, 1);
select tests.row_count('HA08 [+] staff numbers follow each other', $q$ select 1 from public.hr_employees where employee_number in ('EMP-0001', 'EMP-0002', 'EMP-0003', 'EMP-0004') $q$, 4);
select tests.row_count('HA09 [+] each file starts its post history', $q$ select 1 from public.hr_position_history where reason = 'initial' $q$, 4);
select tests.row_count('HA10 [+] registration keeps the status to active or probation', $q$ select 1 from public.hr_employees where status in ('active', 'probation') $q$, 4);
select tests.rejects('HA11 [-] a post is not changed by editing the file', $q$ update public.hr_employees set position_id = tests.hpos('Directeur') where last_name = 'Officer' $q$);
select tests.rejects('HA12 [-] a supervisor cannot report to their own report', $q$ select public.hr_change_post(tests.emp('Director'), tests.hpos('Directeur'), tests.branch('B1'), tests.emp('Assistant'), current_date, 'correction', null) $q$, '23514');
select tests.rejects('HA13 [-] a promotion is not recorded without an approved appointment', $q$ select public.hr_change_post(tests.emp('Assistant'), tests.hpos('Agent'), tests.branch('B1'), tests.emp('Director'), current_date, 'promotion', null) $q$, '23514');
select tests.rejects('HA14 [-] nor a move into a leadership post', $q$ select public.hr_change_post(tests.emp('Assistant'), tests.hpos('Chef de service'), tests.branch('B1'), tests.emp('Director'), current_date, 'transfer', null) $q$, '23514');
select tests.affects('HA15 [+] HR records a transfer', $q$ select public.hr_change_post(tests.emp('Branchtwo'), null, tests.branch('B1'), tests.emp('Director'), current_date, 'transfer', 'Besoin au siège') $q$, 1);
select tests.row_count('HA16 [+] … the history keeps both lines', $q$ select 1 from public.hr_position_history where employee_id = tests.emp('Branchtwo') $q$, 2);
select tests.rejects('HA17 [-] the history is never rewritten', $q$ update public.hr_position_history set note = 'x' $q$);
select tests.login('outsider');
select tests.row_count('HA18 [+] the director sees the officer and the assistant (whole line below)', $q$ select 1 from public.hr_employees where last_name in ('Officer', 'Assistant') $q$, 2);
select tests.login('member1');
select tests.row_count('HA19 [+] the officer sees self and the assistant, not the director', $q$ select last_name from public.hr_employees $q$, 2);
select tests.login('invitee');
select tests.row_count('HA20 [+] the assistant sees only their own file', $q$ select 1 from public.hr_employees $q$, 1);
select tests.row_count('HA21 [+] … but the whole organisation chart', $q$ select 1 from public.hr_positions $q$, 4);
select tests.affects('HA22 [-] … and does not edit their file', $q$ update public.hr_employees set phone = '000' where last_name = 'Assistant' $q$, 0);
select tests.login('b2_admin');
select tests.sees_nothing('HA23 [-] a B2 administrator sees no B1 staff', $q$ select 1 from public.hr_employees where branch_id = tests.branch('B1') $q$);
select tests.login('org2_admin');
select tests.sees_nothing('HA24 [-] another church sees no staff, no structure', $q$ select 1 from public.hr_employees union all select 1 from public.hr_positions union all select 1 from public.hr_position_history $q$);
select tests.anon();
select tests.rejects('HA25 [-] a visitor reads nothing', $q$ select 1 from public.hr_employees $q$);
rollback;

\echo
\echo == HB. Recruitment and appointment approval
begin;
select tests.hr_setup();
select tests.hexec($$ insert into public.hr_departments (organization_id, name) values (tests.org('org1'), 'Administration') $$);
select tests.hexec($$ insert into public.hr_positions (organization_id, department_id, title, is_leadership) select tests.org('org1'), id, 'Comptable', false from public.hr_departments $$);
select tests.hexec($$ insert into public.hr_positions (organization_id, department_id, title, is_leadership) select tests.org('org1'), id, 'Chef comptable', true from public.hr_departments $$);
select tests.login('delegate');
select tests.affects('HB01 [+] HR opens a vacancy', $q$ insert into public.hr_vacancies (organization_id, branch_id, position_id, title, status) values (tests.org('org1'), tests.branch('B1'), tests.hpos('Comptable'), 'Comptable (h/f)', 'open') $q$, 1);
select tests.affects('HB02 [+] … records two applications', $q$ insert into public.hr_candidates (organization_id, vacancy_id, full_name, phone, status) select tests.org('org1'), id, x.n, '+243000000' || x.i, 'shortlisted' from public.hr_vacancies, (values ('Jean Candidat', 1), ('Marie Postulante', 2)) x(n, i) $q$, 2);
select tests.rejects('HB03 [-] an interview is not closed without its score and recommendation', $q$ insert into public.hr_interviews (organization_id, candidate_id, scheduled_at, status) select tests.org('org1'), id, now(), 'done' from public.hr_candidates where full_name = 'Jean Candidat' $q$, '23514');
select tests.affects('HB04 [+] … schedules and evaluates an interview', $q$ insert into public.hr_interviews (organization_id, candidate_id, scheduled_at, status, score, recommendation) select tests.org('org1'), id, now(), 'done', 4, 'appoint' from public.hr_candidates where full_name = 'Jean Candidat' $q$, 1);
select tests.affects('HB05 [+] … and proposes the appointment', $q$ insert into public.hr_appointments (organization_id, kind, candidate_id, position_id, branch_id, category, starts_on, justification)
  select tests.org('org1'), 'hire', id, tests.hpos('Comptable'), tests.branch('B1'), 'full_time', current_date + 7, 'Meilleur entretien, expérience confirmée' from public.hr_candidates where full_name = 'Jean Candidat' $q$, 1);
select tests.rejects('HB06 [-] the same person is not proposed twice', $q$ insert into public.hr_appointments (organization_id, kind, candidate_id, position_id, branch_id, category, starts_on, justification)
  select tests.org('org1'), 'hire', id, tests.hpos('Comptable'), tests.branch('B1'), 'full_time', current_date + 7, 'Deuxième proposition identique' from public.hr_candidates where full_name = 'Jean Candidat' $q$, '23505');
select tests.rejects('HB07 [-] HR does not approve its own proposal', $q$ select public.hr_decide_appointment(id, 'approved', null) from public.hr_appointments $q$);
select tests.rejects('HB08 [-] … nor change it', $q$ update public.hr_appointments set starts_on = current_date $q$);
select tests.login('invitee');
select tests.sees_nothing('HB09 [-] a member sees no vacancy work, candidate or interview', $q$ select 1 from public.hr_candidates union all select 1 from public.hr_interviews union all select 1 from public.hr_appointments $q$);
select tests.login('overseer');
select tests.row_count('HB10 [+] the senior pastor sees the proposal and the candidate', $q$ select 1 from public.hr_appointments a join public.hr_candidates c on c.id = a.candidate_id $q$, 1);
select tests.rejects('HB11 [-] returning it gives the reason', $q$ select public.hr_decide_appointment(id, 'returned', '') from public.hr_appointments $q$, '23514');
select tests.affects('HB12 [+] the senior pastor approves', $q$ select public.hr_decide_appointment(id, 'approved', null) from public.hr_appointments $q$, 1);
select tests.row_count('HB13 [+] … the staff file exists, on probation, from the approved date', $q$ select 1 from public.hr_employees where last_name = 'Candidat' and first_name = 'Jean' and status = 'probation' and start_date = current_date + 7 $q$, 1);
select tests.row_count('HB14 [+] … its history points to the appointment', $q$ select 1 from public.hr_position_history h join public.hr_appointments a on a.id = h.appointment_id where h.employee_id = tests.emp('Candidat') $q$, 1);
select tests.row_count('HB15 [+] … the candidate is appointed and the vacancy filled', $q$ select 1 from public.hr_candidates c join public.hr_vacancies v on v.id = c.vacancy_id where c.status = 'appointed' and v.status = 'filled' $q$, 1);
select tests.login('org1_admin');
select tests.affects('HB16 [+] the administrator proposes a promotion to a leadership post', $q$ insert into public.hr_appointments (organization_id, kind, employee_id, position_id, branch_id, starts_on, justification)
  values (tests.org('org1'), 'leadership', tests.emp('Candidat'), tests.hpos('Chef comptable'), tests.branch('B1'), current_date + 30, 'Nomination au poste de chef comptable') $q$, 1);
select tests.login('overseer');
select tests.affects('HB17 [+] the senior pastor approves it', $q$ select public.hr_decide_appointment(id, 'approved', 'Validé') from public.hr_appointments where kind = 'leadership' $q$, 1);
select tests.row_count('HB18 [+] … the post changes and the history says leadership', $q$ select 1 from public.hr_employees e join public.hr_position_history h on h.employee_id = e.id and h.reason = 'leadership'
  where e.last_name = 'Candidat' and e.position_id = tests.hpos('Chef comptable') $q$, 1);
select tests.affects('HB19 [+] the senior pastor (who also does HR) proposes another move', $q$ insert into public.hr_appointments (organization_id, kind, employee_id, position_id, branch_id, starts_on, justification)
  values (tests.org('org1'), 'transfer', tests.emp('Candidat'), tests.hpos('Comptable'), tests.branch('B2'), current_date + 60, 'Renfort de la branche B2') $q$, 1);
select tests.rejects('HB20 [-] … and cannot approve it alone', $q$ select public.hr_decide_appointment(id, 'approved', null) from public.hr_appointments where kind = 'transfer' $q$);
rollback;

\echo
\echo == HC. Contracts, expiry alerts, documents and file permissions
begin;
select tests.hr_setup();
select tests.hexec($$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, category, start_date) values
  (tests.org('org1'), tests.uid('outsider'), 'Test', 'Director', tests.branch('B1'), 'full_time', current_date - 400) $$);
select tests.hexec($$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, supervisor_employee_id, category, start_date) values
  (tests.org('org1'), tests.uid('member1'), 'Test', 'Officer', tests.branch('B1'), tests.emp('Director'), 'full_time', current_date - 300) $$);
select tests.login('delegate');
select tests.rejects('HC01 [-] a fixed-term contract needs its end date', $q$ insert into public.hr_contracts (organization_id, employee_id, reference, kind, starts_on, status) values (tests.org('org1'), tests.emp('Officer'), 'CT-001', 'fixed_term', current_date - 300, 'active') $q$, '23514');
select tests.affects('HC02 [+] HR records an active fixed-term contract ending in 30 days', $q$ insert into public.hr_contracts (organization_id, employee_id, reference, kind, starts_on, ends_on, status, signed_on)
  values (tests.org('org1'), tests.emp('Officer'), 'CT-001', 'fixed_term', current_date - 300, current_date + 30, 'active', current_date - 300) $q$, 1);
select tests.rejects('HC03 [-] a second active contract is refused', $q$ insert into public.hr_contracts (organization_id, employee_id, reference, kind, starts_on, status) values (tests.org('org1'), tests.emp('Officer'), 'CT-002', 'permanent', current_date, 'active') $q$, '23514');
select tests.row_count('HC04 [+] the dashboard warns of the contract ending, with the name, for HR', $q$ select 1 from jsonb_array_elements(public.hr_dashboard(tests.org('org1')) -> 'contracts_ending') x where x ->> 'name' = 'Test Officer' $q$, 1);
select tests.rejects('HC05 [-] a renewal must extend the contract', $q$ select public.hr_renew_contract(id, 'CT-001-R', current_date + 10, null) from public.hr_contracts $q$, '23514');
select tests.affects('HC06 [+] HR renews it for a year', $q$ select public.hr_renew_contract(id, 'CT-001-R', current_date + 395, 'Renouvellement') from public.hr_contracts where reference = 'CT-001' $q$, 1);
select tests.row_count('HC07 [+] … the old one is "renewed", the new one active from the next day', $q$ select 1 from public.hr_contracts a join public.hr_contracts b on b.renewed_from_id = a.id
  where a.status = 'renewed' and b.status = 'active' and b.starts_on = a.ends_on + 1 $q$, 1);
select tests.rejects('HC08 [-] a renewed contract is not edited', $q$ update public.hr_contracts set notes = 'x' where reference = 'CT-001' $q$);
select tests.row_count('HC09 [+] … and no longer shows as ending soon', $q$ select 1 where jsonb_array_length(public.hr_dashboard(tests.org('org1')) -> 'contracts_ending') = 0 $q$, 1);
select tests.affects('HC10 [+] HR files the signed contract (private, shared with the person)', $q$ insert into public.hr_documents (organization_id, employee_id, category, title, file_name, mime_type, storage_path, visible_to_employee)
  values (tests.org('org1'), tests.emp('Officer'), 'contract', 'Contrat signé', 'contrat.pdf', 'application/pdf', 'x', true) $q$, 1);
select tests.affects('HC11 [+] … and an identity paper, HR only', $q$ insert into public.hr_documents (organization_id, employee_id, category, title, file_name, mime_type, storage_path)
  values (tests.org('org1'), tests.emp('Officer'), 'identity', 'Carte', 'carte.jpg', 'image/jpeg', 'x') $q$, 1);
select tests.rejects('HC12 [-] a medical paper is never shared with anyone but HR', $q$ insert into public.hr_documents (organization_id, employee_id, category, title, file_name, mime_type, storage_path, visible_to_employee)
  values (tests.org('org1'), tests.emp('Officer'), 'medical', 'Certificat', 'certif.pdf', 'application/pdf', 'x', true) $q$, '23514');
select tests.row_count('HC13 [+] the database fixes the storage path', $q$ select 1 from public.hr_documents where storage_path = organization_id || '/' || id || '/' || file_name $q$, 2);
select tests.affects('HC14 [+] HR uploads the contract file at that path', $q$ insert into storage.objects (bucket_id, name) select 'hr-documents', storage_path from public.hr_documents where file_name = 'contrat.pdf' $q$, 1);
select tests.affects('HC15 [+] … and the identity paper', $q$ insert into storage.objects (bucket_id, name) select 'hr-documents', storage_path from public.hr_documents where file_name = 'carte.jpg' $q$, 1);
select tests.rejects('HC16 [-] no file goes to a path without its document row', $q$ insert into storage.objects (bucket_id, name) values ('hr-documents', tests.org('org1') || '/' || gen_random_uuid() || '/autre.pdf') $q$);
select tests.affects('HC17 [+] HR (with payroll) files a pay paper', $q$ insert into public.hr_documents (organization_id, employee_id, category, title, file_name, mime_type, storage_path)
  values (tests.org('org1'), tests.emp('Officer'), 'payslip', 'Bulletin', 'bulletin.pdf', 'application/pdf', 'x') $q$, 1);
select tests.row_count('HC18 [+] … which is pay-confidential by force', $q$ select 1 from public.hr_documents where category = 'payslip' and confidentiality = 'pay' $q$, 1);
select tests.hexec($$ insert into storage.objects (bucket_id, name) select 'hr-documents', storage_path from public.hr_documents where category = 'payslip' $$);
select tests.login('org1_admin');
select tests.row_count('HC19 [+] the administrator (no pay) opens the HR papers', $q$ select 1 from storage.objects where bucket_id = 'hr-documents' and name not like '%bulletin.pdf' $q$, 2);
select tests.sees_nothing('HC20 [-] … but not the pay paper, nor its row', $q$ select 1 from storage.objects where name like '%bulletin.pdf' union all select 1 from public.hr_documents where category = 'payslip' $q$);
select tests.rejects('HC21 [-] … and cannot file one', $q$ insert into public.hr_documents (organization_id, employee_id, category, title, file_name, mime_type, storage_path)
  values (tests.org('org1'), tests.emp('Officer'), 'payslip', 'Bulletin 2', 'bulletin2.pdf', 'application/pdf', 'x') $q$);
select tests.login('member1');
select tests.row_count('HC22 [+] the person reads their contract and its file', $q$ select 1 from public.hr_contracts c, storage.objects o where c.reference = 'CT-001-R' and o.name like '%contrat.pdf' $q$, 1);
select tests.sees_nothing('HC23 [-] … not the papers kept by HR', $q$ select 1 from storage.objects where name like '%carte.jpg' or name like '%bulletin.pdf' $q$);
select tests.rejects('HC24 [-] … and uploads nothing', $q$ insert into storage.objects (bucket_id, name) select 'hr-documents', storage_path from public.hr_documents limit 1 $q$);
select tests.login('outsider');
select tests.sees_nothing('HC25 [-] the supervisor sees no contract and no document of the team', $q$ select 1 from public.hr_contracts union all select 1 from public.hr_documents union all select 1 from storage.objects $q$);
select tests.login('org2_admin');
select tests.sees_nothing('HC26 [-] another church opens nothing', $q$ select 1 from public.hr_contracts union all select 1 from public.hr_documents union all select 1 from storage.objects $q$);
select tests.login('delegate');
select tests.affects('HC27 [+] HR records a departure', $q$ select public.hr_record_departure(tests.emp('Officer'), current_date, 'resigned', 'Départ volontaire') $q$, 1);
select tests.row_count('HC28 [+] … the file is closed, the contract ended, the history says departure', $q$ select 1 from public.hr_employees e, public.hr_contracts c, public.hr_position_history h
  where e.last_name = 'Officer' and e.status = 'left' and c.employee_id = e.id and c.status = 'ended' and h.employee_id = e.id and h.reason = 'departure' $q$, 1);
rollback;

\echo
\echo == HD. Leave: entitlement, supervisor then HR, balances
begin;
select tests.hr_setup();
select tests.hexec($$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, category, start_date) values
  (tests.org('org1'), tests.uid('outsider'), 'Test', 'Director', tests.branch('B1'), 'full_time', current_date - 400) $$);
select tests.hexec($$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, supervisor_employee_id, category, start_date) values
  (tests.org('org1'), tests.uid('member1'), 'Test', 'Officer', tests.branch('B1'), tests.emp('Director'), 'full_time', current_date - 300) $$);
select tests.hexec($$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, supervisor_employee_id, category, start_date) values
  (tests.org('org1'), tests.uid('invitee'), 'Test', 'Assistant', tests.branch('B1'), tests.emp('Officer'), 'full_time', current_date - 60) $$);
select tests.login('delegate');
select tests.affects('HD01 [+] HR sets up the leave types (no day counts)', $q$ select public.hr_setup(tests.org('org1')) $q$, 1);
select tests.row_count('HD02 [+] … seven types, none with an entitlement yet', $q$ select 1 from public.hr_leave_types where annual_days is null $q$, 7);
select tests.affects('HD03 [+] HR gives the officer 20 days of annual leave', $q$ insert into public.hr_leave_balances (organization_id, employee_id, leave_type_id, year, entitled_days)
  values (tests.org('org1'), tests.emp('Officer'), tests.hleave('annual'), extract(year from tests.next_monday())::int, 20) $q$, 1);
select tests.login('member1');
select tests.affects('HD04 [+] the officer asks for a week (Monday to Friday)', $q$ insert into public.hr_leave_requests (organization_id, employee_id, leave_type_id, starts_on, ends_on, reason, status)
  values (tests.org('org1'), tests.emp('Officer'), tests.hleave('annual'), tests.next_monday(), tests.next_monday() + 4, 'Vacances', 'approved') $q$, 1);
select tests.row_count('HD05 [+] … counted as 5 working days, and waiting', $q$ select 1 from public.hr_leave_requests where days = 5 and status = 'requested' $q$, 1);
select tests.rejects('HD06 [-] … the officer cannot approve it', $q$ select public.hr_decide_leave(id, 'approve', null) from public.hr_leave_requests $q$);
select tests.rejects('HD07 [-] … nor change its status', $q$ update public.hr_leave_requests set status = 'approved' $q$);
select tests.rejects('HD08 [-] overlapping days are refused', $q$ insert into public.hr_leave_requests (organization_id, employee_id, leave_type_id, starts_on, ends_on)
  values (tests.org('org1'), tests.emp('Officer'), tests.hleave('annual'), tests.next_monday() + 2, tests.next_monday() + 8) $q$, '23514');
select tests.login('invitee');
select tests.sees_nothing('HD09 [-] the assistant (below) does not see the officer''s leave', $q$ select 1 from public.hr_leave_requests $q$);
select tests.login('outsider');
select tests.row_count('HD10 [+] the director (supervisor) sees it', $q$ select 1 from public.hr_leave_requests $q$, 1);
select tests.row_count('HD11 [+] the director approves first', $q$ select 1 where public.hr_decide_leave((select id from public.hr_leave_requests), 'approve', null) = 'supervisor_approved' $q$, 1);
select tests.rejects('HD12 [-] … but the final approval is HR''s', $q$ select public.hr_decide_leave(id, 'approve', null) from public.hr_leave_requests $q$, '42501');
select tests.login('delegate');
select tests.row_count('HD13 [+] HR approves', $q$ select 1 where public.hr_decide_leave((select id from public.hr_leave_requests), 'approve', null) = 'approved' $q$, 1);
select tests.row_count('HD14 [+] 15 days remain', $q$ select 1 where public.hr_leave_available(tests.emp('Officer'), tests.hleave('annual'), extract(year from tests.next_monday())::int) = 15 $q$, 1);
select tests.login('member1');
select tests.affects('HD15 [+] the officer asks for 20 more days', $q$ insert into public.hr_leave_requests (organization_id, employee_id, leave_type_id, starts_on, ends_on)
  values (tests.org('org1'), tests.emp('Officer'), tests.hleave('annual'), tests.next_monday() + 7, tests.next_monday() + 32) $q$, 1);
select tests.login('delegate');
select tests.rejects('HD16 [-] HR cannot approve more than is left', $q$ select public.hr_decide_leave(id, 'approve', null) from public.hr_leave_requests where status = 'requested' $q$, '23514');
select tests.rejects('HD17 [-] a refusal gives its reason', $q$ select public.hr_decide_leave(id, 'reject', ' ') from public.hr_leave_requests where status = 'requested' $q$, '23514');
select tests.row_count('HD18 [+] HR refuses it with a reason', $q$ select 1 where public.hr_decide_leave((select id from public.hr_leave_requests where status = 'requested'), 'reject', 'Solde insuffisant') = 'rejected' $q$, 1);
select tests.login('invitee');
select tests.affects('HD19 [+] the assistant asks for sick leave (dates only)', $q$ insert into public.hr_leave_requests (organization_id, employee_id, leave_type_id, starts_on, ends_on)
  values (tests.org('org1'), tests.emp('Assistant'), tests.hleave('sick'), tests.next_monday(), tests.next_monday() + 1) $q$, 1);
select tests.affects('HD20 [+] … and cancels it before it starts', $q$ select public.hr_cancel_leave(id) from public.hr_leave_requests where employee_id = tests.emp('Assistant') $q$, 1);
select tests.affects('HD21 [+] … then asks again', $q$ insert into public.hr_leave_requests (organization_id, employee_id, leave_type_id, starts_on, ends_on)
  values (tests.org('org1'), tests.emp('Assistant'), tests.hleave('sick'), tests.next_monday(), tests.next_monday() + 1) $q$, 1);
select tests.login('outsider');
select tests.row_count('HD22 [+] the director (two levels up) gives the first approval', $q$ select 1 where public.hr_decide_leave((select id from public.hr_leave_requests where employee_id = tests.emp('Assistant') and status = 'requested'), 'approve', null) = 'supervisor_approved' $q$, 1);
select tests.login('delegate');
select tests.row_count('HD23 [+] HR approves a leave with no fixed entitlement', $q$ select 1 where public.hr_decide_leave((select id from public.hr_leave_requests where employee_id = tests.emp('Assistant') and status = 'supervisor_approved'), 'approve', null) = 'approved' $q$, 1);
select tests.login('org2_admin');
select tests.sees_nothing('HD24 [-] another church sees no leave', $q$ select 1 from public.hr_leave_requests union all select 1 from public.hr_leave_balances $q$);
rollback;

\echo
\echo == HE. Attendance and absences
begin;
select tests.hr_setup();
select tests.hexec($$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, category, start_date) values
  (tests.org('org1'), tests.uid('outsider'), 'Test', 'Director', tests.branch('B1'), 'full_time', current_date - 400) $$);
select tests.hexec($$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, supervisor_employee_id, category, start_date) values
  (tests.org('org1'), tests.uid('member1'), 'Test', 'Officer', tests.branch('B1'), tests.emp('Director'), 'full_time', current_date - 300) $$);
select tests.login('member1');
select tests.affects('HE01 [+] the officer checks in', $q$ select public.hr_check_in(false) $q$, 1);
select tests.affects('HE02 [+] … and out', $q$ select public.hr_check_out() $q$, 1);
select tests.row_count('HE03 [+] … one line for today, present, with both times', $q$ select 1 from public.hr_attendance where status = 'present' and check_in is not null and check_out is not null $q$, 1);
select tests.rejects('HE04 [-] the officer does not write attendance directly', $q$ insert into public.hr_attendance (organization_id, employee_id, work_date, status) values (tests.org('org1'), tests.emp('Officer'), current_date - 1, 'present') $q$);
select tests.login('outsider');
select tests.affects('HE05 [+] the supervisor records yesterday''s absence', $q$ insert into public.hr_attendance (organization_id, employee_id, work_date, status, note) values (tests.org('org1'), tests.emp('Officer'), current_date - 1, 'absent', 'Sans nouvelles') $q$, 1);
select tests.rejects('HE06 [-] … but not tomorrow''s', $q$ insert into public.hr_attendance (organization_id, employee_id, work_date, status) values (tests.org('org1'), tests.emp('Officer'), current_date + 1, 'absent') $q$, '23514');
select tests.rejects('HE07 [-] … nor their own', $q$ insert into public.hr_attendance (organization_id, employee_id, work_date, status) values (tests.org('org1'), tests.emp('Director'), current_date - 1, 'present') $q$);
select tests.login('org2_admin');
select tests.sees_nothing('HE08 [-] another church sees no attendance', $q$ select 1 from public.hr_attendance $q$);
rollback;

\echo
\echo == HF. Performance: objectives, reviews, feedback, promotion recommendation
begin;
select tests.hr_setup();
select tests.hexec($$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, category, start_date) values
  (tests.org('org1'), tests.uid('outsider'), 'Test', 'Director', tests.branch('B1'), 'full_time', current_date - 400) $$);
select tests.hexec($$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, supervisor_employee_id, category, start_date) values
  (tests.org('org1'), tests.uid('member1'), 'Test', 'Officer', tests.branch('B1'), tests.emp('Director'), 'full_time', current_date - 300) $$);
select tests.hexec($$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, supervisor_employee_id, category, start_date) values
  (tests.org('org1'), tests.uid('invitee'), 'Test', 'Assistant', tests.branch('B1'), tests.emp('Officer'), 'full_time', current_date - 60) $$);
select tests.login('delegate');
select tests.affects('HF01 [+] HR creates the year''s cycle', $q$ insert into public.hr_review_cycles (organization_id, name, starts_on, ends_on) values (tests.org('org1'), 'Évaluation annuelle', current_date - 30, current_date + 60) $q$, 1);
select tests.row_count('HF02 [+] opening it gives every person a review, with their supervisor as reviewer', $q$ select 1 where public.hr_open_cycle((select id from public.hr_review_cycles)) = 3 $q$, 1);
select tests.login('outsider');
select tests.affects('HF03 [+] the director sets the officer an objective', $q$ insert into public.hr_objectives (organization_id, employee_id, title, weight) values (tests.org('org1'), tests.emp('Officer'), 'Mettre à jour le registre', 40) $q$, 1);
select tests.login('member1');
select tests.affects('HF04 [+] the officer updates its progress', $q$ update public.hr_objectives set status = 'in_progress' $q$, 1);
select tests.rejects('HF05 [-] … but not its title', $q$ update public.hr_objectives set title = 'Autre chose' $q$);
select tests.affects('HF06 [+] the officer writes the self-assessment', $q$ select public.hr_review_self(id, 'J''ai tenu le registre et formé l''assistant.') from public.hr_reviews where employee_id = tests.emp('Officer') $q$, 1);
select tests.rejects('HF07 [-] … and cannot review themselves', $q$ select public.hr_review_manager(id, 'Excellent travail toute l''année', 5, null, null, null, true) from public.hr_reviews where employee_id = tests.emp('Officer') $q$);
select tests.rejects('HF08 [-] … nor edit the review row', $q$ update public.hr_reviews set rating = 5 $q$);
select tests.affects('HF09 [+] the officer reviews the assistant (a report)', $q$ select public.hr_review_manager(id, 'Bon début, ponctuel et appliqué.', 3, 'Ponctualité', 'Rédaction', 'Formation bureautique', false) from public.hr_reviews where employee_id = tests.emp('Assistant') $q$, 1);
select tests.login('invitee');
select tests.sees_nothing('HF10 [-] the assistant does not see the officer''s review', $q$ select 1 from public.hr_reviews where employee_id = tests.emp('Officer') $q$);
select tests.affects('HF11 [+] the assistant reads and acknowledges their own, with a comment', $q$ select public.hr_review_acknowledge(id, 'Merci, je suis d''accord.') from public.hr_reviews $q$, 1);
select tests.login('outsider');
select tests.affects('HF12 [+] the director reviews the officer and recommends a promotion', $q$ select public.hr_review_manager(id, 'Très bon travail, autonome et fiable.', 5, 'Organisation', null, 'Formation à l''encadrement', true) from public.hr_reviews where employee_id = tests.emp('Officer') $q$, 1);
select tests.rejects('HF13 [-] a review is given once', $q$ select public.hr_review_manager(id, 'Autre avis après coup.', 2, null, null, null, false) from public.hr_reviews where employee_id = tests.emp('Officer') $q$, '23514');
select tests.login('overseer');
select tests.row_count('HF14 [+] management sees the review status on the dashboard', $q$ select 1 where (public.hr_dashboard(tests.org('org1')) -> 'reviews' -> 'by_status' ->> 'reviewed')::int = 1
                                                                                           and (public.hr_dashboard(tests.org('org1')) -> 'reviews' -> 'by_status' ->> 'acknowledged')::int = 1 $q$, 1);
select tests.login('org2_admin');
select tests.sees_nothing('HF15 [-] another church sees no review or objective', $q$ select 1 from public.hr_reviews union all select 1 from public.hr_objectives $q$);
rollback;

\echo
\echo == HG. Training and the Academy
begin;
select tests.hr_setup();
select tests.hexec($$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, category, start_date) values
  (tests.org('org1'), tests.uid('member1'), 'Test', 'Officer', tests.branch('B1'), 'full_time', current_date - 300),
  (tests.org('org1'), tests.uid('invitee'), 'Test', 'Assistant', tests.branch('B1'), 'part_time', current_date - 60) $$);
select tests.login('delegate');
select tests.affects('HG01 [+] HR makes child-protection training mandatory for all, renewed every 24 months', $q$ insert into public.hr_training_requirements (organization_id, title, kind, applies_to, renew_months)
  values (tests.org('org1'), 'Protection de l''enfance', 'mandatory', 'all', 24) $q$, 1);
select tests.affects('HG02 [+] … records the officer''s completion', $q$ insert into public.hr_training (organization_id, employee_id, requirement_id, title, kind, status, completed_on, expires_on)
  select tests.org('org1'), tests.emp('Officer'), id, title, 'mandatory', 'completed', current_date - 10, current_date + 700 from public.hr_training_requirements $q$, 1);
select tests.rejects('HG03 [-] a completed training needs its date', $q$ insert into public.hr_training (organization_id, employee_id, title, kind, status) values (tests.org('org1'), tests.emp('Assistant'), 'Leadership', 'leadership', 'completed') $q$, '23514');
select tests.row_count('HG04 [+] the dashboard shows 1 of 2 mandatory trainings done', $q$ select 1 where (public.hr_dashboard(tests.org('org1')) ->> 'training_required')::int = 2 and (public.hr_dashboard(tests.org('org1')) ->> 'training_done')::int = 1 $q$, 1);
select tests.login('member1');
select tests.row_count('HG05 [+] the officer sees their own training', $q$ select 1 from public.hr_training $q$, 1);
select tests.rejects('HG06 [-] … but does not record training', $q$ insert into public.hr_training (organization_id, employee_id, title, kind) values (tests.org('org1'), tests.emp('Officer'), 'Auto-déclaré', 'other') $q$);
rollback;

\echo
\echo == HH. Payroll: off until checked, computed from the church rates, approved by another person, paid through finance
begin;
select tests.hr_setup();
select tests.hexec($$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, category, start_date) values
  (tests.org('org1'), tests.uid('outsider'), 'Test', 'Director', tests.branch('B1'), 'full_time', current_date - 400) $$);
select tests.hexec($$ insert into public.hr_employees (organization_id, profile_id, first_name, last_name, branch_id, supervisor_employee_id, category, start_date) values
  (tests.org('org1'), tests.uid('member1'), 'Test', 'Officer', tests.branch('B1'), tests.emp('Director'), 'full_time', current_date - 300) $$);
select tests.login('org1_admin');
select tests.rejects('HH01 [-] the administrator does not set a salary', $q$ insert into public.hr_salaries (organization_id, employee_id, base_amount, currency, effective_from) values (tests.org('org1'), tests.emp('Officer'), 500, 'USD', current_date - 300) $q$);
select tests.login('delegate');
select tests.affects('HH02 [+] payroll sets the officer''s salary', $q$ insert into public.hr_salaries (organization_id, employee_id, base_amount, currency, effective_from) values (tests.org('org1'), tests.emp('Officer'), 500, 'USD', current_date - 300) $q$, 1);
select tests.affects('HH03 [+] … and the director''s', $q$ insert into public.hr_salaries (organization_id, employee_id, base_amount, currency, effective_from) values (tests.org('org1'), tests.emp('Director'), 800, 'USD', current_date - 400) $q$, 1);
select tests.rejects('HH04 [-] a salary line is never edited (a new line is added)', $q$ update public.hr_salaries set base_amount = 900 $q$);
select tests.affects('HH05 [+] payroll enters the church''s own components', $q$ insert into public.hr_pay_components (organization_id, code, name, kind, calculation, default_value, applies_to_all) values
  (tests.org('org1'), 'transport', 'Transport', 'allowance', 'fixed', 50, true),
  (tests.org('org1'), 'pension', 'Retenue retraite', 'deduction', 'percent_of_gross', 5, true),
  (tests.org('org1'), 'employer', 'Charge patronale', 'employer', 'percent_of_base', 3, true) $q$, 3);
select tests.rejects('HH06 [-] no payroll before someone records that the rates were checked', $q$ select public.hr_prepare_run(tests.org('org1'), to_char(current_date, 'YYYY-MM')) $q$, '23514');
select tests.rejects('HH07 [-] switching payroll on needs who checked, when and against what', $q$ select public.hr_set_payroll(tests.org('org1'), true, 'Comptable externe', current_date, '') $q$, '23514');
select tests.affects('HH08 [+] payroll is switched on with that record', $q$ select public.hr_set_payroll(tests.org('org1'), true, 'Cabinet comptable', current_date, 'Taux vérifiés contre la réglementation en vigueur') $q$, 1);
select tests.affects('HH09 [+] payroll prepares the month', $q$ select public.hr_prepare_run(tests.org('org1'), to_char(current_date, 'YYYY-MM')) $q$, 1);
select tests.row_count('HH10 [+] the officer''s payslip: 500 + 50 = 550 gross, 5 % = 27.50 deducted, 522.50 net, 15 employer cost', $q$ select 1 from public.hr_payslips
  where employee_id = tests.emp('Officer') and gross = 550 and deductions = 27.50 and net = 522.50 and employer_cost = 15 $q$, 1);
select tests.row_count('HH11 [+] run totals: 2 payslips, 1 330 net (522.50 + 807.50)', $q$ select 1 from public.hr_payroll_runs where (totals -> 'USD' ->> 'count')::int = 2 and (totals -> 'USD' ->> 'net')::numeric = 1330 $q$, 1);
select tests.rejects('HH12 [-] a payslip is never edited by hand', $q$ update public.hr_payslips set net = 1000 $q$);
select tests.login('member1');
select tests.sees_nothing('HH13 [-] the officer sees no payslip before approval, and no salary', $q$ select 1 from public.hr_payslips union all select 1 from public.hr_salaries $q$);
select tests.login('delegate');
select tests.affects('HH14 [+] payroll submits the run', $q$ select public.hr_run_action(id, 'submit', null) from public.hr_payroll_runs $q$, 1);
select tests.rejects('HH15 [-] … and cannot approve it', $q$ select public.hr_run_action(id, 'approve', null) from public.hr_payroll_runs $q$);
select tests.login('overseer');
select tests.affects('HH16 [+] the senior pastor approves', $q$ select public.hr_run_action(id, 'approve', null) from public.hr_payroll_runs $q$, 1);
select tests.login('member1');
select tests.row_count('HH17 [+] now the officer reads their own payslip only', $q$ select employee_id from public.hr_payslips $q$, 1);
select tests.login('outsider');
select tests.row_count('HH18 [-] the supervisor sees their own payslip, not the officer''s', $q$ select 1 from public.hr_payslips where employee_id = tests.emp('Officer') $q$, 0);
select tests.login('org1_admin');
select tests.sees_nothing('HH19 [-] the administrator sees no pay at all', $q$ select 1 from public.hr_payslips union all select 1 from public.hr_salaries union all select 1 from public.hr_payroll_runs union all select 1 from public.hr_pay_components $q$);
select tests.login('delegate');
select tests.affects('HH20 [+] payroll sends the approved run to finance', $q$ select public.hr_run_action(id, 'send', null) from public.hr_payroll_runs $q$, 1);
select tests.row_count('HH21 [+] … one payment request for the net total, in the "fixed costs and staff" heading', $q$ select 1 where tests.hcount($s$ select count(*) from public.fin_requests where payroll_run_id is not null and amount = 1330 and rubric = 'fixes' and status = 'in_progress' $s$) = 1 $q$, 1);
select tests.rejects('HH22 [-] an approved run is not cancelled', $q$ select public.hr_run_action(id, 'cancel', null) from public.hr_payroll_runs $q$, '23514');
select tests.rejects('HH23 [-] the same month is not prepared again', $q$ select public.hr_prepare_run(tests.org('org1'), to_char(current_date, 'YYYY-MM')) $q$, '23514');
select tests.login('org2_admin');
select tests.sees_nothing('HH24 [-] another church sees no pay', $q$ select 1 from public.hr_payslips union all select 1 from public.hr_salaries union all select 1 from public.hr_payroll_runs $q$);
rollback;

\echo
\echo == HI. Dashboard
begin;
select tests.hr_setup();
select tests.hexec($$ insert into public.hr_departments (organization_id, name) values (tests.org('org1'), 'Administration') $$);
select tests.hexec($$ insert into public.hr_employees (organization_id, first_name, last_name, branch_id, department_id, category, start_date) select tests.org('org1'), 'Test', x, tests.branch('B1'), id, 'full_time', current_date - 10 from public.hr_departments, unnest(array['Un', 'Deux']) x $$);
select tests.hexec($$ insert into public.hr_employees (organization_id, first_name, last_name, branch_id, category, start_date) values (tests.org('org1'), 'Test', 'Trois', tests.branch('B2'), 'ministry_worker', current_date - 10) $$);
select tests.login('overseer');
select tests.row_count('HI01 [+] management sees the totals by branch, department and category', $q$ select 1 where (public.hr_dashboard(tests.org('org1')) ->> 'total')::int = 3
  and jsonb_array_length(public.hr_dashboard(tests.org('org1')) -> 'by_branch') = 2 and (public.hr_dashboard(tests.org('org1')) -> 'by_category' ->> 'ministry_worker')::int = 1 $q$, 1);
select tests.login('b2_admin');
select tests.row_count('HI02 [+] a branch administrator counts their branch only', $q$ select 1 where (public.hr_dashboard(tests.org('org1')) ->> 'total')::int = 1 $q$, 1);
select tests.login('invitee');
select tests.row_count('HI03 [-] a member gets no dashboard', $q$ select 1 where public.hr_dashboard(tests.org('org1')) is null $q$, 1);
rollback;
