-- EYANO Church OS · Division 12, Church Intelligence & Governance: acceptance tests.
-- org1_admin = organisation administrator (every view permission, audit, access, privacy); b1_admin / b2_admin = branch administrators;
-- overseer = regional overseer (R1, covers B1); member1 = member with a login (person Member1, B1); outsider = signed in, no church.

create function tests.gv(p_sql text) returns text language plpgsql security definer set search_path = '' as $$ declare v text; begin execute p_sql into v; return v; end $$;
create function tests.dpr(p_kind text) returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.gov_dp_requests where kind = p_kind order by created_at desc, number desc limit 1 $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == GA. Leadership dashboard
begin;
select tests.login('outsider');
select tests.rejects('GA01 [-] someone outside the church gets no dashboard', $q$ select public.gov_dashboard(tests.org('org1'), null, current_date - 90, current_date) $q$);
select tests.login('org2_admin');
select tests.rejects('GA02 [-] another church gets no dashboard of this one', $q$ select public.gov_dashboard(tests.org('org1'), null, current_date - 90, current_date) $q$);
select tests.login('member1');
select tests.row_count('GA03 [+] a member holds no view permission: no division block', $q$
  select 1 from (select public.gov_dashboard(tests.org('org1'), null, current_date - 90, current_date) d) x
  where x.d ?| array['people', 'attendance', 'care', 'finance', 'hr', 'social', 'events', 'academy', 'ministries', 'evangelism', 'reading', 'communications'] $q$, 0);
select tests.login('org1_admin');
select tests.row_count('GA04 [+] the administrator sees the people, attendance, finance, events and academy blocks', $q$
  select 1 from (select public.gov_dashboard(tests.org('org1'), null, current_date - 90, current_date) d) x
  where x.d ?& array['people', 'attendance', 'finance', 'events', 'academy', 'ministries', 'communications', 'hr'] $q$, 1);
select tests.row_count('GA05 [+] … with a monthly series for the period', $q$
  select 1 from (select public.gov_dashboard(tests.org('org1'), null, (date_trunc('month', current_date) - interval '2 months')::date, current_date) d) x
  where jsonb_array_length(x.d -> 'finance' -> 'months') = 3 and jsonb_array_length(x.d -> 'attendance' -> 'months') = 3 $q$, 1);
select tests.rejects('GA06 [-] a reversed period is refused', $q$ select public.gov_dashboard(tests.org('org1'), null, current_date, current_date - 10) $q$, '22023');
select tests.rejects('GA07 [-] a period over two years is refused', $q$ select public.gov_dashboard(tests.org('org1'), null, current_date - 900, current_date) $q$, '22023');
select tests.rejects('GA08 [-] a local church of another organisation is refused', $q$ select public.gov_dashboard(tests.org('org1'), tests.branch('C1'), current_date - 90, current_date) $q$);
select tests.login('b1_admin');
select tests.row_count('GA09 [+] a branch administrator sees the people block for his own church', $q$
  select 1 from (select public.gov_dashboard(tests.org('org1'), tests.branch('B1'), current_date - 90, current_date) d) x where x.d ? 'people' $q$, 1);
select tests.row_count('GA10 [-] … but not for another local church', $q$
  select 1 from (select public.gov_dashboard(tests.org('org1'), tests.branch('B2'), current_date - 90, current_date) d) x where x.d ? 'people' or x.d ? 'finance' $q$, 0);
select tests.row_count('GA11 [-] … and no social block (social team and senior pastor only)', $q$
  select 1 from (select public.gov_dashboard(tests.org('org1'), null, current_date - 90, current_date) d) x where x.d ? 'social' $q$, 0);
select tests.row_count('GA12 [+] … the church list offered holds only the churches he may read', $q$
  select 1 from (select public.gov_dashboard(tests.org('org1'), null, current_date - 90, current_date) d) x, jsonb_array_elements(x.d -> 'branches') b
  where (b ->> 'id')::uuid = tests.branch('B2') $q$, 0);
commit;
select tests.row_count('GA13 [+] a count from 1 to 4 is shown as "<5" where it is sensitive', $q$ select 1 where app.gov_n(3, true) = '"<5"'::jsonb $q$, 1);
select tests.row_count('GA14 [+] … zero and larger counts are shown as they are', $q$ select 1 where app.gov_n(0, true) = '0'::jsonb and app.gov_n(5, true) = '5'::jsonb $q$, 1);
select tests.row_count('GA15 [+] … and a count that is not sensitive is never hidden', $q$ select 1 where app.gov_n(2, false) = '2'::jsonb $q$, 1);
begin;
insert into public.prayer_requests (organization_id, branch_id, person_id, title, description, confidentiality, source, status)
values (tests.org('org1'), tests.branch('B1'), tests.person('Member1'), 'Test GA', 'Test', 'shared', 'staff', 'submitted');
select tests.login('org1_admin');
select tests.row_count('GA16 [+] open prayer requests are shown as "<5" or as 5 and more, never as 1 to 4', $q$
  select 1 from (select public.gov_dashboard(tests.org('org1'), null, current_date - 90, current_date) d) x
  where x.d -> 'care' ->> 'prayer_open' = '<5' or (jsonb_typeof(x.d -> 'care' -> 'prayer_open') = 'number' and (x.d -> 'care' ->> 'prayer_open')::int >= 5) $q$, 1);
rollback;

\echo
\echo == GB. Roles and access
begin;
select tests.login('member1');
select tests.rejects('GB01 [-] a member does not read the register of roles', $q$ select public.gov_access_register(tests.org('org1')) $q$);
select tests.row_count('GB02 [-] … and may grant no role', $q$ select 1 from jsonb_array_elements(public.gov_grantable_roles(tests.org('org1'))) $q$, 0);
select tests.login('org1_admin');
select tests.row_count('GB03 [+] the administrator sees the branch administrators of both churches', $q$
  select 1 from jsonb_array_elements(public.gov_access_register(tests.org('org1')) -> 'assignments') a
  where a ->> 'role_code' = 'branch_administrator' and a ->> 'branch_name' in ('Branch B1', 'Branch B2') and (a ->> 'can_revoke')::boolean $q$, 3);
select tests.row_count('GB04 [+] … members with a login are counted, not listed', $q$
  select 1 from jsonb_array_elements(public.gov_access_register(tests.org('org1')) -> 'assignments') a where a ->> 'role_code' = 'member' $q$, 0);
select tests.row_count('GB05 [+] … his own role is shown but cannot be removed by himself', $q$
  select 1 from jsonb_array_elements(public.gov_access_register(tests.org('org1')) -> 'assignments') a where (a ->> 'is_me')::boolean and not (a ->> 'can_revoke')::boolean $q$, 1);
select tests.row_count('GB06 [+] … revoked and expired assignments appear under "ended"', $q$
  select 1 from jsonb_array_elements(public.gov_access_register(tests.org('org1')) -> 'ended') a where a ->> 'name' like 'revoked%' or a ->> 'name' like 'expired%' $q$, 2);
select tests.row_count('GB07 [+] … may grant the data protection officer role church-wide', $q$
  select 1 from jsonb_array_elements(public.gov_grantable_roles(tests.org('org1'))) r where r ->> 'code' = 'data_protection_officer' and (r ->> 'organization')::boolean $q$, 1);
select tests.login('b1_admin');
select tests.row_count('GB08 [-] a branch administrator does not see church-wide roles', $q$
  select 1 from jsonb_array_elements(public.gov_access_register(tests.org('org1')) -> 'assignments') a where a ->> 'scope_type' = 'organization' $q$, 0);
select tests.row_count('GB09 [-] … nor the roles of another local church', $q$
  select 1 from jsonb_array_elements(public.gov_access_register(tests.org('org1')) -> 'assignments') a where a ->> 'branch_name' = 'Branch B2' $q$, 0);
select tests.login('org2_admin');
select tests.row_count('GB10 [-] another church sees nothing of this one', $q$
  select 1 from jsonb_array_elements(public.gov_access_register(tests.org('org2')) -> 'assignments') a where a ->> 'branch_name' like 'Branch B%' $q$, 0);
commit;

\echo
\echo == GC. Audit trail
begin;
select tests.login('b1_admin');
select tests.rejects('GC01 [-] a branch administrator does not read the audit trail', $q$ select public.gov_audit(tests.org('org1'), null, null, current_date - 30, current_date, 1) $q$);
select tests.rejects('GC02 [-] … nor the access events', $q$ select public.gov_access_events(tests.org('org1'), 1) $q$);
select tests.login('org1_admin');
select tests.row_count('GC03 [+] the administrator reads the trail, 50 lines a page at most', $q$
  select 1 from (select public.gov_audit(tests.org('org1'), null, null, current_date - 30, current_date, 1) d) x
  where (x.d ->> 'total')::bigint > 0 and jsonb_array_length(x.d -> 'rows') between 1 and 50 $q$, 1);
select tests.row_count('GC04 [+] … filtered by area', $q$
  select 1 from (select public.gov_audit(tests.org('org1'), 'settings', null, current_date - 30, current_date, 1) d) x, jsonb_array_elements(x.d -> 'rows') r
  where r ->> 'area' <> 'settings' $q$, 0);
select tests.row_count('GC05 [-] … HR, social, pastoral and evangelism lines carry no values', $q$
  select 1 from (select public.gov_audit(tests.org('org1'), a, null, current_date - 30, current_date, 1) d from unnest(array['hr', 'social', 'care', 'evangelism']) a) x,
    jsonb_array_elements(x.d -> 'rows') r
  where r -> 'new_values' <> 'null'::jsonb or r -> 'old_values' <> 'null'::jsonb or not (r ->> 'hidden')::boolean $q$, 0);
select tests.row_count('GC06 [+] … reads the access events', $q$ select 1 from (select public.gov_access_events(tests.org('org1'), 1) d) x where x.d ? 'rows' $q$, 1);
select tests.rejects('GC07 [-] … of his own church only', $q$ select public.gov_audit(tests.org('org2'), null, null, current_date - 30, current_date, 1) $q$);
commit;
select tests.row_count('GC08 [+] tables are sorted into areas', $q$
  select 1 where app.gov_area('hr_salaries') = 'hr' and app.gov_area('fin_entries') = 'finance' and app.gov_area('social_cases') = 'social'
    and app.gov_area('pastoral_cases') = 'care' and app.gov_area('gospel_responses') = 'evangelism' and app.gov_area('role_assignments') = 'settings'
    and app.gov_area('members') = 'people' and app.gov_area('gov_dp_requests') = 'privacy' $q$, 1);

\echo
\echo == GD. Data-protection requests
begin;
select tests.login('outsider');
select tests.rejects('GD01 [-] someone who is not a person of the church cannot file a request there', $q$ select public.gov_dp_submit(tests.org('org1'), 'access', null) $q$);
select tests.login('member1');
select tests.affects('GD02 [+] a member asks for a copy of his data', $q$ select public.gov_dp_submit(tests.org('org1'), 'access', 'Je souhaite une copie') $q$, 1);
select tests.rejects('GD03 [-] a correction needs to say what is wrong', $q$ select public.gov_dp_submit(tests.org('org1'), 'correction', '') $q$, '22023');
select tests.rejects('GD04 [-] an unknown kind is refused', $q$ select public.gov_dp_submit(tests.org('org1'), 'erase_everything', null) $q$, '22023');
select tests.rejects('GD05 [-] requests are not written directly', $q$
  insert into public.gov_dp_requests (organization_id, number, requester_name, kind, channel, due_on) values (tests.org('org1'), 'DPR-2026-99999', 'X X', 'access', 'email', current_date) $q$);
select tests.sees_nothing('GD06 [-] the member does not read the register of requests', $q$ select 1 from public.gov_dp_requests $q$);
select tests.row_count('GD07 [+] … but follows his own request, numbered, due in 30 days', $q$
  select 1 from jsonb_array_elements(public.gov_my_dp_requests(tests.org('org1'))) r
  where r ->> 'number' ~ '^DPR-[0-9]{4}-00001$' and r ->> 'status' = 'received' and (r ->> 'due_on')::date = current_date + 30 $q$, 1);
commit;
begin;
select tests.login('b1_admin');
select tests.sees_nothing('GD08 [-] a branch administrator does not see the requests', $q$ select 1 from public.gov_dp_requests $q$);
select tests.rejects('GD09 [-] … nor act on them', $q$ select public.gov_dp_act(tests.dpr('access'), 'review', null) $q$);
select tests.login('org1_admin');
select tests.row_count('GD10 [+] the officer sees the request and its history', $q$
  select 1 from public.gov_dp_requests r join public.gov_dp_events e on e.request_id = r.id where r.kind = 'access' and e.action = 'received' $q$, 1);
select tests.row_count('GD11 [+] … it waits on the dashboard', $q$
  select 1 from (select public.gov_dashboard(tests.org('org1'), null, current_date - 30, current_date) d) x, jsonb_array_elements(x.d -> 'attention') a
  where a ->> 'key' = 'privacy' and (a ->> 'count')::int = 1 $q$, 1);
select tests.rejects('GD12 [-] no answer before the requester''s identity is checked', $q$ select public.gov_dp_act(tests.dpr('access'), 'complete', 'Copie envoyée') $q$, 'P0001');
select tests.rejects('GD13 [-] … and no copy of the data either', $q$ select public.gov_dp_export(tests.dpr('access')) $q$, 'P0001');
select tests.rejects('GD14 [-] an identity check says how it was done', $q$ select public.gov_dp_act(tests.dpr('access'), 'identity', '') $q$, '22023');
select tests.affects('GD15 [+] the officer records the identity check', $q$ select public.gov_dp_act(tests.dpr('access'), 'identity', 'Carte d''électeur vue au bureau') $q$, 1);
select tests.row_count('GD16 [+] … the request moves to review', $q$ select 1 from public.gov_dp_requests where kind = 'access' and status = 'in_review' and identity_checked_by_name is not null $q$, 1);
select tests.row_count('GD17 [+] the copy of the data names the person and leaves pastoral, social and HR records out', $q$
  select 1 from (select public.gov_dp_export(tests.dpr('access')) d) x
  where x.d -> 'person' ->> 'last_name' = 'Member1' and x.d -> 'not_included' ? 'pastoral_care' and x.d ? 'giving' and not x.d ? 'pastoral_cases' $q$, 1);
select tests.row_count('GD18 [+] … the copy is counted and logged as an export', $q$
  select 1 from public.gov_dp_requests r where r.kind = 'access' and r.export_count = 1
    and exists (select 1 from public.gov_dp_events e where e.request_id = r.id and e.action = 'export') $q$, 1);
select tests.row_count('GD19 [+] … and appears in the access events', $q$
  select 1 from jsonb_array_elements(public.gov_access_events(tests.org('org1'), 1) -> 'rows') a where a ->> 'event' = 'export' and a -> 'detail' ->> 'kind' = 'data_protection_access' $q$, 1);
select tests.rejects('GD20 [-] an answer is required to complete', $q$ select public.gov_dp_act(tests.dpr('access'), 'complete', ' ') $q$, '22023');
select tests.affects('GD21 [+] the officer completes the request with his answer', $q$ select public.gov_dp_act(tests.dpr('access'), 'complete', 'Copie remise en main propre le 21/12.') $q$, 1);
select tests.rejects('GD22 [-] a closed request does not move again', $q$ select public.gov_dp_act(tests.dpr('access'), 'wait', 'Encore ?') $q$, 'P0001');
select tests.affects('GD23 [+] … but a note can still be added to its history', $q$ select public.gov_dp_act(tests.dpr('access'), 'note', 'Classé.') $q$, 1);
select tests.rejects('GD24 [-] the history is never changed', $q$ update public.gov_dp_events set note = 'x' $q$);
select tests.affects('GD25 [+] the officer records a deletion request received by letter', $q$
  select public.gov_dp_record(tests.org('org1'), tests.person('Alpha'), 'Test Alpha', 'Courrier au bureau', 'deletion', 'Supprimer ma fiche', 'letter', current_date - 2) $q$, 1);
select tests.row_count('GD26 [+] … due 30 days after it was received', $q$ select 1 from public.gov_dp_requests where kind = 'deletion' and due_on = current_date + 28 and channel = 'letter' $q$, 1);
select tests.rejects('GD27 [-] a request received in the future is refused', $q$
  select public.gov_dp_record(tests.org('org1'), null, 'Test X', null, 'access', null, 'email', current_date + 1) $q$, '22023');
select tests.rejects('GD28 [-] a refusal gives its reason', $q$ select public.gov_dp_act(tests.dpr('deletion'), 'refuse', '') $q$, '22023');
select tests.affects('GD29 [+] … the officer refuses with a reason', $q$ select public.gov_dp_act(tests.dpr('deletion'), 'refuse', 'Les reçus de dons doivent être conservés.') $q$, 1);
select tests.login('org2_admin');
select tests.rejects('GD30 [-] another church does not act on these requests', $q$ select public.gov_dp_act(tests.dpr('deletion'), 'note', 'x') $q$);
commit;
begin;
select tests.login('member1');
select tests.row_count('GD31 [+] the member is told in the app that his request was answered', $q$ select 1 from public.notifications where source_kind = 'privacy' and title like '%a reçu une réponse' $q$, 1);
select tests.row_count('GD32 [+] … reads the answer, not the officer''s notes', $q$
  select 1 from jsonb_array_elements(public.gov_my_dp_requests(tests.org('org1'))) r where r ->> 'status' = 'completed' and r ->> 'outcome' like 'Copie remise%' and not r ? 'identity_method' $q$, 1);
select tests.affects('GD33 [+] the member files an objection', $q$ select public.gov_dp_submit(tests.org('org1'), 'objection', 'Ne plus utiliser ma photo') $q$, 1);
select tests.affects('GD34 [+] … and withdraws it', $q$ select public.gov_dp_withdraw(tests.dpr('objection')) $q$, 1);
select tests.rejects('GD35 [-] … only once', $q$ select public.gov_dp_withdraw(tests.dpr('objection')) $q$, 'P0001');
select tests.rejects('GD36 [-] a member cannot withdraw someone else''s request', $q$ select public.gov_dp_withdraw(tests.dpr('deletion')) $q$);
commit;
select tests.row_count('GD37 [+] the audit log keeps the facts of a request, not its words', $q$
  select 1 from public.audit_logs where table_name = 'gov_dp_requests' and action = 'INSERT' and not (new_values ? 'details') and not (new_values ? 'requester_name') $q$, 3);
