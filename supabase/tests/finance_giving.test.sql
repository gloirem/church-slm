-- EYANO Church OS · Division 07, giving per member, receipts, payment
-- references, reconciliation, figures per local church.
-- Logins: outsider = Treasurer, invitee = Finance Officer, delegate = Auditor,
-- overseer = Senior Pastor (finance totals only), member1 = the giver Member1.

create function tests.fin_note(p_note text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.fin_entries where note = p_note $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == FL. Named giving and receipts
begin;
select tests.finops_setup();
select tests.login('outsider');
select tests.row_count('FL01 [+] the treasurer finds the giver by name', $q$ select 1 from public.fin_find_givers(tests.org('org1'), 'member1') $q$, 1);
select tests.affects('FL02 [+] … records a tithe paid by M-Pesa, with its reference',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, person_id, payment_method, payment_provider, payment_reference, note)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'USD', 50, 'Dîme', tests.person('Member1'), 'mobile_money', 'mpesa', 'QX7ABC123', 'g1') $q$, 1);
select tests.row_count('FL03 [+] … no receipt number while it waits', $q$ select 1 from public.fin_entries where note = 'g1' and receipt_number is null $q$, 1);
select tests.rejects('FL04 [-] the same M-Pesa reference cannot be recorded twice',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, person_id, payment_method, payment_provider, payment_reference)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'USD', 50, 'Dîme', tests.person('Member1'), 'mobile_money', 'mpesa', 'qx7abc123') $q$, '23505');
select tests.rejects('FL05 [-] mobile money needs an operator and a reference',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, payment_method)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'USD', 5, 'Offrande', 'mobile_money') $q$, '23514');
select tests.rejects('FL06 [-] a giver is only on income',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, person_id)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'out', 'USD', 5, 'Dépense courante', tests.person('Member1')) $q$, '23514');
select tests.affects('FL07 [+] a second gift, in francs, cash',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, person_id, payment_method, note)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'CDF', 20000, 'Offrande', tests.person('Member1'), 'cash', 'g2') $q$, 1);
select tests.login('invitee');
select tests.affects('FL08 [+] the finance officer validates both gifts', $q$ update public.fin_entries set status = 'validated' where note in ('g1', 'g2') $q$, 2);
select tests.row_count('FL09 [+] … each gets the next receipt number of the year',
  $q$ select 1 from public.fin_entries where note in ('g1', 'g2') and receipt_number ~ ('^RC-' || to_char(current_date, 'YYYY') || '-0000[12]$') having count(distinct receipt_number) = 2 $q$, 1);
select tests.row_count('FL10 [+] the statement keeps each currency apart',
  $q$ select 1 from (select public.fin_giving_statement(tests.person('Member1'), extract(year from current_date)::int) as s) x
      where jsonb_array_length(x.s -> 'gifts') = 2 and x.s -> 'totals' @> '[{"currency":"USD","amount":50},{"currency":"CDF","amount":20000}]' $q$, 1);
select tests.row_count('FL10b [+] the latest gifts list carries the giver''s name', $q$ select 1 from public.fin_recent_gifts(tests.org('org1')) where giver = 'Test Member1' $q$, 2);
select tests.login('overseer');
select tests.sees_nothing('FL10c [-] the pastor gets no list of named gifts', $q$ select 1 from public.fin_recent_gifts(tests.org('org1')) $q$);
select tests.sees_nothing('FL11 [-] the pastor (finance totals only) does not see named gifts', $q$ select 1 from public.fin_entries where person_id is not null $q$);
select tests.row_count('FL12 [+] … but the totals still count them',
  $q$ select 1 where (public.fin_dashboard(tests.org('org1'), current_date - 1, current_date) ->> 'income_usd')::numeric = 58 $q$, 1);
select tests.row_count('FL13 [-] … no statement, no receipt, no giver search',
  $q$ select 1 where public.fin_giving_statement(tests.person('Member1'), extract(year from current_date)::int) is null
        and public.fin_receipt(tests.fin_note('g1')) is null
        and not exists (select 1 from public.fin_find_givers(tests.org('org1'), 'member1')) $q$, 1);
select tests.login('member1');
select tests.row_count('FL14 [+] the giver reads their own statement and receipts',
  $q$ select 1 from (select public.fin_giving_statement(tests.person('Member1'), extract(year from current_date)::int) as s) x
      where jsonb_array_length(x.s -> 'gifts') = 2 $q$, 1);
select tests.row_count('FL15 [+] … one receipt, with the giver''s name and the M-Pesa reference',
  $q$ select 1 where public.fin_receipt(tests.fin_note('g1')) @> '{"person":{"last_name":"Member1"},"payment_reference":"QX7ABC123","amount":50}' $q$, 1);
select tests.row_count('FL16 [-] … the giver does not read the journal itself', $q$ select 1 from public.fin_entries $q$, 0);
select tests.row_count('FL17 [-] … nor another person''s statement', $q$ select 1 where public.fin_giving_statement(tests.person('Alpha'), extract(year from current_date)::int) is null $q$, 1);
select tests.login('outsider');
select tests.affects('FL18 [-] a receipt number cannot be typed or changed', $q$ update public.fin_entries set receipt_number = 'RC-1999-00001' where note = 'g1' $q$, 0);
select tests.login('org2_admin');
select tests.row_count('FL19 [-] another church: no statement, no giver search',
  $q$ select 1 where public.fin_giving_statement(tests.person('Member1'), extract(year from current_date)::int) is null
        and not exists (select 1 from public.fin_find_givers(tests.org('org1'), 'member1')) $q$, 1);
rollback;

\echo
\echo == FM. Reconciliation against a statement
begin;
select tests.finops_setup();
select set_config('app.fin_import', 'on', true);
insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, status, source, note) values
  (tests.org('org1'), tests.branch('B1'), tests.account('Banque test'), current_date - 20, 'in', 'USD', 1000, 'Dîme', 'validated', 'import', 'dep1'),
  (tests.org('org1'), tests.branch('B1'), tests.account('Banque test'), current_date - 10, 'out', 'USD', 200, 'Dépense courante', 'validated', 'import', 'chq1'),
  (tests.org('org1'), tests.branch('B1'), tests.account('Banque test'), current_date - 2, 'in', 'USD', 300, 'Offrande', 'validated', 'import', 'dep2');
select set_config('app.fin_import', 'off', true);
select tests.login('outsider');
select tests.row_count('FM00 [+] the bank''s book balance today is 1 100', $q$ select 1 where public.fin_book_balance(tests.account('Banque test'), 'USD', current_date) = 1100 $q$, 1);
select tests.row_count('FM01 [+] the treasurer sees the three open entries of the bank', $q$ select 1 from public.fin_uncleared(tests.account('Banque test'), 'USD', current_date) $q$, 3);
select tests.affects('FM02 [+] … ticks the deposit and the cheque that the statement shows, statement balance 800',
  $q$ select public.fin_reconcile(tests.account('Banque test'), 'USD', current_date, 800, array[(select id from public.fin_entries where note = 'dep1'), (select id from public.fin_entries where note = 'chq1')], null) $q$, 1);
select tests.row_count('FM03 [+] … book 1 100, ticked 800, no difference',
  $q$ select 1 from public.fin_reconciliations where book_balance = 1100 and cleared_balance = 800 and difference = 0 and status = 'pending' $q$, 1);
select tests.rejects('FM04 [-] a second reconciliation of the same account waits for the first',
  $q$ select public.fin_reconcile(tests.account('Banque test'), 'USD', current_date, 800, null, null) $q$, '23514');
select tests.rejects('FM05 [-] the treasurer cannot check their own reconciliation',
  $q$ select public.fin_decide_reconciliation((select id from public.fin_reconciliations), 'validated') $q$);
select tests.login('invitee');
select tests.affects('FM06 [+] the finance officer checks it', $q$ select public.fin_decide_reconciliation((select id from public.fin_reconciliations), 'validated') $q$, 1);
select tests.row_count('FM07 [+] only the last deposit stays open', $q$ select 1 from public.fin_uncleared(tests.account('Banque test'), 'USD', current_date) where note = 'dep2' $q$, 1);
select tests.rejects('FM08 [-] an entry already ticked cannot be ticked again',
  $q$ select public.fin_reconcile(tests.account('Banque test'), 'USD', current_date, 800, array[(select id from public.fin_entries where note = 'dep1')], null) $q$, '23514');
select tests.affects('FM09 [+] the next statement (balance 1 050) with the last deposit: a gap of −50 shows',
  $q$ select public.fin_reconcile(tests.account('Banque test'), 'USD', current_date, 1050, array[(select id from public.fin_entries where note = 'dep2')], 'frais bancaires ?') $q$, 1);
select tests.row_count('FM10 [+] …', $q$ select 1 from public.fin_reconciliations where status = 'pending' and cleared_balance = 1100 and difference = -50 $q$, 1);
select tests.rejects('FM11 [-] reconciliations are not written directly', $q$ update public.fin_reconciliations set difference = 0 $q$);
select tests.login('delegate');
select tests.rejects('FM12 [-] the auditor cannot reconcile', $q$ select public.fin_reconcile(tests.account('Caisse test'), 'USD', current_date, 0, null, null) $q$);
select tests.row_count('FM13 [+] … but reads the reconciliations', $q$ select 1 from public.fin_reconciliations $q$, 2);
select tests.login('member1');
select tests.sees_nothing('FM14 [-] a member sees no reconciliation', $q$ select 1 from public.fin_reconciliations $q$);
select tests.login('org2_admin');
select tests.sees_nothing('FM15 [-] another church sees no open entry', $q$ select 1 from public.fin_uncleared(tests.account('Banque test'), 'USD', current_date) $q$);
select tests.row_count('FM16 [-] … and reads a zero balance', $q$ select 1 where public.fin_book_balance(tests.account('Banque test'), 'USD', current_date) = 0 $q$, 1);
rollback;

\echo
\echo == FN. Figures per local church
begin;
select tests.finops_setup();
insert into public.fin_accounts (organization_id, branch_id, name, kind) values (tests.org('org1'), tests.branch('B2'), 'Caisse B2', 'cash');
select set_config('app.fin_import', 'on', true);
insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, status, source) values
  (tests.org('org1'), tests.branch('B2'), tests.account('Caisse B2'), current_date, 'in', 'USD', 70, 'Offrande', 'validated', 'import'),
  (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'out', 'USD', 30, 'Dépense courante', 'validated', 'import');
select set_config('app.fin_import', 'off', true);
select tests.login('invitee');
select tests.row_count('FN01 [+] the report shows each local church: income, expenses, cash',
  $q$ select 1 from (select public.fin_report(tests.org('org1'), current_date - 1, current_date) -> 'by_branch' as b) x
      where jsonb_array_length(x.b) = 2
        and exists (select 1 from jsonb_array_elements(x.b) i where (i ->> 'income')::numeric = 70 and (i ->> 'cash')::numeric = 70)
        and exists (select 1 from jsonb_array_elements(x.b) i where (i ->> 'expense')::numeric = 30 and (i ->> 'cash')::numeric = 4970) $q$, 1);
rollback;
