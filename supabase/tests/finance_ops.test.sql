-- EYANO Church OS · Division 07, operations: income sheets, disbursement
-- requests and their approval circuit, scheduled costs, transfers.
-- Logins: outsider = Treasurer, invitee = Finance Officer, delegate = Auditor,
-- overseer = Senior Pastor, b1_admin = Board Chair, b2_admin = Board Member.

create function tests.finops_setup() returns void language plpgsql as $fn$
begin
  perform tests.finance_setup();
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by) values
    (tests.org('org1'), tests.uid('overseer'), tests.role('senior_pastor'), 'organization', tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('b1_admin'), tests.role('board_chair'), 'organization', tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('b2_admin'), tests.role('board_member'), 'organization', tests.uid('org1_admin'));
  insert into public.fin_accounts (organization_id, branch_id, name, kind) values (tests.org('org1'), tests.branch('B1'), 'Banque test', 'bank');
  perform set_config('app.fin_import', 'on', true);
  insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, status, source)
  values (tests.org('org1'), tests.branch('B1'), tests.account('Caisse test'), current_date - 30, 'in', 'USD', 5000, 'Solde d''ouverture', 'validated', 'import');
  perform set_config('app.fin_import', 'off', true);
end $fn$;
create function tests.req(p_subject text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.fin_requests where subject = p_subject $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == FE. Income sheets
begin;
select tests.finops_setup();
select tests.login('outsider');
select tests.affects('FE01 [+] the treasurer records a Sunday sheet with a witness',
  $q$ select public.fin_record_collection(tests.account('Caisse test'), current_date, 'Culte du dimanche', 'Sr Witness', null,
        '[{"category":"Dîme","currency":"USD","amount":120},{"category":"Offrande","currency":"CDF","amount":85000},{"category":"Offrande","currency":"USD","amount":40.5}]') $q$, 1);
select tests.row_count('FE02 [+] … three entries wait for validation under the sheet, with the occasion',
  $q$ select 1 from public.fin_entries e join public.fin_collections c on c.id = e.collection_id
      where e.status = 'pending' and e.service_label = 'Culte du dimanche' and e.entered_by = tests.uid('outsider') and c.witness = 'Sr Witness' $q$, 3);
select tests.rejects('FE03 [-] a service sheet without a witness is refused',
  $q$ select public.fin_record_collection(tests.account('Caisse test'), current_date, 'Culte de semaine', ' ', 'Fr Jean', '[{"category":"Dîme","currency":"USD","amount":1}]') $q$, '23514');
select tests.rejects('FE04 [-] money received outside a service needs the giver or a witness',
  $q$ select public.fin_record_collection(tests.account('Caisse test'), current_date, 'Hors culte', null, null, '[{"category":"Don","currency":"USD","amount":1}]') $q$, '23514');
select tests.affects('FE05 [+] … with the giver it is accepted',
  $q$ select public.fin_record_collection(tests.account('Caisse test'), current_date, 'Hors culte', null, 'Fr Jean', '[{"category":"Don","currency":"USD","amount":10}]') $q$, 1);
select tests.rejects('FE06 [-] an unknown category is refused',
  $q$ select public.fin_record_collection(tests.account('Caisse test'), current_date, 'Culte du dimanche', 'W', null, '[{"category":"Salaire","currency":"USD","amount":1}]') $q$, '23514');
select tests.rejects('FE07 [-] an empty sheet is refused',
  $q$ select public.fin_record_collection(tests.account('Caisse test'), current_date, 'Culte du dimanche', 'W', null, '[]') $q$, '23514');
select tests.rejects('FE08 [-] a sheet dated next week is refused',
  $q$ select public.fin_record_collection(tests.account('Caisse test'), current_date + 7, 'Culte du dimanche', 'W', null, '[{"category":"Dîme","currency":"USD","amount":1}]') $q$, '23514');
select tests.login('delegate');
select tests.rejects('FE09 [-] the auditor cannot record a sheet',
  $q$ select public.fin_record_collection(tests.account('Caisse test'), current_date, 'Culte du dimanche', 'W', null, '[{"category":"Dîme","currency":"USD","amount":1}]') $q$);
select tests.row_count('FE10 [+] the auditor reads the sheets', $q$ select 1 from public.fin_collections $q$, 2);
select tests.login('member1');
select tests.sees_nothing('FE11 [-] a member sees no sheet', $q$ select 1 from public.fin_collections $q$);
select tests.login('org2_admin');
select tests.sees_nothing('FE12 [-] another church sees no sheet', $q$ select 1 from public.fin_collections $q$);
select tests.rejects('FE13 [-] … and cannot record into this church''s account',
  $q$ select public.fin_record_collection(tests.account('Caisse test'), current_date, 'Culte du dimanche', 'W', null, '[{"category":"Dîme","currency":"USD","amount":1}]') $q$);
select tests.anon();
select tests.rejects('FE14 [-] anon cannot call the sheet function',
  $q$ select public.fin_record_collection(tests.account('Caisse test'), current_date, 'Culte du dimanche', 'W', null, '[{"category":"Dîme","currency":"USD","amount":1}]') $q$);
rollback;

\echo
\echo == FF. Disbursement requests and their circuit
begin;
select tests.finops_setup();
select tests.login('outsider');
select tests.affects('FF01 [+] the treasurer submits a small request (under 50 USD)',
  $q$ select public.fin_submit_request(tests.account('Caisse test'), 'logis', 'Small', null, 'USD', 30, null, 'Carburant du générateur pour dimanche') $q$, 1);
select tests.row_count('FF02 [+] … financial verification only, numbered for the year',
  $q$ select 1 from public.fin_requests where subject = 'Small' and circuit = array[0]::smallint[] and status = 'in_progress'
        and reference = 'DD-' || to_char(current_date, 'YYYY') || '-0001' and requested_by = tests.uid('outsider') $q$, 1);
select tests.affects('FF03 [+] a current request (300 USD)',
  $q$ select public.fin_submit_request(tests.account('Caisse test'), 'prog', 'Medium', 'Fournisseur', 'USD', 300, current_date + 5, 'Location de chaises pour la conférence') $q$, 1);
select tests.affects('FF04 [+] a large request in francs (3 000 000 CDF)',
  $q$ select public.fin_submit_request(tests.account('Caisse test'), 'constr', 'Large', null, 'CDF', 3000000, null, 'Achat de ciment pour la dalle du temple') $q$, 1);
select tests.row_count('FF05 [+] … circuits of 3 and 4 steps, numbered 0002 and 0003',
  $q$ select 1 from public.fin_requests where (subject = 'Medium' and circuit = array[0,1,2]::smallint[] and reference like '%-0002')
        or (subject = 'Large' and circuit = array[0,1,2,3]::smallint[] and reference like '%-0003') $q$, 2);
select tests.rejects('FF06 [-] a justification under 15 characters is refused',
  $q$ select public.fin_submit_request(tests.account('Caisse test'), 'logis', 'Short', null, 'USD', 30, null, 'Carburant') $q$, '23514');
select tests.rejects('FF07 [-] "other expenses" needs 30 characters',
  $q$ select public.fin_submit_request(tests.account('Caisse test'), 'autres', 'Other', null, 'USD', 30, null, 'Divers achats du mois') $q$, '23514');
select tests.rejects('FF08 [-] the treasurer cannot sign the verification',
  $q$ select public.fin_sign_request(tests.req('Small'), 'approved', null) $q$);
select tests.rejects('FF09 [-] nothing is paid before authorization',
  $q$ select public.fin_pay_request(tests.req('Small'), current_date) $q$, '23514');
select tests.rejects('FF10 [-] requests are not written directly',
  $q$ update public.fin_requests set status = 'authorized' where subject = 'Small' $q$);
select tests.login('delegate');
select tests.rejects('FF11 [-] the auditor cannot submit a request',
  $q$ select public.fin_submit_request(tests.account('Caisse test'), 'logis', 'Aud', null, 'USD', 30, null, 'Carburant du générateur pour dimanche') $q$);
select tests.rejects('FF12 [-] … nor sign one', $q$ select public.fin_sign_request(tests.req('Small'), 'approved', null) $q$);
select tests.row_count('FF13 [+] … but reads requests and their history',
  $q$ select 1 from public.fin_request_events e join public.fin_requests r on r.id = e.request_id where e.action = 'submitted' $q$, 3);
select tests.login('overseer');
select tests.rejects('FF14 [-] the pastor cannot sign the financial verification', $q$ select public.fin_sign_request(tests.req('Medium'), 'approved', null) $q$);
select tests.login('invitee');
select tests.row_count('FF15 [+] the finance officer verifies the small request: authorized',
  $q$ select 1 where public.fin_sign_request(tests.req('Small'), 'approved', 'Budget disponible') = 'authorized' $q$, 1);
select tests.row_count('FF16 [+] … and the two others: still in progress',
  $q$ select 1 where public.fin_sign_request(tests.req('Medium'), 'approved', null) = 'in_progress' and public.fin_sign_request(tests.req('Large'), 'approved', null) = 'in_progress' $q$, 1);
select tests.rejects('FF17 [-] the finance officer cannot give the pastoral approval', $q$ select public.fin_sign_request(tests.req('Medium'), 'approved', null) $q$);
select tests.login('b1_admin');
select tests.rejects('FF18 [-] the board cannot sign before the pastor', $q$ select public.fin_sign_request(tests.req('Medium'), 'approved', null) $q$);
select tests.login('overseer');
select tests.row_count('FF19 [+] the pastor approves both', 
  $q$ select 1 where public.fin_sign_request(tests.req('Medium'), 'approved', null) = 'in_progress' and public.fin_sign_request(tests.req('Large'), 'approved', null) = 'in_progress' $q$, 1);
select tests.login('b1_admin');
select tests.row_count('FF20 [+] the board chair authorizes the current request: authorized',
  $q$ select 1 where public.fin_sign_request(tests.req('Medium'), 'approved', null) = 'authorized' $q$, 1);
select tests.row_count('FF21 [+] … and the large one: a counter-signature is still needed',
  $q$ select 1 where public.fin_sign_request(tests.req('Large'), 'approved', null) = 'in_progress' $q$, 1);
select tests.rejects('FF22 [-] the same person never signs twice', $q$ select public.fin_sign_request(tests.req('Large'), 'approved', null) $q$);
select tests.rejects('FF23 [-] an authorized request takes no further signature', $q$ select public.fin_sign_request(tests.req('Medium'), 'approved', null) $q$, '23514');
select tests.rejects('FF24 [-] the board chair cannot pay', $q$ select public.fin_pay_request(tests.req('Medium'), current_date) $q$);
select tests.login('b2_admin');
select tests.rejects('FF25 [-] a rejection needs a reason', $q$ select public.fin_sign_request(tests.req('Large'), 'rejected', '  ') $q$, '23514');
select tests.row_count('FF26 [+] a second board member rejects the large request with a reason',
  $q$ select 1 where public.fin_sign_request(tests.req('Large'), 'rejected', 'Devis manquant') = 'rejected' $q$, 1);
select tests.login('outsider');
select tests.rejects('FF27 [-] a rejected request is not paid', $q$ select public.fin_pay_request(tests.req('Large'), current_date) $q$, '23514');
select tests.rejects('FF28 [-] a payment dated next week is refused', $q$ select public.fin_pay_request(tests.req('Medium'), current_date + 7) $q$, '23514');
select tests.affects('FF29 [+] the treasurer pays the current request', $q$ select public.fin_pay_request(tests.req('Medium'), current_date) $q$, 1);
select tests.row_count('FF30 [+] … a validated expense is in the journal, tied to the request',
  $q$ select 1 from public.fin_entries e join public.fin_requests r on r.entry_id = e.id and e.request_id = r.id
      where r.subject = 'Medium' and r.status = 'paid' and e.status = 'validated' and e.direction = 'out' and e.amount = 300 and e.category = 'Dépense ponctuelle'
        and e.rubric = 'prog' and e.entered_by = tests.uid('outsider') and e.note like 'Medium (DD-%' $q$, 1);
select tests.rejects('FF31 [-] it cannot be paid twice', $q$ select public.fin_pay_request(tests.req('Medium'), current_date) $q$, '23514');
select tests.affects('FF32 [-] the paid expense cannot be edited (no row is the treasurer''s to change)', $q$ update public.fin_entries set amount = 1 where note like 'Medium (%' $q$, 0);
select tests.row_count('FF33 [+] the history holds every step, each under its signer',
  $q$ select 1 from (select string_agg(e.action || coalesce(e.step_code::text, ''), ',' order by e.action, e.step_code) as h, count(distinct e.actor) as signers
                     from public.fin_request_events e where e.request_id = tests.req('Medium')) x where x.h = 'approved0,approved1,approved2,paid,submitted' and x.signers = 4 $q$, 1);
select tests.rejects('FF34 [-] the history cannot be rewritten', $q$ update public.fin_request_events set note = 'x' $q$);
select tests.affects('FF35 [+] a request above the balance (francs account is empty)',
  $q$ select public.fin_submit_request(tests.account('Caisse test'), 'logis', 'Empty', null, 'CDF', 1000, null, 'Achat de petites fournitures') $q$, 1);
select tests.login('invitee');
select tests.affects('FF36 [+] … verified', $q$ select public.fin_sign_request(tests.req('Empty'), 'approved', null) $q$, 1);
select tests.login('outsider');
select tests.rejects('FF37 [-] … but not paid: insufficient balance', $q$ select public.fin_pay_request(tests.req('Empty'), current_date) $q$, 'P0001');
select tests.login('org1_admin');
select tests.affects('FF38 [+] the administrator raises the lower threshold to 500 USD',
  $q$ insert into public.fin_settings (organization_id, usd_low) values (tests.org('org1'), 500) $q$, 1);
select tests.rejects('FF39 [-] thresholds must stay in order', $q$ update public.fin_settings set usd_high = 100 $q$, '23514');
select tests.login('outsider');
select tests.rejects('FF40 [-] the treasurer cannot change thresholds', $q$ insert into public.fin_settings (organization_id) values (tests.org('org1')) $q$);
select tests.affects('FF41 [+] 300 USD now needs the verification only',
  $q$ select public.fin_submit_request(tests.account('Caisse test'), 'prog', 'After', null, 'USD', 300, null, 'Location de chaises pour la conférence') $q$, 1);
select tests.row_count('FF42 [+] …', $q$ select 1 from public.fin_requests where subject = 'After' and circuit = array[0]::smallint[] $q$, 1);
select tests.login('member1');
select tests.sees_nothing('FF43 [-] a member sees no request', $q$ select 1 from public.fin_requests $q$);
select tests.sees_nothing('FF44 [-] … and no history', $q$ select 1 from public.fin_request_events $q$);
select tests.login('org2_admin');
select tests.sees_nothing('FF45 [-] another church sees no request', $q$ select 1 from public.fin_requests $q$);
select tests.rejects('FF46 [-] … and cannot sign one', $q$ select public.fin_sign_request(tests.req('After'), 'approved', null) $q$);
rollback;

\echo
\echo == FG. Scheduled costs open their request two days ahead
begin;
select tests.finops_setup();
select tests.login('invitee');
select tests.affects('FG01 [+] the finance officer schedules a monthly rent starting 40 days ago and a weekly cost starting tomorrow',
  $q$ insert into public.fin_recurring_items (organization_id, account_id, label, rubric, expense_kind, currency, amount, frequency, starts_on, last_generated_on) values
        (tests.org('org1'), tests.account('Caisse test'), 'Loyer', 'fixes', 'fixe', 'USD', 400, 'mensuel', current_date - 40, current_date - 41),
        (tests.org('org1'), tests.account('Caisse test'), 'Nettoyage', 'logis', 'courante', 'CDF', 20000, 'hebdo', current_date + 1, current_date - 1),
        (tests.org('org1'), tests.account('Caisse test'), 'Suspendu', 'logis', 'courante', 'CDF', 20000, 'hebdo', current_date, current_date - 1) $q$, 3);
select tests.affects('FG02 [+] … one is switched off', $q$ update public.fin_recurring_items set active = false where label = 'Suspendu' $q$, 1);
select tests.login('delegate');
select tests.row_count('FG03 [+] opening the screen generates what is due: two rents and one cleaning',
  $q$ select 1 where public.fin_generate_due(tests.org('org1')) = 3 $q$, 1);
select tests.row_count('FG04 [+] … as automatic requests with their due date, kind and circuit',
  $q$ select 1 from public.fin_requests where auto and requested_by is null and requested_by_name = 'Système' and status = 'in_progress'
        and ((subject = 'Loyer' and kind = 'fixe' and rubric = 'fixes' and circuit = array[0,1,2]::smallint[] and due_on in (current_date - 40, (current_date - 40 + interval '1 month')::date))
          or (subject = 'Nettoyage' and kind = 'courante' and circuit = array[0]::smallint[] and due_on = current_date + 1)) $q$, 3);
select tests.row_count('FG05 [+] running it again opens nothing', $q$ select 1 where public.fin_generate_due(tests.org('org1')) = 0 $q$, 1);
select tests.row_count('FG06 [+] the switched-off cost opened nothing', $q$ select 1 from public.fin_requests where subject = 'Suspendu' $q$, 0);
select tests.login('member1');
select tests.rejects('FG07 [-] a member cannot run the generation', $q$ select public.fin_generate_due(tests.org('org1')) $q$);
select tests.login('org2_admin');
select tests.rejects('FG08 [-] another church cannot run it', $q$ select public.fin_generate_due(tests.org('org1')) $q$);
select tests.login('outsider');
select tests.rejects('FG09 [-] the treasurer cannot schedule a cost',
  $q$ insert into public.fin_recurring_items (organization_id, account_id, label, currency, amount, starts_on) values (tests.org('org1'), tests.account('Caisse test'), 'X', 'USD', 1, current_date) $q$);
rollback;

\echo
\echo == FH. Transfers and exchanges
begin;
select tests.finops_setup();
select tests.login('outsider');
select tests.affects('FH01 [+] the treasurer moves 1 000 USD from the cash box to the bank',
  $q$ select public.fin_transfer(tests.account('Caisse test'), tests.account('Banque test'), current_date, 'USD', 1000, 'USD', null, 'Dépôt') $q$, 1);
select tests.row_count('FH02 [+] … two entries wait, sharing a group',
  $q$ select 1 from public.fin_entries o join public.fin_entries i on i.transfer_group = o.transfer_group and i.direction = 'in'
      where o.direction = 'out' and o.category = 'Transfert sortant' and i.category = 'Transfert entrant' and o.amount = 1000 and i.amount = 1000
        and o.status = 'pending' and i.status = 'pending' and i.account_id = tests.account('Banque test') $q$, 1);
select tests.affects('FH03 [+] an exchange of 100 USD into francs at 2 800',
  $q$ select public.fin_transfer(tests.account('Caisse test'), tests.account('Caisse test'), current_date, 'USD', 100, 'CDF', 2800, null) $q$, 1);
select tests.row_count('FH04 [+] … 280 000 francs come in',
  $q$ select 1 from public.fin_entries where category = 'Change entrant' and currency = 'CDF' and amount = 280000 $q$, 1);
select tests.rejects('FH05 [-] more than the balance is refused',
  $q$ select public.fin_transfer(tests.account('Caisse test'), tests.account('Banque test'), current_date, 'USD', 9000, 'USD', null, null) $q$, 'P0001');
select tests.rejects('FH06 [-] same account and same currency is refused',
  $q$ select public.fin_transfer(tests.account('Caisse test'), tests.account('Caisse test'), current_date, 'USD', 10, 'USD', null, null) $q$, '23514');
select tests.rejects('FH07 [-] an exchange without a rate is refused',
  $q$ select public.fin_transfer(tests.account('Caisse test'), tests.account('Caisse test'), current_date, 'USD', 10, 'CDF', null, null) $q$, '23514');
select tests.affects('FH08 [-] the treasurer cannot validate their own transfer', $q$ update public.fin_entries set status = 'validated' where category like 'Transfert%' $q$, 0);
select tests.login('delegate');
select tests.rejects('FH09 [-] the auditor cannot transfer',
  $q$ select public.fin_transfer(tests.account('Caisse test'), tests.account('Banque test'), current_date, 'USD', 10, 'USD', null, null) $q$);
select tests.login('invitee');
select tests.affects('FH10 [+] the finance officer validates both sides at once', $q$ update public.fin_entries set status = 'validated' where category like 'Transfert%' $q$, 2);
select tests.row_count('FH11 [+] the dashboard shows the move without counting it as income or expense',
  $q$ select 1 from (select public.fin_dashboard(tests.org('org1'), current_date - 5, current_date) as d) x
      where (x.d ->> 'income_usd')::numeric = 0 and (x.d ->> 'expense_usd')::numeric = 0 and (x.d ->> 'cash_usd')::numeric = 5000 $q$, 1);
select tests.login('org2_admin');
select tests.rejects('FH12 [-] another church cannot transfer from this church''s account',
  $q$ select public.fin_transfer(tests.account('Caisse test'), tests.account('Banque test'), current_date, 'USD', 10, 'USD', null, null) $q$);
rollback;

\echo
\echo == FK. Corrected requests, supporting documents
begin;
select tests.finops_setup();
select tests.login('outsider');
select tests.affects('FK01 [+] the treasurer asks for 200 USD', $q$ select public.fin_submit_request(tests.account('Caisse test'), 'logis', 'Pompe à eau', null, 'USD', 200, null, 'Remplacer la pompe du forage') $q$, 1);
select tests.rejects('FK02 [-] a request still in its circuit is not corrected', $q$ select public.fin_resubmit_request(tests.req('Pompe à eau'), 150, null, 'Remplacer la pompe du forage') $q$, '23514');
select tests.login('invitee');
select tests.affects('FK03 [+] the finance officer signs', $q$ select public.fin_sign_request(tests.req('Pompe à eau'), 'approved', null) $q$, 1);
select tests.login('overseer');
select tests.affects('FK04 [+] the pastor refuses with a reason', $q$ select public.fin_sign_request(tests.req('Pompe à eau'), 'rejected', 'Trop cher') $q$, 1);
select tests.login('delegate');
select tests.rejects('FK05 [-] the auditor does not correct it', $q$ select public.fin_resubmit_request(tests.req('Pompe à eau'), 1500, null, 'Remplacer la pompe du forage') $q$, '42501');
select tests.login('outsider');
select tests.rejects('FK06 [-] a justification that is too short is refused', $q$ select public.fin_resubmit_request(tests.req('Pompe à eau'), 1500, null, 'court') $q$, '23514');
select tests.affects('FK07 [+] the treasurer corrects the amount and sends it again', $q$ select public.fin_resubmit_request(tests.req('Pompe à eau'), 1500, 'Quincaillerie', 'Pompe plus puissante, devis joint') $q$, 1);
select tests.row_count('FK08 [+] … from the first step, with the circuit its new amount calls for', $q$ select 1 from public.fin_requests where subject = 'Pompe à eau' and status = 'in_progress' and step = 0 and round = 2 and cardinality(circuit) = 4 and reject_reason is null $q$, 1);
select tests.row_count('FK09 [+] … the change of amount is in the history', $q$ select 1 from public.fin_request_events where action = 'resubmitted' and note = '200.00 USD → 1500.00 USD' and round = 2 $q$, 1);
select tests.login('invitee');
select tests.affects('FK10 [+] whoever signed the first round signs the new one', $q$ select public.fin_sign_request(tests.req('Pompe à eau'), 'approved', null) $q$, 1);
select tests.rejects('FK11 [-] … but only once', $q$ select public.fin_sign_request(tests.req('Pompe à eau'), 'approved', null) $q$, '42501');
select tests.affects('FK12 [+] a photo is attached', $q$ select public.fin_attach_file(tests.req('Pompe à eau'), 'devis.jpg', 'data:image/jpeg;base64,AAAA') $q$, 1);
select tests.rejects('FK13 [-] anything but a photo is refused', $q$ select public.fin_attach_file(tests.req('Pompe à eau'), 'x', 'data:text/html;base64,AAAA') $q$, '23514');
select tests.rejects('FK14 [-] a file is never removed', $q$ delete from public.fin_request_files $q$);
select tests.login('delegate');
select tests.row_count('FK15 [+] the auditor sees the photo', $q$ select 1 from public.fin_request_files $q$, 1);
select tests.rejects('FK16 [-] … and adds none', $q$ select public.fin_attach_file(tests.req('Pompe à eau'), 'x', 'data:image/jpeg;base64,AAAA') $q$, '42501');
select tests.login('member1');
select tests.sees_nothing('FK17 [-] a member sees no file', $q$ select 1 from public.fin_request_files $q$);
select tests.login('org2_admin');
select tests.sees_nothing('FK18 [-] another church sees no file', $q$ select 1 from public.fin_request_files $q$);
select tests.anon();
select tests.rejects('FK19 [-] anon attaches nothing', $q$ select public.fin_attach_file(gen_random_uuid(), 'x', 'data:image/jpeg;base64,AAAA') $q$);
rollback;

\echo
\echo == FL. Cash boxes, exchange rates
begin;
select tests.finops_setup();
select tests.login('outsider');
select tests.rejects('FL01 [-] the treasurer opens no cash box', $q$ select public.fin_create_account(tests.branch('B1'), 'Caisse jeunesse', null, 'cash', 10, null) $q$, '42501');
select tests.login('invitee');
select tests.affects('FL02 [+] the finance officer opens one with its opening balance', $q$ select public.fin_create_account(tests.branch('B1'), 'Caisse jeunesse', 'Sorties', 'cash', 100, 50000) $q$, 1);
select tests.rejects('FL03 [-] a name already used is refused', $q$ select public.fin_create_account(tests.branch('B1'), ' caisse JEUNESSE', null, 'cash', null, null) $q$, '23505');
select tests.rejects('FL04 [-] a negative opening balance is refused', $q$ select public.fin_create_account(tests.branch('B1'), 'Autre', null, 'cash', -5, null) $q$, '23514');
select tests.row_count('FL05 [+] the opening balance is in the balance and not in the income',
  $q$ select 1 from public.fin_accounts_overview(tests.org('org1'), current_date - 1, current_date) where name = 'Caisse jeunesse' and balance_usd = 100 and balance_cdf = 50000 and in_usd = 0 and in_cdf = 0 $q$, 1);
select tests.affects('FL06 [+] a new rate from today', $q$ insert into public.fin_exchange_rates (organization_id, effective_on, cdf_per_usd) values (tests.org('org1'), current_date, 2500), (tests.org('org1'), current_date - 900, 2300) on conflict (organization_id, effective_on) do update set cdf_per_usd = excluded.cdf_per_usd $q$, 2);
select tests.affects('FL07 [+] a rate can be withdrawn', $q$ select public.fin_remove_rate((select id from public.fin_exchange_rates where effective_on = current_date)) $q$, 1);
reset role; delete from public.fin_exchange_rates where organization_id = tests.org('org1') and effective_on <> current_date - 900;
select tests.login('invitee');
select tests.rejects('FL08 [-] … but not the last one', $q$ select public.fin_remove_rate((select id from public.fin_exchange_rates limit 1)) $q$, '23514');
select tests.login('delegate');
select tests.row_count('FL09 [+] the auditor sees every cash box', $q$ select 1 from public.fin_accounts_overview(tests.org('org1'), current_date, current_date) $q$, (select count(*)::integer from public.fin_accounts where archived_at is null and organization_id = tests.org('org1')));
select tests.login('member1');
select tests.sees_nothing('FL10 [-] a member sees none', $q$ select 1 from public.fin_accounts_overview(tests.org('org1'), current_date, current_date) $q$);
select tests.login('org2_admin');
select tests.sees_nothing('FL11 [-] nor does another church', $q$ select 1 from public.fin_accounts_overview(tests.org('org1'), current_date, current_date) $q$);
rollback;

\echo
\echo == FM. Supplier payments
begin;
select tests.finops_setup();
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by) values
  (tests.org('org1'), tests.uid('member1'), tests.role('logistics_manager'), 'organization', tests.uid('org1_admin'));
create function tests.pay(p_label text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.fin_supplier_payments where label = p_label $$;
grant execute on function tests.pay(text) to authenticated;
select tests.login('member1');
select tests.affects('FM01 [+] logistics records two payments', $q$ select public.fin_supplier_save(null, tests.branch('B1'), 'Système solaire', 'VIEDGREEN', x.l, current_date + x.d, x.a, 'USD', 'logis') from (values ('Acompte', 5, 3000), ('Mensualité 1', 40, 1000)) as x(l, d, a) $q$, 2);
select tests.affects('FM02 [+] … and corrects a date', $q$ select public.fin_supplier_save(tests.pay('Mensualité 1'), null, 'Système solaire', 'VIEDGREEN', 'Mensualité 1', current_date + 45, 1000, 'USD', 'logis') $q$, 1);
select tests.sees_nothing('FM03 [-] logistics does not see the journal', $q$ select 1 from public.fin_entries $q$);
select tests.row_count('FM04 [+] … only the names of the cash boxes', $q$ select 1 from public.fin_account_names(tests.org('org1')) where name = 'Caisse test' $q$, 1);
select tests.login('invitee');
select tests.rejects('FM05 [-] the finance officer does not send it in the place of logistics', $q$ select public.fin_supplier_send(tests.pay('Acompte'), tests.account('Caisse test')) $q$, '42501');
select tests.login('member1');
select tests.affects('FM06 [+] logistics sends the deposit to finance', $q$ select public.fin_supplier_send(tests.pay('Acompte'), (select id from public.fin_account_names(tests.org('org1')) where name = 'Caisse test')) $q$, 1);
select tests.rejects('FM07 [-] … once only', $q$ select public.fin_supplier_send(tests.pay('Acompte'), (select id from public.fin_account_names(tests.org('org1')) limit 1)) $q$, '23514');
select tests.rejects('FM08 [-] a payment with finance is no longer changed', $q$ select public.fin_supplier_save(tests.pay('Acompte'), null, 'Système solaire', 'VIEDGREEN', 'Acompte', current_date, 1, 'USD', 'logis') $q$, '23514');
select tests.row_count('FM09 [+] logistics follows its state', $q$ select 1 from public.fin_supplier_schedule(tests.org('org1')) where label = 'Acompte' and request_status = 'in_progress' and request_reference like 'DD-%' $q$, 1);
select tests.affects('FM10 [+] a payment is set aside with a reason', $q$ select public.fin_supplier_set_aside(tests.pay('Mensualité 1'), 'Reporté') $q$, 1);
select tests.rejects('FM11 [-] … then it is not sent', $q$ select public.fin_supplier_send(tests.pay('Mensualité 1'), (select id from public.fin_account_names(tests.org('org1')) limit 1)) $q$, '23514');
select tests.affects('FM12 [+] … until it is brought back', $q$ select public.fin_supplier_set_aside(tests.pay('Mensualité 1'), null) $q$, 1);
select tests.login('outsider');
select tests.row_count('FM13 [+] the treasurer finds the request with its amount and the usual circuit', $q$ select 1 from public.fin_requests where subject = 'Acompte · Système solaire' and amount = 3000 and cardinality(circuit) = 4 and beneficiary = 'VIEDGREEN' and status = 'in_progress' $q$, 1);
select tests.login('org2_admin');
select tests.sees_nothing('FM14 [-] another church sees no schedule', $q$ select 1 from public.fin_supplier_schedule(tests.org('org1')) $q$);
select tests.sees_nothing('FM15 [-] … nor the rows', $q$ select 1 from public.fin_supplier_payments $q$);
select tests.anon();
select tests.rejects('FM16 [-] anon cannot read it', $q$ select 1 from public.fin_supplier_schedule(tests.org('org1')) $q$);
rollback;
