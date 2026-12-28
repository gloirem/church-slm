-- Assets, upkeep, meters, parts and money asked from finance. Fixtures as in finance_ops.test.sql:
-- b1_admin = branch administrator (facilities.manage in B1), b2_admin the same in B2, delegate = given the logistics role here,
-- outsider = treasurer (finance.view), member1 = a member, org2_admin = another church.
create function tests.asset(p_name text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.gov_assets where name = p_name $$;
create function tests.aplan(p_label text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.asset_plans where label = p_label $$;
create function tests.ainter(p_text text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.asset_interventions where description = p_text $$;
create function tests.apart(p_name text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.asset_parts where name = p_name $$;
grant execute on all functions in schema tests to anon, authenticated;
\echo
\echo == AP. Assets and upkeep
begin;
select tests.finops_setup();
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by) values (tests.org('org1'), tests.uid('delegate'), tests.role('logistics_manager'), 'organization', tests.uid('org1_admin'));
-- b2_admin without the church-wide board role: only his own branch.
delete from public.role_assignments where profile_id = tests.uid('b2_admin') and role_id = tests.role('board_member');
select tests.login('b1_admin');
select tests.affects('AP01 [+] a generator with a meter and its usual jobs', $q$ select public.asset_save(null, tests.branch('B1'), jsonb_build_object('name', 'Groupe test', 'kind', 'energy', 'state', 'new', 'quantity', '1',
  'value', '7000', 'currency', 'USD', 'acquired_on', current_date - 60, 'serial', 'SN-1', 'tank_litres', '40', 'meter_unit', 'h', 'meter_start', '0', 'meter_since', current_date - 60, 'location', 'Temple',
  'plans', jsonb_build_array(jsonb_build_object('label', 'Vidange', 'every', 3, 'unit', 'month')))) $q$, 1);
select tests.row_count('AP02 [+] … numbered PAT-0001, new for logistics, good and in use for governance, with one plan', $q$ select 1 from public.gov_assets a join public.asset_plans p on p.asset_id = a.id
  where a.reference = 'PAT-0001' and a.state = 'new' and a.condition = 'good' and a.status = 'in_use' and a.category = 'equipment' $q$, 1);
select tests.rejects('AP03 [-] a serial number is used once', $q$ select public.asset_save(null, tests.branch('B1'), '{"name": "Autre", "kind": "other", "state": "good", "serial": "sn-1"}') $q$, '23505');
select tests.rejects('AP04 [-] not bought tomorrow', $q$ select public.asset_save(null, tests.branch('B1'), jsonb_build_object('name', 'Autre', 'kind', 'other', 'state', 'good', 'acquired_on', current_date + 1)) $q$, '22023');
select tests.rejects('AP05 [-] not in another branch', $q$ select public.asset_save(null, tests.branch('B2'), '{"name": "Ailleurs", "kind": "other", "state": "good"}') $q$);
select tests.rejects('AP06 [-] nothing is written directly', $q$ update public.gov_assets set lead = 'X' $q$);
select tests.affects('AP07 [+] governance adds an asset to the same register', $q$ select public.gov_asset_save(null, tests.org('org1'), tests.branch('B1'), 'land', 'Parcelle test', null, null, 'owned', null, null, null, null, null, null, 'fair', 'in_use', null, null, null) $q$, 1);
select tests.row_count('AP08 [+] … which logistics reads as a worn building or land', $q$ select 1 from public.gov_assets where name = 'Parcelle test' and kind = 'building' and state = 'worn' and category = 'land' $q$, 1);

-- Meter
select tests.affects('AP09 [+] a first reading', $q$ select public.asset_reading_save(tests.asset('Groupe test'), null, jsonb_build_object('on_date', current_date - 40, 'meter', '30', 'litres', '20', 'litre_price', '1.5', 'checks_done', true)) $q$, 1);
select tests.affects('AP10 [+] a later one', $q$ select public.asset_reading_save(tests.asset('Groupe test'), null, jsonb_build_object('on_date', current_date - 5, 'meter', '100', 'usage', 'service')) $q$, 1);
select tests.rejects('AP11 [-] a meter does not go back', $q$ select public.asset_reading_save(tests.asset('Groupe test'), null, jsonb_build_object('on_date', current_date - 4, 'meter', '90')) $q$, '22023');
select tests.rejects('AP12 [-] … nor pass the next reading', $q$ select public.asset_reading_save(tests.asset('Groupe test'), null, jsonb_build_object('on_date', current_date - 20, 'meter', '120')) $q$, '22023');
select tests.rejects('AP13 [-] no more than 24 hours a day', $q$ select public.asset_reading_save(tests.asset('Groupe test'), null, jsonb_build_object('on_date', current_date - 4, 'meter', '160')) $q$, '22023');
select tests.rejects('AP14 [-] no more than the tank holds', $q$ select public.asset_reading_save(tests.asset('Groupe test'), null, jsonb_build_object('on_date', current_date - 4, 'meter', '101', 'litres', '41')) $q$, '22023');
select tests.rejects('AP15 [-] no reading without a meter', $q$ select public.asset_reading_save(tests.asset('Parcelle test'), null, jsonb_build_object('on_date', current_date, 'meter', '1')) $q$, '22023');

-- Plans, parts, interventions
select tests.affects('AP16 [+] a first oil change at 50 h', $q$ select public.asset_plan_save(tests.asset('Groupe test'), null, '{"label": "Rodage", "every_meter": "50", "once": true, "checklist": ["Huile", " ", "Filtre"], "cost": "60"}') $q$, 1);
select tests.row_count('AP17 [+] … with two points to check', $q$ select 1 from public.asset_plans where label = 'Rodage' and cardinality(checklist) = 2 and once $q$, 1);
select tests.rejects('AP18 [-] a plan needs a rhythm', $q$ select public.asset_plan_save(tests.asset('Groupe test'), null, '{"label": "Rien"}') $q$, '23514');
select tests.affects('AP19 [+] a part in stock', $q$ select public.asset_part_save(null, tests.branch('B1'), '{"name": "Filtre à huile", "quantity": "2", "minimum": "1", "price": "8"}') $q$, 1);
select tests.affects('AP20 [+] the job is done with one filter', $q$ select public.asset_intervention_save(tests.asset('Groupe test'), null, jsonb_build_object('kind', 'preventive', 'status', 'done', 'on_date', current_date, 'description', 'Rodage fait', 'plan_id', tests.aplan('Rodage'),
  'meter', '104', 'checks', '[0, 1]'::jsonb, 'parts', jsonb_build_array(jsonb_build_object('id', tests.apart('Filtre à huile'), 'quantity', 1)))) $q$, 1);
select tests.row_count('AP21 [+] … the plan is closed at 104 h, one filter is left', $q$ select 1 from public.asset_plans p, public.asset_parts x where p.label = 'Rodage' and p.last_meter = 104 and p.done_on = current_date and x.name = 'Filtre à huile' and x.quantity = 1 $q$, 1);
select tests.rejects('AP22 [-] no more parts than in stock', $q$ select public.asset_intervention_save(tests.asset('Groupe test'), null, jsonb_build_object('kind', 'preventive', 'status', 'done', 'on_date', current_date, 'description', 'Trop',
  'parts', jsonb_build_array(jsonb_build_object('id', tests.apart('Filtre à huile'), 'quantity', 5)))) $q$, '23514');
select tests.affects('AP23 [+] a repair opens', $q$ select public.asset_intervention_save(tests.asset('Groupe test'), null, jsonb_build_object('kind', 'repair', 'status', 'ongoing', 'on_date', current_date, 'description', 'Régulateur', 'cost', '120')) $q$, 1);
select tests.row_count('AP24 [+] … the generator is broken, for governance too', $q$ select 1 from public.gov_assets where name = 'Groupe test' and state = 'broken' and status = 'under_repair' $q$, 1);
select tests.affects('AP25 [+] … it ends', $q$ select public.asset_intervention_save(tests.asset('Groupe test'), tests.ainter('Régulateur'), jsonb_build_object('kind', 'repair', 'status', 'done', 'on_date', current_date, 'description', 'Régulateur', 'cost', '120', 'repaired', true)) $q$, 1);
select tests.row_count('AP26 [+] … and it works again', $q$ select 1 from public.gov_assets where name = 'Groupe test' and state = 'good' and status = 'in_use' $q$, 1);
select tests.affects('AP27 [+] an intervention entered by mistake is removed', $q$ select public.asset_intervention_remove(tests.ainter('Rodage fait')) $q$, 1);
select tests.row_count('AP28 [+] … its filter returns to the stock', $q$ select 1 from public.asset_parts where name = 'Filtre à huile' and quantity = 2 $q$, 1);

-- Money
select tests.affects('AP29 [+] the branch prepares a need', $q$ select public.asset_need_save(tests.branch('B1'), jsonb_build_object('need_key', 'intervention:' || tests.ainter('Régulateur'), 'source', 'intervention', 'asset_id', tests.asset('Groupe test'), 'subject', 'Maintenance · Réparation', 'amount', '120', 'justification', 'Remplacement du régulateur')) $q$, 1);
select tests.rejects('AP30 [-] … but does not send it', $q$ select public.asset_need_send(tests.branch('B1'), jsonb_build_object('need_key', 'intervention:' || tests.ainter('Régulateur'), 'source', 'intervention', 'subject', 'X', 'amount', '1'), tests.account('Caisse test')) $q$);
select tests.login('delegate');
select tests.affects('AP31 [+] the logistics manager sends it to finance', $q$ select public.asset_need_send(tests.branch('B1'), jsonb_build_object('need_key', 'intervention:' || tests.ainter('Régulateur'), 'source', 'intervention', 'asset_id', tests.asset('Groupe test'), 'subject', 'Maintenance · Réparation', 'amount', '120', 'justification', 'Remplacement du régulateur'), tests.account('Caisse test')) $q$, 1);
select tests.row_count('AP32 [+] … in the usual circuit, and its state is shown', $q$ select 1 from public.asset_needs_state(tests.org('org1')) where status = 'in_progress' and step_code = 0 and reference like 'DD-%' $q$, 1);
select tests.rejects('AP33 [-] not twice', $q$ select public.asset_need_send(tests.branch('B1'), jsonb_build_object('need_key', 'intervention:' || tests.ainter('Régulateur'), 'source', 'intervention', 'subject', 'Maintenance', 'amount', '120', 'justification', 'Remplacement du régulateur'), tests.account('Caisse test')) $q$, '23514');
select tests.affects('AP34 [+] another need is set aside with its reason', $q$ select public.asset_need_set_aside(tests.branch('B1'), '{"need_key": "fuel:x:2027-01", "source": "fuel", "subject": "Carburant"}', 'Payé autrement') $q$, 1);
select tests.rejects('AP35 [-] a paid repair is cancelled, not deleted', $q$ select public.asset_intervention_remove(tests.ainter('Régulateur')) $q$, '23514');
select tests.rejects('AP36 [-] an asset with a history is not deleted', $q$ select public.asset_remove(tests.asset('Groupe test')) $q$, '23514');
select tests.affects('AP37 [+] one without is', $q$ select public.asset_remove(tests.asset('Parcelle test')) $q$, 1);
select tests.affects('AP38 [+] a photo', $q$ select public.asset_photo_save(tests.asset('Groupe test'), 'data:image/jpeg;base64,AAAA') $q$, 1);

-- Who sees what
select tests.login('overseer');
select tests.row_count('AP39 [+] the pastor sees the register', $q$ select 1 from public.gov_assets where name = 'Groupe test' $q$, 1);
select tests.affects('AP40 [+] … and reports a breakdown', $q$ select public.asset_report_breakdown(tests.asset('Groupe test'), 'Ne démarre plus') $q$, 1);
select tests.row_count('AP41 [+] … the generator is broken again', $q$ select 1 from public.gov_assets where name = 'Groupe test' and state = 'broken' $q$, 1);
select tests.rejects('AP42 [-] … but does not edit it', $q$ select public.asset_plan_remove(tests.aplan('Vidange')) $q$);
select tests.row_count('AP43 [+] … and, as he reads finance, sees the logistics box', $q$ select 1 from public.asset_fund_requests $q$, 2);
select tests.login('b2_admin');
select tests.sees_nothing('AP44 [-] another branch sees nothing', $q$ select 1 from public.gov_assets union all select 1 from public.asset_plans union all select 1 from public.asset_parts union all select 1 from public.asset_readings $q$);
select tests.rejects('AP45 [-] … and changes nothing', $q$ select public.asset_part_remove(tests.apart('Filtre à huile')) $q$);
select tests.login('member1');
select tests.sees_nothing('AP46 [-] a member sees nothing', $q$ select 1 from public.gov_assets union all select 1 from public.asset_interventions union all select 1 from public.asset_photos union all select 1 from public.asset_parts_used $q$);
select tests.rejects('AP47 [-] … and reports nothing', $q$ select public.asset_report_breakdown(tests.asset('Groupe test'), 'Essai') $q$);
select tests.login('org2_admin');
select tests.sees_nothing('AP48 [-] another church sees nothing', $q$ select 1 from public.gov_assets where organization_id = tests.org('org1') union all select 1 from public.asset_needs_state(tests.org('org1')) $q$);
select tests.anon();
select tests.rejects('AP49 [-] a visitor reads nothing', $q$ select 1 from public.asset_plans $q$);
rollback;
