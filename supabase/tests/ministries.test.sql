-- EYANO Church OS · Division 06, ministries and departments.
-- Logins: org1_admin = Organization Administrator (oversees and manages every ministry),
-- b1_admin / b2_admin = Branch Administrators (their branch's ministries only),
-- delegate = the worship leader (no church-level role for ministries),
-- member1 = a ministry member, invitee = Finance Officer, outsider = Treasurer.

create function tests.ministries_setup() returns void language plpgsql as $fn$
begin
  insert into public.persons (organization_id, primary_branch_id, profile_id, person_type, first_name, last_name)
  values (tests.org('org1'), tests.branch('B1'), tests.uid('delegate'), 'member', 'Test', 'Leader');
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by) values
    (tests.org('org1'), tests.uid('invitee'), tests.role('finance_officer'), 'organization', tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('outsider'), tests.role('treasurer'), 'organization', tests.uid('org1_admin'));
  insert into public.fin_accounts (organization_id, branch_id, name, kind) values (tests.org('org1'), tests.branch('B1'), 'Caisse générale', 'cash');
  insert into public.ministries (organization_id, branch_id, code, name) values
    (tests.org('org1'), null, 'worship_t', 'Louange test'),
    (tests.org('org1'), tests.branch('B2'), 'youth_b2', 'Jeunesse B2'),
    (tests.org('org2'), null, 'worship_o2', 'Louange autre église');
end $fn$;
create function tests.ministry(p_code text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.ministries where code = p_code $$;
create function tests.mtask(p_title text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.ministry_tasks where title = p_title $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == MA. Registry
begin;
select tests.ministries_setup();
select tests.login('org1_admin');
select tests.row_count('MA01 [+] the administrator creates the 14 ministries offered at set-up', $q$ select 1 where public.ministries_create_defaults(tests.org('org1')) = 14 $q$, 1);
select tests.row_count('MA02 [+] … a second time creates nothing', $q$ select 1 where public.ministries_create_defaults(tests.org('org1')) = 0 $q$, 1);
select tests.affects('MA03 [+] … and adds a department of its own',
  $q$ insert into public.ministries (organization_id, code, name, kind) values (tests.org('org1'), 'social', 'Département social', 'department') $q$, 1);
select tests.login('member1');
select tests.row_count('MA04 [+] a member sees which ministries exist (to join one)', $q$ select 1 from public.ministries $q$, 17);
select tests.rejects('MA05 [-] … but cannot create one', $q$ insert into public.ministries (organization_id, code, name) values (tests.org('org1'), 'x_m', 'X') $q$);
select tests.rejects('MA06 [-] … nor create the defaults', $q$ select public.ministries_create_defaults(tests.org('org1')) $q$);
select tests.login('b1_admin');
select tests.rejects('MA07 [-] a branch administrator cannot create a church-wide ministry', $q$ insert into public.ministries (organization_id, code, name) values (tests.org('org1'), 'x_c', 'X') $q$);
select tests.affects('MA08 [+] … but creates one for their branch', $q$ insert into public.ministries (organization_id, branch_id, code, name) values (tests.org('org1'), tests.branch('B1'), 'choir_b1', 'Chorale B1') $q$, 1);
select tests.affects('MA09 [-] … and cannot rename another branch''s ministry', $q$ update public.ministries set name = 'Hacked' where code = 'youth_b2' $q$, 0);
select tests.login('org2_admin');
select tests.row_count('MA10 [-] another church sees only its own ministries', $q$ select 1 from public.ministries $q$, 1);
select tests.anon();
select tests.sees_nothing('MA11 [-] anon sees no ministry', $q$ select 1 from public.ministries $q$);
rollback;

\echo
\echo == MB. Leadership and membership
begin;
select tests.ministries_setup();
select tests.login('delegate');
select tests.rejects('MB01 [-] nobody appoints themselves leader', $q$ select public.ministry_set_member(tests.ministry('worship_t'), tests.person('Leader'), 'leader') $q$);
select tests.login('org1_admin');
select tests.affects('MB02 [+] the administrator appoints the worship leader', $q$ select public.ministry_set_member(tests.ministry('worship_t'), tests.person('Leader'), 'leader') $q$, 1);
select tests.login('delegate');
select tests.affects('MB03 [+] the leader enrols a member', $q$ select public.ministry_set_member(tests.ministry('worship_t'), tests.person('Member1'), 'member') $q$, 1);
select tests.rejects('MB04 [-] … but cannot appoint an assistant leader', $q$ select public.ministry_set_member(tests.ministry('worship_t'), tests.person('Alpha'), 'assistant') $q$);
select tests.affects('MB05 [+] … makes the member secretary', $q$ select public.ministry_set_member(tests.ministry('worship_t'), tests.person('Member1'), 'secretary') $q$, 1);
select tests.row_count('MB06 [+] … the earlier role stays in the history',
  $q$ select 1 from public.ministry_members where person_id = tests.person('Member1') and ((role = 'member' and left_on is not null) or (role = 'secretary' and left_on is null)) $q$, 2);
select tests.rejects('MB07 [-] members are not written directly', $q$ update public.ministry_members set role = 'leader' where person_id = tests.person('Member1') $q$);
select tests.rejects('MB08 [-] the leader cannot enrol into another ministry', $q$ select public.ministry_set_member(tests.ministry('youth_b2'), tests.person('Alpha'), 'member') $q$);
select tests.row_count('MB08b [+] the leader finds people to enrol', $q$ select 1 from public.ministry_find_people(tests.ministry('worship_t'), 'alpha') $q$, 1);
select tests.affects('MB08c [+] … and notes a member''s skills', $q$ select public.ministry_member_details(tests.ministry('worship_t'), tests.person('Member1'), 'Guitare', 'Samedi') $q$, 1);
select tests.login('member1');
select tests.row_count('MB08d [-] a member cannot search the church''s people', $q$ select 1 from public.ministry_find_people(tests.ministry('worship_t'), 'alpha') $q$, 0);
select tests.row_count('MB09 [+] a member reads their ministry''s directory', $q$ select 1 from public.ministry_members where ministry_id = tests.ministry('worship_t') and left_on is null $q$, 2);
select tests.row_count('MB09b [+] … with names and roles, leaders first',
  $q$ select 1 from (select role, row_number() over () n from public.ministry_roster(tests.ministry('worship_t'))) r where (n = 1 and role = 'leader') or (n = 2 and role = 'secretary') $q$, 2);
select tests.row_count('MB09c [+] … and sees which ministries they serve in', $q$ select 1 from public.ministries_mine(tests.org('org1')) where 'secretary' = any (roles) $q$, 1);
select tests.login('outsider');
select tests.row_count('MB09d [-] a non-member gets no roster', $q$ select 1 from public.ministry_roster(tests.ministry('worship_t'), true) $q$, 0);
select tests.sees_nothing('MB10 [-] a non-member does not', $q$ select 1 from public.ministry_members $q$);
select tests.login('org1_admin');
select tests.affects('MB11 [+] the administrator transfers the member to the youth of B2', $q$ select public.ministry_transfer_member(tests.ministry('worship_t'), tests.ministry('youth_b2'), tests.person('Member1')) $q$, 1);
select tests.row_count('MB12 [+] … current in youth as a member, worship closed with the reason',
  $q$ select 1 from public.ministry_members where person_id = tests.person('Member1')
      and ((ministry_id = tests.ministry('youth_b2') and role = 'member' and left_on is null) or (ministry_id = tests.ministry('worship_t') and role = 'secretary' and left_reason = 'Transfert')) $q$, 2);
select tests.rejects('MB13 [-] a leader is replaced before being transferred', $q$ select public.ministry_transfer_member(tests.ministry('worship_t'), tests.ministry('youth_b2'), tests.person('Leader')) $q$, '23514');
select tests.login('member1');
select tests.affects('MB14 [+] a member may leave a ministry', $q$ select public.ministry_remove_member(tests.ministry('youth_b2'), tests.person('Member1'), 'Disponibilité') $q$, 1);
select tests.login('b1_admin');
select tests.rejects('MB15 [-] a branch administrator does not appoint in another branch', $q$ select public.ministry_set_member(tests.ministry('youth_b2'), tests.person('Alpha'), 'leader') $q$);
rollback;

\echo
\echo == MC. Tasks, meetings, announcements
begin;
select tests.ministries_setup();
select tests.login('org1_admin');
select public.ministry_set_member(tests.ministry('worship_t'), tests.person('Leader'), 'leader');
select tests.login('delegate');
select public.ministry_set_member(tests.ministry('worship_t'), tests.person('Member1'), 'member');
select tests.affects('MC01 [+] the leader creates two tasks, the second depending on the first',
  $q$ with a as (insert into public.ministry_tasks (organization_id, ministry_id, title, assignee_person_id, due_on, priority)
                 values (tests.org('org1'), tests.ministry('worship_t'), 'Choisir les chants', tests.person('Member1'), current_date + 3, 'high') returning id)
      insert into public.ministry_tasks (organization_id, ministry_id, title, assignee_person_id, depends_on)
      select tests.org('org1'), tests.ministry('worship_t'), 'Répéter', tests.person('Member1'), id from a $q$, 1);
select tests.login('member1');
select tests.rejects('MC02 [-] a member cannot create a task',
  $q$ insert into public.ministry_tasks (organization_id, ministry_id, title) values (tests.org('org1'), tests.ministry('worship_t'), 'X') $q$);
select tests.affects('MC03 [-] … nor mark one done directly', $q$ update public.ministry_tasks set status = 'done' where title = 'Choisir les chants' $q$, 0);
select tests.affects('MC04 [+] … but reports progress on their own task and asks for approval', $q$ select public.ministry_update_my_task(tests.mtask('Répéter'), 80, true) $q$, 1);
select tests.affects('MC05 [+] … and comments on it',
  $q$ insert into public.ministry_task_comments (organization_id, task_id, author, author_name, body) values (tests.org('org1'), tests.mtask('Répéter'), tests.uid('member1'), 'Forged', 'Presque prêt') $q$, 1);
select tests.row_count('MC05b [+] … signed with their own name, whatever was typed',
  $q$ select 1 from public.ministry_task_comments where author_name is not null and author_name <> 'Forged' $q$, 1);
select tests.rejects('MC06 [-] comments cannot be rewritten', $q$ update public.ministry_task_comments set body = 'x' $q$);
select tests.login('delegate');
select tests.rejects('MC07 [-] the leader cannot approve a task whose dependency is open', $q$ update public.ministry_tasks set status = 'done' where title = 'Répéter' $q$, '23514');
select tests.affects('MC08 [+] … approves the first, then the second', $q$ update public.ministry_tasks set status = 'done' where title in ('Choisir les chants') $q$, 1);
select tests.affects('MC09 [+] …', $q$ update public.ministry_tasks set status = 'done' where title = 'Répéter' $q$, 1);
select tests.row_count('MC10 [+] approval is recorded under the leader', $q$ select 1 from public.ministry_tasks where status = 'done' and approved_by = tests.uid('delegate') and progress = 100 $q$, 2);
select tests.affects('MC11 [+] the leader plans a meeting',
  $q$ insert into public.ministry_activities (organization_id, ministry_id, kind, title, starts_on) values (tests.org('org1'), tests.ministry('worship_t'), 'meeting', 'Réunion', current_date) $q$, 1);
select tests.affects('MC11b [+] … with its agenda, a decision and an action',
  $q$ insert into public.ministry_meeting_items (organization_id, activity_id, kind, body, owner_person_id)
      select tests.org('org1'), a.id, k, 'Point ' || k, tests.person('Member1') from public.ministry_activities a, unnest(array['agenda', 'decision', 'action']) k where a.title = 'Réunion' $q$, 3);
select tests.affects('MC12 [+] … and records who attended',
  $q$ insert into public.ministry_attendance (organization_id, activity_id, person_id) select tests.org('org1'), id, tests.person('Member1') from public.ministry_activities where title = 'Réunion' $q$, 1);
select tests.affects('MC13 [+] … and posts an announcement',
  $q$ insert into public.ministry_announcements (organization_id, ministry_id, title, body) values (tests.org('org1'), tests.ministry('worship_t'), 'Répétition', 'Samedi 15 h') $q$, 1);
select tests.login('member1');
select tests.row_count('MC14 [+] the member reads the meeting, its items and the announcement',
  $q$ select 1 from public.ministry_meeting_items union all select 1 from public.ministry_announcements $q$, 4);
select tests.affects('MC15 [-] … but cannot change the minutes', $q$ update public.ministry_meeting_items set body = 'x' $q$, 0);
select tests.login('outsider');
select tests.sees_nothing('MC16 [-] a non-member sees no task, meeting or announcement',
  $q$ select 1 from public.ministry_tasks union all select 1 from public.ministry_activities union all select 1 from public.ministry_announcements $q$);
rollback;

\echo
\echo == MD. Reports
begin;
select tests.ministries_setup();
select tests.login('org1_admin');
select public.ministry_set_member(tests.ministry('worship_t'), tests.person('Leader'), 'leader');
select tests.login('delegate');
select tests.affects('MD01 [+] the leader drafts the monthly report',
  $q$ insert into public.ministry_reports (organization_id, ministry_id, period_kind, period_start, activities, participation, expenditure_usd)
      values (tests.org('org1'), tests.ministry('worship_t'), 'month', date_trunc('month', current_date - interval '1 month')::date, 'Trois cultes animés', 25, 40) $q$, 1);
select tests.rejects('MD02 [-] a report cannot start as submitted',
  $q$ insert into public.ministry_reports (organization_id, ministry_id, period_kind, period_start, status) values (tests.org('org1'), tests.ministry('worship_t'), 'week', current_date, 'submitted') $q$, '23514');
select tests.affects('MD03 [+] … submits it', $q$ update public.ministry_reports set status = 'submitted' $q$, 1);
select tests.rejects('MD04 [-] … then cannot change it', $q$ update public.ministry_reports set participation = 99 $q$);
select tests.login('org1_admin');
select tests.affects('MD05 [+] the administrator acknowledges it with feedback', $q$ update public.ministry_reports set status = 'acknowledged', feedback = 'Merci' $q$, 1);
select tests.row_count('MD06 [+] … the headquarters view counts it as submitted',
  $q$ select 1 from jsonb_array_elements(public.ministries_overview(tests.org('org1'), extract(year from current_date - interval '1 month')::int)) o
      where o ->> 'name' = 'Louange test' and (o ->> 'reports_submitted')::int = 1 and o ->> 'leader' = 'Test Leader' $q$, 1);
rollback;

\echo
\echo == ME. Budget and spending through finance
begin;
select tests.ministries_setup();
select tests.login('org1_admin');
select public.ministry_set_member(tests.ministry('worship_t'), tests.person('Leader'), 'leader');
select public.ministry_set_member(tests.ministry('worship_t'), tests.person('Member1'), 'member');
select tests.login('delegate');
select tests.affects('ME01 [+] the leader drafts the year''s budget',
  $q$ insert into public.ministry_budgets (organization_id, ministry_id, year) values (tests.org('org1'), tests.ministry('worship_t'), extract(year from current_date)::int) $q$, 1);
select tests.affects('ME01b [+] … with two lines',
  $q$ insert into public.ministry_budget_lines (organization_id, budget_id, label, rubric, amount_usd)
      select tests.org('org1'), b.id, l, 'prog', a from public.ministry_budgets b, (values ('Instruments', 600), ('Conférence', 400)) v(l, a) $q$, 2);
select tests.affects('ME02 [+] … submits it', $q$ update public.ministry_budgets set status = 'submitted' $q$, 1);
select tests.rejects('ME03 [-] … cannot approve it', $q$ update public.ministry_budgets set status = 'approved' $q$);
select tests.rejects('ME04 [-] … nor add a line once submitted',
  $q$ insert into public.ministry_budget_lines (organization_id, budget_id, label, amount_usd) select tests.org('org1'), id, 'X', 1 from public.ministry_budgets $q$);
select tests.login('member1');
select tests.rejects('ME05 [-] a member cannot ask finance for money',
  $q$ select public.ministry_submit_request(tests.ministry('worship_t'), 'prog', 'Cordes', null, 'USD', 30, null, 'Cordes de guitare pour le culte') $q$);
select tests.login('outsider');
select tests.rejects('ME06 [-] the treasurer cannot decide on a budget', $q$ select public.fin_decide_ministry_budget((select id from public.ministry_budgets), 'approved', null) $q$);
select tests.login('invitee');
select tests.rejects('ME07 [-] returning a budget needs a reason', $q$ select public.fin_decide_ministry_budget((select id from public.ministry_budgets), 'returned', ' ') $q$, '23514');
select tests.affects('ME08 [+] the finance officer approves it', $q$ select public.fin_decide_ministry_budget((select id from public.ministry_budgets), 'approved', 'Accordé') $q$, 1);
select tests.login('delegate');
select tests.rejects('ME09 [-] an approved budget is not changed by the ministry', $q$ update public.ministry_budgets set note = 'x' $q$);
select tests.affects('ME10 [+] the leader asks finance for 120 USD for the ministry',
  $q$ select public.ministry_submit_request(tests.ministry('worship_t'), 'prog', 'Cordes', 'Magasin', 'USD', 120, null, 'Cordes de guitare et câbles pour le culte') $q$, 1);
select tests.login('invitee');
select tests.row_count('ME11 [+] finance sees it in its circuit, tagged with the ministry',
  $q$ select 1 from public.fin_requests where ministry_id = tests.ministry('worship_t') and subject = '[Louange test] Cordes' and status = 'in_progress' and circuit = array[0,1,2]::smallint[] $q$, 1);
select tests.login('delegate');
select tests.row_count('ME12 [+] the ministry dashboard shows budget 1 000, approved, 120 committed, and the request',
  $q$ select 1 from (select public.ministry_dashboard(tests.ministry('worship_t'), extract(year from current_date)::int) as d) x
      where (x.d ->> 'budget_usd')::numeric = 1000 and (x.d ->> 'budget_approved')::boolean and (x.d ->> 'committed_usd')::numeric = 120
        and jsonb_array_length(x.d -> 'requests') = 1 and (x.d ->> 'can_request')::boolean $q$, 1);
select tests.login('member1');
select tests.row_count('ME13 [-] a plain member sees the dashboard but not the finance requests',
  $q$ select 1 from (select public.ministry_dashboard(tests.ministry('worship_t'), extract(year from current_date)::int) as d) x
      where jsonb_array_length(x.d -> 'requests') = 0 and not (x.d ->> 'can_request')::boolean and not (x.d ->> 'can_manage')::boolean $q$, 1);
select tests.login('outsider');
select tests.row_count('ME14 [-] a non-member gets no dashboard', $q$ select 1 where public.ministry_dashboard(tests.ministry('worship_t'), 2026) is null $q$, 1);
rollback;

\echo
\echo == MF. Headquarters oversight and isolation
begin;
select tests.ministries_setup();
select tests.login('org1_admin');
select tests.row_count('MF01 [+] the administrator oversees the church''s two ministries', $q$ select 1 from jsonb_array_elements(public.ministries_overview(tests.org('org1'), 2026)) $q$, 2);
select tests.login('b2_admin');
select tests.row_count('MF02 [+] the B2 administrator oversees only B2''s ministry',
  $q$ select 1 from jsonb_array_elements(public.ministries_overview(tests.org('org1'), 2026)) o where o ->> 'name' = 'Jeunesse B2' $q$, 1);
select tests.row_count('MF03 [-] … and nothing else', $q$ select 1 from jsonb_array_elements(public.ministries_overview(tests.org('org1'), 2026)) $q$, 1);
select tests.login('member1');
select tests.row_count('MF04 [-] a member oversees nothing', $q$ select 1 from jsonb_array_elements(public.ministries_overview(tests.org('org1'), 2026)) $q$, 0);
select tests.login('org2_admin');
select tests.row_count('MF05 [-] another church sees nothing of this church', $q$ select 1 from jsonb_array_elements(public.ministries_overview(tests.org('org1'), 2026)) $q$, 0);
select tests.rejects('MF06 [-] … and cannot appoint in it', $q$ select public.ministry_set_member(tests.ministry('worship_t'), tests.person('Alpha'), 'leader') $q$);
rollback;
