-- CHURCH OS · Division 03 · increment A: prayer requests, confidential cases, appointments.
-- delegate, overseer: Pastoral Counselors of B1. b2_admin: also Senior Pastor of org1.
-- org1_admin (Organization Administrator) and b1_admin (Branch Administrator) hold no case permission.
-- member1: a member with a login, person "Member1" in B1. Alpha: a person of B1 without login.

create function tests.prayer(p_title text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.prayer_requests where title = p_title $$;
create function tests.pcase(p_ref text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.pastoral_cases where reference = p_ref $$;
create function tests.appointment(p_topic text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.counseling_appointments where topic = p_topic $$;
create function tests.events(p_type text, p_id uuid, p_action text) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from public.pastoral_events where subject_type = p_type and subject_id = p_id and action = p_action $$;
create function tests.care_setup() returns void language plpgsql as $fn$
begin
  perform tests.membership_setup();
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id) values
    (tests.org('org1'), tests.uid('delegate'), tests.role('pastoral_counselor'), 'branch', tests.branch('B1')),
    (tests.org('org1'), tests.uid('overseer'), tests.role('pastoral_counselor'), 'branch', tests.branch('B1'));
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type) values
    (tests.org('org1'), tests.uid('b2_admin'), tests.role('senior_pastor'), 'organization');
end $fn$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == PA. Prayer requests: submission and routing
begin;
select tests.care_setup();
select tests.login('member1');
select tests.affects('PA01 [+] a member submits a prayer request from their space',
  $q$ insert into public.prayer_requests (organization_id, branch_id, person_id, title, description, category, confidentiality, status, assigned_profile_id)
      values (tests.org('org1'), tests.branch('B2'), tests.person('Member1'), 'Pour mon travail', 'détail', 'work', 'pastoral', 'resolved', tests.uid('delegate')) $q$, 1);
select tests.row_count('PA02 [+] … it starts as submitted, unassigned, in the member''s own branch, whatever was sent',
  $q$ select 1 from public.prayer_requests where title = 'Pour mon travail' and status = 'submitted' and assigned_profile_id is null
      and branch_id = tests.branch('B1') and source = 'portal' $q$, 1);
select tests.affects('PA03 [+] the member submits a PRIVATE request',
  $q$ insert into public.prayer_requests (organization_id, branch_id, person_id, title, description, category, confidentiality)
      values (tests.org('org1'), tests.branch('B1'), tests.person('Member1'), 'Très personnel', 'secret', 'family', 'private') $q$, 1);
select tests.rejects('PA04 [-] a member cannot submit in someone else''s name',
  $q$ insert into public.prayer_requests (organization_id, branch_id, person_id, title) values (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), 'Faux') $q$);
select tests.row_count('PA05 [+] the member sees their two requests', $q$ select 1 from public.prayer_requests $q$, 2);
select tests.login('b1_admin');
select tests.sees_nothing('PA06 [-] the branch administrator sees no prayer request', $q$ select 1 from public.prayer_requests $q$);
select tests.login('org1_admin');
select tests.sees_nothing('PA07 [-] the organisation administrator sees no prayer request', $q$ select 1 from public.prayer_requests $q$);
select tests.login('delegate');
select tests.row_count('PA08 [+] a counsellor of the branch sees the pastoral request, NOT the private one',
  $q$ select title from public.prayer_requests $q$, 1);
select tests.row_count('PA09 [+] … but the triage list shows that one private request waits, without its words or its author',
  $q$ select 1 from public.prayer_triage(tests.org('org1')) where category = 'family' $q$, 1);
select tests.rejects('PA10 [-] a request is not assigned by editing the row',
  $q$ update public.prayer_requests set assigned_profile_id = tests.uid('delegate') where title = 'Pour mon travail' $q$);
select tests.rejects('PA11 [-] it cannot be assigned to someone outside pastoral care',
  $q$ select public.assign_prayer_request(tests.prayer('Pour mon travail'), tests.uid('b1_admin')) $q$, '23514');
select tests.affects('PA12 [+] the counsellor assigns the private request to the other counsellor without reading it',
  $q$ select public.assign_prayer_request(tests.prayer('Très personnel'), tests.uid('overseer')) $q$, 1);
select tests.sees_nothing('PA13 [-] … and still cannot read it', $q$ select 1 from public.prayer_requests where title = 'Très personnel' $q$);
select tests.rejects('PA14 [-] … nor take it back from the pastor who holds it',
  $q$ select public.assign_prayer_request(tests.prayer('Très personnel'), tests.uid('delegate')) $q$);
select tests.login('overseer');
select tests.row_count('PA15 [+] the assigned pastor reads the private request, now "assigned"',
  $q$ select 1 from public.prayer_requests where title = 'Très personnel' and status = 'assigned' and description = 'secret' $q$, 1);
select tests.affects('PA16 [+] … and follows it up', $q$ update public.prayer_requests set status = 'follow_up_required', follow_up_on = current_date + 7 where title = 'Très personnel' $q$, 1);
select tests.rejects('PA17 [-] … but cannot rewrite the member''s words', $q$ update public.prayer_requests set description = 'autre' where title = 'Très personnel' $q$);
select tests.login('member1');
select tests.rejects('PA18 [-] the member cannot mark their own request resolved', $q$ update public.prayer_requests set status = 'resolved' where title = 'Pour mon travail' $q$);
select tests.affects('PA19 [+] the member can withdraw a request', $q$ update public.prayer_requests set status = 'closed' where title = 'Pour mon travail' $q$, 1);
select tests.login('b2_admin');
select tests.row_count('PA20 [+] the senior pastor sees the pastoral request of every branch, not the private one', $q$ select 1 from public.prayer_requests $q$, 1);
select tests.login('delegate');
select tests.affects('PA21 [+] a counsellor records a request received by phone, for a person without login',
  $q$ insert into public.prayer_requests (organization_id, branch_id, person_id, title, source) values (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), 'Par téléphone', 'staff') $q$, 1);
select tests.login('org2_admin');
select tests.sees_nothing('PA22 [-] another church sees nothing', $q$ select 1 from public.prayer_requests $q$);
select tests.sees_nothing('PA23 [-] … and its triage list is empty', $q$ select 1 from public.prayer_triage(tests.org('org1')) $q$);
select tests.owner();
select tests.row_count('PA24 [+] the trail holds submission, assignment and status changes',
  $q$ select 1 where tests.events('prayer', tests.prayer('Très personnel'), 'submitted') = 1
      and tests.events('prayer', tests.prayer('Très personnel'), 'assigned') = 1
      and tests.events('prayer', tests.prayer('Très personnel'), 'status') = 2 $q$, 1);
rollback;

\echo
\echo == PB. Confidential pastoral cases: isolation
begin;
select tests.care_setup();
select tests.login('b1_admin');
select tests.rejects('PB01 [-] a branch administrator cannot open a case',
  $q$ select public.open_pastoral_case(tests.person('Member1'), 'grief', 'x') $q$);
select tests.login('org1_admin');
select tests.rejects('PB02 [-] nor the organisation administrator',
  $q$ select public.open_pastoral_case(tests.person('Member1'), 'grief', 'x') $q$);
select tests.login('delegate');
select tests.affects('PB03 [+] a counsellor opens a case for a member of their branch',
  $q$ select public.open_pastoral_case(tests.person('Member1'), 'grief', 'Deuil récent') $q$, 1);
select tests.affects('PB04 [+] … and a highly confidential one for another person',
  $q$ select public.open_pastoral_case(tests.person('Alpha'), 'marriage_family', null, 'highly_confidential') $q$, 1);
select tests.row_count('PB05 [+] cases are numbered PC-00001, PC-00002 and led by the counsellor',
  $q$ select 1 from public.pastoral_cases where reference in ('PC-00001', 'PC-00002') and lead_profile_id = tests.uid('delegate') $q$, 2);
select tests.rejects('PB06 [-] a case cannot be written directly',
  $q$ insert into public.pastoral_cases (organization_id, branch_id, reference, person_id, lead_profile_id) values (tests.org('org1'), tests.branch('B1'), 'PC-00009', tests.person('Alpha'), tests.uid('delegate')) $q$);
select tests.rejects('PB07 [-] … nor altered directly', $q$ update public.pastoral_cases set status = 'closed' $q$);
select tests.affects('PB08 [+] the lead writes the first consultation', $q$ select public.add_case_note(tests.pcase('PC-00001'), 'consultation', 'Premier entretien') $q$, 1);
select tests.rejects('PB09 [-] notes are not readable from the table, even by the lead', $q$ select 1 from public.pastoral_case_notes $q$);
select tests.rejects('PB10 [-] nor the trail', $q$ select 1 from public.pastoral_events $q$);
select tests.row_count('PB11 [+] the lead reads the case with its note through the logged door',
  $q$ select 1 from public.read_pastoral_case(tests.pcase('PC-00001')) r where jsonb_array_length(r -> 'notes') = 1 and (r ->> 'is_lead')::boolean $q$, 1);
select tests.login('overseer');
select tests.sees_nothing('PB12 [-] ANOTHER counsellor of the same branch sees no case', $q$ select 1 from public.pastoral_cases $q$);
select tests.rejects('PB13 [-] … and cannot read one', $q$ select public.read_pastoral_case(tests.pcase('PC-00001')) $q$);
select tests.rejects('PB14 [-] … nor write in one', $q$ select public.add_case_note(tests.pcase('PC-00001'), 'note', 'x') $q$);
select tests.rejects('PB15 [-] … nor give themself access', $q$ select public.set_case_access(tests.pcase('PC-00001'), tests.uid('overseer'), true) $q$);
select tests.login('b2_admin');
select tests.sees_nothing('PB16 [-] the SENIOR PASTOR sees no case he was not named on', $q$ select 1 from public.pastoral_cases $q$);
select tests.rejects('PB17 [-] … and cannot read one', $q$ select public.read_pastoral_case(tests.pcase('PC-00001')) $q$);
select tests.row_count('PB18 [+] … his register shows references only: two cases, no person, no category',
  $q$ select 1 from public.case_register(tests.org('org1')) where reference like 'PC-%' and lead_active $q$, 2);
select tests.login('b1_admin');
select tests.sees_nothing('PB19 [-] the branch administrator sees no case', $q$ select 1 from public.pastoral_cases $q$);
select tests.sees_nothing('PB20 [-] … and no register', $q$ select 1 from public.case_register(tests.org('org1')) $q$);
select tests.login('org1_admin');
select tests.sees_nothing('PB21 [-] the organisation administrator sees no case', $q$ select 1 from public.pastoral_cases $q$);
select tests.rejects('PB22 [-] … and cannot read one', $q$ select public.read_pastoral_case(tests.pcase('PC-00001')) $q$);
select tests.sees_nothing('PB23 [-] … and the general audit log holds nothing about cases or notes',
  $q$ select 1 from public.audit_logs where table_name like 'pastoral%' or table_name like 'prayer%' or table_name like 'counsel%' $q$);
select tests.login('member1');
select tests.sees_nothing('PB24 [-] the member does not see the case kept about them', $q$ select 1 from public.pastoral_cases $q$);
select tests.login('org2_admin');
select tests.rejects('PB25 [-] another church cannot read the case', $q$ select public.read_pastoral_case(tests.pcase('PC-00001')) $q$);

select tests.login('delegate');
select tests.rejects('PB26 [-] access cannot be given to someone who is not a pastor or counsellor there',
  $q$ select public.set_case_access(tests.pcase('PC-00001'), tests.uid('b1_admin'), true) $q$, '23514');
select tests.affects('PB27 [+] the lead names the other counsellor on both cases',
  $q$ select public.set_case_access(c.id, tests.uid('overseer'), true) from public.pastoral_cases c $q$, 2);
select tests.login('overseer');
select tests.row_count('PB28 [+] the named counsellor now sees both cases', $q$ select 1 from public.pastoral_cases $q$, 2);
select tests.row_count('PB29 [+] … reads the notes of the confidential one',
  $q$ select 1 from public.read_pastoral_case(tests.pcase('PC-00001')) r where jsonb_array_length(r -> 'notes') = 1 $q$, 1);
select tests.affects('PB30 [+] … and may add a note to it', $q$ select public.add_case_note(tests.pcase('PC-00001'), 'follow_up', 'Appel de suivi') $q$, 1);
select tests.row_count('PB31 [-] … but the notes of the HIGHLY confidential one stay with the lead',
  $q$ select 1 from public.read_pastoral_case(tests.pcase('PC-00002')) r where not (r ->> 'notes_visible')::boolean and jsonb_array_length(r -> 'notes') = 0 $q$, 1);
select tests.rejects('PB32 [-] … and he cannot write in it', $q$ select public.add_case_note(tests.pcase('PC-00002'), 'note', 'x') $q$);
select tests.rejects('PB33 [-] a named counsellor cannot change the state of the case', $q$ select public.update_pastoral_case(tests.pcase('PC-00001'), 'closed') $q$);
select tests.rejects('PB34 [-] … nor name a third person', $q$ select public.set_case_access(tests.pcase('PC-00001'), tests.uid('b2_admin'), true) $q$);
select tests.login('delegate');
select tests.affects('PB35 [+] the lead withdraws the access', $q$ select public.set_case_access(tests.pcase('PC-00001'), tests.uid('overseer'), false) $q$, 1);
select tests.login('overseer');
select tests.row_count('PB36 [-] the withdrawn counsellor sees that case no more', $q$ select 1 from public.pastoral_cases $q$, 1);
select tests.rejects('PB37 [-] … and cannot read it', $q$ select public.read_pastoral_case(tests.pcase('PC-00001')) $q$);

select tests.owner();
select tests.row_count('PB38 [+] the access log: reads by the lead and by the named counsellor, grant, withdrawal, notes',
  $q$ select 1 where tests.events('case', tests.pcase('PC-00001'), 'viewed') = 2
      and tests.events('case', tests.pcase('PC-00001'), 'access_granted') = 1
      and tests.events('case', tests.pcase('PC-00001'), 'access_revoked') = 1
      and tests.events('case', tests.pcase('PC-00001'), 'note_added') = 2 $q$, 1);
select tests.rejects('PB39 [-] the trail cannot be rewritten, even by the database owner', $q$ delete from public.pastoral_events $q$);
select tests.rejects('PB40 [-] a note cannot be rewritten', $q$ update public.pastoral_case_notes set body = 'autre' $q$);

-- the counsellor leaves: his role is withdrawn
update public.role_assignments set revoked_at = now() where profile_id = tests.uid('delegate') and role_id = tests.role('pastoral_counselor');
select tests.login('delegate');
select tests.sees_nothing('PB41 [-] a counsellor whose role is withdrawn sees his former cases no more', $q$ select 1 from public.pastoral_cases $q$);
select tests.login('b2_admin');
select tests.row_count('PB42 [+] the senior pastor''s register flags the cases whose lead has left',
  $q$ select 1 from public.case_register(tests.org('org1')) where not lead_active $q$, 2);
select tests.rejects('PB43 [-] a handover needs a reason', $q$ select public.reassign_pastoral_case(tests.pcase('PC-00001'), tests.uid('overseer'), '') $q$, '23514');
select tests.rejects('PB44 [-] … and a new lead who serves in pastoral care there',
  $q$ select public.reassign_pastoral_case(tests.pcase('PC-00001'), tests.uid('b1_admin'), 'départ du conseiller') $q$, '23514');
select tests.affects('PB45 [+] the senior pastor hands the case over by its reference',
  $q$ select public.reassign_pastoral_case(tests.pcase('PC-00001'), tests.uid('overseer'), 'départ du conseiller') $q$, 1);
select tests.sees_nothing('PB46 [-] … and still sees no case himself', $q$ select 1 from public.pastoral_cases $q$);
select tests.login('b1_admin');
select tests.rejects('PB47 [-] a branch administrator cannot hand a case over',
  $q$ select public.reassign_pastoral_case(tests.pcase('PC-00002'), tests.uid('overseer'), 'je veux voir') $q$);
select tests.login('overseer');
select tests.affects('PB48 [+] the new lead reads the case and closes it',
  $q$ select public.update_pastoral_case(tests.pcase('PC-00001'), 'resolved') from public.read_pastoral_case(tests.pcase('PC-00001')) $q$, 1);
select tests.row_count('PB49 [+] … which stamps the closing date', $q$ select 1 from public.pastoral_cases where reference = 'PC-00001' and status = 'resolved' and closed_at is not null $q$, 1);
rollback;

\echo
\echo == PC. Counselling appointments
begin;
select tests.care_setup();
select tests.login('member1');
select tests.affects('PC01 [+] a member asks for an appointment',
  $q$ insert into public.counseling_appointments (organization_id, branch_id, person_id, mode, topic, preferred_times, status, starts_at, ends_at, counselor_profile_id)
      values (tests.org('org1'), tests.branch('B1'), tests.person('Member1'), 'online', 'Conseil', 'samedi matin', 'requested', null, null, null) $q$, 1);
select tests.rejects('PC02 [-] a member cannot ask in someone else''s name',
  $q$ insert into public.counseling_appointments (organization_id, branch_id, person_id, topic) values (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), 'Faux') $q$);
select tests.rejects('PC03 [-] a member cannot confirm their own appointment',
  $q$ update public.counseling_appointments set status = 'confirmed', counselor_profile_id = tests.uid('delegate'), starts_at = now() + interval '1 day', ends_at = now() + interval '25 hours' where topic = 'Conseil' $q$);
select tests.login('b1_admin');
select tests.sees_nothing('PC04 [-] the branch administrator sees no appointment', $q$ select 1 from public.counseling_appointments $q$);
select tests.login('delegate');
select tests.row_count('PC05 [+] counsellors of the branch see the unassigned request', $q$ select 1 from public.counseling_appointments $q$, 1);
select tests.rejects('PC06 [-] a counsellor cannot push a request onto a colleague',
  $q$ update public.counseling_appointments set counselor_profile_id = tests.uid('overseer') where topic = 'Conseil' $q$);
select tests.rejects('PC07 [-] a confirmation needs a time', $q$ update public.counseling_appointments set status = 'confirmed', counselor_profile_id = tests.uid('delegate') where topic = 'Conseil' $q$, '23514');
select tests.affects('PC08 [+] the counsellor takes the request and confirms a time and a link',
  $q$ update public.counseling_appointments set status = 'confirmed', counselor_profile_id = tests.uid('delegate'),
        starts_at = date_trunc('day', now()) + interval '3 days 10 hours', ends_at = date_trunc('day', now()) + interval '3 days 11 hours',
        meeting_link = 'https://meet.example.test/abc' where topic = 'Conseil' $q$, 1);
select tests.affects('PC09 [+] … and keeps a confidential note', 
  $q$ insert into public.counseling_appointment_notes (organization_id, appointment_id, body) values (tests.org('org1'), tests.appointment('Conseil'), 'Note privée') $q$, 1);
select tests.rejects('PC10 [-] the same counsellor cannot hold two appointments at the same time',
  $q$ insert into public.counseling_appointments (organization_id, branch_id, person_id, topic, status, starts_at, ends_at)
      values (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), 'Chevauche', 'confirmed',
              date_trunc('day', now()) + interval '3 days 10 hours 30 minutes', date_trunc('day', now()) + interval '3 days 11 hours 30 minutes') $q$, '23P01');
select tests.affects('PC11 [+] … but can right after',
  $q$ insert into public.counseling_appointments (organization_id, branch_id, person_id, topic, status, starts_at, ends_at)
      values (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), 'Ensuite', 'confirmed',
              date_trunc('day', now()) + interval '3 days 11 hours', date_trunc('day', now()) + interval '3 days 12 hours') $q$, 1);
select tests.affects('PC12 [+] rescheduling is counted',
  $q$ update public.counseling_appointments set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day' where topic = 'Conseil' $q$, 1);
select tests.row_count('PC13 [+] …', $q$ select 1 from public.counseling_appointments where topic = 'Conseil' and rescheduled_count = 1 $q$, 1);
select tests.login('overseer');
select tests.sees_nothing('PC14 [-] once taken, the other counsellor sees neither appointment', $q$ select 1 from public.counseling_appointments $q$);
select tests.sees_nothing('PC15 [-] … nor the note', $q$ select 1 from public.counseling_appointment_notes $q$);
select tests.login('b2_admin');
select tests.sees_nothing('PC16 [-] the senior pastor sees neither', $q$ select 1 from public.counseling_appointments union all select 1 from public.counseling_appointment_notes $q$);
select tests.login('member1');
select tests.row_count('PC17 [+] the member sees their appointment, with its time and link', $q$ select 1 from public.counseling_appointments where status = 'confirmed' and meeting_link is not null $q$, 1);
select tests.sees_nothing('PC18 [-] … but never the counsellor''s note', $q$ select 1 from public.counseling_appointment_notes $q$);
select tests.rejects('PC19 [-] the member cannot move the appointment', $q$ update public.counseling_appointments set starts_at = starts_at + interval '1 hour', ends_at = ends_at + interval '1 hour' $q$);
select tests.affects('PC20 [+] the member can cancel it, with a reason', $q$ update public.counseling_appointments set status = 'cancelled', cancel_reason = 'empêchement' $q$, 1);
select tests.login('delegate');
select tests.affects('PC21 [+] the counsellor marks the other appointment as missed', $q$ update public.counseling_appointments set status = 'missed' where topic = 'Ensuite' $q$, 1);
select tests.rejects('PC22 [-] a note cannot be rewritten', $q$ update public.counseling_appointment_notes set body = 'x' $q$);
select tests.affects('PC23 [+] the counsellor publishes their availability',
  $q$ insert into public.counselor_availability (organization_id, branch_id, profile_id, weekday, starts, ends) values (tests.org('org1'), tests.branch('B1'), tests.uid('delegate'), 6, '09:00', '12:00') $q$, 1);
select tests.rejects('PC24 [-] … not a colleague''s',
  $q$ insert into public.counselor_availability (organization_id, branch_id, profile_id, weekday, starts, ends) values (tests.org('org1'), tests.branch('B1'), tests.uid('overseer'), 6, '09:00', '12:00') $q$);
select tests.login('member1');
select tests.row_count('PC25 [+] members see when counsellors receive', $q$ select 1 from public.counselor_availability $q$, 1);
select tests.row_count('PC26 [+] … and who they are, by name only', $q$ select 1 from public.care_team(tests.org('org1'), tests.branch('B1')) where appointments $q$, 3);
select tests.rejects('PC27 [-] a member cannot publish availability',
  $q$ insert into public.counselor_availability (organization_id, branch_id, profile_id, weekday, starts, ends) values (tests.org('org1'), tests.branch('B1'), tests.uid('member1'), 1, '09:00', '12:00') $q$);
select tests.login('org2_admin');
select tests.sees_nothing('PC28 [-] another church sees no appointment, availability or team',
  $q$ select 1 from public.counseling_appointments union all select 1 from public.counselor_availability union all select 1 from public.care_team(tests.org('org1'), tests.branch('B1')) $q$);
select tests.owner();
select tests.row_count('PC29 [+] the trail holds creation, reschedule and status changes',
  $q$ select 1 where tests.events('appointment', tests.appointment('Conseil'), 'created') = 1
      and tests.events('appointment', tests.appointment('Conseil'), 'rescheduled') = 1
      and tests.events('appointment', tests.appointment('Conseil'), 'status') = 2 $q$, 1);
rollback;

\echo
\echo == PD. The module follows the plan
begin;
select tests.care_setup();
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id)
  values (tests.org('org2'), tests.uid('org2_admin'), tests.role('pastoral_counselor'), 'branch', tests.branch('C1'));
select tests.login('org2_admin');
select tests.rejects('PD01 [-] a church whose plan has no pastoral module cannot open a case, even with the role',
  $q$ select public.open_pastoral_case(tests.person('Gamma'), 'other', 'x') $q$);
select tests.rejects('PD03 [-] … and its people cannot file prayer requests or appointment requests',
  $q$ insert into public.prayer_requests (organization_id, branch_id, person_id, title) values (tests.org('org2'), tests.branch('C1'), tests.person('Gamma'), 'x') $q$);
select tests.sees_nothing('PD02 [-] … and has no care team', $q$ select 1 from public.care_team(tests.org('org2'), tests.branch('C1')) $q$);
rollback;
