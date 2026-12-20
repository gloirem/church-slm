-- EYANO Church OS · Division 07, control: closing, cash counts, reports.
-- Same logins as finance_ops (outsider = Treasurer, invitee = Finance Officer,
-- delegate = Auditor, overseer = Pastor, b1_admin = Board Chair, b2_admin = Board Member).

create function tests.month(p_back integer) returns date language sql stable as $$ select (date_trunc('month', current_date) - make_interval(months => p_back))::date $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == FI. Monthly closing
begin;
select tests.finops_setup();
select tests.login('outsider');
select tests.affects('FI01 [+] the treasurer records an entry dated last month',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, note)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), tests.month(1) + 3, 'in', 'USD', 50, 'Offrande', 'late') $q$, 1);
select tests.rejects('FI02 [-] the treasurer cannot close a month', $q$ select public.fin_close_month(tests.org('org1'), tests.month(1)) $q$);
select tests.login('invitee');
select tests.rejects('FI03 [-] closing is refused while an entry waits', $q$ select public.fin_close_month(tests.org('org1'), tests.month(1)) $q$, 'P0002');
select tests.rejects('FI04 [-] the current month cannot be closed', $q$ select public.fin_close_month(tests.org('org1'), tests.month(0)) $q$, '23514');
select tests.affects('FI05 [+] the finance officer validates the entry', $q$ update public.fin_entries set status = 'validated' where note = 'late' $q$, 1);
select tests.affects('FI06 [+] … and closes last month', $q$ select public.fin_close_month(tests.org('org1'), tests.month(1) + 9) $q$, 1);
select tests.rejects('FI07 [-] closing twice is refused', $q$ select public.fin_close_month(tests.org('org1'), tests.month(1)) $q$, '23514');
select tests.rejects('FI08 [-] no new entry enters a closed month',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), tests.month(1) + 5, 'in', 'USD', 5, 'Offrande') $q$, 'P0001');
select tests.rejects('FI09 [-] … nor an income sheet',
  $q$ select public.fin_record_collection(tests.account('Caisse test'), tests.month(1) + 5, 'Culte du dimanche', 'W', null, '[{"category":"Dîme","currency":"USD","amount":1}]') $q$, 'P0001');
select tests.affects('FI10 [+] the month before stays open',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), tests.month(2) + 5, 'in', 'USD', 5, 'Offrande') $q$, 1);
select tests.rejects('FI11 [-] the finance officer cannot reopen', $q$ select public.fin_reopen_month(tests.org('org1'), tests.month(1), 'Erreur de saisie') $q$);
select tests.login('b1_admin');
select tests.rejects('FI12 [-] reopening needs a reason', $q$ select public.fin_reopen_month(tests.org('org1'), tests.month(1), ' ') $q$, '23514');
select tests.affects('FI13 [+] the board chair reopens with a reason', $q$ select public.fin_reopen_month(tests.org('org1'), tests.month(1), 'Erreur de saisie') $q$, 1);
select tests.rejects('FI14 [-] a month that is not closed cannot be reopened', $q$ select public.fin_reopen_month(tests.org('org1'), tests.month(1), 'x') $q$, '23514');
select tests.login('outsider');
select tests.affects('FI15 [+] entries enter the reopened month again',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, note)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), tests.month(1) + 5, 'in', 'USD', 5, 'Offrande', 'after') $q$, 1);
select tests.login('invitee');
select tests.affects('FI16 [+] … validated, and the month is closed a second time',
  $q$ with u as (update public.fin_entries set status = 'validated' where note = 'after' returning 1) select public.fin_close_month(tests.org('org1'), tests.month(1)) from u $q$, 1);
select tests.row_count('FI17 [+] one closing row, closed, with the closer''s trace',
  $q$ select 1 from public.fin_closings where month = tests.month(1) and status = 'closed' and closed_by = tests.uid('invitee') and reopened_at is null $q$, 1);
select tests.rejects('FI18 [-] closings are not written directly', $q$ update public.fin_closings set status = 'reopened' $q$);
select tests.login('member1');
select tests.sees_nothing('FI19 [-] a member sees no closing', $q$ select 1 from public.fin_closings $q$);
select tests.login('org2_admin');
select tests.sees_nothing('FI20 [-] another church sees no closing', $q$ select 1 from public.fin_closings $q$);
select tests.rejects('FI21 [-] … and cannot close this church''s month', $q$ select public.fin_close_month(tests.org('org1'), tests.month(3)) $q$);
rollback;

\echo
\echo == FJ. Cash counts
begin;
select tests.finops_setup();
select tests.login('outsider');
select tests.affects('FJ01 [+] the treasurer counts 4 990 USD with a witness',
  $q$ select public.fin_record_count(tests.account('Caisse test'), current_date, 'USD', 4990, 'Sr Witness', 'Billets abîmés') $q$, 1);
select tests.row_count('FJ02 [+] … the journal expected 5 000: a gap of 10 shows',
  $q$ select 1 from public.fin_counts where counted = 4990 and expected = 5000 and status = 'pending' and counted_by = tests.uid('outsider') $q$, 1);
select tests.rejects('FJ03 [-] a count without a witness is refused', $q$ select public.fin_record_count(tests.account('Caisse test'), current_date, 'USD', 1, ' ', null) $q$, '23514');
select tests.rejects('FJ04 [-] a count dated tomorrow is refused', $q$ select public.fin_record_count(tests.account('Caisse test'), current_date + 1, 'USD', 1, 'W', null) $q$, '23514');
select tests.rejects('FJ05 [-] the treasurer cannot check their own count',
  $q$ select public.fin_decide_count((select id from public.fin_counts), 'validated') $q$);
select tests.login('delegate');
select tests.rejects('FJ06 [-] the auditor cannot count', $q$ select public.fin_record_count(tests.account('Caisse test'), current_date, 'USD', 1, 'W', null) $q$);
select tests.login('invitee');
select tests.affects('FJ07 [+] the finance officer checks the count', $q$ select public.fin_decide_count((select id from public.fin_counts), 'validated') $q$, 1);
select tests.rejects('FJ08 [-] a decided count is not decided again', $q$ select public.fin_decide_count((select id from public.fin_counts), 'rejected') $q$, '23514');
select tests.login('member1');
select tests.sees_nothing('FJ09 [-] a member sees no count', $q$ select 1 from public.fin_counts $q$);
select tests.login('org2_admin');
select tests.sees_nothing('FJ10 [-] another church sees no count', $q$ select 1 from public.fin_counts $q$);
rollback;

\echo
\echo == FK. Reports
begin;
select tests.finops_setup();
insert into public.fin_budget_lines (organization_id, year, direction, line_key, amount) values
  (tests.org('org1'), extract(year from current_date)::int, 'in', 'Dîme', 1000), (tests.org('org1'), extract(year from current_date)::int, 'out', 'logis', 400);
insert into public.fin_projects (organization_id, branch_id, name, target_amount, currency) values (tests.org('org1'), tests.branch('B1'), 'Toit', 2000, 'USD');
insert into public.fin_pledges (organization_id, project_id, pledger_name, amount) select tests.org('org1'), id, 'Fr Pledger', 500 from public.fin_projects where name = 'Toit';
select set_config('app.fin_import', 'on', true);
insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, rubric, note, status, unjustified, source, project_id, pledge_id) values
  (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'USD', 300, 'Dîme', null, null, 'validated', false, 'import', null, null),
  (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'out', 'USD', 120, 'Dépense courante', 'logis', 'big', 'validated', false, 'import', null, null),
  (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'out', 'CDF', 50000, 'Dépense ponctuelle', 'autres', 'nojust', 'validated', true, 'import', null, null),
  (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'CDF', 250000, 'Offrande spéciale', null, null, 'validated', false, 'import',
     (select id from public.fin_projects where name = 'Toit'), (select id from public.fin_pledges where pledger_name = 'Fr Pledger')),
  (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'USD', 40, 'Offrande spéciale', null, null, 'pending', false, 'import',
     (select id from public.fin_projects where name = 'Toit'), (select id from public.fin_pledges where pledger_name = 'Fr Pledger'));
select set_config('app.fin_import', 'off', true);
select tests.login('delegate');
select tests.row_count('FK01 [+] the auditor reads the report: top expense, one expense without justification (20 USD at 2 500)',
  $q$ select 1 from (select public.fin_report(tests.org('org1'), current_date - 5, current_date) as r) x
      where (x.r -> 'top_expenses' -> 0 ->> 'note') = 'big' and (x.r ->> 'unjustified_count')::int = 1 and (x.r -> 'unjustified' -> 0 ->> 'usd')::numeric = 20
        and jsonb_array_length(x.r -> 'months') = 1 and (x.r -> 'months' -> 0 ->> 'income')::numeric = 400 and (x.r -> 'months' -> 0 ->> 'expense')::numeric = 140 $q$, 1);
select tests.row_count('FK02 [+] budget against actual: lines, income by category, expenses by heading',
  $q$ select 1 from (select public.fin_budget_report(tests.org('org1'), extract(year from current_date)::int) as r) x
      where jsonb_array_length(x.r -> 'lines') = 2 and (x.r ->> 'rate')::numeric = 2500
        and exists (select 1 from jsonb_array_elements(x.r -> 'income') i where i ->> 'key' = 'Dîme' and (i ->> 'usd')::numeric = 300)
        and exists (select 1 from jsonb_array_elements(x.r -> 'expense') i where i ->> 'key' = 'logis' and (i ->> 'usd')::numeric = 120) $q$, 1);
select tests.row_count('FK03 [+] projects: 100 USD collected from francs, one payment waiting, the pledge shows what was paid',
  $q$ select 1 from (select public.fin_projects_report(tests.org('org1')) -> 0 as p) x
      where (x.p ->> 'collected')::numeric = 100 and (x.p ->> 'pending')::int = 1 and (x.p -> 'pledges' -> 0 ->> 'paid')::numeric = 100 and (x.p -> 'pledges' -> 0 ->> 'amount')::numeric = 500 $q$, 1);
select tests.login('member1');
select tests.row_count('FK04 [-] a member gets empty reports',
  $q$ select 1 where (public.fin_report(tests.org('org1'), current_date - 5, current_date) ->> 'allowed')::boolean = false
        and jsonb_array_length(public.fin_report(tests.org('org1'), current_date - 5, current_date) -> 'top_expenses') = 0
        and jsonb_array_length(public.fin_budget_report(tests.org('org1'), extract(year from current_date)::int) -> 'lines') = 0
        and jsonb_array_length(public.fin_projects_report(tests.org('org1'))) = 0 $q$, 1);
select tests.login('org2_admin');
select tests.row_count('FK05 [-] another church gets empty reports',
  $q$ select 1 where jsonb_array_length(public.fin_report(tests.org('org1'), current_date - 5, current_date) -> 'months') = 0
        and jsonb_array_length(public.fin_projects_report(tests.org('org1'))) = 0 $q$, 1);
select tests.anon();
select tests.rejects('FK06 [-] anon cannot call the reports', $q$ select public.fin_report(tests.org('org1'), current_date - 5, current_date) $q$);
rollback;
