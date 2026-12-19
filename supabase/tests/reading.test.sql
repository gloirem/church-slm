-- CHURCH OS · Division 04: Bible reading. Fixtures as in membership.test.sql.
-- org1 (plan network) has the bible_reading module; org2 (plan entry) does not.
-- org1_admin: manage, view, encourage. In section RB "outsider" is made Branch
-- Pastor of B1 (view, encourage) and "invitee" is linked to Alpha as a member.

create function tests.plan_id(p_title text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.reading_plans where title = p_title $$;
create function tests.enrollment(p_person text) returns uuid
language sql stable security definer set search_path = '' as $$
  select e.id from public.reading_enrollments e join public.persons p on p.id = e.person_id where p.last_name = p_person $$;
create function tests.reading_setup() returns void language plpgsql as $fn$
begin
  perform tests.membership_setup();
  insert into public.reading_plans (organization_id, title, starts_on, status)
  values (tests.org('org1'), 'Plan test', current_date - 2, 'draft');
  insert into public.reading_plan_days (organization_id, plan_id, day_number, reference)
  select tests.org('org1'), tests.plan_id('Plan test'), n, 'Jean ' || n from generate_series(1, 10) n;
  update public.reading_plans set status = 'published' where title = 'Plan test';
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by)
  values (tests.org('org1'), tests.uid('outsider'), tests.role('branch_pastor'), 'branch', tests.branch('B1'), tests.uid('org1_admin'));
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by)
  values (tests.org('org1'), tests.uid('invitee'), tests.role('member'), 'organization', tests.uid('org1_admin'));
  update public.persons set profile_id = tests.uid('invitee') where last_name = 'Alpha';
end $fn$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == RA. Plans
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.rejects('RA01 [-] a branch administrator cannot create a reading plan',
  $q$ insert into public.reading_plans (organization_id, title, starts_on) values (tests.org('org1'), 'Plan A', current_date) $q$);
select tests.login('org2_admin');
select tests.rejects('RA02 [-] a church whose package has no Bible reading cannot create one',
  $q$ insert into public.reading_plans (organization_id, title, starts_on) values (tests.org('org2'), 'Plan B', current_date) $q$);
select tests.login('org1_admin');
select tests.affects('RA03 [+] the church administrator creates a plan (always a draft)',
  $q$ insert into public.reading_plans (organization_id, title, starts_on, status) values (tests.org('org1'), 'Plan A', current_date, 'published') $q$, 1);
select tests.row_count('RA04 [+] … it is a draft whatever was asked',
  $q$ select 1 from public.reading_plans where title = 'Plan A' and status = 'draft' and published_at is null $q$, 1);
select tests.rejects('RA05 [-] an empty plan cannot be published',
  $q$ update public.reading_plans set status = 'published' where title = 'Plan A' $q$, '23514');
select tests.affects('RA06 [+] adds three days',
  $q$ insert into public.reading_plan_days (organization_id, plan_id, day_number, reference)
      values (tests.org('org1'), tests.plan_id('Plan A'), 1, 'Genèse 1'), (tests.org('org1'), tests.plan_id('Plan A'), 2, 'Genèse 2'), (tests.org('org1'), tests.plan_id('Plan A'), 3, 'Genèse 3') $q$, 3);
select tests.login('member1');
select tests.row_count('RA07 [-] a member does not see a draft, nor its days',
  $q$ select 1 from public.reading_plans union all select 1 from public.reading_plan_days $q$, 0);
select tests.rejects('RA08 [-] … and cannot join it',
  $q$ insert into public.reading_enrollments (organization_id, plan_id, person_id) values (tests.org('org1'), tests.plan_id('Plan A'), tests.person('Member1')) $q$, '23514');
select tests.login('org1_admin');
select tests.affects('RA09 [+] the administrator removes day 3 while it is a draft',
  $q$ delete from public.reading_plan_days where plan_id = tests.plan_id('Plan A') and day_number = 3 $q$, 1);
select tests.affects('RA10 [+] … and publishes',
  $q$ update public.reading_plans set status = 'published' where title = 'Plan A' $q$, 1);
select tests.rejects('RA11 [-] once published, a day cannot be removed',
  $q$ delete from public.reading_plan_days where plan_id = tests.plan_id('Plan A') and day_number = 2 $q$);
select tests.rejects('RA12 [-] … nor the start date moved',
  $q$ update public.reading_plans set starts_on = current_date + 5 where title = 'Plan A' $q$);
select tests.affects('RA13 [+] … but a reference can be corrected and a day added',
  $q$ update public.reading_plan_days set reference = 'Genèse 2:1-25' where plan_id = tests.plan_id('Plan A') and day_number = 2 $q$, 1);
select tests.login('member1');
select tests.row_count('RA14 [+] the member now sees the plan and its 2 days',
  $q$ select 1 from public.reading_plans where title = 'Plan A' union all select 1 from public.reading_plan_days $q$, 3);
select tests.affects('RA15 [-] … and cannot change it',
  $q$ update public.reading_plans set title = 'Mine' $q$, 0);
select tests.login('org2_admin');
select tests.row_count('RA16 [-] another church sees nothing', $q$ select 1 from public.reading_plans union all select 1 from public.reading_plan_days $q$, 0);
select tests.anon();
select tests.sees_nothing('RA17 [-] anon: reading_plans', $q$ select 1 from public.reading_plans $q$);
select tests.sees_nothing('RA18 [-] anon: reading_plan_days', $q$ select 1 from public.reading_plan_days $q$);
select tests.sees_nothing('RA19 [-] anon: reading_enrollments', $q$ select 1 from public.reading_enrollments $q$);
select tests.sees_nothing('RA20 [-] anon: reading_completions', $q$ select 1 from public.reading_completions $q$);
select tests.sees_nothing('RA21 [-] anon: reading_reflections', $q$ select 1 from public.reading_reflections $q$);
select tests.sees_nothing('RA22 [-] anon: reading_encouragements', $q$ select 1 from public.reading_encouragements $q$);
rollback;

\echo
\echo == RB. Reading, reflections, what leaders see
begin;
select tests.reading_setup();
select tests.login('member1');
select tests.affects('RB01 [+] Member1 joins the plan',
  $q$ insert into public.reading_enrollments (organization_id, plan_id, person_id) values (tests.org('org1'), tests.plan_id('Plan test'), tests.person('Member1')) $q$, 1);
select tests.rejects('RB02 [-] … cannot enrol somebody else',
  $q$ insert into public.reading_enrollments (organization_id, plan_id, person_id) values (tests.org('org1'), tests.plan_id('Plan test'), tests.person('Alpha')) $q$);
select tests.rejects('RB03 [-] … nor join twice',
  $q$ insert into public.reading_enrollments (organization_id, plan_id, person_id) values (tests.org('org1'), tests.plan_id('Plan test'), tests.person('Member1')) $q$, '23505');
select tests.affects('RB04 [+] confirms the readings of days 1, 2 and 3 (today)',
  $q$ insert into public.reading_completions (organization_id, enrollment_id, day_number)
      select tests.org('org1'), tests.enrollment('Member1'), n from generate_series(1, 3) n $q$, 3);
select tests.rejects('RB05 [-] a reading that is not open yet cannot be confirmed',
  $q$ insert into public.reading_completions (organization_id, enrollment_id, day_number) values (tests.org('org1'), tests.enrollment('Member1'), 8) $q$, '23514');
select tests.rejects('RB06 [-] a day that is not in the plan is refused',
  $q$ insert into public.reading_completions (organization_id, enrollment_id, day_number) values (tests.org('org1'), tests.enrollment('Member1'), 99) $q$, '23514');
select tests.rejects('RB07 [-] the same day twice is refused',
  $q$ insert into public.reading_completions (organization_id, enrollment_id, day_number) values (tests.org('org1'), tests.enrollment('Member1'), 1) $q$, '23505');
select tests.rejects('RB08 [-] a confirmation cannot be removed',
  $q$ delete from public.reading_completions where enrollment_id = tests.enrollment('Member1') $q$);
select tests.affects('RB09 [+] writes a private reflection',
  $q$ insert into public.reading_reflections (organization_id, enrollment_id, day_number, body) values (tests.org('org1'), tests.enrollment('Member1'), 1, 'private thought') $q$, 1);
select tests.login('invitee');   -- Alpha, another member of the same branch
select tests.affects('RB10 [+] (setup) Alpha joins too and reads day 1',
  $q$ insert into public.reading_enrollments (organization_id, plan_id, person_id) values (tests.org('org1'), tests.plan_id('Plan test'), tests.person('Alpha'));
      insert into public.reading_completions (organization_id, enrollment_id, day_number) values (tests.org('org1'), tests.enrollment('Alpha'), 1) $q$, 1);
select tests.row_count('RB11 [-] a member sees nobody else''s enrollment, reading or reflection',
  $q$ select 1 from public.reading_enrollments where person_id <> tests.person('Alpha')
      union all select 1 from public.reading_completions where enrollment_id <> tests.enrollment('Alpha')
      union all select 1 from public.reading_reflections $q$, 0);
select tests.rejects('RB12 [-] … cannot confirm a reading for somebody else',
  $q$ insert into public.reading_completions (organization_id, enrollment_id, day_number) values (tests.org('org1'), tests.enrollment('Member1'), 2) $q$);
select tests.rejects('RB13 [-] … nor write in somebody else''s reflections',
  $q$ insert into public.reading_reflections (organization_id, enrollment_id, day_number, body) values (tests.org('org1'), tests.enrollment('Member1'), 2, 'x') $q$);
select tests.row_count('RB14 [-] … and gets no progress list and empty totals',
  $q$ select 1 from public.reading_progress(tests.plan_id('Plan test')) union all select 1 from public.reading_overview(tests.plan_id('Plan test')) where enrolled > 0 $q$, 0);
select tests.login('outsider');   -- Branch Pastor of B1
select tests.row_count('RB15 [+] the branch pastor sees the 2 readers who share, in alphabetical order, with their counts',
  $q$ select 1 from public.reading_progress(tests.plan_id('Plan test')) where (last_name = 'Alpha' and completed = 1) or (last_name = 'Member1' and completed = 3 and last_read_on = current_date) $q$, 2);
select tests.row_count('RB16 [+] … and the totals: 2 enrolled, 2 sharing, 2 active, 2 read today',
  $q$ select 1 from public.reading_overview(tests.plan_id('Plan test')) where enrolled = 2 and sharing = 2 and active_7d = 2 and read_today = 2 $q$, 1);
select tests.row_count('RB17 [-] the pastor reads NO reflection, even of a reader who shares',
  $q$ select 1 from public.reading_reflections $q$, 0);
select tests.login('org1_admin');
select tests.row_count('RB18 [-] the church administrator reads no reflection either',
  $q$ select 1 from public.reading_reflections $q$, 0);
select tests.login('member1');
select tests.affects('RB19 [+] Member1 stops sharing their progress',
  $q$ update public.reading_enrollments set share_progress = false where id = tests.enrollment('Member1') $q$, 1);
select tests.rejects('RB20 [-] … but cannot move their enrollment to another plan or person',
  $q$ update public.reading_enrollments set person_id = tests.person('Alpha') where id = tests.enrollment('Member1') $q$);
select tests.login('outsider');
select tests.row_count('RB21 [-] the pastor no longer sees Member1 in the list, nor their enrollment or readings',
  $q$ select 1 from public.reading_progress(tests.plan_id('Plan test')) where last_name = 'Member1'
      union all select 1 from public.reading_enrollments where person_id = tests.person('Member1')
      union all select 1 from public.reading_completions where enrollment_id = tests.enrollment('Member1') $q$, 0);
select tests.row_count('RB22 [+] … the totals still count 2 enrolled, 1 sharing',
  $q$ select 1 from public.reading_overview(tests.plan_id('Plan test')) where enrolled = 2 and sharing = 1 $q$, 1);
select tests.login('b2_admin');
select tests.row_count('RB23 [-] an administrator without reading rights sees no reader and empty totals',
  $q$ select 1 from public.reading_enrollments union all select 1 from public.reading_progress(tests.plan_id('Plan test'))
      union all select 1 from public.reading_overview(tests.plan_id('Plan test')) where enrolled > 0 $q$, 0);
select tests.login('org2_admin');
select tests.row_count('RB24 [-] another church sees nothing',
  $q$ select 1 from public.reading_enrollments union all select 1 from public.reading_completions
      union all select 1 from public.reading_overview(tests.plan_id('Plan test')) where enrolled > 0 $q$, 0);
rollback;

\echo
\echo == RC. Words of encouragement
begin;
select tests.reading_setup();
select tests.owner();
insert into public.reading_enrollments (organization_id, branch_id, plan_id, person_id, share_progress) values
  (tests.org('org1'), tests.branch('B1'), tests.plan_id('Plan test'), tests.person('Member1'), true),
  (tests.org('org1'), tests.branch('B1'), tests.plan_id('Plan test'), tests.person('Alpha'), false);
select tests.login('b1_admin');
select tests.rejects('RC01 [-] an administrator without reading rights cannot send a word',
  $q$ select public.send_encouragement(tests.person('Member1'), 'Courage') $q$);
select tests.login('member1');
select tests.rejects('RC02 [-] a member cannot send one either',
  $q$ select public.send_encouragement(tests.person('Member1'), 'Courage') $q$);
select tests.login('outsider');   -- Branch Pastor of B1
select tests.affects('RC03 [+] the branch pastor sends a word to Member1',
  $q$ select public.send_encouragement(tests.person('Member1'), 'Heureux de vous voir avancer.') $q$, 1);
select tests.rejects('RC04 [-] … but not to Alpha, who does not share their reading',
  $q$ select public.send_encouragement(tests.person('Alpha'), 'Courage') $q$);
select tests.rejects('RC05 [-] … nor to somebody of another branch',
  $q$ select public.send_encouragement(tests.person('Beta'), 'Courage') $q$);
select tests.affects('RC06 [+] congratulates Member1 for a milestone',
  $q$ select public.send_encouragement(tests.person('Member1'), 'Bravo pour la moitié du plan.', tests.plan_id('Plan test'), 'p50') $q$, 1);
select tests.rejects('RC07 [-] the same milestone is not congratulated twice',
  $q$ select public.send_encouragement(tests.person('Member1'), 'Encore bravo.', tests.plan_id('Plan test'), 'p50') $q$, '23505');
select tests.row_count('RC08 [+] the pastor sees the log of the branch: 2 words',
  $q$ select 1 from public.reading_encouragements where sender_profile_id = tests.uid('outsider') $q$, 2);
select tests.rejects('RC09 [-] a word cannot be inserted directly',
  $q$ insert into public.reading_encouragements (organization_id, branch_id, person_id, body) values (tests.org('org1'), tests.branch('B1'), tests.person('Member1'), 'x') $q$);
select tests.login('member1');
select tests.row_count('RC10 [+] Member1 reads the 2 words they received',
  $q$ select 1 from public.reading_encouragements where person_id = tests.person('Member1') $q$, 2);
select tests.affects('RC11 [+] … marks them as read',
  $q$ update public.reading_encouragements set read_at = now() where person_id = tests.person('Member1') $q$, 2);
select tests.rejects('RC12 [-] … but cannot rewrite them',
  $q$ update public.reading_encouragements set body = 'changed' where person_id = tests.person('Member1') $q$);
select tests.login('invitee');
select tests.row_count('RC13 [-] another member sees none of them',
  $q$ select 1 from public.reading_encouragements $q$, 0);
select tests.login('b2_admin');
select tests.row_count('RC14 [-] another branch''s administrator sees none of them',
  $q$ select 1 from public.reading_encouragements $q$, 0);
select tests.anon();
select tests.rejects('RC15 [-] a visitor who is not signed in cannot send a word',
  $q$ select public.send_encouragement(tests.person('Member1'), 'x') $q$);
rollback;
