-- The leadership's dashboard. overseer = senior pastor, org1_admin = administrator (finance, no social cases),
-- delegate = leader of the social department, member1 = member of its team, b1_admin = its assistant.
create function tests.dnote(p_body text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.direction_notes where body = p_body $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == DR. Leadership dashboard
begin;
select tests.social_ready();
select tests.login('overseer');
select tests.affects('DR01 [+] the pastor writes to everybody', $q$ select public.direction_note_add(tests.org('org1'), 'general', ' Note générale ', null) $q$, 1);
select tests.affects('DR02 [+] … to Finances, signed as he wants', $q$ select public.direction_note_add(tests.org('org1'), 'finance', 'Note finances', 'Direction') $q$, 1);
select tests.affects('DR03 [+] … and to Social', $q$ select public.direction_note_add(tests.org('org1'), 'social', 'Note sociale', '') $q$, 1);
select tests.row_count('DR04 [+] he reads the three; the text is trimmed and signed', $q$ select 1 from public.direction_notes where organization_id = tests.org('org1') $q$, 3);
select tests.row_count('DR05 [+] the author typed is kept', $q$ select 1 from public.direction_notes where body = 'Note finances' and author = 'Direction' $q$, 1);
select tests.rejects('DR06 [-] an empty note is refused', $q$ select public.direction_note_add(tests.org('org1'), 'general', '  ', null) $q$, '23514');
select tests.rejects('DR07 [-] so is an unknown team', $q$ select public.direction_note_add(tests.org('org1'), 'choir', 'Note', null) $q$, '23514');
select tests.rejects('DR08 [-] nobody writes in the table directly', $q$ insert into public.direction_notes (organization_id, body) values (tests.org('org1'), 'Directe') $q$);
select tests.login('member1');
select tests.row_count('DR09 [+] the social team reads its notes and the general ones', $q$ select 1 from public.direction_notes where body in ('Note générale', 'Note sociale') $q$, 2);
select tests.row_count('DR10 [-] … not those to Finances', $q$ select 1 from public.direction_notes where addressed_to = 'finance' $q$, 0);
select tests.rejects('DR11 [-] … and writes none', $q$ select public.direction_note_add(tests.org('org1'), 'social', 'Note', null) $q$);
select tests.rejects('DR12 [-] … nor removes one', $q$ select public.direction_note_remove(tests.dnote('Note sociale')) $q$);
select tests.row_count('DR13 [-] the social team gets no figures of the leadership', $q$ select 1 where public.direction_figures(tests.org('org1'), 2026) is null $q$, 1);
select tests.row_count('DR14 [-] … and no activity', $q$ select 1 from public.direction_activity(tests.org('org1')) $q$, 0);
select tests.login('org2_admin');
select tests.row_count('DR15 [-] another church sees nothing', $q$ select 1 from public.direction_notes where organization_id = tests.org('org1') $q$, 0);
select tests.rejects('DR16 [-] … writes nothing here', $q$ select public.direction_note_add(tests.org('org1'), 'general', 'Intrus', null) $q$);
select tests.rejects('DR17 [-] … removes nothing here', $q$ select public.direction_note_remove(tests.dnote('Note générale')) $q$);
select tests.row_count('DR18 [-] … and gets no figures', $q$ select 1 where public.direction_figures(tests.org('org1'), 2026) is null $q$, 1);
select tests.login('org1_admin');
select tests.row_count('DR19 [+] the administrator reads them all', $q$ select 1 from public.direction_notes where organization_id = tests.org('org1') $q$, 3);
select tests.affects('DR20 [+] … and removes one', $q$ select public.direction_note_remove(tests.dnote('Note finances')) $q$, 1);
select tests.row_count('DR21 [-] the audit trail keeps no text', $q$ select 1 from public.audit_logs where table_name = 'direction_notes' and (new_values ->> 'body' like 'Note%' or old_values ->> 'body' like 'Note%') $q$, 0);
select tests.anon();
select tests.rejects('DR22 [-] a visitor calls nothing', $q$ select public.direction_figures(tests.org('org1'), 2026) $q$);
rollback;

begin;
select tests.social_ready();
select set_config('app.fin_import', 'on', true);
select tests.sexec($q$ insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, status, validated_at, source)
  select tests.org('org1'), a.branch_id, a.id, x.d::date, 'in', x.c, x.m, x.k, x.s, case when x.s = 'validated' then now() end, 'import' from public.fin_accounts a,
  (values ('2025-02-03', 'USD', 100, 'Dîme', 'validated'), ('2025-02-20', 'CDF', 23000, 'Dîme', 'validated'), ('2025-02-21', 'USD', 7, 'Dîme', 'pending'), ('2025-02-22', 'USD', 50, 'Offrande', 'validated'), ('2024-02-22', 'USD', 9, 'Dîme', 'validated')) x(d, c, m, k, s)
  where a.id = tests.sfund() $q$);
select set_config('app.fin_import', 'off', true);
select tests.login('overseer');
select tests.row_count('DR23 [+] tithes by month in both currencies: validated ones of the year only', $q$ select 1 from (select public.direction_figures(tests.org('org1'), 2025) as f) z where (f #>> '{tithes,1,usd}')::numeric = 100 and (f #>> '{tithes,1,cdf}')::numeric = 23000 and (f #>> '{tithes,0,usd}')::numeric = 0 and jsonb_array_length(f -> 'tithes') = 12 $q$, 1);
select tests.row_count('DR24 [+] the pastor, who may read cases, sees how many are open', $q$ select 1 from (select public.direction_figures(tests.org('org1'), 2025) as f) z where (f ->> 'cases_open')::integer = 1 and (f ->> 'beneficiaries')::integer = 1 $q$, 1);
select tests.row_count('DR25 [+] the latest changes name the area', $q$ select 1 where exists (select 1 from public.direction_activity(tests.org('org1')) where area = 'finance') and exists (select 1 from public.direction_activity(tests.org('org1')) where area = 'social') $q$, 1);
select tests.row_count('DR26 [-] … never which social record', $q$ select 1 from public.direction_activity(tests.org('org1')) where area = 'social' and detail <> '{}'::jsonb $q$, 0);
select tests.row_count('DR26b [+] … and an entry says its category and amount', $q$ select 1 where exists (select 1 from public.direction_activity(tests.org('org1')) where table_name = 'fin_entries' and detail ->> 'label' is not null and detail ->> 'amount' is not null) $q$, 1);
select tests.row_count('DR27 [+] ten at most', $q$ select 1 where (select count(*) from public.direction_activity(tests.org('org1'))) between 1 and 10 $q$, 1);
select tests.login('org1_admin');
select tests.row_count('DR28 [-] the administrator, who may not, gets no count of people helped', $q$ select 1 from (select public.direction_figures(tests.org('org1'), 2025) as f) z where f -> 'cases_open' = 'null' and f -> 'beneficiaries' = 'null' and f ->> 'social_waiting' is not null $q$, 1);
select tests.row_count('DR29 [-] … nor the department''s changes', $q$ select 1 from public.direction_activity(tests.org('org1')) where area = 'social' $q$, 0);
rollback;
