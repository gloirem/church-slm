-- CHURCH OS · Division 04, second part: automatic encouragement, follow-up,
-- preferences, devotionals, formation programmes, monitoring and totals.
-- Fixtures: tests.reading_setup() of reading.test.sql ("Plan test": 10 days,
-- started two days ago, published; outsider = Branch Pastor of B1; invitee is
-- the member Alpha; member1 is Member1).

create function tests.join_plan(p_person text, p_share boolean default true) returns void
language sql security definer set search_path = '' as $$
  insert into public.reading_enrollments (organization_id, branch_id, plan_id, person_id, share_progress)
  select p.organization_id, app.person_branch(p.id), (select id from public.reading_plans where title = 'Plan test'), p.id, p_share
  from public.persons p where p.last_name = p_person $$;
create function tests.programme(p_title text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.formation_programmes where title = p_title $$;
create function tests.step(p_title text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.formation_steps where title = p_title $$;
create function tests.participant(p_person text) returns uuid
language sql stable security definer set search_path = '' as $$
  select f.id from public.formation_participants f join public.persons p on p.id = f.person_id where p.last_name = p_person $$;
create function tests.auto_count(p_person text, p_code text default null) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from public.reading_encouragements x join public.persons p on p.id = x.person_id
  where p.last_name = p_person and x.sender_profile_id is null and (p_code is null or x.milestone = p_code) $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == SA. Programme kinds, branch programmes, daily content
begin;
select tests.reading_setup();
select tests.login('org1_admin');
select tests.affects('SA01 [+] a plan takes a kind, a translation label and a local church',
  $q$ insert into public.reading_plans (organization_id, title, starts_on, kind, translation, branch_id)
      values (tests.org('org1'), 'Plan B2', current_date, 'psalms_proverbs', 'Louis Segond 1910', tests.branch('B2')) $q$, 1);
select tests.rejects('SA02 [-] an unknown kind is refused',
  $q$ insert into public.reading_plans (organization_id, title, starts_on, kind) values (tests.org('org1'), 'X', current_date, 'koran') $q$, '23514');
select tests.rejects('SA03 [-] the local church must belong to the same church',
  $q$ insert into public.reading_plans (organization_id, title, starts_on, branch_id) values (tests.org('org1'), 'X', current_date, tests.branch('C1')) $q$, '23503');
select tests.affects('SA04 [+] a day carries a question, a prayer point and a devotional',
  $q$ insert into public.reading_plan_days (organization_id, plan_id, day_number, reference, reflection_question, prayer_point, devotional)
      values (tests.org('org1'), tests.plan_id('Plan B2'), 1, 'Psaume 1', 'Q ?', 'P', 'D') $q$, 1);
select tests.affects('SA05 [+] … and the plan is published', $q$ update public.reading_plans set status = 'published' where title = 'Plan B2' $q$, 1);
select tests.login('member1');
select tests.rejects('SA06 [-] a member of B1 cannot join the programme of B2',
  $q$ insert into public.reading_enrollments (organization_id, plan_id, person_id) values (tests.org('org1'), tests.plan_id('Plan B2'), tests.person('Member1')) $q$, '23514');
select tests.affects('SA07 [+] … but joins the church-wide one',
  $q$ insert into public.reading_enrollments (organization_id, plan_id, person_id) values (tests.org('org1'), tests.plan_id('Plan test'), tests.person('Member1')) $q$, 1);
rollback;

\echo
\echo == SB. Automatic encouragement
begin;
select tests.reading_setup();
select tests.join_plan('Member1');
select tests.join_plan('Alpha', false);
select tests.login('member1');
select tests.row_count('SB01 [+] opening the plan marks nothing: no reading is complete, no message exists',
  $q$ select 1 from public.reading_completions union all select 1 from public.reading_encouragements $q$, 0);
select tests.affects('SB02 [+] Member1 confirms day 1',
  $q$ insert into public.reading_completions (organization_id, enrollment_id, day_number) values (tests.org('org1'), tests.enrollment('Member1'), 1) $q$, 1);
select tests.row_count('SB03 [+] … and receives the "first reading" message, in French and in English',
  $q$ select 1 from public.reading_encouragements where milestone = 'first' and kind = 'milestone' and sender_profile_id is null and body like 'Première%' and body_en like 'First%' $q$, 1);
select tests.affects('SB04 [+] confirms days 2 and 3 the same day (25 % of 10 is reached)',
  $q$ insert into public.reading_completions (organization_id, enrollment_id, day_number) values (tests.org('org1'), tests.enrollment('Member1'), 2), (tests.org('org1'), tests.enrollment('Member1'), 3) $q$, 2);
select tests.row_count('SB05 [+] … no second automatic message on the same day', $q$ select 1 from public.reading_encouragements $q$, 1);
select tests.owner();
update public.reading_encouragements set created_at = created_at - interval '2 days';
select tests.login('member1');
select tests.affects('SB06 [+] two days later the next reading',
  $q$ insert into public.reading_completions (organization_id, enrollment_id, day_number) values (tests.org('org1'), tests.enrollment('Member1'), 4) $q$, 1);
select tests.row_count('SB07 [+] … brings the 25 % message, once', $q$ select 1 from public.reading_encouragements where milestone = 'p25' $q$, 1);
select tests.rejects('SB08 [-] a member cannot write a message to themselves',
  $q$ insert into public.reading_encouragements (organization_id, branch_id, plan_id, person_id, body) values (tests.org('org1'), tests.branch('B1'), tests.plan_id('Plan test'), tests.person('Member1'), 'x') $q$);
select tests.login('invitee');
select tests.affects('SB09 [+] Alpha, who does not share, confirms day 1',
  $q$ insert into public.reading_completions (organization_id, enrollment_id, day_number) values (tests.org('org1'), tests.enrollment('Alpha'), 1) $q$, 1);
select tests.row_count('SB10 [+] … and sees their own message', $q$ select 1 from public.reading_encouragements $q$, 1);
select tests.login('outsider');
select tests.row_count('SB11 [-] the branch pastor sees the messages of Member1 (shares) but not that of Alpha',
  $q$ select 1 from public.reading_encouragements $q$, 2);
select tests.row_count('SB12 [-] … Alpha is in no monitoring list',
  $q$ select 1 from public.reading_monitor(tests.plan_id('Plan test')) where last_name = 'Alpha' $q$, 0);
select tests.row_count('SB13 [+] … Member1 is, with 4 readings, 4 this week',
  $q$ select 1 from public.reading_monitor(tests.plan_id('Plan test')) where last_name = 'Member1' and completed = 4 and done_7d = 4 and done_30d = 4 $q$, 1);
select tests.row_count('SB14 [+] the filter by local church works', $q$ select 1 from public.reading_monitor(tests.plan_id('Plan test'), tests.branch('B2')) $q$, 0);
select tests.login('member1');
select tests.rejects('SB15 [-] a member cannot read the monitoring list (empty)… and cannot run the reminders',
  $q$ select public.run_reading_nudges(tests.plan_id('Plan test')) $q$, '42501');
select tests.row_count('SB16 [-] … monitoring returns nothing to a member', $q$ select 1 from public.reading_monitor(tests.plan_id('Plan test')) $q$, 0);
rollback;

\echo
\echo == SC. Triggers set by the church, opt-out, readers who stopped
begin;
select tests.reading_setup();
select tests.join_plan('Member1');
select tests.join_plan('Alpha', false);
select tests.login('outsider');
select tests.rejects('SC01 [-] a branch pastor cannot rewrite the messages of the church',
  $q$ insert into public.reading_triggers (organization_id, code, message_fr, message_en) values (tests.org('org1'), 'first', 'a', 'b') $q$);
select tests.login('org1_admin');
select tests.affects('SC02 [+] the administrator writes the church''s own first-reading message and switches the 3-day reminder on',
  $q$ insert into public.reading_triggers (organization_id, code, enabled, message_fr, message_en)
      values (tests.org('org1'), 'first', true, 'Bravo SLM', 'Well done SLM'), (tests.org('org1'), 'i3', true, 'Revenez', 'Come back'), (tests.org('org1'), 'p25', false, 'x', 'x') $q$, 3);
select tests.rejects('SC03 [-] an unknown trigger is refused',
  $q$ insert into public.reading_triggers (organization_id, code, message_fr, message_en) values (tests.org('org1'), 'i30', 'a', 'b') $q$, '23514');
select tests.rejects('SC04 [-] one row per trigger',
  $q$ insert into public.reading_triggers (organization_id, code, message_fr, message_en) values (tests.org('org1'), 'first', 'a', 'b') $q$, '23505');
select tests.login('org2_admin');
select tests.row_count('SC05 [-] another church sees none of it', $q$ select 1 from public.reading_triggers $q$, 0);
select tests.login('member1');
select tests.affects('SC06 [+] Member1 confirms day 1',
  $q$ insert into public.reading_completions (organization_id, enrollment_id, day_number) values (tests.org('org1'), tests.enrollment('Member1'), 1) $q$, 1);
select tests.row_count('SC07 [+] … and receives the church''s wording', $q$ select 1 from public.reading_encouragements where body = 'Bravo SLM' and body_en = 'Well done SLM' $q$, 1);
select tests.login('invitee');
select tests.affects('SC08 [+] Alpha switches automatic messages off',
  $q$ insert into public.reading_preferences (organization_id, person_id, auto_messages, reminder_time, channel_email) values (tests.org('org1'), tests.person('Alpha'), false, '06:30', true) $q$, 1);
select tests.rejects('SC09 [-] … cannot set the preferences of somebody else',
  $q$ insert into public.reading_preferences (organization_id, person_id) values (tests.org('org1'), tests.person('Member1')) $q$);
select tests.affects('SC10 [+] Alpha confirms day 1',
  $q$ insert into public.reading_completions (organization_id, enrollment_id, day_number) values (tests.org('org1'), tests.enrollment('Alpha'), 1) $q$, 1);
select tests.row_count('SC11 [+] … and receives nothing', $q$ select 1 from public.reading_encouragements $q$, 0);
select tests.login('outsider');
select tests.row_count('SC12 [-] staff cannot read a member''s preferences', $q$ select 1 from public.reading_preferences $q$, 0);
select tests.owner();
set session_replication_role = replica;
update public.reading_completions set completed_at = completed_at - interval '4 days';
set session_replication_role = origin;
update public.reading_encouragements set created_at = created_at - interval '4 days';
update public.reading_enrollments set enrolled_on = current_date - 5;
update public.reading_plans set starts_on = current_date - 5 where title = 'Plan test';
select tests.login('outsider');
select tests.row_count('SC13 [+] four days without reading: the pastor runs the reminders, one goes out (Alpha opted out)',
  $q$ select 1 where public.run_reading_nudges(tests.plan_id('Plan test')) = 1 $q$, 1);
select tests.row_count('SC14 [+] … running again sends nothing more',
  $q$ select 1 where public.run_reading_nudges(tests.plan_id('Plan test')) = 0 $q$, 1);
select tests.owner();
select tests.row_count('SC15 [+] Member1 got the 3-day message, Alpha none',
  $q$ select 1 where tests.auto_count('Member1', 'i3') = 1 and tests.auto_count('Alpha') = 0 $q$, 1);
select tests.login('org1_admin');
select tests.affects('SC16 [+] the 3-day reminder is switched off', $q$ update public.reading_triggers set enabled = false where code = 'i3' $q$, 1);
select tests.owner();
delete from public.reading_encouragements where milestone = 'i3';
select tests.login('outsider');
select tests.row_count('SC17 [+] … and nothing goes out', $q$ select 1 where public.run_reading_nudges(tests.plan_id('Plan test')) = 0 $q$, 1);
rollback;

\echo
\echo == SD. Pastoral follow-up
begin;
select tests.reading_setup();
select tests.join_plan('Member1');
select tests.join_plan('Alpha', false);
select tests.login('outsider');
select tests.affects('SD01 [+] the branch pastor plans a follow-up for Member1',
  $q$ insert into public.reading_followups (organization_id, branch_id, plan_id, person_id, due_on, note, status)
      values (tests.org('org1'), tests.branch('B1'), tests.plan_id('Plan test'), tests.person('Member1'), current_date + 3, 'Appeler', 'done') $q$, 1);
select tests.row_count('SD02 [+] … it starts open', $q$ select 1 from public.reading_followups where status = 'open' and done_at is null $q$, 1);
select tests.rejects('SD03 [-] … not for Alpha, who does not share their reading',
  $q$ insert into public.reading_followups (organization_id, branch_id, plan_id, person_id, due_on)
      values (tests.org('org1'), tests.branch('B1'), tests.plan_id('Plan test'), tests.person('Alpha'), current_date) $q$, '42501');
select tests.affects('SD04 [+] marks it done', $q$ update public.reading_followups set status = 'done' $q$, 1);
select tests.row_count('SD05 [+] … with its date', $q$ select 1 from public.reading_followups where done_at is not null $q$, 1);
select tests.rejects('SD06 [-] a follow-up keeps its reader',
  $q$ update public.reading_followups set person_id = tests.person('Alpha') $q$, '42501');
select tests.login('member1');
select tests.row_count('SD07 [-] the member does not see follow-ups about them', $q$ select 1 from public.reading_followups $q$, 0);
select tests.login('b2_admin');
select tests.row_count('SD08 [-] nor does another local church', $q$ select 1 from public.reading_followups $q$, 0);
select tests.login('b1_admin');
select tests.rejects('SD09 [-] a branch administrator (no reading rights) cannot plan one',
  $q$ insert into public.reading_followups (organization_id, branch_id, plan_id, person_id, due_on)
      values (tests.org('org1'), tests.branch('B1'), tests.plan_id('Plan test'), tests.person('Member1'), current_date) $q$);
select tests.anon();
select tests.sees_nothing('SD10 [-] anon: reading_followups', $q$ select 1 from public.reading_followups $q$);
select tests.sees_nothing('SD11 [-] anon: reading_triggers', $q$ select 1 from public.reading_triggers $q$);
select tests.sees_nothing('SD12 [-] anon: reading_preferences', $q$ select 1 from public.reading_preferences $q$);
rollback;

\echo
\echo == SE. Devotional library
begin;
select tests.reading_setup();
select tests.login('outsider');
select tests.rejects('SE01 [-] a branch pastor cannot add to the church library',
  $q$ insert into public.devotionals (organization_id, title) values (tests.org('org1'), 'X') $q$);
select tests.login('org1_admin');
select tests.affects('SE02 [+] the administrator writes a devotional (always a draft first)',
  $q$ insert into public.devotionals (organization_id, title, body, kind, status, audio_url) values (tests.org('org1'), 'Dev 1', 'Texte', 'weekly', 'published', 'https://example.org/a.mp3') $q$, 1);
select tests.row_count('SE03 [+] … a draft', $q$ select 1 from public.devotionals where status = 'draft' $q$, 1);
select tests.rejects('SE04 [-] a link that is not https is refused',
  $q$ insert into public.devotionals (organization_id, title, video_url) values (tests.org('org1'), 'Y', 'javascript:alert(1)') $q$, '23514');
select tests.login('member1');
select tests.row_count('SE05 [-] a member does not see a draft', $q$ select 1 from public.devotionals $q$, 0);
select tests.login('org1_admin');
select tests.affects('SE06 [+] published for next week', $q$ update public.devotionals set status = 'published', publish_on = current_date + 7 $q$, 1);
select tests.login('member1');
select tests.row_count('SE07 [-] … still not visible before its date', $q$ select 1 from public.devotionals $q$, 0);
select tests.login('org1_admin');
select tests.affects('SE08 [+] dated today', $q$ update public.devotionals set publish_on = current_date $q$, 1);
select tests.login('member1');
select tests.row_count('SE09 [+] the member reads it', $q$ select 1 from public.devotionals where title = 'Dev 1' $q$, 1);
select tests.affects('SE10 [-] … and cannot change it', $q$ update public.devotionals set title = 'Z' $q$, 0);
select tests.login('org2_admin');
select tests.row_count('SE11 [-] another church sees nothing', $q$ select 1 from public.devotionals $q$, 0);
select tests.rejects('SE12 [-] … and, without the module, cannot write one',
  $q$ insert into public.devotionals (organization_id, title) values (tests.org('org2'), 'X') $q$);
select tests.anon();
select tests.sees_nothing('SE13 [-] anon: devotionals', $q$ select 1 from public.devotionals $q$);
rollback;

\echo
\echo == SF. Formation programmes
begin;
select tests.reading_setup();
select tests.login('org1_admin');
select tests.affects('SF01 [+] the administrator creates a fasting programme',
  $q$ insert into public.formation_programmes (organization_id, title, kind, starts_on, ends_on) values (tests.org('org1'), 'Jeûne', 'fasting', current_date, current_date + 20) $q$, 1);
select tests.affects('SF02 [+] … with two steps',
  $q$ insert into public.formation_steps (organization_id, programme_id, sort_order, title) values (tests.org('org1'), tests.programme('Jeûne'), 10, 'Semaine 1'), (tests.org('org1'), tests.programme('Jeûne'), 20, 'Semaine 2') $q$, 2);
select tests.rejects('SF03 [-] the end cannot precede the start',
  $q$ update public.formation_programmes set ends_on = current_date - 1 $q$, '23514');
select tests.login('member1');
select tests.row_count('SF04 [-] a member does not see a draft programme or its steps', $q$ select 1 from public.formation_programmes union all select 1 from public.formation_steps $q$, 0);
select tests.rejects('SF05 [-] … nor join it',
  $q$ insert into public.formation_participants (organization_id, branch_id, programme_id, person_id) values (tests.org('org1'), tests.branch('B1'), tests.programme('Jeûne'), tests.person('Member1')) $q$, '23514');
select tests.login('org1_admin');
select tests.affects('SF06 [+] published', $q$ update public.formation_programmes set status = 'published' $q$, 1);
select tests.login('member1');
select tests.affects('SF07 [+] Member1 joins (the local church is set by the system)',
  $q$ insert into public.formation_participants (organization_id, branch_id, programme_id, person_id) values (tests.org('org1'), tests.branch('B2'), tests.programme('Jeûne'), tests.person('Member1')) $q$, 1);
select tests.row_count('SF08 [+] … in B1', $q$ select 1 from public.formation_participants where branch_id = tests.branch('B1') $q$, 1);
select tests.rejects('SF09 [-] … cannot enrol Alpha',
  $q$ insert into public.formation_participants (organization_id, branch_id, programme_id, person_id) values (tests.org('org1'), tests.branch('B1'), tests.programme('Jeûne'), tests.person('Alpha')) $q$);
select tests.affects('SF10 [+] checks in on step 1 with a private note',
  $q$ insert into public.formation_checkins (organization_id, participant_id, step_id, note) values (tests.org('org1'), tests.participant('Member1'), tests.step('Semaine 1'), 'Difficile') $q$, 1);
select tests.rejects('SF11 [-] … once per step',
  $q$ insert into public.formation_checkins (organization_id, participant_id, step_id) values (tests.org('org1'), tests.participant('Member1'), tests.step('Semaine 1')) $q$, '23505');
select tests.login('invitee');
select tests.row_count('SF12 [-] Alpha sees nobody else''s participation or check-ins', $q$ select 1 from public.formation_participants union all select 1 from public.formation_checkins $q$, 0);
select tests.rejects('SF13 [-] … and cannot check in for Member1',
  $q$ insert into public.formation_checkins (organization_id, participant_id, step_id) values (tests.org('org1'), tests.participant('Member1'), tests.step('Semaine 2')) $q$);
select tests.login('outsider');
select tests.row_count('SF14 [-] the branch pastor reads no participation and no private note', $q$ select 1 from public.formation_participants union all select 1 from public.formation_checkins $q$, 0);
select tests.login('org1_admin');
select tests.row_count('SF15 [-] nor does the administrator', $q$ select 1 from public.formation_participants union all select 1 from public.formation_checkins $q$, 0);
select tests.row_count('SF16 [+] … who gets counts: 1 participant, step 1 done once, step 2 never',
  $q$ select 1 from public.formation_overview(tests.programme('Jeûne')) where participants = 1 and ((step_title = 'Semaine 1' and done = 1) or (step_title = 'Semaine 2' and done = 0)) $q$, 2);
select tests.login('outsider');
select tests.row_count('SF17 [-] the counts are for those who manage the programmes', $q$ select 1 from public.formation_overview(tests.programme('Jeûne')) $q$, 0);
select tests.login('member1');
select tests.rejects('SF18 [-] a participant cannot rewrite their enrolment date',
  $q$ update public.formation_participants set joined_on = current_date - 30 $q$, '42501');
select tests.affects('SF19 [+] … but can leave', $q$ update public.formation_participants set left_at = now() $q$, 1);
select tests.anon();
select tests.sees_nothing('SF20 [-] anon: formation_programmes', $q$ select 1 from public.formation_programmes $q$);
select tests.sees_nothing('SF21 [-] anon: formation_steps', $q$ select 1 from public.formation_steps $q$);
select tests.sees_nothing('SF22 [-] anon: formation_participants', $q$ select 1 from public.formation_participants $q$);
select tests.sees_nothing('SF23 [-] anon: formation_checkins', $q$ select 1 from public.formation_checkins $q$);
rollback;

\echo
\echo == SG. Totals
begin;
select tests.reading_setup();
select tests.join_plan('Member1');
select tests.join_plan('Alpha', false);
select tests.login('member1');
insert into public.reading_completions (organization_id, enrollment_id, day_number) values (tests.org('org1'), tests.enrollment('Member1'), 1);
select tests.login('org1_admin');
select tests.row_count('SG01 [+] the administrator reads the totals: 2 enrolled, 1 sharing, 1 active, 1 automatic message',
  $q$ select 1 from public.reading_dashboard(tests.org('org1')) d
      where (d->>'enrolled')::int = 2 and (d->>'sharing')::int = 1 and (d->>'active_7d')::int = 1 and (d->>'messages_automatic_30d')::int = 1
        and jsonb_array_length(d->'trend') = 8 and jsonb_array_length(d->'plans') = 1 $q$, 1);
select tests.row_count('SG02 [-] the totals carry no name and no person', $q$ select 1 from public.reading_dashboard(tests.org('org1')) d where d::text ~* 'member1|alpha|person_id' $q$, 0);
select tests.login('outsider');
select tests.row_count('SG03 [+] the branch pastor gets the totals of B1 only (one branch)',
  $q$ select 1 from public.reading_dashboard(tests.org('org1')) d where jsonb_array_length(d->'branches') = 1 and (d->>'enrolled')::int = 2 $q$, 1);
select tests.login('member1');
select tests.row_count('SG04 [-] a member gets zeros', $q$ select 1 from public.reading_dashboard(tests.org('org1')) d where (d->>'enrolled')::int = 0 and jsonb_array_length(d->'plans') = 0 $q$, 1);
select tests.login('org2_admin');
select tests.row_count('SG05 [-] another church gets zeros', $q$ select 1 from public.reading_dashboard(tests.org('org1')) d where (d->>'enrolled')::int = 0 and jsonb_array_length(d->'plans') = 0 $q$, 1);
select tests.anon();
select tests.rejects('SG06 [-] anon cannot call the totals', $q$ select public.reading_dashboard(tests.org('org1')) $q$);
select tests.rejects('SG07 [-] … nor the monitoring', $q$ select * from public.reading_monitor(tests.plan_id('Plan test')) $q$);
rollback;
