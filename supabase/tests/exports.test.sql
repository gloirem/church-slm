-- Files taken out of the app: who may record one, and what the history keeps.
\echo
\echo == EX. Exports
begin;
select tests.login('org1_admin');
select tests.affects('EX01 [+] the administrator records a finance report', $q$ select public.log_export(tests.org('org1'), 'finance_report', '{"format":"pdf"}') $q$, 1);
select tests.affects('EX02 [+] … and an activities report', $q$ select public.log_export(tests.org('org1'), 'activities_report', '{"year":2026}') $q$, 1);
select tests.row_count('EX03 [+] no copy yet: no date', $q$ select 1 where public.last_backup(tests.org('org1')) is null $q$, 1);
select tests.affects('EX04 [+] … and a safety copy', $q$ select public.log_export(tests.org('org1'), 'backup', '{"rows":3}') $q$, 1);
select tests.row_count('EX05 [+] its date is known', $q$ select 1 where public.last_backup(tests.org('org1')) is not null $q$, 1);
select tests.row_count('EX06 [+] the history says who and what', $q$ select 1 from public.access_logs where organization_id = tests.org('org1') and event = 'export' and profile_id = auth.uid() and detail ->> 'what' in ('finance_report', 'activities_report', 'backup') $q$, 3);
select tests.rejects('EX07 [-] an unknown file is refused', $q$ select public.log_export(tests.org('org1'), 'everything', '{}') $q$, '22023');
select tests.rejects('EX08 [-] so is a detail that is not a list of facts', $q$ select public.log_export(tests.org('org1'), 'backup', '[1]') $q$, '22023');
select tests.login('member1');
select tests.rejects('EX09 [-] a member records no finance report', $q$ select public.log_export(tests.org('org1'), 'finance_report', '{}') $q$);
select tests.rejects('EX10 [-] … no safety copy', $q$ select public.log_export(tests.org('org1'), 'backup', '{}') $q$);
select tests.row_count('EX11 [-] … and does not learn when one was taken', $q$ select 1 where public.last_backup(tests.org('org1')) is null $q$, 1);
select tests.login('org2_admin');
select tests.rejects('EX12 [-] another church records nothing here', $q$ select public.log_export(tests.org('org1'), 'backup', '{}') $q$);
select tests.row_count('EX13 [-] … and learns nothing', $q$ select 1 where public.last_backup(tests.org('org1')) is null $q$, 1);
select tests.anon();
select tests.rejects('EX14 [-] a visitor calls nothing', $q$ select public.log_export(tests.org('org1'), 'backup', '{}') $q$);
rollback;
