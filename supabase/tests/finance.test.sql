-- EYANO Church OS · Division 07, core: journal, validation by a second person,
-- finance roles only, import of the earlier finance tool's books.
-- Logins: outsider = Treasurer, invitee = Finance Officer, delegate = Auditor (all of org1).

create function tests.finance_setup() returns void language plpgsql as $fn$
begin
  perform tests.membership_setup();
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by) values
    (tests.org('org1'), tests.uid('outsider'), tests.role('treasurer'), 'organization', tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('invitee'), tests.role('finance_officer'), 'organization', tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('delegate'), tests.role('auditor'), 'organization', tests.uid('org1_admin'));
  insert into public.fin_accounts (organization_id, branch_id, name, kind, legacy_id) values (tests.org('org1'), tests.branch('B1'), 'Caisse test', 'cash', 'gen');
  insert into public.fin_exchange_rates (organization_id, effective_on, cdf_per_usd) values (tests.org('org1'), current_date - 400, 2000), (tests.org('org1'), current_date - 10, 2500);
end $fn$;
create function tests.account(p_name text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.fin_accounts where name = p_name $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == FA. Recording and validating entries
begin;
select tests.finance_setup();
select tests.login('outsider');
select tests.affects('FA01 [+] the treasurer records a tithe',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, note, status)
      values (tests.org('org1'), tests.branch('B2'), tests.account('Caisse test'), current_date, 'in', 'USD', 100, 'Dîme', 'e1', 'validated') $q$, 1);
select tests.row_count('FA02 [+] … it waits for validation, in the account''s local church, under the treasurer''s name',
  $q$ select 1 from public.fin_entries where note = 'e1' and status = 'pending' and branch_id = tests.branch('B1') and entered_by = tests.uid('outsider') and validated_at is null $q$, 1);
select tests.affects('FA03 [-] the treasurer cannot validate (no row is theirs to decide)', $q$ update public.fin_entries set status = 'validated' where note = 'e1' $q$, 0);
select tests.rejects('FA04 [-] an entry dated next week is refused',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date + 7, 'in', 'USD', 5, 'Offrande') $q$, '23514');
select tests.rejects('FA05 [-] a zero amount is refused',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'USD', 0, 'Offrande') $q$, '23514');
select tests.rejects('FA06 [-] a currency other than USD or CDF is refused',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'EUR', 5, 'Offrande') $q$, '23514');
select tests.login('invitee');
select tests.affects('FA07 [+] the finance officer records an expense in francs',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, rubric, note)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'out', 'CDF', 50000, 'Dépense courante', 'culte', 'e2') $q$, 1);
select tests.rejects('FA08 [-] … and cannot validate their own entry',
  $q$ update public.fin_entries set status = 'validated' where note = 'e2' $q$, '42501');
select tests.affects('FA09 [+] … but validates the treasurer''s', $q$ update public.fin_entries set status = 'validated' where note = 'e1' $q$, 1);
select tests.row_count('FA10 [+] … with their name on the decision', $q$ select 1 from public.fin_entries where note = 'e1' and validated_by = tests.uid('invitee') and validated_at is not null $q$, 1);
select tests.rejects('FA11 [-] a validated entry is not changed', $q$ update public.fin_entries set status = 'rejected' where note = 'e1' $q$, '42501');
select tests.rejects('FA12 [-] the amount of a pending entry cannot be rewritten at decision time',
  $q$ update public.fin_entries set amount = 1 where note = 'e2' $q$, '42501');
select tests.rejects('FA13 [-] no entry is deleted', $q$ delete from public.fin_entries where note = 'e2' $q$);
select tests.login('org1_admin');
select tests.rejects('FA14 [-] the church administrator sees finance but does not record entries',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'USD', 5, 'Offrande') $q$);
select tests.row_count('FA15 [+] … and reads the journal', $q$ select 1 from public.fin_entries $q$, 2);
rollback;

\echo
\echo == FB. Who reads finance
begin;
select tests.finance_setup();
select tests.login('outsider');
insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, note)
values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'USD', 100, 'Dîme', 'e1');
select tests.login('delegate');
select tests.row_count('FB01 [+] the auditor reads the journal and the accounts', $q$ select 1 from public.fin_entries union all select 1 from public.fin_accounts $q$, 2);
select tests.rejects('FB02 [-] … and records nothing',
  $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category)
      values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'USD', 5, 'Offrande') $q$);
select tests.affects('FB03 [-] … and decides nothing', $q$ update public.fin_entries set status = 'validated' $q$, 0);
select tests.login('b1_admin');
select tests.row_count('FB04 [-] a branch administrator reads no finance', $q$ select 1 from public.fin_entries union all select 1 from public.fin_accounts union all select 1 from public.fin_exchange_rates $q$, 0);
select tests.login('member1');
select tests.row_count('FB05 [-] a member reads no finance', $q$ select 1 from public.fin_entries union all select 1 from public.fin_accounts union all select 1 from public.fin_budget_lines $q$, 0);
select tests.row_count('FB06 [-] … and the dashboard gives them nothing',
  $q$ select 1 from public.fin_dashboard(tests.org('org1'), current_date - 30, current_date) d where (d->>'allowed')::boolean or jsonb_array_length(d->'accounts') > 0 or (d->>'cash_usd')::numeric <> 0 $q$, 0);
select tests.login('org2_admin');
select tests.row_count('FB07 [-] another church reads nothing', $q$ select 1 from public.fin_entries union all select 1 from public.fin_accounts $q$, 0);
select tests.row_count('FB08 [-] … not even through the dashboard',
  $q$ select 1 from public.fin_dashboard(tests.org('org1'), current_date - 30, current_date) d where (d->>'allowed')::boolean $q$, 0);
select tests.rejects('FB09 [-] … and cannot open an account in a church without the finance module',
  $q$ insert into public.fin_accounts (organization_id, branch_id, name) values (tests.org('org2'), tests.branch('C1'), 'X') $q$);
select tests.anon();
select tests.sees_nothing('FB10 [-] anon: fin_entries', $q$ select 1 from public.fin_entries $q$);
select tests.sees_nothing('FB11 [-] anon: fin_accounts', $q$ select 1 from public.fin_accounts $q$);
select tests.sees_nothing('FB12 [-] anon: fin_projects', $q$ select 1 from public.fin_projects $q$);
select tests.sees_nothing('FB13 [-] anon: fin_pledges', $q$ select 1 from public.fin_pledges $q$);
select tests.sees_nothing('FB14 [-] anon: fin_recurring_items', $q$ select 1 from public.fin_recurring_items $q$);
select tests.sees_nothing('FB15 [-] anon: fin_budget_lines', $q$ select 1 from public.fin_budget_lines $q$);
select tests.sees_nothing('FB16 [-] anon: fin_exchange_rates', $q$ select 1 from public.fin_exchange_rates $q$);
select tests.rejects('FB17 [-] anon cannot call the dashboard', $q$ select public.fin_dashboard(tests.org('org1'), current_date - 30, current_date) $q$);
select tests.rejects('FB18 [-] anon cannot import', $q$ select public.fin_import(tests.org('org1'), '{}'::jsonb) $q$);
rollback;

\echo
\echo == FC. Totals, currencies and the import
begin;
select tests.finance_setup();
select tests.login('invitee');
select tests.row_count('FC01 [+] the finance officer imports a small export: 2 accounts kept apart from the existing one, 4 entries, 1 project, 1 pledge, 2 budget lines',
  $q$ select 1 from public.fin_import(tests.org('org1'), $j${
    "caisses": [{"id": "gen", "nom": "Caisse générale"}, {"id": "bank", "nom": "Banque"}, {"id": "pj1", "nom": "Projet", "projetId": "p1"}],
    "taux": 2300, "tauxHist": [{"date": "2026-01-01", "taux": 2300}],
    "projets": [{"id": "p1", "nom": "Groupe", "cat": "Matériel", "montant": 7000, "devise": "USD", "caisseId": "pj1", "statut": "ouvert", "avancement": 50, "debut": "2027-01-01", "fin": ""}],
    "subs": [{"id": "s1", "projetId": "p1", "nom": "Souscripteur", "tel": "", "montant": 500, "date": "2026-12-01"}],
    "items": [{"id": "i1", "label": "Loyer", "rub": "fixes", "type": "fixe", "caisseId": "gen", "devise": "USD", "montant": 300, "freq": "mensuel", "debut": "2027-01-05", "actif": true, "lastGen": ""}],
    "budget": {"2027": {"in|Dîme": 1000, "out|culte": 400, "note": "x"}},
    "tx": [
      {"id": "t1", "date": "2026-12-01", "caisseId": "gen", "devise": "USD", "type": "in", "cat": "Dîme", "montant": 200, "note": "n1", "par": "T", "valPar": "F", "statut": "valide"},
      {"id": "t2", "date": "2026-12-02", "caisseId": "gen", "devise": "CDF", "type": "out", "cat": "Dépense courante", "rub": "culte", "poste": "Fleurs", "montant": 230000, "note": "n2", "par": "T", "statut": "valide", "nj": true},
      {"id": "t3", "date": "2026-12-03", "caisseId": "gen", "devise": "USD", "type": "out", "cat": "Transfert sortant", "montant": 50, "note": "n3", "par": "T", "statut": "valide", "xfer": "x1"},
      {"id": "t4", "date": "2026-12-03", "caisseId": "bank", "devise": "USD", "type": "in", "cat": "Transfert entrant", "montant": 50, "note": "n4", "par": "T", "statut": "valide", "xfer": "x1"},
      {"id": "t5", "date": "2026-12-04", "caisseId": "pj1", "devise": "USD", "type": "in", "cat": "Offrande spéciale", "montant": 500, "note": "n5", "par": "T", "statut": "valide", "projetId": "p1", "subId": "s1"},
      {"id": "t6", "date": "2026-12-04", "caisseId": "nowhere", "devise": "USD", "type": "in", "cat": "Dîme", "montant": 9, "note": "n6", "par": "T", "statut": "valide"}
    ]}$j$::jsonb) r
    where (r->>'accounts')::int = 2 and (r->>'entries')::int = 5 and (r->>'entries_in_file')::int = 6 and (r->>'projects')::int = 1 and (r->>'pledges')::int = 1 and (r->>'recurring')::int = 1 and (r->>'budget_lines')::int = 2 $q$, 1);
select tests.row_count('FC02 [+] running the import again adds nothing',
  $q$ select 1 from public.fin_import(tests.org('org1'), '{"caisses": [{"id": "gen", "nom": "Caisse générale"}], "tx": [{"id": "t1", "date": "2026-12-01", "caisseId": "gen", "devise": "USD", "type": "in", "cat": "Dîme", "montant": 200, "statut": "valide"}]}'::jsonb) r
      where (r->>'accounts')::int = 0 and (r->>'entries')::int = 0 $q$, 1);
select tests.rejects('FC03 [-] a file that is not a finance export is refused', $q$ select public.fin_import(tests.org('org1'), '{"hello": 1}'::jsonb) $q$, '22023');
select tests.row_count('FC04 [+] imported entries are validated, linked to their project and pledge, and marked as imported',
  $q$ select 1 from public.fin_entries e where e.note = 'n5' and e.status = 'validated' and e.source = 'import' and e.project_id is not null and e.pledge_id is not null $q$, 1);
select tests.row_count('FC05 [+] the dashboard for December 2026: income 700 $, expense 100 $ (230 000 FC at 2 300), transfers left out, 100 $ unjustified, cash 600 $',
  $q$ select 1 from public.fin_dashboard(tests.org('org1'), date '2026-12-01', date '2026-12-31') d
      where (d->>'income_usd')::numeric = 700 and (d->>'expense_usd')::numeric = 100 and (d->>'unjustified_usd')::numeric = 100 and (d->>'cash_usd')::numeric = 600
        and (d->>'entries')::int = 3 and jsonb_array_length(d->'months') = 12 and jsonb_array_length(d->'accounts') = 3 $q$, 1);
select tests.row_count('FC06 [+] … each account keeps dollars and francs apart',
  $q$ select 1 from public.fin_dashboard(tests.org('org1'), date '2026-12-01', date '2026-12-31') d, jsonb_array_elements(d->'accounts') a
      where a->>'name' = 'Caisse test' and (a->>'usd')::numeric = 150 and (a->>'cdf')::numeric = -230000 $q$, 1);
select tests.row_count('FC07 [+] … the project shows 500 $ collected against 500 $ pledged and a 7 000 $ target',
  $q$ select 1 from public.fin_dashboard(tests.org('org1'), date '2026-12-01', date '2026-12-31') d, jsonb_array_elements(d->'projects') p
      where (p->>'collected_usd')::numeric = 500 and (p->>'pledged')::numeric = 500 and (p->>'target')::numeric = 7000 and (p->>'progress')::int = 50 $q$, 1);
select tests.login('outsider');
select tests.rejects('FC08 [-] the treasurer cannot import', $q$ select public.fin_import(tests.org('org1'), '{"caisses": [], "tx": []}'::jsonb) $q$, '42501');
select tests.rejects('FC09 [-] … nor change the budget',
  $q$ insert into public.fin_budget_lines (organization_id, year, direction, line_key, amount) values (tests.org('org1'), 2027, 'in', 'Don', 5) $q$);
select tests.rejects('FC10 [-] … nor set the exchange rate',
  $q$ insert into public.fin_exchange_rates (organization_id, effective_on, cdf_per_usd) values (tests.org('org1'), current_date, 1) $q$);
select tests.affects('FC11 [+] … but registers a pledge',
  $q$ insert into public.fin_pledges (organization_id, project_id, pledger_name, amount) select tests.org('org1'), id, 'Nouveau', 100 from public.fin_projects limit 1 $q$, 1);
rollback;

\echo
\echo == FD. Home dashboard
begin;
select tests.finance_setup();
select tests.login('org1_admin');
select tests.row_count('FD01 [+] the administrator gets members, follow-ups, attendance and six finance months',
  $q$ select 1 from public.home_dashboard(tests.org('org1')) d
      where (d->>'members') is not null and (d->>'followups_open') is not null and jsonb_typeof(d->'attendance') = 'array' and jsonb_array_length(d->'finance_months') = 6 and jsonb_array_length(d->'by_branch') = 2 $q$, 1);
select tests.row_count('FD02 [-] the dashboard carries no person', $q$ select 1 from public.home_dashboard(tests.org('org1')) d where d::text ~* 'alpha|member1|person_id' $q$, 0);
select tests.login('outsider');
select tests.row_count('FD03 [-] the treasurer gets finance and nothing about members or prayer',
  $q$ select 1 from public.home_dashboard(tests.org('org1')) d where (d->>'finance_pending') is not null and (d->>'members') is null and (d->>'prayer_open') is null and jsonb_array_length(d->'by_branch') = 0 $q$, 1);
select tests.login('member1');
select tests.row_count('FD04 [-] a member gets nothing', $q$ select 1 from public.home_dashboard(tests.org('org1')) d where (d->>'members') is not null or (d->>'finance_pending') is not null or jsonb_array_length(d->'upcoming') > 0 $q$, 0);
select tests.login('org2_admin');
select tests.row_count('FD05 [-] another church gets nothing', $q$ select 1 from public.home_dashboard(tests.org('org1')) d where (d->>'members') is not null or (d->>'finance_pending') is not null $q$, 0);
select tests.anon();
select tests.rejects('FD06 [-] anon cannot call it', $q$ select public.home_dashboard(tests.org('org1')) $q$);
rollback;
