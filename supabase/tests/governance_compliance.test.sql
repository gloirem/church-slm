-- EYANO Church OS · Division 12, compliance, risk and assets: acceptance tests.
-- gov_secretary = Church Secretary (governance.manage); gov_board = Board Member (governance.view); org1_admin = governance and access management;
-- b1_admin = Branch Administrator (facilities of B1, no governance permission); member1 = member.

create function tests.gc(p_sql text) returns text language plpgsql security definer set search_path = '' as $$ declare v text; begin execute p_sql into v; return v; end $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == GC-A. Compliance register
begin;
select tests.login('gov_board');
select tests.rejects('GCA01 [-] a board member does not write the register', $q$
  select public.gov_compliance_save(null, tests.org('org1'), null, 'RDC', 'tax', 'Déclaration test', null, null, null, 'yearly', null, current_date + 10, null, null) $q$);
select tests.login('gov_secretary');
select tests.affects('GCA02 [+] the secretary sets the church''s jurisdiction', $q$ select public.gov_save_settings(tests.org('org1'), 'RDC — Lualaba', 6, 30) $q$, 1);
select tests.affects('GCA03 [+] … records a yearly obligation, with the church''s own wording', $q$
  select public.gov_compliance_save(null, tests.org('org1'), null, 'RDC', 'registration', 'Renouvellement test', 'Texte saisi par l''Église', 'Autorité test', 'Réf. saisie',
         'yearly', tests.person('Board'), current_date - 1, null, null) $q$, 1);
select tests.rejects('GCA04 [-] a check in the future is refused', $q$
  select public.gov_compliance_check((select id from public.gov_compliance_items where title = 'Renouvellement test'), current_date + 1, 'compliant', null, null) $q$, '22023');
select tests.rejects('GCA05 [-] a failed check says what is missing', $q$
  select public.gov_compliance_check((select id from public.gov_compliance_items where title = 'Renouvellement test'), current_date, 'non_compliant', '', null) $q$, '22023');
select tests.affects('GCA06 [+] … records a compliant check', $q$
  select public.gov_compliance_check((select id from public.gov_compliance_items where title = 'Renouvellement test'), current_date, 'compliant', 'Récépissé reçu', null) $q$, 1);
select tests.row_count('GCA07 [+] … the next due date moves one year on', $q$
  select 1 from public.gov_compliance_items where title = 'Renouvellement test' and status = 'compliant' and last_done_on = current_date and next_due_on = (current_date + interval '1 year')::date $q$, 1);
select tests.rejects('GCA08 [-] checks are never rewritten', $q$ select tests.gc('update public.gov_compliance_checks set note = ''x'' returning 1') $q$);
select tests.affects('GCA09 [+] the secretary records a retention rule', $q$
  select public.gov_retention_save(null, tests.org('org1'), 'giving', 'Reçus de dons', 10, null, 'archive', 'Décision du conseil') $q$, 1);
select tests.rejects('GCA10 [-] a retention rule gives a period or a rule', $q$
  select public.gov_retention_save(null, tests.org('org1'), 'visitors', 'Fiches visiteurs', null, null, 'delete', null) $q$, '23514');
commit;
begin;
select tests.login('gov_board');
select tests.row_count('GCA11 [+] a board member reads the register', $q$ select 1 from public.gov_compliance_items where title = 'Renouvellement test' $q$, 1);
select tests.row_count('GCA12 [+] … and the overview of what is due', $q$
  select 1 from (select public.gov_compliance_overview(tests.org('org1')) o) x where x.o ->> 'jurisdiction' = 'RDC — Lualaba' and (x.o ->> 'items_overdue')::int = 0 $q$, 1);
select tests.row_count('GCA13 [+] … and who can approve what', $q$
  select 1 from jsonb_array_elements(public.gov_approval_controls(tests.org('org1'))) a where a ->> 'permission' = 'governance.approve' and (a ->> 'holders')::int >= 2 $q$, 1);
select tests.login('b1_admin');
select tests.sees_nothing('GCA14 [-] a branch administrator does not read the register', $q$ select 1 from public.gov_compliance_items $q$);
select tests.rejects('GCA15 [-] … nor the overview', $q$ select public.gov_compliance_overview(tests.org('org1')) $q$);
select tests.login('member1');
select tests.row_count('GCA16 [-] a member reads no approval controls', $q$ select 1 from jsonb_array_elements(public.gov_approval_controls(tests.org('org1'))) $q$, 0);
commit;
begin;
select tests.login('gov_secretary');
select tests.rejects('GCA17 [-] only an approved document is reviewed', $q$
  select public.gov_doc_reviewed((select id from public.gov_documents where title = 'Courrier confidentiel test'), current_date, current_date + 365, null) $q$, 'P0001');
select tests.affects('GCA18 [+] the secretary records the yearly review of the constitution', $q$
  select public.gov_doc_reviewed((select id from public.gov_documents where title = 'Constitution test'), current_date, current_date + 365, 'Relue sans changement') $q$, 1);
select tests.row_count('GCA19 [+] … logged, with the next review date', $q$
  select 1 from public.gov_compliance_checks c join public.gov_documents d on d.id = c.document_id
  where d.title = 'Constitution test' and c.result = 'reviewed' and d.review_on = current_date + 365 $q$, 1);
select tests.login('gov_board');
select tests.rejects('GCA20 [-] an access review is recorded by someone who manages access', $q$ select public.gov_access_review_record(tests.org('org1'), null) $q$);
select tests.login('org1_admin');
select tests.affects('GCA21 [+] the administrator records an access review', $q$ select public.gov_access_review_record(tests.org('org1'), 'Liste relue avec le pasteur') $q$, 1);
select tests.row_count('GCA22 [+] … the list of roles as it stood is kept', $q$
  select 1 from public.gov_access_reviews where assignments > 0 and jsonb_array_length(snapshot) = assignments and by_name is not null $q$, 1);
commit;

\echo
\echo == GC-B. Risks
begin;
select tests.login('gov_secretary');
select tests.affects('GCB01 [+] the secretary records a risk', $q$
  select public.gov_risk_save(null, tests.org('org1'), null, 'Incendie du temple', 'Installation électrique ancienne', 'health_safety', 4, 5, 'Contrôle électrique', tests.person('Board'), current_date + 90, null) $q$, 1);
select tests.row_count('GCB02 [+] … scored likelihood × impact, referenced, first review logged', $q$
  select 1 from public.gov_risks k join public.gov_risk_reviews r on r.risk_id = k.id where k.title = 'Incendie du temple' and k.score = 20 and k.reference ~ '^RSK-[0-9]{4}-001$' $q$, 1);
select tests.rejects('GCB03 [-] a risk is accepted only with a reason', $q$
  select public.gov_risk_review((select id from public.gov_risks where title = 'Incendie du temple'), 2, 5, 'accepted', '', null) $q$, '22023');
select tests.affects('GCB04 [+] … a review lowers the likelihood after mitigation', $q$
  select public.gov_risk_review((select id from public.gov_risks where title = 'Incendie du temple'), 2, 5, 'mitigating', 'Disjoncteurs remplacés', current_date + 180) $q$, 1);
select tests.row_count('GCB05 [+] … the score follows, the history keeps both assessments', $q$
  select 1 from public.gov_risks k where k.title = 'Incendie du temple' and k.score = 10 and (select count(*) from public.gov_risk_reviews r where r.risk_id = k.id) = 2 $q$, 1);
select tests.rejects('GCB06 [-] the score cannot be written', $q$ select tests.gc('update public.gov_risks set score = 1 returning 1') $q$, '428C9');
select tests.login('gov_board');
select tests.rejects('GCB07 [-] a board member does not review risks', $q$
  select public.gov_risk_review((select id from public.gov_risks where title = 'Incendie du temple'), 1, 1, 'closed', 'x', null) $q$);
select tests.row_count('GCB08 [+] … but reads them', $q$ select 1 from public.gov_risks where title = 'Incendie du temple' $q$, 1);
select tests.login('b1_admin');
select tests.sees_nothing('GCB09 [-] a branch administrator reads no risk', $q$ select 1 from public.gov_risks $q$);
commit;

\echo
\echo == GC-C. Assets
begin;
select tests.login('b1_admin');
select tests.affects('GCC01 [+] the facilities team of B1 registers the church''s land in B1', $q$
  select public.gov_asset_save(null, tests.org('org1'), tests.branch('B1'), 'land', 'Terrain test', null, 'Quartier test', 'owned', 'Certificat n° test', '2020-05-01',
         25000, 'USD', '2025-01-01', null, 'good', 'in_use', null, null, null) $q$, 1);
select tests.rejects('GCC02 [-] … not an asset of another local church', $q$
  select public.gov_asset_save(null, tests.org('org1'), tests.branch('B2'), 'vehicle', 'Bus test', null, null, 'owned', null, null, null, null, null, null, 'good', 'in_use', null, null, null) $q$);
select tests.rejects('GCC03 [-] a value needs its currency', $q$
  select public.gov_asset_save(null, tests.org('org1'), tests.branch('B1'), 'vehicle', 'Bus test', null, null, 'owned', null, null, 5000, null, null, null, 'good', 'in_use', null, null, null) $q$, '22023');
select tests.affects('GCC04 [+] … records an inspection', $q$
  select public.gov_asset_event((select id from public.gov_assets where name = 'Terrain test'), 'inspection', current_date, 'Bornage vérifié', 50, 'USD') $q$, 1);
select tests.row_count('GCC05 [+] … sees the asset of his church', $q$ select 1 from public.gov_assets a join public.gov_asset_events e on e.asset_id = a.id where a.name = 'Terrain test' $q$, 1);
select tests.login('gov_secretary');
select tests.affects('GCC06 [+] the secretary registers the church-wide headquarters building', $q$
  select public.gov_asset_save(null, tests.org('org1'), null, 'building', 'Siège test', null, null, 'owned', null, null, null, null, null, current_date + 10, 'good', 'in_use', null, null,
         (select id from public.gov_documents where title = 'Constitution test')) $q$, 1);
select tests.row_count('GCC07 [+] … its insurance expiry shows in the overview', $q$
  select 1 from (select public.gov_compliance_overview(tests.org('org1')) o) x where (x.o ->> 'insurance_expiring')::int >= 1 $q$, 1);
select tests.affects('GCC08 [+] … disposes of the land', $q$
  select public.gov_asset_save((select id from public.gov_assets where name = 'Terrain test'), tests.org('org1'), tests.branch('B1'), 'land', 'Terrain test', null, null, 'owned', null,
         null, 25000, 'USD', null, null, 'good', 'disposed', null, null, null) $q$, 1);
select tests.row_count('GCC09 [+] … dated and logged', $q$
  select 1 from public.gov_assets a join public.gov_asset_events e on e.asset_id = a.id where a.name = 'Terrain test' and a.disposed_on = current_date and e.kind = 'disposal' $q$, 1);
select tests.rejects('GCC10 [-] a disposed asset is not changed again', $q$
  select public.gov_asset_save((select id from public.gov_assets where name = 'Terrain test'), tests.org('org1'), tests.branch('B1'), 'land', 'Terrain test', null, null, 'owned', null,
         null, null, null, null, null, 'good', 'in_use', null, null, null) $q$, 'P0001');
select tests.login('b2_admin');
select tests.sees_nothing('GCC11 [-] another branch''s facilities team does not see these assets', $q$ select 1 from public.gov_assets where name = 'Terrain test' $q$);
select tests.login('member1');
select tests.sees_nothing('GCC12 [-] a member sees no asset', $q$ select 1 from public.gov_assets $q$);
commit;
select tests.rejects('GCC13 [-] asset history is never rewritten, even by the database owner', $q$ update public.gov_asset_events set description = 'x' $q$);
