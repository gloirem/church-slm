-- EYANO Church OS · Social department.
-- Team of the ministry "Social test": delegate = leader, b1_admin = assistant, outsider = secretary,
-- invitee = social treasurer, member1 = member (visitor). overseer = senior pastor (social.view, social.approve).
-- org1_admin = organisation administrator: sets the department up, reads no case.

create function tests.social_setup() returns void language plpgsql as $fn$
declare m uuid;
begin
  insert into public.persons (organization_id, primary_branch_id, profile_id, person_type, first_name, last_name) values
    (tests.org('org1'), tests.branch('B1'), tests.uid('delegate'), 'member', 'Test', 'Leader'),
    (tests.org('org1'), tests.branch('B1'), tests.uid('b1_admin'), 'member', 'Test', 'Assist'),
    (tests.org('org1'), tests.branch('B1'), tests.uid('outsider'), 'member', 'Test', 'Secret'),
    (tests.org('org1'), tests.branch('B1'), tests.uid('invitee'), 'member', 'Test', 'Treas'),
    (tests.org('org1'), tests.branch('B1'), tests.uid('overseer'), 'member', 'Test', 'Pastor');
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, granted_by) values
    (tests.org('org1'), tests.uid('overseer'), tests.role('senior_pastor'), 'organization', tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('outsider'), tests.role('member'), 'organization', tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('invitee'), tests.role('member'), 'organization', tests.uid('org1_admin'));
  insert into public.ministries (organization_id, code, name) values (tests.org('org1'), 'social_t', 'Social test') returning id into m;
  insert into public.ministry_members (organization_id, ministry_id, person_id, role) values
    (tests.org('org1'), m, tests.person('Leader'), 'leader'), (tests.org('org1'), m, tests.person('Assist'), 'assistant'),
    (tests.org('org1'), m, tests.person('Secret'), 'secretary'), (tests.org('org1'), m, tests.person('Treas'), 'treasurer'),
    (tests.org('org1'), m, tests.person('Member1'), 'member');
  insert into public.fin_accounts (organization_id, branch_id, name, kind) values (tests.org('org1'), tests.branch('B1'), 'Fonds social test', 'cash');
  insert into public.fin_exchange_rates (organization_id, effective_on, cdf_per_usd) values (tests.org('org1'), current_date - 400, 2300);
  insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, status)
  select tests.org('org1'), tests.branch('B1'), id, greatest(current_date - 5, date_trunc('year', current_date)::date), 'in', 'USD', 1000, 'Offrande sociale', 'validated' from public.fin_accounts where name = 'Fonds social test';
end $fn$;
create function tests.sfund() returns uuid language sql stable security definer set search_path = '' as $$ select id from public.fin_accounts where name = 'Fonds social test' $$;
create function tests.sministry() returns uuid language sql stable security definer set search_path = '' as $$ select id from public.ministries where code = 'social_t' $$;
create function tests.sben(p_name text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.social_beneficiaries where full_name = p_name $$;
create function tests.scase(p_summary text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.social_cases where summary = p_summary $$;
create function tests.said(p_desc text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.social_aids where description = p_desc $$;
create function tests.saudit_has(p_table text, p_key text) returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from public.audit_logs where table_name = p_table and (new_values ? p_key or old_values ? p_key) $$;
-- Ready to work: set up, one beneficiary and one assessed case.
create function tests.social_ready() returns void language plpgsql as $fn$
begin
  perform tests.social_setup();
  perform tests.login('org1_admin');
  perform public.social_setup(tests.org('org1'), tests.sministry(), tests.sfund());
  perform tests.login('member1');
  insert into public.social_beneficiaries (organization_id, full_name, category) values (tests.org('org1'), 'Maman Kapinga', 'A');
  insert into public.social_cases (organization_id, beneficiary_id, type, summary) values (tests.org('org1'), tests.sben('Maman Kapinga'), 'medical', 'Soins urgents pour son fils');
  insert into public.social_assessments (organization_id, case_id, scores) values (tests.org('org1'), tests.scase('Soins urgents pour son fils'), '{2,2,1,3,2,1,2,2,3}');
end $fn$;
create function tests.sexec(p_sql text) returns void language plpgsql security definer set search_path = '' as $$ begin execute p_sql; end $$;
create function tests.sbalance() returns numeric language sql stable security definer set search_path = '' as $$ select app.fin_balance(tests.sfund(), 'USD') $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == SA. Set-up, settings, import
begin;
select tests.social_setup();
select tests.login('member1');
select tests.rejects('SA01 [-] a member does not set up the social department', $q$ select public.social_setup(tests.org('org1'), tests.sministry(), tests.sfund()) $q$);
select tests.login('b1_admin');
select tests.rejects('SA02 [-] a branch administrator does not either', $q$ select public.social_setup(tests.org('org1'), tests.sministry(), tests.sfund()) $q$);
select tests.login('org1_admin');
select tests.affects('SA03 [+] the administrator names the department and its fund account', $q$ select public.social_setup(tests.org('org1'), tests.sministry(), tests.sfund()) $q$, 1);
select tests.row_count('SA04 [+] … with the settings of the church''s tool by default', $q$ select 1 from public.social_settings where threshold_usd = 300 and threshold_cdf = 690000 and max_urgent_per_year = 2 and (fund_split ->> 'medical')::int = 29 $q$, 1);
select tests.row_count('SA05 [-] … and gets no dashboard (cases are the team''s)', $q$ select 1 where public.social_dashboard(tests.org('org1'), 2027) is null $q$, 1);
select tests.login('outsider');
select tests.rejects('SA06 [-] the secretary does not import the settings', $q$ select public.social_import(tests.org('org1'), '{}') $q$);
select tests.login('delegate');
select tests.row_count('SA07 [+] the leader imports the file: settings, 2027 budget, recurring needs',
  $q$ select 1 where public.social_import(tests.org('org1'), '{"seuils": {"USD": [250], "CDF": [600000]}, "plancher": 400, "maxUrg": 3, "bareme": {"membre": 300, "conjoint": 250, "parent": 150},
        "rep": {"deces": 20, "medical": 30, "scolaire": 10, "autres": 30, "noel": 0, "reserve": 5, "fonct": 5},
        "budgets": {"2027": {"total": 15000, "taux": 2300, "source": "Finances", "env": {"deces": 1900, "medical": 2200},
          "rec": [{"label": "Assistance mensuelle", "poste": "autres", "devise": "CDF", "montant": 180000, "mois": ["01", "02"], "jour": 10},
                  {"label": "Soins des malades", "poste": "medical", "devise": "USD", "montant": 60, "mois": ["03"], "jour": 15}]}},
        "benef": [], "dossiers": []}') ->> 'recurring' = '2' $q$, 1);
select tests.row_count('SA08 [+] … settings and budget are in place', $q$ select 1 from public.social_settings s, public.social_budgets b
  where s.threshold_usd = 250 and s.max_urgent_per_year = 3 and (s.fund_split ->> 'bereavement')::int = 20 and b.year = 2027 and b.total_usd = 15000 and (b.envelopes ->> 'medical')::numeric = 2200 $q$, 1);
select tests.row_count('SA09 [+] importing twice adds nothing', $q$ select 1 where public.social_import(tests.org('org1'), '{"budgets": {"2027": {"total": 15000, "rec": [{"label": "Assistance mensuelle", "poste": "autres", "devise": "CDF", "montant": 180000, "mois": ["01"]}]}}}') ->> 'recurring' = '0' $q$, 1);
select tests.rejects('SA10 [-] the fund split must total 100 %', $q$ select public.social_save_settings(tests.org('org1'), 300, 690000, 300, 2, '{}', '{"bereavement": 50, "medical": 60, "schooling": 0, "other": 0, "christmas": 0, "reserve": 0, "operations": 0}') $q$, '23514');
select tests.login('member1');
select tests.rejects('SA11 [-] a member does not change the settings', $q$ select public.social_save_settings(tests.org('org1'), 300, 690000, 300, 2, '{}', '{"bereavement": 19, "medical": 29, "schooling": 9, "other": 33, "christmas": 0, "reserve": 5, "operations": 5}') $q$);
rollback;

\echo
\echo == SB. Requests and confidentiality
begin;
select tests.social_setup();
select tests.login('org1_admin');
select public.social_setup(tests.org('org1'), tests.sministry(), tests.sfund());
select tests.login('member1');
select tests.affects('SB01 [+] a member of the team records a beneficiary', $q$ insert into public.social_beneficiaries (organization_id, full_name, category, phone) values (tests.org('org1'), 'Maman Kapinga', 'A', '+243 000') $q$, 1);
select tests.affects('SB02 [+] … and a request for help', $q$ insert into public.social_cases (organization_id, beneficiary_id, type, priority, summary, status) values (tests.org('org1'), tests.sben('Maman Kapinga'), 'medical', 'P2', 'Soins urgents pour son fils', 'paid') $q$, 1);
select tests.row_count('SB03 [+] … numbered, registered whatever was sent, with its deadline', $q$ select 1 from public.social_cases where number like 'DOS-%-001' and status = 'registered' and respond_by = opened_on + 3 $q$, 1);
select tests.row_count('SB04 [+] … and its history begins', $q$ select 1 from public.social_case_events where action = 'registered' $q$, 1);
select tests.login('invitee');
select tests.rejects('SB05 [-] the social treasurer does not record requests', $q$ insert into public.social_cases (organization_id, beneficiary_id, type, summary) values (tests.org('org1'), tests.sben('Maman Kapinga'), 'urgent', 'Autre demande x') $q$);
select tests.row_count('SB06 [+] … but the treasurer, being in the team, reads the case', $q$ select 1 from public.social_cases $q$, 1);
select tests.login('overseer');
select tests.row_count('SB07 [+] the senior pastor reads the case and the beneficiary', $q$ select 1 from public.social_cases union all select 1 from public.social_beneficiaries $q$, 2);
select tests.login('org1_admin');
select tests.sees_nothing('SB08 [-] the organisation administrator reads no case, beneficiary or history', $q$ select 1 from public.social_cases union all select 1 from public.social_beneficiaries union all select 1 from public.social_case_events $q$);
select tests.login('b2_admin');
select tests.sees_nothing('SB09 [-] another branch''s administrator reads nothing', $q$ select 1 from public.social_cases union all select 1 from public.social_beneficiaries $q$);
select tests.login('org2_admin');
select tests.sees_nothing('SB10 [-] another church reads nothing', $q$ select 1 from public.social_cases union all select 1 from public.social_settings $q$);
select tests.anon();
select tests.sees_nothing('SB11 [-] anon reads nothing', $q$ select 1 from public.social_cases $q$);
select tests.login('member1');
select tests.affects('SB12 [-] a member does not edit a case', $q$ update public.social_cases set summary = 'Changé par un membre' $q$, 0);
select tests.login('delegate');
select tests.rejects('SB13 [-] the leader does not change a case''s state by hand', $q$ update public.social_cases set status = 'closed' $q$);
select tests.affects('SB14 [+] … but corrects its description', $q$ update public.social_cases set summary = 'Soins urgents pour son fils (corrigé)' $q$, 1);
select tests.row_count('SB15 [+] names, phones and situations stay out of the audit log', $q$ select 1 where tests.saudit_has('social_beneficiaries', 'full_name') = 0 and tests.saudit_has('social_beneficiaries', 'phone') = 0 and tests.saudit_has('social_cases', 'summary') = 0 and tests.saudit_has('social_cases', 'status') > 0 $q$, 1);
rollback;

\echo
\echo == SC. Assessment, decision up to the threshold, payment, countersignature, finance
begin;
select tests.social_ready();
select tests.row_count('SC01 [+] the visit''s grid gives 18/27, a high need, and the case is assessed', $q$ select 1 from public.social_assessments a join public.social_cases c on c.id = a.case_id where a.total = 18 and a.level = 'high' and c.status = 'assessed' $q$, 1);
select tests.rejects('SC02 [-] a grid has nine criteria', $q$ insert into public.social_assessments (organization_id, case_id, scores) values (tests.org('org1'), tests.scase('Soins urgents pour son fils'), '{1,1,1}') $q$, '23514');
select tests.rejects('SC03 [-] … each scored 0 to 3', $q$ insert into public.social_assessments (organization_id, case_id, scores) values (tests.org('org1'), tests.scase('Soins urgents pour son fils'), '{1,1,1,1,1,1,1,1,4}') $q$, '23514');
select tests.rejects('SC04 [-] a member does not set the priority', $q$ select public.social_qualify(tests.scase('Soins urgents pour son fils'), 'P1') $q$);
select tests.rejects('SC05 [-] … nor decide an aid', $q$ select public.social_propose_aid(tests.scase('Soins urgents pour son fils'), 'cash', 'medical', 'USD', 100, 'provider', 'Ordonnance x') $q$);
select tests.login('outsider');
select tests.rejects('SC06 [-] the secretary does not assess', $q$ insert into public.social_assessments (organization_id, case_id, scores) values (tests.org('org1'), tests.scase('Soins urgents pour son fils'), '{1,1,1,1,1,1,1,1,1}') $q$);
select tests.login('delegate');
select tests.affects('SC07 [+] the leader sets the priority to P1: answer within a day', $q$ select public.social_qualify(tests.scase('Soins urgents pour son fils'), 'P1') $q$, 1);
select tests.row_count('SC08 [+] …', $q$ select 1 from public.social_cases where priority = 'P1' and respond_by = opened_on + 1 $q$, 1);
select tests.login('b1_admin');
select tests.affects('SC09 [+] the assistant grants 100 USD, under the threshold: no pastor needed', $q$ select public.social_propose_aid(tests.scase('Soins urgents pour son fils'), 'cash', 'medical', 'USD', 100, 'provider', 'Ordonnance pharmacie') $q$, 1);
select tests.row_count('SC10 [+] …', $q$ select 1 from public.social_aids a join public.social_cases c on c.id = a.case_id where a.status = 'granted' and not a.needs_pastor and a.number like 'AID-%-001' and c.status = 'granted' $q$, 1);
select tests.rejects('SC11 [-] one aid at a time on a case', $q$ select public.social_propose_aid(tests.scase('Soins urgents pour son fils'), 'cash', 'medical', 'USD', 20, 'cash', 'Deuxième aide') $q$, '23514');
select tests.rejects('SC12 [-] a leader does not pay', $q$ select public.social_pay_aid(tests.said('Ordonnance pharmacie'), current_date, 'provider', 'Reçu 1') $q$);
select tests.login('invitee');
select tests.rejects('SC13 [-] the treasurer does not date a payment in the future', $q$ select public.social_pay_aid(tests.said('Ordonnance pharmacie'), current_date + 2, 'provider', 'Reçu 1') $q$, '23514');
select tests.affects('SC14 [+] the treasurer pays', $q$ select public.social_pay_aid(tests.said('Ordonnance pharmacie'), current_date, 'provider', 'Reçu 1') $q$, 1);
select tests.rejects('SC15 [-] … and does not countersign', $q$ select public.social_cosign_aid(tests.said('Ordonnance pharmacie')) $q$);
select tests.login('delegate');
select tests.affects('SC16 [+] the leader countersigns', $q$ select public.social_cosign_aid(tests.said('Ordonnance pharmacie')) $q$, 1);
select tests.login('org1_admin');
select tests.row_count('SC17 [+] finance sees a validated social expense of 100 USD with the aid''s number and no name',
  $q$ select 1 from public.fin_entries where account_id = tests.sfund() and direction = 'out' and amount = 100 and status = 'validated' and rubric = 'social'
      and note like 'Aide sociale AID-%' and note not like '%Kapinga%' and coalesce(item_label, '') not like '%Kapinga%' $q$, 1);
select tests.row_count('SC18 [+] … and the fund holds 900 USD', $q$ select 1 where tests.sbalance() = 900 $q$, 1);
select tests.sees_nothing('SC19 [-] … but not the aid itself', $q$ select 1 from public.social_aids $q$);
select tests.login('member1');
select tests.row_count('SC20 [+] the case is in follow-up, with a visit due in 30 days', $q$ select 1 from public.social_cases c join public.social_followups f on f.case_id = c.id where c.status = 'follow_up' and f.due_on = c.follow_up_on and f.due_on = current_date + 30 $q$, 1);
select tests.affects('SC21 [+] a member records the follow-up visit', $q$ update public.social_followups set done_on = current_date, note = 'Va mieux' $q$, 1);
select tests.row_count('SC21b [+] … signed with their own name', $q$ select 1 from public.social_followups where done_by_name is not null $q$, 1);
select tests.rejects('SC21c [-] … and not rewritten', $q$ update public.social_followups set done_on = current_date - 3 $q$);
select tests.login('delegate');
select tests.row_count('SC22 [+] the dashboard shows the fund and the spending', $q$ select 1 from (select public.social_dashboard(tests.org('org1'), extract(year from current_date)::int) d) x
  where (x.d ->> 'balance_usd')::numeric = 900 and (x.d #>> '{spent,medical,usd}')::numeric = 100 and (x.d ->> 'income_usd')::numeric = 1000 and x.d -> 'my_roles' ? 'leader' $q$, 1);
rollback;

\echo
\echo == SD. Above the threshold, team members, emergency limit: the senior pastor approves
begin;
select tests.social_ready();
select tests.login('delegate');
insert into public.social_assessments (organization_id, case_id, scores) values (tests.org('org1'), tests.scase('Soins urgents pour son fils'), '{3,3,3,3,3,3,3,3,3}');
select tests.rejects('SD01 [-] whoever assessed a case does not decide on it', $q$ select public.social_propose_aid(tests.scase('Soins urgents pour son fils'), 'cash', 'medical', 'USD', 500, 'provider', 'Opération') $q$);
select tests.login('b1_admin');
select tests.affects('SD02 [+] the assistant proposes 500 USD, above the threshold', $q$ select public.social_propose_aid(tests.scase('Soins urgents pour son fils'), 'cash', 'medical', 'USD', 500, 'provider', 'Opération') $q$, 1);
select tests.row_count('SD03 [+] … it waits for the senior pastor', $q$ select 1 from public.social_aids a join public.social_cases c on c.id = a.case_id where a.status = 'awaiting_pastor' and a.needs_pastor and c.status = 'in_decision' $q$, 1);
select tests.rejects('SD04 [-] the assistant does not approve it', $q$ select public.social_pastor_decision(tests.said('Opération'), true, null) $q$);
select tests.login('invitee');
select tests.rejects('SD05 [-] it cannot be paid yet', $q$ select public.social_pay_aid(tests.said('Opération'), current_date, 'provider', null) $q$, '23514');
select tests.login('overseer');
select tests.row_count('SD06 [+] the senior pastor sees it in the dashboard', $q$ select 1 where (public.social_dashboard(tests.org('org1'), 2027) ->> 'aids_awaiting_pastor')::int = 1 and (public.social_dashboard(tests.org('org1'), 2027) ->> 'can_approve')::boolean $q$, 1);
select tests.affects('SD07 [+] … and approves', $q$ select public.social_pastor_decision(tests.said('Opération'), true, 'Accordé') $q$, 1);
select tests.row_count('SD08 [+] …', $q$ select 1 from public.social_aids a join public.social_cases c on c.id = a.case_id where a.status = 'granted' and a.pastor_by_name is not null and c.status = 'granted' $q$, 1);
select tests.login('b1_admin');
select tests.affects('SD09 [+] a leader cancels a granted aid, with a reason', $q$ select public.social_cancel_aid(tests.said('Opération'), 'Pris en charge par la famille') $q$, 1);
select tests.login('member1');
insert into public.social_beneficiaries (organization_id, full_name, team_member) values (tests.org('org1'), 'Frère du département', true);
insert into public.social_cases (organization_id, beneficiary_id, type, summary) values (tests.org('org1'), tests.sben('Frère du département'), 'urgent', 'Loyer impayé du frère');
select tests.login('b1_admin');
select tests.affects('SD10 [+] aid to a member of the team, even small, goes to the pastor', $q$ select public.social_propose_aid(tests.scase('Loyer impayé du frère'), 'cash', 'other', 'USD', 50, 'cash', 'Loyer') $q$, 1);
select tests.row_count('SD11 [+] …', $q$ select 1 from public.social_aids where description = 'Loyer' and status = 'awaiting_pastor' $q$, 1);
select tests.login('overseer');
select tests.rejects('SD12 [-] a refusal gives its reason', $q$ select public.social_pastor_decision(tests.said('Loyer'), false, ' ') $q$, '23514');
select tests.affects('SD13 [+] the pastor refuses, with a reason', $q$ select public.social_pastor_decision(tests.said('Loyer'), false, 'Voir avec la famille') $q$, 1);
select tests.row_count('SD14 [+] … the case goes back to be decided again', $q$ select 1 from public.social_cases where summary = 'Loyer impayé du frère' and status = 'assessed' $q$, 1);
select tests.login('member1');
insert into public.social_beneficiaries (organization_id, full_name) values (tests.org('org1'), 'Veuve Mujinga');
insert into public.social_cases (organization_id, beneficiary_id, type, summary) values (tests.org('org1'), tests.sben('Veuve Mujinga'), 'urgent', 'Urgence nourriture');
select tests.sexec('update public.social_settings set max_urgent_per_year = 0');
select tests.login('b1_admin');
select tests.affects('SD15 [+] beyond the yearly limit of emergency aid, the pastor approves too', $q$ select public.social_propose_aid(tests.scase('Urgence nourriture'), 'cash', 'other', 'USD', 20, 'cash', 'Vivres') $q$, 1);
select tests.row_count('SD16 [+] …', $q$ select 1 from public.social_aids where description = 'Vivres' and status = 'awaiting_pastor' $q$, 1);
select tests.login('overseer');
select public.social_pastor_decision(tests.said('Vivres'), true, null);
select tests.sexec('update public.social_aids set amount = 5000 where description = ''Vivres''');
select tests.login('invitee');
select tests.rejects('SD17 [-] the treasurer cannot pay more than the fund holds', $q$ select public.social_pay_aid(tests.said('Vivres'), current_date, 'cash', null) $q$, 'P0001');
rollback;

\echo
\echo == SE. Deferring, referring, closing
begin;
select tests.social_ready();
select tests.login('delegate');
select tests.rejects('SE01 [-] deferring a case gives the reason', $q$ select public.social_set_status(tests.scase('Soins urgents pour son fils'), 'deferred', '') $q$, '23514');
select tests.affects('SE02 [+] the leader defers it for a missing prescription', $q$ select public.social_set_status(tests.scase('Soins urgents pour son fils'), 'deferred', 'Ordonnance manquante') $q$, 1);
select tests.rejects('SE03 [-] referring needs a partner', $q$ select public.social_set_status(tests.scase('Soins urgents pour son fils'), 'referred', 'Hôpital') $q$, '23514');
select tests.login('outsider');
select tests.affects('SE04 [+] the secretary records a partner', $q$ insert into public.social_partners (organization_id, name, kind) values (tests.org('org1'), 'Centre de santé test', 'health') $q$, 1);
select tests.login('delegate');
select tests.affects('SE05 [+] the leader refers the case to it', $q$ select public.social_set_status(tests.scase('Soins urgents pour son fils'), 'referred', 'Prise en charge', (select id from public.social_partners)) $q$, 1);
select tests.row_count('SE06 [+] … the case is closed that day', $q$ select 1 from public.social_cases where status = 'referred' and closed_on = current_date and partner_id is not null $q$, 1);
select tests.rejects('SE07 [-] a closed case is not reopened by hand', $q$ select public.social_set_status(tests.scase('Soins urgents pour son fils'), 'follow_up', null) $q$, '23514');
select tests.login('member1');
select tests.rejects('SE08 [-] … nor assessed again', $q$ insert into public.social_assessments (organization_id, case_id, scores) values (tests.org('org1'), tests.scase('Soins urgents pour son fils'), '{1,1,1,1,1,1,1,1,1}') $q$);
select tests.row_count('SE09 [+] the history tells the whole story', $q$ select 1 from public.social_case_events where action in ('registered', 'assessed', 'deferred', 'referred') $q$, 4);
select tests.rejects('SE10 [-] the history is not rewritten', $q$ update public.social_case_events set note = 'x' $q$);
rollback;

\echo
\echo == SF. Disbursements without a case (recurring needs)
begin;
select tests.social_ready();
select tests.login('delegate');
select public.social_import(tests.org('org1'), '{"budgets": {"2027": {"total": 100, "rec": [{"label": "Visites", "poste": "fonct", "devise": "USD", "montant": 30, "mois": ["01"]}]}}}');
select tests.login('member1');
select tests.rejects('SF01 [-] a member does not record a disbursement', $q$ select public.social_record_disbursement(tests.org('org1'), null, null, 'operations', 'USD', 30, 'Déplacements', 'cash', current_date, null) $q$);
select tests.login('invitee');
select tests.affects('SF02 [+] the treasurer records the month''s visit costs', $q$ select public.social_record_disbursement(tests.org('org1'), (select id from public.social_recurring), null, 'operations', 'USD', 30, 'Déplacements', 'cash', current_date, 'Reçu 9') $q$, 1);
select tests.row_count('SF03 [+] … paid, waiting for a countersignature, not yet in finance', $q$ select 1 from public.social_aids where description = 'Déplacements' and status = 'paid' and fin_entry_id is null $q$, 1);
select tests.login('b1_admin');
select tests.affects('SF04 [+] the assistant countersigns', $q$ select public.social_cosign_aid(tests.said('Déplacements')) $q$, 1);
select tests.row_count('SF05 [+] … it is in the finance journal', $q$ select 1 from public.social_aids a where a.description = 'Déplacements' and a.status = 'countersigned' and a.fin_entry_id is not null $q$, 1);
select tests.login('delegate');
select tests.affects('SF06 [-] a recurring need in use is not deleted', $q$ delete from public.social_recurring where label = 'Visites' $q$, 0);
rollback;

\echo
\echo == SG. Registers and the in-kind store
begin;
select tests.social_ready();
select tests.login('outsider');
select tests.affects('SG01 [+] the secretary adds a widow to the register', $q$ insert into public.social_register_entries (organization_id, register, beneficiary_id, review_on) values (tests.org('org1'), 'widow', tests.sben('Maman Kapinga'), current_date + 180) $q$, 1);
select tests.rejects('SG02 [-] … once', $q$ insert into public.social_register_entries (organization_id, register, beneficiary_id) values (tests.org('org1'), 'widow', tests.sben('Maman Kapinga')) $q$, '23505');
select tests.rejects('SG03 [-] leaving a register gives the reason', $q$ update public.social_register_entries set ended_on = current_date $q$, '23514');
select tests.affects('SG04 [+] …', $q$ update public.social_register_entries set ended_on = current_date, exit_reason = 'improved' $q$, 1);
select tests.login('member1');
select tests.rejects('SG05 [-] a member does not keep the registers', $q$ insert into public.social_register_entries (organization_id, register, beneficiary_id) values (tests.org('org1'), 'orphan', tests.sben('Maman Kapinga')) $q$);
select tests.affects('SG06 [+] a member records a gift of rice', $q$ with i as (insert into public.social_stock_items (organization_id, name, unit) values (tests.org('org1'), 'Riz', 'sac') returning id)
  insert into public.social_stock_moves (organization_id, item_id, direction, quantity, donor) select tests.org('org1'), id, 'in', 10, 'Un donateur' from i $q$, 1);
select tests.rejects('SG07 [-] the store does not give more than it holds', $q$ insert into public.social_stock_moves (organization_id, item_id, direction, quantity, beneficiary_id) select tests.org('org1'), id, 'out', 12, tests.sben('Maman Kapinga') from public.social_stock_items $q$, '23514');
select tests.affects('SG08 [+] … 4 bags handed over against a receipt', $q$ insert into public.social_stock_moves (organization_id, item_id, direction, quantity, beneficiary_id, acknowledged) select tests.org('org1'), id, 'out', 4, tests.sben('Maman Kapinga'), true from public.social_stock_items $q$, 1);
select tests.rejects('SG09 [-] store movements are not rewritten', $q$ update public.social_stock_moves set quantity = 1 $q$);
select tests.login('org1_admin');
select tests.sees_nothing('SG10 [-] the administrator reads neither registers nor the store', $q$ select 1 from public.social_register_entries union all select 1 from public.social_stock_moves $q$);
rollback;

\echo
\echo == SH. Roles, schedule, reviews, audit, steps, on-call, statement, report
begin;
select tests.social_ready();
select tests.owner();
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type) values
  (tests.org('org1'), tests.uid('b2_admin'), tests.role('social_lead'), 'organization');
select tests.login('b2_admin');
select tests.row_count('SH01 [+] the role alone opens the department, without a member record', $q$ select 1 from public.social_cases $q$, 1);
select tests.affects('SH02 [+] … and leads it: a recurring need', $q$ insert into public.social_recurring (organization_id, year, label, heading, currency, amount, months, day)
  values (tests.org('org1'), extract(year from current_date)::integer, 'Assistance du mois', 'other', 'USD', 40, array[extract(month from current_date)::smallint], 1) $q$, 1);
select tests.rejects('SH03 [-] … but does not pay', $q$ select public.social_record_disbursement(tests.org('org1'), (select id from public.social_recurring where label = 'Assistance du mois'), null, 'other', 'USD', 40, 'Aide', 'cash', current_date, null, date_trunc('month', current_date)::date) $q$);
select tests.login('org2_admin');
select tests.sees_nothing('SH04 [-] another church reads nothing', $q$ select 1 from public.social_cases union all select 1 from public.social_recurring $q$);
select tests.login('invitee');
select tests.affects('SH05 [+] the treasurer pays the due date', $q$ select public.social_record_disbursement(tests.org('org1'), (select id from public.social_recurring where label = 'Assistance du mois'), null, 'other', 'USD', 40, 'Aide du mois', 'cash', current_date, null, date_trunc('month', current_date)::date) $q$, 1);
select tests.rejects('SH06 [-] … once', $q$ select public.social_record_disbursement(tests.org('org1'), (select id from public.social_recurring where label = 'Assistance du mois'), null, 'other', 'USD', 40, 'Encore', 'cash', current_date, null, date_trunc('month', current_date)::date) $q$, '23505');
select tests.rejects('SH07 [-] a date outside the schedule is refused', $q$ select public.social_record_disbursement(tests.org('org1'), (select id from public.social_recurring where label = 'Assistance du mois'), null, 'other', 'USD', 40, 'Autre', 'cash', current_date, null, current_date - 400) $q$, '23514');
select tests.rejects('SH08 [-] the treasurer does not refuse a payment', $q$ select public.social_refuse_payment(tests.said('Aide du mois'), 'erreur') $q$);
select tests.login('b2_admin');
select tests.affects('SH09 [+] the leader refuses it with a reason', $q$ select public.social_refuse_payment(tests.said('Aide du mois'), 'Mauvais montant') $q$, 1);
select tests.login('invitee');
select tests.affects('SH10 [+] … and the date can be paid again', $q$ select public.social_record_disbursement(tests.org('org1'), (select id from public.social_recurring where label = 'Assistance du mois'), null, 'other', 'USD', 40, 'Aide corrigée', 'cash', current_date, null, date_trunc('month', current_date)::date) $q$, 1);
select tests.login('b2_admin');
select tests.affects('SH11 [+] countersigned', $q$ select public.social_cosign_aid(tests.said('Aide corrigée')) $q$, 1);
select tests.row_count('SH12 [+] the monthly statement follows the journal', $q$ select 1 from (select public.social_statement(tests.org('org1'), current_date) j) s where (j #>> '{USD,closing}')::numeric = 960 and (j #>> '{USD,out,other}')::numeric = 40 $q$, 1);
select tests.rejects('SH13 [-] the leader does not sign before the treasurer', $q$ select public.social_sign_statement(tests.org('org1'), current_date, 'lead', null, null) $q$, '23514');
select tests.login('invitee');
select tests.affects('SH14 [+] the treasurer signs what was counted', $q$ select public.social_sign_statement(tests.org('org1'), current_date, 'treasurer', 960, 0) $q$, 1);
select tests.login('b2_admin');
select tests.affects('SH15 [+] then the leader', $q$ select public.social_sign_statement(tests.org('org1'), current_date, 'lead', null, null) $q$, 1);
select tests.affects('SH16 [+] someone enters a category for a period that ends now', $q$ insert into public.social_register_entries (organization_id, register, beneficiary_id, review_on, criteria) values (tests.org('org1'), 'schooling', tests.sben('Maman Kapinga'), current_date, '{0,1}') $q$, 1);
select tests.rejects('SH17 [-] the audit waits for the review', $q$ select public.social_audit_registers(tests.org('org1'), current_date) $q$, '23514');
select tests.rejects('SH18 [-] nobody is kept without a criterion', $q$ select public.social_review_register((select id from public.social_register_entries), true, 6, '{}', null, null) $q$, '23514');
select tests.affects('SH19 [+] the review keeps the person six more months', $q$ select public.social_review_register((select id from public.social_register_entries), true, 6, '{0}', null, 'Bulletin fourni') $q$, 1);
select tests.affects('SH20 [+] … and the month is audited', $q$ select public.social_audit_registers(tests.org('org1'), current_date) $q$, 1);
select tests.rejects('SH21 [-] a review is not rewritten', $q$ update public.social_register_reviews set note = 'x' $q$);
select tests.affects('SH22 [+] the on-call person of the week', $q$ insert into public.social_oncall (organization_id, week_start, name) values (tests.org('org1'), date_trunc('week', current_date)::date, 'Frère Test') $q$, 1);
select tests.login('member1');
select tests.affects('SH23 [+] a visitor ticks a step of the procedure', $q$ select public.social_tick_step(tests.scase('Soins urgents pour son fils'), 1, 'Vérification', true) $q$, 1);
select tests.rejects('SH24 [-] … but does not plan the on-call weeks', $q$ insert into public.social_oncall (organization_id, week_start, name) values (tests.org('org1'), date_trunc('week', current_date)::date + 7, 'Moi') $q$);
select tests.rejects('SH25 [-] … nor review the registers', $q$ select public.social_review_register((select id from public.social_register_entries), true, 6, '{0}', null, null) $q$);
select tests.login('outsider');
select tests.affects('SH26 [+] the secretary writes the report', $q$ insert into public.social_reports (organization_id, year, texts) values (tests.org('org1'), 2027, '{"mot": "Merci"}') $q$, 1);
select tests.login('org1_admin');
select tests.sees_nothing('SH27 [-] the administrator reads none of it', $q$ select 1 from public.social_reports union all select 1 from public.social_statements union all select 1 from public.social_register_reviews union all select 1 from public.social_oncall $q$);
select tests.row_count('SH28 [-] … nor the statement', $q$ select 1 where public.social_statement(tests.org('org1'), current_date) is not null $q$, 0);
rollback;
