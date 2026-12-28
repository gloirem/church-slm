-- Counting by banknote, monthly grid, budget changes, explanations, projects, report comments, finance team.
-- Fixtures of finance_ops.test.sql: outsider = treasurer, invitee = finance officer, delegate = auditor,
-- overseer = senior pastor, b1_admin = board chair, b2_admin = board member.
create function tests.fent(p_note text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.fin_entries where note = p_note order by created_at desc limit 1 $$;
create function tests.fval(p_sql text) returns text language plpgsql security definer set search_path = '' as $$ declare v text; begin execute p_sql into v; return v; end $$;
create function tests.fcell(p_direction text, p_key text, p_field text) returns text language sql stable set search_path = '' as $$
  select c ->> p_field from jsonb_array_elements(public.fin_grid(tests.account('Caisse test'), current_date, 'USD') -> 'cells') c where c ->> 'direction' = p_direction and c ->> 'key' = p_key and (c ->> 'day')::date = current_date $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == FX. Income sheets: attendance, cancelling, validating together
begin;
select tests.finops_setup();
select tests.login('outsider');
select tests.affects('FX01 [+] a sheet keeps the attendance and a remark', $q$ select public.fin_record_collection(tests.account('Caisse test'), current_date, 'Culte du dimanche', 'Sr W', null, '[{"category":"Dîme","currency":"USD","amount":120},{"category":"Offrande","currency":"USD","amount":30}]', 180, 'Offrande pour les sinistrés') $q$, 1);
select tests.row_count('FX02 [+] … 180 people', $q$ select 1 from public.fin_collections where attendance = 180 and remark like 'Offrande%' $q$, 1);
select tests.login('overseer');
select tests.rejects('FX03 [-] the pastor does not cancel it', $q$ select public.fin_cancel_collection((select id from public.fin_collections)) $q$, '42501');
select tests.login('outsider');
select tests.affects('FX04 [+] its author cancels it', $q$ select public.fin_cancel_collection((select id from public.fin_collections)) $q$, 1);
select tests.row_count('FX05 [+] … both amounts leave, what they were is kept', $q$ select 1 from public.fin_entries e join public.fin_collections c on c.id = e.collection_id where e.status = 'rejected' and c.cancelled_detail like '%Dîme 120.00 USD%' $q$, 2);
select tests.rejects('FX06 [-] not twice', $q$ select public.fin_cancel_collection((select id from public.fin_collections)) $q$, '23514');
select tests.affects('FX07 [+] another sheet', $q$ select public.fin_record_collection(tests.account('Caisse test'), current_date, 'Culte de semaine', 'Sr W', null, '[{"category":"Dîme","currency":"USD","amount":10},{"category":"Offrande","currency":"USD","amount":5}]') $q$, 1);
select tests.login('invitee');
select tests.affects('FX08 [+] finance validates the whole sheet', $q$ update public.fin_entries set status = 'validated' where collection_id = (select id from public.fin_collections where occasion = 'Culte de semaine') and status = 'pending' $q$, 2);
select tests.rejects('FX09 [-] a validated sheet is no longer cancelled', $q$ select public.fin_cancel_collection((select id from public.fin_collections where occasion = 'Culte de semaine')) $q$, '23514');
-- One entry taken back by its author
select tests.login('outsider');
select tests.affects('FX10 [+] the treasurer records an entry', $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, note, bills) values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'USD', 70, 'Dîme', 'mine', '{"50":1,"20":1}') $q$, 1);
select tests.login('invitee');
select tests.rejects('FX11 [-] only its author takes it back', $q$ select public.fin_cancel_entry(tests.fent('mine')) $q$, '42501');
select tests.login('outsider');
select tests.affects('FX12 [+] … and does', $q$ select public.fin_cancel_entry(tests.fent('mine')) $q$, 1);
select tests.row_count('FX13 [+] … it stays in the journal as refused', $q$ select 1 from public.fin_entries where note = 'mine' and status = 'rejected' $q$, 1);
rollback;

\echo
\echo == FY. Counting by banknote and regularising a gap
begin;
select tests.finops_setup();
select tests.login('outsider');
select tests.rejects('FY01 [-] a gap needs an explanation', $q$ select public.fin_record_count(tests.account('Caisse test'), current_date, 'USD', 4990, 'Sr W', '', '{"100":49,"50":1,"20":2}') $q$, 'P0003');
select tests.affects('FY02 [+] … with it, the count is kept', $q$ select public.fin_record_count(tests.account('Caisse test'), current_date, 'USD', 4990, 'Sr W', 'Monnaie non rendue', '{"100":49,"50":1,"20":2}') $q$, 1);
select tests.affects('FY03 [+] an exact count needs none', $q$ select public.fin_record_count(tests.account('Caisse test'), current_date, 'USD', 5000, 'Sr W', null) $q$, 1);
select tests.login('invitee');
select tests.rejects('FY04 [-] a gap is regularised once the count is checked', $q$ select public.fin_regularise_count((select id from public.fin_counts where counted = 4990)) $q$, '23514');
select tests.affects('FY05 [+] finance checks both counts', $q$ select public.fin_decide_count(id, 'validated') from public.fin_counts $q$, 2);
select tests.rejects('FY06 [-] nothing to regularise when it matches', $q$ select public.fin_regularise_count((select id from public.fin_counts where counted = 5000)) $q$, '23514');
select tests.login('outsider');
select tests.rejects('FY07 [-] the treasurer does not regularise', $q$ select public.fin_regularise_count((select id from public.fin_counts where counted = 4990)) $q$, '42501');
select tests.login('invitee');
select tests.affects('FY08 [+] finance does', $q$ select public.fin_regularise_count((select id from public.fin_counts where counted = 4990)) $q$, 1);
select tests.row_count('FY09 [+] … the box now holds what was counted', $q$ select 1 where public.fin_book_balance(tests.account('Caisse test'), 'USD', current_date) = 4990 $q$, 1);
select tests.row_count('FY10 [+] … and it is not an expense', $q$ select 1 where (public.fin_dashboard(tests.org('org1'), current_date - 1, current_date) ->> 'expense_usd')::numeric = 0 and jsonb_array_length(public.fin_book(tests.org('org1'), current_date - 1, current_date) -> 'cells') = 0 $q$, 1);
select tests.rejects('FY11 [-] only once', $q$ select public.fin_regularise_count((select id from public.fin_counts where counted = 4990)) $q$, '23514');
rollback;

\echo
\echo == FZ. The monthly grid
begin;
select tests.finops_setup();
select tests.login('outsider');
select tests.affects('FZ01 [+] an amount typed for today', $q$ select public.fin_grid_in(tests.account('Caisse test'), current_date, 'USD', 'Dîme', 100) $q$, 1);
select tests.row_count('FZ02 [+] … waits for validation and can still change', $q$ select 1 where tests.fcell('in', 'Dîme', 'amount')::numeric = 100 and tests.fcell('in', 'Dîme', 'pending') = 'true' and tests.fcell('in', 'Dîme', 'locked') = 'false' $q$, 1);
select tests.affects('FZ03 [+] corrected', $q$ select public.fin_grid_in(tests.account('Caisse test'), current_date, 'USD', 'Dîme', 150) $q$, 1);
select tests.row_count('FZ04 [+] … still one entry', $q$ select 1 from public.fin_entries where category = 'Dîme' and amount = 150 and status = 'pending' $q$, 1);
select tests.affects('FZ05 [+] emptied', $q$ select public.fin_grid_in(tests.account('Caisse test'), current_date, 'USD', 'Dîme', 0) $q$, 1);
select tests.row_count('FZ06 [+] … the cell is empty', $q$ select 1 where tests.fcell('in', 'Dîme', 'amount') is null $q$, 1);
select tests.affects('FZ07 [+] typed again', $q$ select public.fin_grid_in(tests.account('Caisse test'), current_date, 'USD', 'Dîme', 80) $q$, 1);
select tests.rejects('FZ08 [-] never next week', $q$ select public.fin_grid_in(tests.account('Caisse test'), current_date + 7, 'USD', 'Dîme', 1) $q$, '23514');
select tests.rejects('FZ09 [-] an unknown column', $q$ select public.fin_grid_in(tests.account('Caisse test'), current_date, 'USD', 'Salaire', 1) $q$, '23514');
select tests.login('invitee');
select tests.affects('FZ10 [+] finance corrects the cell itself', $q$ select public.fin_grid_in(tests.account('Caisse test'), current_date, 'USD', 'Dîme', 85) $q$, 1);
select tests.rejects('FZ11 [-] … and so cannot validate it', $q$ update public.fin_entries set status = 'validated' where category = 'Dîme' and status = 'pending' $q$, '42501');
select tests.login('outsider');
select tests.affects('FZ12 [+] the treasurer types another column', $q$ select public.fin_grid_in(tests.account('Caisse test'), current_date, 'USD', 'Offrande', 40) $q$, 1);
select tests.login('invitee');
select tests.affects('FZ13 [+] finance validates that one', $q$ update public.fin_entries set status = 'validated' where category = 'Offrande' and status = 'pending' $q$, 1);
select tests.login('outsider');
select tests.rejects('FZ14 [-] a validated cell is locked', $q$ select public.fin_grid_in(tests.account('Caisse test'), current_date, 'USD', 'Offrande', 41) $q$, '23514');
-- Expenses
select tests.rejects('FZ15 [-] an expense needs its justification', $q$ select public.fin_grid_out(tests.account('Caisse test'), current_date, 'USD', 'courante', 60, 'logis', 'Carburant', null, 'court') $q$, '23514');
select tests.affects('FZ16 [+] an expense becomes a request', $q$ select public.fin_grid_out(tests.account('Caisse test'), current_date, 'USD', 'courante', 60, 'logis', 'Carburant', null, 'Carburant du groupe pour le culte') $q$, 1);
select tests.row_count('FZ17 [+] … three signatures, shown in its cell', $q$ select 1 from public.fin_requests where subject = 'Carburant' and kind = 'courante' and cardinality(circuit) = 3 and tests.fcell('out', 'Dépense courante', 'amount')::numeric = 60 and tests.fcell('out', 'Dépense courante', 'locked') = 'false' $q$, 1);
select tests.affects('FZ18 [+] a smaller amount', $q$ select public.fin_grid_change(tests.req('Carburant'), 40) $q$, 1);
select tests.row_count('FZ19 [+] … one signature is enough', $q$ select 1 from public.fin_requests where subject = 'Carburant' and amount = 40 and cardinality(circuit) = 1 $q$, 1);
select tests.login('invitee');
select tests.affects('FZ20 [+] finance signs', $q$ select public.fin_sign_request(tests.req('Carburant'), 'approved', null) $q$, 1);
select tests.login('outsider');
select tests.rejects('FZ21 [-] a signed expense is locked', $q$ select public.fin_grid_change(tests.req('Carburant'), 10) $q$, '23514');
select tests.affects('FZ22 [+] another expense', $q$ select public.fin_grid_out(tests.account('Caisse test'), current_date, 'USD', 'ponctuelle', 10, 'logis', 'Clous', null, 'Clous pour réparer les bancs') $q$, 1);
select tests.affects('FZ23 [+] … taken back with a zero', $q$ select public.fin_grid_change(tests.req('Clous'), 0) $q$, 1);
select tests.row_count('FZ24 [+] … and gone from the grid', $q$ select 1 where tests.fcell('out', 'Dépense ponctuelle', 'amount') is null $q$, 1);
select tests.login('delegate');
select tests.rejects('FZ25 [-] the auditor reads but does not type', $q$ select public.fin_grid_in(tests.account('Caisse test'), current_date, 'USD', 'Don', 1) $q$, '42501');
select tests.row_count('FZ26 [+] … reads', $q$ select 1 where (public.fin_grid(tests.account('Caisse test'), current_date, 'USD') ->> 'allowed')::boolean $q$, 1);
select tests.login('member1');
select tests.row_count('FZ27 [-] a member reads nothing', $q$ select 1 where not (public.fin_grid(tests.account('Caisse test'), current_date, 'USD') ->> 'allowed')::boolean and jsonb_array_length(public.fin_grid(tests.account('Caisse test'), current_date, 'USD') -> 'cells') = 0 $q$, 1);
rollback;

-- Closing waits for the grid's expenses
begin;
select tests.finops_setup();
update public.fin_entries set entry_date = date_trunc('month', current_date)::date - 40;
select tests.login('outsider');
select tests.affects('FZ28 [+] an expense typed in last month''s grid', $q$ select public.fin_grid_out(tests.account('Caisse test'), date_trunc('month', current_date)::date - 1, 'USD', 'courante', 20, 'logis', 'Savon', null, 'Savon et produits de nettoyage') $q$, 1);
select tests.login('invitee');
select tests.rejects('FZ29 [-] last month does not close yet', $q$ select public.fin_close_month(tests.org('org1'), date_trunc('month', current_date)::date - 1) $q$, 'P0002');
select tests.login('outsider');
select tests.affects('FZ30 [+] taken back', $q$ select public.fin_grid_change(tests.req('Savon'), 0) $q$, 1);
select tests.login('invitee');
select tests.affects('FZ31 [+] … it closes, with its totals', $q$ select public.fin_close_month(tests.org('org1'), date_trunc('month', current_date)::date - 1) $q$, 1);
select tests.row_count('FZ32 [+] … kept', $q$ select 1 from public.fin_closings where income_usd = 0 and expense_usd = 0 $q$, 1);
select tests.login('outsider');
select tests.rejects('FZ33 [-] a closed month takes nothing more', $q$ select public.fin_grid_in(tests.account('Caisse test'), date_trunc('month', current_date)::date - 1, 'USD', 'Don', 1) $q$, 'P0001');
rollback;

\echo
\echo == GA. Explanations, yearly changes, the books in one call, comments, team
begin;
select tests.finops_setup();
select set_config('app.fin_import', 'on', true);
insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, rubric, item_label, note, status, source, unjustified) values
  (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date - 3, 'out', 'USD', 100, 'Dépense ponctuelle', 'autres', 'Divers', 'sans motif', 'validated', 'import', true),
  (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date - 2, 'out', 'CDF', 250000, 'Coût fixe', null, null, 'garde', 'validated', 'import', false),
  (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date - 2, 'in', 'USD', 400, 'Dîme', null, null, 'dime', 'validated', 'import', false);
select set_config('app.fin_import', 'off', true);
select tests.login('outsider');
select tests.rejects('GA01 [-] the treasurer does not explain it away', $q$ select public.fin_explain_entry(tests.fent('sans motif'), 'constr', 'Ciment et maçons du mur', null) $q$, '42501');
select tests.login('invitee');
select tests.rejects('GA02 [-] too short', $q$ select public.fin_explain_entry(tests.fent('sans motif'), 'constr', 'Ciment', null) $q$, '23514');
select tests.affects('GA03 [+] explained', $q$ select public.fin_explain_entry(tests.fent('sans motif'), 'constr', 'Ciment et maçons du mur', 'Fr Jean') $q$, 1);
select tests.row_count('GA04 [+] … under its new heading, the old one is kept', $q$ select 1 from public.fin_entries where rubric = 'constr' and first_rubric = 'autres' and first_note = 'sans motif' and not unjustified and explanation like '%bénéficiaire : Fr Jean' and note like 'Divers · Ciment%' $q$, 1);
select tests.rejects('GA05 [-] an explained expense is left alone', $q$ select public.fin_explain_entry((select id from public.fin_entries where first_note = 'sans motif'), 'logis', 'Autre chose, plus longue', null) $q$, '23514');
select tests.row_count('GA06 [+] the books of the week: 400 in, 100 and 100 out', $q$ select 1 from (select public.fin_book(tests.org('org1'), current_date - 5, current_date) as b) x
  where (select sum((c ->> 'usd')::numeric) from jsonb_array_elements(b -> 'cells') c where c ->> 'direction' = 'in') = 400
    and (select sum((c ->> 'usd')::numeric) from jsonb_array_elements(b -> 'cells') c where c ->> 'key' = 'rec') = 100
    and (select sum((c ->> 'usd')::numeric) from jsonb_array_elements(b -> 'cells') c where c ->> 'key' = 'constr') = 100
    and jsonb_array_length(b -> 'line') = 6 and jsonb_array_length(b -> 'explained') = 1
    and (select (l ->> 'usd')::numeric from jsonb_array_elements(b -> 'line') l where (l ->> 'on')::date = current_date) = 5200 $q$, 1);
select tests.login('member1');
select tests.row_count('GA07 [-] a member gets empty books', $q$ select 1 from (select public.fin_book(tests.org('org1'), current_date - 5, current_date) as b) x where not (b ->> 'allowed')::boolean and jsonb_array_length(b -> 'cells') = 0 and jsonb_array_length(b -> 'balances') = 0 and jsonb_array_length(b -> 'largest') = 0 and (select sum((l ->> 'usd')::numeric) from jsonb_array_elements(b -> 'line') l) = 0 $q$, 1);
select tests.login('org2_admin');
select tests.row_count('GA08 [-] … and so does another church', $q$ select 1 from (select public.fin_book(tests.org('org1'), current_date - 5, current_date) as b) x where jsonb_array_length(b -> 'cells') = 0 and jsonb_array_length(b -> 'balances') = 0 $q$, 1);
-- The change planned for a scheduled cost
select tests.login('invitee');
select tests.affects('GA09 [+] a weekly cost due today', $q$ insert into public.fin_recurring_items (organization_id, account_id, label, amount, frequency, starts_on) values (tests.org('org1'), tests.account('Caisse test'), 'Garde', 100, 'hebdo', current_date) $q$, 1);
select tests.affects('GA10 [+] ten percent more this year', $q$ select public.fin_item_change((select id from public.fin_recurring_items where label = 'Garde'), extract(year from current_date)::integer, 10) $q$, 1);
select tests.affects('GA11 [+] its request opens', $q$ select public.fin_generate_due(tests.org('org1')) $q$, 1);
select tests.row_count('GA12 [+] … for the new amount', $q$ select 1 from public.fin_requests where subject = 'Garde' and due_on = current_date and amount = 110 $q$, 1);
select tests.affects('GA13 [+] zero removes the change', $q$ select public.fin_item_change((select id from public.fin_recurring_items where label = 'Garde'), extract(year from current_date)::integer, 0) $q$, 1);
select tests.row_count('GA14 [+] … gone', $q$ select 1 from public.fin_recurring_items where label = 'Garde' and yearly_change = '{}' $q$, 1);
select tests.affects('GA15 [+] a budget line spread over twelve months', $q$ insert into public.fin_budget_lines (organization_id, year, direction, line_key, amount, months) values (tests.org('org1'), 2027, 'in', 'Dîme', 1200, array_fill(100::numeric, array[12])) $q$, 1);
select tests.rejects('GA16 [-] twelve, not eleven', $q$ insert into public.fin_budget_lines (organization_id, year, direction, line_key, amount, months) values (tests.org('org1'), 2027, 'in', 'Offrande', 1200, array_fill(100::numeric, array[11])) $q$, '23514');
select tests.affects('GA17 [+] a comment on a line of the report', $q$ select public.fin_report_comment(tests.org('org1'), current_date - 30, current_date, 'cat:Dîme', 'Beaucoup de voyages ce mois') $q$, 1);
select tests.affects('GA18 [+] … replaced', $q$ select public.fin_report_comment(tests.org('org1'), current_date - 30, current_date, 'cat:Dîme', 'Voyages et vacances') $q$, 1);
select tests.row_count('GA19 [+] … one remains', $q$ select 1 from public.fin_report_comments where body = 'Voyages et vacances' $q$, 1);
select tests.affects('GA20 [+] … then removed', $q$ select public.fin_report_comment(tests.org('org1'), current_date - 30, current_date, 'cat:Dîme', ' ') $q$, 1);
select tests.sees_nothing('GA21 [+] … gone', $q$ select 1 from public.fin_report_comments $q$);
select tests.affects('GA22 [+] a post of the team', $q$ insert into public.fin_team (organization_id, post, duty) values (tests.org('org1'), 'Trésorier(ère)', 'treasurer') $q$, 1);
select tests.login('outsider');
select tests.rejects('GA23 [-] the treasurer does not comment the report', $q$ select public.fin_report_comment(tests.org('org1'), current_date - 30, current_date, 'x', 'y') $q$, '42501');
select tests.rejects('GA24 [-] … nor write the team', $q$ insert into public.fin_team (organization_id, post, duty) values (tests.org('org1'), 'Autre', 'council') $q$, '42501');
select tests.row_count('GA25 [+] … but reads it, and who has which right', $q$ select 1 from public.fin_team t where exists (select 1 from jsonb_array_elements(public.fin_team_rights(tests.org('org1'))) r where r ->> 'code' = 'treasurer' and r -> 'rights' ? 'enter' and jsonb_array_length(r -> 'people') = 1) $q$, 1);
select tests.login('member1');
select tests.row_count('GA26 [-] a member reads neither', $q$ select 1 where not exists (select 1 from public.fin_team) and public.fin_team_rights(tests.org('org1')) = '[]' $q$, 1);
rollback;

\echo
\echo == GB. Projects and pledges
begin;
select tests.finops_setup();
select tests.login('invitee');
select tests.affects('GB01 [+] a project', $q$ insert into public.fin_projects (organization_id, branch_id, account_id, name, target_amount) values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), 'Sono', 1000) $q$, 1);
select tests.affects('GB02 [+] a step with its comment', $q$ select public.fin_project_step((select id from public.fin_projects), 50, 'Acompte versé') $q$, 1);
select tests.rejects('GB03 [-] not without a comment', $q$ select public.fin_project_step((select id from public.fin_projects), 60, ' ') $q$, '23514');
select tests.affects('GB04 [+] corrected, with the reason', $q$ select public.fin_project_correct((select id from public.fin_projects), 0, 45, 'Acompte versé au fournisseur', 'Mal saisi') $q$, 1);
select tests.row_count('GB05 [+] … the first version is kept', $q$ select 1 from public.fin_projects where progress = 45 and steps -> 0 ->> 'percent' = '45' and steps #>> '{0,corrections,0,percent}' = '50' and steps #>> '{0,corrections,0,reason}' = 'Mal saisi' $q$, 1);
select tests.affects('GB06 [+] a pledge to confirm later', $q$ insert into public.fin_pledges (organization_id, project_id, pledger_name, phone, amount) select organization_id, id, x, '0990000000', 0 from public.fin_projects, unnest(array['Fr Jean', 'Sr Marie']) x $q$, 2);
select tests.affects('GB07 [+] confirmed', $q$ select public.fin_pledge_change((select id from public.fin_pledges where pledger_name = 'Fr Jean'), 'Fr Jean K.', 300, '0991111111', 'Confirmé') $q$, 1);
select tests.row_count('GB08 [+] … with its history', $q$ select 1 from public.fin_pledges where pledger_name = 'Fr Jean K.' and amount = 300 and history #>> '{0,to}' = '300.00' $q$, 1);
select tests.affects('GB09 [+] he pays 200', $q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, note, project_id, pledge_id) select organization_id, tests.branch('B1'), tests.account('Caisse test'), current_date, 'in', 'USD', 200, 'Offrande spéciale', 'Libération · Fr Jean K.', project_id, id from public.fin_pledges where pledger_name = 'Fr Jean K.' $q$, 1);
select tests.rejects('GB10 [-] his pledge cannot go below it', $q$ select public.fin_pledge_change((select id from public.fin_pledges where pledger_name = 'Fr Jean K.'), 'Fr Jean K.', 150, null, null) $q$, 'P0005');
select tests.rejects('GB11 [-] the grid leaves his payment alone', $q$ select public.fin_grid_in(tests.account('Caisse test'), current_date, 'USD', 'Offrande spéciale', 1) $q$, '23514');
select tests.affects('GB12 [+] he wishes to stay anonymous', $q$ select public.fin_pledge_anonymise((select id from public.fin_pledges where pledger_name = 'Fr Jean K.')) $q$, 1);
select tests.row_count('GB13 [+] … name and phone gone, also from the journal', $q$ select 1 from public.fin_pledges g join public.fin_entries e on e.pledge_id = g.id where g.pledger_name = 'Anonyme 1' and g.phone is null and e.note = 'Libération · Anonyme 1' and e.amount = 200 $q$, 1);
select tests.affects('GB14 [+] back to "to confirm"', $q$ select public.fin_pledges_unconfirm((select id from public.fin_projects), (select array_agg(id) from public.fin_pledges), 'Pas encore confirmé') $q$, 1);
select tests.row_count('GB15 [+] … no amount left, 200 still waiting', $q$ select 1 from (select public.fin_projects_report(tests.org('org1')) -> 0 as p) x where (p ->> 'pending_amount')::numeric = 200 and not exists (select 1 from public.fin_pledges where amount > 0) $q$, 1);
select tests.affects('GB16 [+] closed with a word on it', $q$ select public.fin_project_step((select id from public.fin_projects), 100, 'Matériel livré', true) $q$, 1);
select tests.row_count('GB17 [+] … by name', $q$ select 1 from public.fin_projects where status = 'closed' and closing_note = 'Matériel livré' and closed_on = current_date and jsonb_array_length(steps) = 2 $q$, 1);
select tests.rejects('GB18 [-] a closed project takes no step', $q$ select public.fin_project_step((select id from public.fin_projects), 100, 'Encore') $q$, '23514');
select tests.login('outsider');
select tests.rejects('GB19 [-] the treasurer does not move a project', $q$ select public.fin_project_correct((select id from public.fin_projects), 0, 1, 'x', 'y') $q$, '42501');
select tests.login('delegate');
select tests.rejects('GB20 [-] the auditor changes no pledge', $q$ select public.fin_pledge_change((select id from public.fin_pledges limit 1), 'X', 1, null, null) $q$, '42501');
rollback;
