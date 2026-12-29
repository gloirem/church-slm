-- Social department, the rest of the church's tool. delegate = leader, b1_admin = assistant, outsider = secretary,
-- invitee = treasurer, member1 = member of the team (visitor), overseer = senior pastor. The fund starts with 1 000 USD.
create function tests.sinc(p_note text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.social_income where note = p_note $$;
create function tests.sitem(p_name text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.social_stock_items where name = p_name $$;
create function tests.sroom(p_heading text, p_currency text) returns numeric language sql stable security definer set search_path = '' as $$ select round(amount, 2) from app.social_available(tests.org('org1')) where heading = p_heading and currency = p_currency $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == ST. Social tools
begin;
select tests.social_ready();

-- Money received by the fund
select tests.row_count('ST01 [+] the fund''s 1 000 USD are shared by the voted parts', $q$ select 1 where tests.sroom('medical', 'USD') = 290 and tests.sroom('christmas', 'USD') = 0 and tests.sroom('bereavement', 'USD') = 190 $q$, 1);
select tests.rejects('ST02 [-] a member of the team records no money', $q$ select public.social_record_income(tests.org('org1'), current_date, 'USD', 100, 'offering', null, 'Offrande A') $q$);
select tests.login('invitee');
select tests.affects('ST03 [+] the treasurer records the monthly offering', $q$ select public.social_record_income(tests.org('org1'), current_date, 'USD', 100, 'offering', null, 'Offrande A') $q$, 1);
select tests.affects('ST04 [+] … and a collection given for Christmas', $q$ select public.social_record_income(tests.org('org1'), current_date, 'CDF', 50000, 'collection', 'christmas', 'Collecte B') $q$, 1);
select tests.rejects('ST05 [-] never dated in the future', $q$ select public.social_record_income(tests.org('org1'), current_date + 1, 'USD', 100, 'offering', null, 'X') $q$, '23514');
select tests.row_count('ST06 [+] nothing counts before it is validated', $q$ select 1 where tests.sbalance() = 1000 and tests.sroom('christmas', 'CDF') = 0 $q$, 1);
select tests.rejects('ST07 [-] the treasurer does not validate', $q$ select public.social_decide_income(tests.sinc('Offrande A'), true, null) $q$);
select tests.rejects('ST08 [-] nor writes in the table directly', $q$ update public.social_income set status = 'validated' $q$);
select tests.login('delegate');
select tests.row_count('ST09 [+] the leader validates the offering', $q$ select 1 where public.social_decide_income(tests.sinc('Offrande A'), true, null) = 'validated' $q$, 1);
select tests.row_count('ST10 [+] … it enters the journal and the parts', $q$ select 1 where tests.sbalance() = 1100 and tests.sroom('medical', 'USD') = 319 $q$, 1);
select tests.row_count('ST11 [+] the collection goes wholly to its heading', $q$ select 1 where public.social_decide_income(tests.sinc('Collecte B'), true, null) = 'validated' $q$, 1);
select tests.row_count('ST11b [+] … and to no other', $q$ select 1 where tests.sroom('christmas', 'CDF') = 50000 and tests.sroom('medical', 'CDF') = 0 $q$, 1);
select tests.rejects('ST12 [-] never decided twice', $q$ select public.social_decide_income(tests.sinc('Offrande A'), true, null) $q$, '23514');
select tests.affects('ST13 [+] a leader may record money too', $q$ select public.social_record_income(tests.org('org1'), current_date, 'USD', 40, 'fundraising', null, 'Levée C') $q$, 1);
select tests.rejects('ST14 [-] … but not validate his own', $q$ select public.social_decide_income(tests.sinc('Levée C'), true, null) $q$);
select tests.login('b1_admin');
select tests.rejects('ST15 [-] refusing gives the reason', $q$ select public.social_decide_income(tests.sinc('Levée C'), false, ' ') $q$, '23514');
select tests.row_count('ST16 [+] the assistant refuses it', $q$ select 1 where public.social_decide_income(tests.sinc('Levée C'), false, 'Montant à recompter') = 'rejected' and tests.sbalance() = 1100 $q$, 1);

-- The allocation is matched to finance's own transfer: never counted twice
select tests.login('invitee');
select tests.affects('ST17 [+] the treasurer records the yearly allocation', $q$ select public.social_record_income(tests.org('org1'), current_date, 'USD', 1250, 'allocation', null, 'Allocation D') $q$, 1);
select tests.login('delegate');
select tests.row_count('ST18 [-] it waits while finance has transferred nothing', $q$ select 1 where public.social_decide_income(tests.sinc('Allocation D'), true, null) = 'no_transfer' $q$, 1);
select tests.sexec($q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, status) values (tests.org('org1'), tests.branch('B1'), tests.sfund(), current_date - 1, 'in', 'USD', 1250, 'Transfert reçu', 'validated') $q$) from (select set_config('app.fin_import', 'on', true)) x;
select tests.row_count('ST19 [+] once transferred, it is validated and counted once', $q$ select 1 where public.social_decide_income(tests.sinc('Allocation D'), true, null) = 'validated' and tests.sbalance() = 2350 $q$, 1);
select tests.row_count('ST20 [+] the fund page: room, what the year brought, the allocation', $q$ select 1 from (select public.social_fund(tests.org('org1'), extract(year from current_date)::int) f) x
  where (f #>> '{available,medical,USD}')::numeric = 681.50 and (f ->> 'allocation_usd')::numeric = 1250 and (f #>> '{received,medical}')::numeric > 300 $q$, 1);
select tests.login('b2_admin');
select tests.row_count('ST21 [-] a member of the church sees no fund', $q$ select 1 where public.social_fund(tests.org('org1'), 2027) is null $q$, 1);
select tests.sees_nothing('ST22 [-] … nor any money received', $q$ select 1 from public.social_income $q$);
select tests.login('org2_admin');
select tests.sees_nothing('ST23 [-] another church sees none either', $q$ select 1 from public.social_income $q$);
rollback;

\echo
\echo == SU. Payments, receipts, completing
begin;
select tests.social_ready();
select tests.login('b1_admin');
select tests.rejects('SU01 [-] a partial aid is below what was asked', $q$ select public.social_decide_aid(tests.scase('Soins urgents pour son fils'), 'cash', 'medical', 'USD', 200, 'provider', 'Opération du fils', true, 200, null) $q$, '23514');
select tests.affects('SU02 [+] 200 USD are granted out of the 320 asked', $q$ select public.social_decide_aid(tests.scase('Soins urgents pour son fils'), 'cash', 'medical', 'USD', 200, 'provider', 'Opération du fils', true, 320, 'La famille complète') $q$, 1);
select tests.row_count('SU03 [+] … and it is written as partial', $q$ select 1 from public.social_aids where decision = 'partial' and requested_amount = 320 and comment = 'La famille complète' and status = 'granted' $q$, 1);
select tests.login('invitee');
select tests.rejects('SU04 [-] a heading never pays more than it holds (bereavement has 190 USD)', $q$ select public.social_record_disbursement(tests.org('org1'), null, tests.sben('Maman Kapinga'), 'bereavement', 'USD', 191, 'Cercueil et transport', 'cash', current_date, null) $q$, 'P0001');
select tests.rejects('SU05 [-] above the threshold, a case is opened', $q$ select public.social_record_disbursement(tests.org('org1'), null, tests.sben('Maman Kapinga'), 'medical', 'USD', 301, 'Une grosse dépense', 'cash', current_date, null) $q$, '23514');
select tests.affects('SU06 [+] the treasurer pays, to the hospital, receipt signed', $q$ select public.social_pay_aid(tests.said('Opération du fils'), current_date, 'provider', 'FAC-12', true, 'Hôpital Mwangeji') $q$, 1);
select tests.row_count('SU07 [+] … the room on the heading falls at once', $q$ select 1 where tests.sroom('medical', 'USD') = 90 $q$, 1);
select tests.affects('SU08 [+] a small aid is written in a hurry', $q$ select public.social_record_disbursement(tests.org('org1'), null, null, 'other', 'USD', 20, 'Aide', 'cash', current_date, null) $q$, 1);
select tests.affects('SU09 [+] a photo of the receipt is added', $q$ select public.social_attach_receipt(tests.said('Aide'), 'recu.jpg', 'data:image/jpeg;base64,AAAA') $q$, 1);
select tests.rejects('SU10 [-] only a photo is accepted', $q$ select public.social_attach_receipt(tests.said('Aide'), 'x', 'data:text/html;base64,AAAA') $q$, '23514');
select tests.rejects('SU11 [-] completing says what it was for', $q$ select public.social_complete_payment(tests.said('Aide'), tests.sben('Maman Kapinga'), 'Court', null, null, false) $q$, '23514');
select tests.row_count('SU12 [+] the treasurer completes it', $q$ select 1 where public.social_complete_payment(tests.said('Aide'), tests.sben('Maman Kapinga'), 'Médicaments prescrits à Mwangeji', 'R-7', 'Pharmacie', true) = 5 $q$, 1);
select tests.row_count('SU13 [+] … and the old value stays written with the author', $q$ select 1 from public.social_aid_changes where field = 'description' and old_value = 'Aide' and changed_by_name is not null $q$, 1);
select tests.row_count('SU14 [+] an unchanged form writes nothing more', $q$ select 1 where public.social_complete_payment(tests.said('Médicaments prescrits à Mwangeji'), tests.sben('Maman Kapinga'), 'Médicaments prescrits à Mwangeji', '', '', false) = 0 $q$, 1);
select tests.rejects('SU15 [-] the beneficiary of a case is not changed here', $q$ select public.social_complete_payment(tests.said('Opération du fils'), null, 'Opération du fils aîné', null, null, true) $q$, '23514');
select tests.rejects('SU16 [-] the changes are not rewritten', $q$ delete from public.social_aid_changes $q$);
select tests.login('member1');
select tests.rejects('SU17 [-] a visitor completes no payment', $q$ select public.social_complete_payment(tests.said('Opération du fils'), tests.sben('Maman Kapinga'), 'Opération du fils aîné', null, null, true) $q$);
select tests.rejects('SU18 [-] … nor adds a receipt', $q$ select public.social_attach_receipt(tests.said('Opération du fils'), 'x', 'data:image/jpeg;base64,AAAA') $q$);
select tests.login('delegate');
select tests.affects('SU19 [+] the leader countersigns as before', $q$ select public.social_cosign_aid(tests.said('Opération du fils')) $q$, 1);
select tests.row_count('SU20 [+] … and the room does not fall twice', $q$ select 1 where tests.sroom('medical', 'USD') = 90 $q$, 1);
select tests.login('org2_admin');
select tests.sees_nothing('SU21 [-] another church sees no receipt and no change', $q$ select 1 from public.social_aid_files union all select 1 from public.social_aid_changes $q$);
rollback;

begin;
select tests.social_ready();
select tests.login('b1_admin');
select tests.affects('SU22 [+] the assistant asks for 500 USD, above the threshold', $q$ select public.social_decide_aid(tests.scase('Soins urgents pour son fils'), 'cash', 'medical', 'USD', 500, 'provider', 'Opération du genou', false, null, null) $q$, 1);
select tests.rejects('SU23 [-] the assistant does not decide in the pastor''s place', $q$ select public.social_pastor_decide(tests.said('Opération du genou'), 'full', null, null, null) $q$);
select tests.login('overseer');
select tests.rejects('SU24 [-] part of it is less than all', $q$ select public.social_pastor_decide(tests.said('Opération du genou'), 'partial', 500, null, null) $q$, '23514');
select tests.affects('SU25 [+] the pastor grants part of it', $q$ select public.social_pastor_decide(tests.said('Opération du genou'), 'partial', 250, 'Le reste par la famille', null) $q$, 1);
select tests.row_count('SU26 [+] …', $q$ select 1 from public.social_aids where status = 'granted' and amount = 250 and requested_amount = 500 and decision = 'partial' $q$, 1);
select tests.login('b1_admin');
select tests.affects('SU27 [+] cancelled, then asked again', $q$ select public.social_cancel_aid(tests.said('Opération du genou'), 'Devis changé') $q$, 1);
select tests.affects('SU28 [+] …', $q$ select public.social_decide_aid(tests.scase('Soins urgents pour son fils'), 'cash', 'medical', 'USD', 600, 'provider', 'Opération seconde', false, null, null) $q$, 1);
select tests.login('overseer');
select tests.affects('SU29 [+] the pastor puts it off for missing papers', $q$ select public.social_pastor_decide(tests.said('Opération seconde'), 'deferred', null, 'Devis signé manquant', null) $q$, 1);
select tests.row_count('SU30 [+] … the case waits', $q$ select 1 from public.social_cases where status = 'deferred' $q$, 1);
rollback;

\echo
\echo == SV. Visits, gifts, distributions, commitment, totals
begin;
select tests.social_ready();
select tests.login('member1');
select tests.affects('SV01 [+] the visitor writes the visit sheet and recommends P1', $q$ insert into public.social_visits (organization_id, case_id, visited_on, place, visitors, observations, recommended_priority, danger)
  values (tests.org('org1'), tests.scase('Soins urgents pour son fils'), current_date, 'home', 'Jean, Marie', 'Enfant sans soins depuis trois jours', 'P1', true) $q$, 1);
select tests.row_count('SV02 [+] … the case becomes P1, answered within a day, and carries the danger', $q$ select 1 from public.social_cases where priority = 'P1' and respond_by = opened_on + 1 and danger_on = current_date $q$, 1);
select tests.row_count('SV03 [+] … both are in its history', $q$ select 1 from public.social_case_events where action in ('priority', 'visited_danger') $q$, 2);
select tests.rejects('SV04 [-] not dated in the future', $q$ insert into public.social_visits (organization_id, case_id, visited_on, place, visitors, observations, recommended_priority) values (tests.org('org1'), tests.scase('Soins urgents pour son fils'), current_date + 1, 'home', 'Jean', 'Tout va bien', 'P3') $q$, '23514');
select tests.rejects('SV05 [-] a visit is not rewritten', $q$ update public.social_visits set observations = 'x' $q$);
select tests.rejects('SV06 [-] the visitor does not lift the alarm', $q$ select public.social_clear_danger(tests.scase('Soins urgents pour son fils'), 'Fait') $q$);
select tests.login('outsider');
select tests.rejects('SV07 [-] the secretary writes no visit', $q$ insert into public.social_visits (organization_id, case_id, visited_on, place, visitors, observations, recommended_priority) values (tests.org('org1'), tests.scase('Soins urgents pour son fils'), current_date, 'home', 'Jean', 'Tout va bien', 'P3') $q$);
select tests.login('overseer');
select tests.rejects('SV08 [-] lifting the alarm says what was done', $q$ select public.social_clear_danger(tests.scase('Soins urgents pour son fils'), '') $q$, '23514');
select tests.affects('SV09 [+] the pastor says it is dealt with', $q$ select public.social_clear_danger(tests.scase('Soins urgents pour son fils'), 'Enfant hospitalisé') $q$, 1);
select tests.row_count('SV10 [+] what was seen stays out of the audit log', $q$ select 1 where tests.saudit_has('social_visits', 'observations') = 0 and tests.saudit_has('social_cases', 'danger_note') = 0 $q$, 1);

select tests.login('member1');
select tests.rejects('SV11 [-] a gift is received by two people', $q$ select public.social_receive_gift(tests.org('org1'), current_date, 'goods', null, 'Riz', 'sacs', 10, null, 200, 'USD', null, true, ' ', null) $q$, '23514');
select tests.affects('SV12 [+] ten bags of rice enter the store', $q$ select public.social_receive_gift(tests.org('org1'), current_date, 'goods', null, 'Riz', 'sacs', 10, current_date + 90, 200, 'USD', 'christmas', true, 'Marie', null) $q$, 1);
select tests.affects('SV13 [+] the same article, written otherwise, is not doubled', $q$ select public.social_receive_gift(tests.org('org1'), current_date, 'goods', 'M. Ilunga', ' riz ', 'sacs', 5, null, null, null, null, false, 'Marie', null) $q$, 1);
select tests.row_count('SV14 [+] …', $q$ select 1 from public.social_stock_items $q$, 1);
select tests.row_count('SV15 [+] an unnamed donor is anonymous', $q$ select 1 from public.social_stock_moves where donor = 'Anonyme' and value_amount = 200 and wish = 'christmas' and receipt_given $q$, 1);
select tests.affects('SV16 [+] money given waits for validation', $q$ select public.social_receive_gift(tests.org('org1'), current_date, 'cash', 'M. Ilunga', null, null, null, null, 60, 'USD', 'schooling', false, 'Marie', 'Don E') $q$, 1);
select tests.row_count('SV17 [+] …', $q$ select 1 from public.social_income where status = 'pending' and source = 'gift' and heading = 'schooling' and donor = 'M. Ilunga' and amount = 60 $q$, 1);
select tests.affects('SV18 [+] an article is added', $q$ select public.social_receive_gift(tests.org('org1'), current_date, 'goods', null, 'Savon', 'pièces', 30, null, null, null, null, false, 'Marie', null) $q$, 1);
select tests.rejects('SV19 [-] never more than the store holds, and nothing leaves by halves', $q$ select public.social_distribute(tests.org('org1'), current_date, null, 'Famille Mbuyi', jsonb_build_array(jsonb_build_object('item', tests.sitem('Riz'), 'quantity', 2), jsonb_build_object('item', tests.sitem('Savon'), 'quantity', 31)), false) $q$, '23514');
select tests.rejects('SV20 [-] one person or one household, not both', $q$ select public.social_distribute(tests.org('org1'), current_date, tests.sben('Maman Kapinga'), 'Famille Mbuyi', jsonb_build_array(jsonb_build_object('item', tests.sitem('Riz'), 'quantity', 2)), false) $q$, '23514');
select tests.affects('SV21 [+] two articles go to a household that is not registered', $q$ select public.social_distribute(tests.org('org1'), current_date, null, 'Famille Mbuyi', jsonb_build_array(jsonb_build_object('item', tests.sitem('Riz'), 'quantity', 2), jsonb_build_object('item', tests.sitem('Savon'), 'quantity', 6)), false) $q$, 1);
select tests.row_count('SV22 [+] … in one delivery', $q$ select 1 from public.social_stock_moves where direction = 'out' and household = 'Famille Mbuyi' and batch = (select batch from public.social_stock_moves where batch is not null limit 1) $q$, 2);
select tests.row_count('SV23 [+] its receipt is signed later', $q$ select 1 where public.social_acknowledge((select batch from public.social_stock_moves where batch is not null limit 1)) = 2 $q$, 1);

select tests.row_count('SV24 [+] the team, nobody has signed yet', $q$ select 1 where jsonb_array_length(public.social_team(tests.org('org1'))) = 5 and not public.social_team(tests.org('org1')) @> '[{"in_person": true}]' $q$, 1);
select tests.affects('SV25 [+] the visitor signs the commitment', $q$ select public.social_commit(tests.org('org1'), tests.person('Member1'), true, null) $q$, 1);
select tests.rejects('SV26 [-] … not for someone else', $q$ select public.social_commit(tests.org('org1'), tests.person('Treas'), true, null) $q$);
select tests.rejects('SV27 [-] … nor withdraws it alone', $q$ select public.social_commit(tests.org('org1'), tests.person('Member1'), false, null) $q$);
select tests.login('delegate');
select tests.affects('SV28 [+] the leader records one signed on paper', $q$ select public.social_commit(tests.org('org1'), tests.person('Treas'), true, current_date - 3) $q$, 1);
select tests.row_count('SV29 [+] …', $q$ select 1 from public.social_commitments where (in_person and signed_on = current_date) or (not in_person and signed_on = current_date - 3) $q$, 2);
select tests.rejects('SV30 [-] nobody outside the team signs', $q$ select public.social_commit(tests.org('org1'), tests.person('Alpha'), true, null) $q$);
select tests.affects('SV31 [+] the leader withdraws one', $q$ select public.social_commit(tests.org('org1'), tests.person('Treas'), false, null) $q$, 1);

select tests.login('outsider');
select tests.row_count('SV32 [-] the finance card is for finance', $q$ select 1 where public.social_totals(tests.org('org1'), 2027) is null $q$, 1);
select tests.login('overseer');
select tests.row_count('SV33 [+] finance sees totals only', $q$ select 1 from (select public.social_totals(tests.org('org1'), 2027) t) x where (t ->> 'balance_usd')::numeric = 1000 and t::text not like '%Kapinga%' $q$, 1);
rollback;
