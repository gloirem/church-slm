-- CHURCH OS · Division 01 · increment A: visitors and the newcomer journey.
-- Run through run.sh. Same conventions and fixtures as membership.test.sql:
--   org1  B1: Alpha, Member1 (members)   B2: Beta (visitor)      org2  C1: Gamma, C2: Delta
-- Logins: org1_admin, b1_admin, b2_admin, overseer (R1 = B1, view only),
-- delegate (view only), member1, outsider, org2_admin.
-- Acceptance tests of the owner's brief: AT1 a visitor can be registered,
-- AT2 assigned to a follow-up leader, AT3 progresses into membership,
-- AT6 branch permissions, AT7 no access for unauthorized users.

create function tests.followup(p_last_name text) returns uuid
language sql stable security definer set search_path = '' as $$
  select f.id from public.followups f join public.persons p on p.id = f.person_id where p.last_name = p_last_name $$;
create function tests.stage(p_org text, p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.followup_stages where organization_id = tests.org(p_org) and code = p_code $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == FA. Stages and registration (AT1)
begin;
select tests.membership_setup();
select tests.row_count('FA01 [+] every church starts with the eight default stages',
  $q$ select 1 from public.followup_stages where organization_id = tests.org('org1') $q$, 8);
select tests.login('b1_admin');
select tests.row_count('FA02 [+] staff read their church''s stages only',
  $q$ select 1 from public.followup_stages $q$, 8);
select tests.rejects('FA03 [-] stages cannot be changed through the API',
  $q$ update public.followup_stages set due_days = 1 $q$);
select tests.row_count('FA04 [+] (AT1) the B1 administrator registers a first-time visitor',
  $q$ select public.register_visitor(tests.org('org1'), tests.branch('B1'), 'Test', 'Visiteur',
        p_phone => '+243 000 222 333', p_source => 'Invité par un ami', p_first_visit_on => current_date) $q$, 1);
select tests.row_count('FA05 [+] … a person typed visitor exists in B1',
  $q$ select 1 from public.persons where last_name = 'Visiteur' and person_type = 'visitor' and primary_branch_id = tests.branch('B1') $q$, 1);
select tests.row_count('FA06 [+] … with an open journey at the first stage, due for the welcome contact in 2 days',
  $q$ select 1 from public.followups where id = tests.followup('Visiteur') and status = 'open'
      and stage_id = tests.stage('org1', 'first_visit') and source = 'Invité par un ami' and due_on = current_date + 2 $q$, 1);
select tests.row_count('FA07 [+] … and a first line in its log, signed',
  $q$ select 1 from public.followup_contacts where followup_id = tests.followup('Visiteur') and kind = 'registered'
      and actor_profile_id = tests.uid('b1_admin') $q$, 1);
select tests.rejects('FA08 [-] the same person cannot have two open journeys',
  $q$ select public.register_visitor(tests.org('org1'), tests.branch('B1'), p_person_id => tests.person('Visiteur')) $q$, '23505');
select tests.rejects('FA09 [-] (AT6) cannot register a visitor in B2',
  $q$ select public.register_visitor(tests.org('org1'), tests.branch('B2'), 'Test', 'Autre') $q$);
select tests.rejects('FA10 [-] (AT7) cannot register a visitor in another church',
  $q$ select public.register_visitor(tests.org('org2'), tests.branch('C1'), 'Test', 'Autre') $q$);
select tests.rejects('FA11 [-] journeys cannot be written directly',
  $q$ insert into public.followups (organization_id, branch_id, person_id, stage_id)
      values (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), tests.stage('org1', 'first_visit')) $q$);
select tests.rejects('FA12 [-] … nor their log',
  $q$ insert into public.followup_contacts (organization_id, branch_id, followup_id, kind)
      values (tests.org('org1'), tests.branch('B1'), tests.followup('Visiteur'), 'note') $q$);
select tests.rejects('FA13 [-] … nor updated directly',
  $q$ update public.followups set status = 'closed', outcome = 'other', closed_at = now() $q$);
select tests.login('overseer');
select tests.rejects('FA14 [-] view-only staff cannot register a visitor',
  $q$ select public.register_visitor(tests.org('org1'), tests.branch('B1'), 'Test', 'Autre') $q$);
select tests.row_count('FA15 [+] … but see the journey of their region',
  $q$ select 1 from public.followups $q$, 1);
select tests.login('b2_admin');
select tests.row_count('FA16 [-] (AT6) the B2 administrator sees no B1 journey',
  $q$ select 1 from public.followups $q$, 0);
select tests.row_count('FA17 [-] (AT6) … and no line of its log',
  $q$ select 1 from public.followup_contacts $q$, 0);
select tests.row_count('FA18 [+] the B2 administrator opens a journey for the existing visitor Beta',
  $q$ select public.register_visitor(tests.org('org1'), tests.branch('B2'), p_person_id => tests.person('Beta')) $q$, 1);
select tests.login('member1');
select tests.row_count('FA19 [-] (AT7) a member sees no journey',
  $q$ select 1 from public.followups $q$, 0);
select tests.rejects('FA20 [-] (AT7) … and cannot register a visitor',
  $q$ select public.register_visitor(tests.org('org1'), tests.branch('B1'), 'Test', 'Autre') $q$);
select tests.login('org2_admin');
select tests.row_count('FA21 [-] (AT7) another church sees no journey of org1',
  $q$ select 1 from public.followups $q$, 0);
select tests.anon();
select tests.sees_nothing('FA22 [-] anon reads no journey', $q$ select 1 from public.followups $q$);
select tests.sees_nothing('FA23 [-] anon reads no log', $q$ select 1 from public.followup_contacts $q$);
select tests.sees_nothing('FA24 [-] anon reads no stage', $q$ select 1 from public.followup_stages $q$);
select tests.rejects('FA25 [-] anon cannot call register_visitor',
  $q$ select public.register_visitor(tests.org('org1'), tests.branch('B1'), 'Test', 'Autre') $q$);
select tests.owner();
select tests.row_count('FA26 [+] nothing was left behind by the refused calls',
  $q$ select 1 from public.persons where last_name = 'Autre' $q$, 0);
rollback;

\echo
\echo == FB. Leader, contacts, stages, closing (AT2)
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select public.register_visitor(tests.org('org1'), tests.branch('B1'), 'Test', 'Visiteur');
select tests.row_count('FB01 [+] the leaders offered in B1 can all see people there (never the B2 administrator)',
  $q$ select 1 from public.followup_leaders(tests.org('org1'), tests.branch('B1')) where profile_id = tests.uid('b2_admin') $q$, 0);
select tests.row_count('FB02 [+] … the regional overseer is one of them',
  $q$ select 1 from public.followup_leaders(tests.org('org1'), tests.branch('B1')) where profile_id = tests.uid('overseer') $q$, 1);
select tests.rejects('FB03 [-] a leader who cannot see B1 is refused',
  $q$ select public.assign_followup(tests.followup('Visiteur'), tests.uid('b2_admin')) $q$, '23514');
select tests.rejects('FB04 [-] … and so is a user of another church',
  $q$ select public.assign_followup(tests.followup('Visiteur'), tests.uid('org2_admin')) $q$, '23514');
select tests.row_count('FB05 [+] (AT2) the visitor is assigned to a follow-up leader',
  $q$ select public.assign_followup(tests.followup('Visiteur'), tests.uid('overseer')) $q$, 1);
select tests.row_count('FB06 [+] … recorded on the journey and in the log',
  $q$ select 1 from public.followups f join public.followup_contacts c on c.followup_id = f.id
      where f.id = tests.followup('Visiteur') and f.assigned_profile_id = tests.uid('overseer') and c.kind = 'assignment' $q$, 1);
select tests.login('overseer');
select tests.row_count('FB07 [+] the leader (view-only role) logs a call on their own journey',
  $q$ select public.log_followup_contact(tests.followup('Visiteur'), 'call', 'A répondu, viendra dimanche') $q$, 1);
select tests.row_count('FB08 [+] … and moves it to the welcome contact stage',
  $q$ select public.advance_followup(tests.followup('Visiteur'), tests.stage('org1', 'welcome_contact')) $q$, 1);
select tests.row_count('FB09 [+] … stage, date and next due date (introduction meeting, 7 days) updated',
  $q$ select 1 from public.followups where id = tests.followup('Visiteur') and stage_id = tests.stage('org1', 'welcome_contact')
      and stage_since = current_date and due_on = current_date + 7 $q$, 1);
select tests.rejects('FB10 [-] the leader cannot reassign the journey',
  $q$ select public.assign_followup(tests.followup('Visiteur'), null) $q$);
select tests.rejects('FB11 [-] … nor close it',
  $q$ select public.close_followup(tests.followup('Visiteur'), 'declined') $q$);
select tests.rejects('FB12 [-] unknown kind of contact refused',
  $q$ select public.log_followup_contact(tests.followup('Visiteur'), 'gossip') $q$, '22023');
select tests.rejects('FB13 [-] a stage of another church refused',
  $q$ select public.advance_followup(tests.followup('Visiteur'), tests.stage('org2', 'welcome_contact')) $q$, '23514');
select tests.login('delegate');
select tests.rejects('FB14 [-] view-only staff who are not the leader cannot log a contact',
  $q$ select public.log_followup_contact(tests.followup('Visiteur'), 'note', 'x') $q$);
select tests.login('b2_admin');
select tests.rejects('FB15 [-] (AT6) the B2 administrator cannot touch a B1 journey',
  $q$ select public.advance_followup(tests.followup('Visiteur'), tests.stage('org1', 'introduction_meeting')) $q$);
select tests.login('member1');
select tests.rejects('FB16 [-] (AT7) a member cannot log a contact',
  $q$ select public.log_followup_contact(tests.followup('Visiteur'), 'note', 'x') $q$);
select tests.anon();
select tests.rejects('FB17 [-] anon cannot call advance_followup',
  $q$ select public.advance_followup(tests.followup('Visiteur'), tests.stage('org1', 'introduction_meeting')) $q$);
select tests.rejects('FB18 [-] anon cannot list leaders',
  $q$ select 1 from public.followup_leaders(tests.org('org1'), tests.branch('B1')) $q$);
select tests.login('b1_admin');
select tests.row_count('FB19 [+] the administrator closes a journey that will not go further',
  $q$ select public.close_followup(tests.followup('Visiteur'), 'unreachable', 'Numéro injoignable') $q$, 1);
select tests.row_count('FB20 [+] … closed, with its outcome and no due date',
  $q$ select 1 from public.followups where id = tests.followup('Visiteur') and status = 'closed' and outcome = 'unreachable'
      and closed_at is not null and due_on is null $q$, 1);
select tests.rejects('FB21 [-] a closed journey cannot be moved',
  $q$ select public.advance_followup(tests.followup('Visiteur'), tests.stage('org1', 'introduction_meeting')) $q$, '23514');
select tests.row_count('FB22 [+] the log holds every step: registered, assignment, call, stage, closed',
  $q$ select 1 from public.followup_contacts where followup_id = tests.followup('Visiteur') $q$, 5);
select tests.owner();
select tests.rejects('FB23 [-] the log is append-only, even for the owner',
  $q$ delete from public.followup_contacts $q$);
rollback;

\echo
\echo == FC. From visitor to member (AT3), list and report
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select public.register_visitor(tests.org('org1'), tests.branch('B1'), 'Test', 'Visiteur');
select public.register_visitor(tests.org('org1'), tests.branch('B1'), 'Test', 'Second', p_first_visit_on => current_date - 30);
select tests.row_count('FC01 [+] the list shows the 2 open journeys, the most overdue first',
  $q$ select 1 from (select last_name, total_count, row_number() over () as n from public.search_followups(tests.org('org1'))) d
      where n = 1 and last_name = 'Second' and total_count = 2 $q$, 1);
select tests.row_count('FC02 [+] search by name',
  $q$ select 1 from public.search_followups(tests.org('org1'), 'visit') $q$, 1);
select tests.row_count('FC03 [+] "mine" is empty for someone who leads none',
  $q$ select 1 from public.search_followups(tests.org('org1'), p_mine => true) $q$, 0);
select tests.row_count('FC04 [+] (AT3) the visitor is registered as a member',
  $q$ select public.register_member(tests.org('org1'), tests.branch('B1'), p_person_id => tests.person('Visiteur')) $q$, 1);
select tests.row_count('FC05 [+] … same person, now typed member, with a member number',
  $q$ select 1 from public.persons p join public.members m on m.person_id = p.id
      where p.id = tests.person('Visiteur') and p.person_type = 'member' and m.member_number = 'M00003' $q$, 1);
select tests.row_count('FC06 [+] … the journey moved by itself to the membership registration stage',
  $q$ select 1 from public.followups where id = tests.followup('Visiteur') and status = 'open'
      and stage_id = tests.stage('org1', 'membership_registration') $q$, 1);
select tests.row_count('FC07 [+] … and its log says so',
  $q$ select 1 from public.followup_contacts where followup_id = tests.followup('Visiteur') and kind = 'member' $q$, 1);
select tests.row_count('FC08 [+] reaching the last stage completes the journey',
  $q$ select public.advance_followup(tests.followup('Visiteur'), tests.stage('org1', 'ministry_integration')) $q$, 1);
select tests.row_count('FC09 [+] … as integrated',
  $q$ select 1 from public.followups where id = tests.followup('Visiteur') and status = 'completed' and outcome = 'integrated' $q$, 1);
select tests.row_count('FC10 [+] the report: one journey open at the first stage (visited 30 days ago)',
  $q$ select 1 from public.followup_summary(tests.org('org1')) where kind = 'stage' and key = tests.stage('org1', 'first_visit')::text and total = 1 $q$, 1);
select tests.row_count('FC11 [+] … it is overdue',
  $q$ select 1 from public.followup_summary(tests.org('org1')) where kind = 'overdue' and total = 1 $q$, 1);
select tests.row_count('FC12 [+] … one integrated, one became a member',
  $q$ select 1 from public.followup_summary(tests.org('org1'))
      where (kind = 'outcome' and key = 'integrated' and total = 1) or (kind = 'became_member' and total = 1) $q$, 2);
select tests.login('b2_admin');
select tests.row_count('FC13 [-] (AT6) the B2 administrator''s list is empty',
  $q$ select 1 from public.search_followups(tests.org('org1'), p_status => null) $q$, 0);
select tests.row_count('FC14 [-] (AT6) … and their report counts nothing',
  $q$ select 1 from public.followup_summary(tests.org('org1')) where total > 0 $q$, 0);
select tests.login('org1_admin');
select tests.row_count('FC15 [+] a transfer takes the open journey along',
  $q$ select public.transfer_member(tests.member('Alpha'), tests.branch('B2')) $q$, 1);
select tests.anon();
select tests.rejects('FC16 [-] anon cannot call search_followups',
  $q$ select 1 from public.search_followups(tests.org('org1')) $q$);
select tests.rejects('FC17 [-] anon cannot call followup_summary',
  $q$ select 1 from public.followup_summary(tests.org('org1')) $q$);
rollback;
