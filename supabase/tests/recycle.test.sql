-- EYANO Church OS · Records created by mistake: delete, refuse, bring back.

create function tests.bin_try(p_kind text, p_id uuid) returns jsonb language sql as $$ select public.recycle_preview(tests.org('org1'), p_kind, p_id) $$;
create function tests.last_bin(p_label text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.recycle_bin where label = p_label and restored_at is null order by deleted_at desc limit 1 $$;
-- Everything the church holds, as one fingerprint per table.
create function tests.fingerprint(p_tables text[]) returns text language plpgsql security definer set search_path = '' as $$
declare t text; v text; r text := ''; begin
  foreach t in array p_tables loop execute format('select md5(coalesce(string_agg(to_jsonb(x)::text, ''|'' order by to_jsonb(x)::text), '''')) from public.%I x', t) into v; r := r || t || ':' || v || ' '; end loop; return r; end $$;
create table tests.keep (k text primary key, v text);
grant all on tests.keep to authenticated, anon;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == RB. Recycle bin
begin;
select tests.membership_setup();
select tests.owner();
insert into public.persons (organization_id, primary_branch_id, person_type, first_name, last_name, household_id) values (tests.org('org1'), tests.branch('B1'), 'member', 'Test', 'Double', tests.household('Famille Alpha'));
insert into public.members (organization_id, person_id, branch_id, status) values (tests.org('org1'), tests.person('Double'), tests.branch('B1'), 'active');
insert into public.ministries (id, organization_id, code, name, kind, status) values ('00000000-0000-4000-b000-000000000001', tests.org('org1'), 'dept_test', 'Département test', 'ministry', 'active');
insert into public.ministry_members (organization_id, ministry_id, person_id, role) values (tests.org('org1'), '00000000-0000-4000-b000-000000000001', tests.person('Double'), 'leader');
insert into tests.keep values ('all', tests.fingerprint(array['persons', 'members', 'member_status_history', 'followups', 'followup_contacts', 'households', 'ministries', 'ministry_members', 'care_reminders', 'notifications']));

select tests.login('b2_admin');
select tests.rejects('RB01 [-] an administrator of another local church cannot delete the person', $q$ select public.recycle_delete(tests.org('org1'), 'person', tests.person('Double'), null) $q$);
select tests.rejects('RB02 [-] … nor see what goes with it', $q$ select tests.bin_try('person', tests.person('Double')) $q$);
select tests.login('member1');
select tests.rejects('RB03 [-] a member deletes nobody', $q$ select public.recycle_delete(tests.org('org1'), 'person', tests.person('Double'), null) $q$);
select tests.rejects('RB04 [-] … not even their own record', $q$ select public.recycle_delete(tests.org('org1'), 'person', tests.person('Member1'), null) $q$);
select tests.anon();
select tests.rejects('RB05 [-] a visitor cannot call it', $q$ select public.recycle_delete(tests.org('org1'), 'person', tests.person('Double'), null) $q$);
select tests.login('org2_admin');
select tests.rejects('RB06 [-] another church cannot', $q$ select public.recycle_delete(tests.org('org1'), 'person', tests.person('Double'), null) $q$);
select tests.rejects('RB07 [-] … nor under its own name', $q$ select public.recycle_delete(tests.org('org2'), 'person', tests.person('Double'), null) $q$);

select tests.login('org1_admin');
select tests.rejects('RB08 [-] an unknown kind is refused', $q$ select public.recycle_delete(tests.org('org1'), 'audit_logs', tests.person('Double'), null) $q$, '22023');
select tests.row_count('RB09 [+] the preview says what goes with the person', $q$ select 1 where tests.bin_try('person', tests.person('Double')) -> 'attached' ->> 'members' = '1' and tests.bin_try('person', tests.person('Double')) -> 'blockers' = '{}' $q$, 1);
select tests.row_count('RB10 [-] a person with an account is kept', $q$ select 1 where tests.bin_try('person', tests.person('Member1')) ->> 'refusal' = 'account' $q$, 1);
select tests.rejects('RB11 [-] … and refused', $q$ select public.recycle_delete(tests.org('org1'), 'person', tests.person('Member1'), null) $q$, '23514');
select tests.row_count('RB12 [+] the administrator deletes the person', $q$ select 1 where public.recycle_delete(tests.org('org1'), 'person', tests.person('Double'), ' double ') is not null $q$, 1);
select tests.row_count('RB13 [+] … the member record and the place in the department went too', $q$ select 1 from public.persons where last_name = 'Double' union all select 1 from public.ministry_members where ministry_id = '00000000-0000-4000-b000-000000000001' $q$, 0);
select tests.row_count('RB14 [+] the bin lists it with its reason', $q$ select 1 from public.recycle_list(tests.org('org1')) where label = 'Test Double' and reason = 'double' and attached >= 2 $q$, 1);
select tests.rejects('RB15 [-] the stored copy itself is not readable', $q$ select content from public.recycle_bin $q$);
select tests.login('b2_admin');
select tests.sees_nothing('RB16 [-] another local church does not see it in the bin', $q$ select 1 from public.recycle_list(tests.org('org1')) $q$);
select tests.rejects('RB17 [-] … nor brings it back', $q$ select public.recycle_restore(tests.last_bin('Test Double')) $q$);
select tests.login('org1_admin');
insert into tests.keep values ('bin', tests.last_bin('Test Double')::text);
select tests.row_count('RB18 [+] the administrator brings it back', $q$ select 1 where public.recycle_restore(tests.last_bin('Test Double')) is not null $q$, 1);
select tests.owner();
select tests.row_count('RB19 [+] … every row is exactly as it was, nothing more', $q$ select 1 from tests.keep where k = 'all' and v = tests.fingerprint(array['persons', 'members', 'member_status_history', 'followups', 'followup_contacts', 'households', 'ministries', 'ministry_members', 'care_reminders', 'notifications']) $q$, 1);
select tests.row_count('RB20 [+] the tables'' own rules are back on', $q$ select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not t.tgisinternal and t.tgenabled <> 'O' $q$, 0);
select tests.login('org1_admin');
select tests.rejects('RB21 [-] a record is not brought back twice', $q$ select public.recycle_restore(tests.last_bin('Test Double')) $q$);

-- A family leaves, its people stay.
select tests.row_count('RB22 [+] deleting a family keeps its people', $q$ select 1 where public.recycle_delete(tests.org('org1'), 'household', tests.household('Famille Alpha'), null) is not null $q$, 1);
select tests.row_count('RB23 [+] … without family', $q$ select 1 from public.persons where last_name = 'Double' and household_id is null $q$, 1);
select tests.row_count('RB24 [+] … and back in it afterwards', $q$ select 1 where public.recycle_restore(tests.last_bin('Famille Alpha')) is not null $q$, 1);
select tests.owner();
select tests.row_count('RB25 [+] the family is as before', $q$ select 1 from public.persons p join public.households h on h.id = p.household_id where p.last_name = 'Double' and h.name = 'Famille Alpha' $q$, 1);

-- Real history is never deleted with a record.
insert into public.attendance_sessions (id, organization_id, branch_id, kind, title, held_on) values ('00000000-0000-4000-b000-000000000002', tests.org('org1'), tests.branch('B1'), 'service', 'Culte test', current_date);
insert into public.attendance_records (organization_id, branch_id, session_id, person_id) values (tests.org('org1'), tests.branch('B1'), '00000000-0000-4000-b000-000000000002', tests.person('Double'));
select tests.login('org1_admin');
select tests.row_count('RB26 [-] the preview names what holds the person back', $q$ select 1 where tests.bin_try('person', tests.person('Double')) -> 'blockers' ->> 'attendance_records' = '1' $q$, 1);
select tests.rejects('RB27 [-] … and the deletion is refused', $q$ select public.recycle_delete(tests.org('org1'), 'person', tests.person('Double'), null) $q$, '23514');
select tests.row_count('RB28 [+] the service created by mistake goes with its attendance', $q$ select 1 where public.recycle_delete(tests.org('org1'), 'service', '00000000-0000-4000-b000-000000000002', null) is not null $q$, 1);
select tests.row_count('RB29 [+] a department goes with its team', $q$ select 1 where public.recycle_delete(tests.org('org1'), 'ministry', '00000000-0000-4000-b000-000000000001', null) is not null $q$, 1);
select tests.row_count('RB30 [+] now nothing holds the person back', $q$ select 1 where public.recycle_delete(tests.org('org1'), 'person', tests.person('Double'), null) is not null $q$, 1);
select tests.rejects('RB31 [-] the service cannot come back before the person it counted', $q$ select public.recycle_restore((select id from public.recycle_list(tests.org('org1')) where kind = 'service')) $q$, '23503');
select tests.row_count('RB32 [+] person first …', $q$ select 1 where public.recycle_restore(tests.last_bin('Test Double')) is not null $q$, 1);
select tests.row_count('RB33 [+] … then the service', $q$ select 1 where public.recycle_restore((select id from public.recycle_list(tests.org('org1')) where kind = 'service')) is not null $q$, 1);
select tests.rejects('RB34 [-] the headquarters is never deleted', $q$ select public.recycle_delete(tests.org('org1'), 'branch', tests.branch('B1'), null) $q$, '23514');
select tests.rejects('RB35 [-] nor a local church where people are registered', $q$ select public.recycle_delete(tests.org('org1'), 'branch', tests.branch('B2'), null) $q$, '23514');
select tests.row_count('RB36 [+] for good: the copy goes, the line stays', $q$ select 1 from (select public.recycle_purge(tests.last_bin('Département test'))) x $q$, 1);
select tests.rejects('RB37 [-] … and nothing can bring it back', $q$ select public.recycle_restore(tests.last_bin('Département test')) $q$);
select tests.owner();
select tests.row_count('RB38 [+] the copy is empty and the deletion is in the audit trail', $q$ select 1 from public.recycle_bin b where b.label = 'Département test' and b.content = '{}' and exists (select 1 from public.audit_logs a where a.table_name = 'recycle_bin' and a.row_id = b.id) $q$, 1);

-- Confidential kinds.
insert into public.pastoral_interviews (id, organization_id, branch_id, person_id, interview_on, counselor_name, counselor_profile_id) values ('00000000-0000-4000-b000-000000000003', tests.org('org1'), tests.branch('B1'), tests.person('Double'), current_date, 'P', tests.uid('b2_admin'));
select tests.login('org1_admin');
select tests.rejects('RB39 [-] an administrator neither deletes nor learns of a pastoral interview', $q$ select tests.bin_try('interview', '00000000-0000-4000-b000-000000000003') $q$);

select tests.owner();
-- Every kind: its label, its place and its tables are real.
create function pg_temp.every_kind() returns integer language plpgsql as $$
declare k record; x text; n integer := 0; begin
  for k in select * from app.recycle_kinds() loop
    execute format('select app.plain_label(to_jsonb(%s)) from public.%I r limit 1', k.label, k.tbl) into x;
    if k.branch_column is not null then execute format('select %I from public.%I limit 0', k.branch_column, k.tbl); end if;
    foreach x in array k.owned loop perform format('public.%I', x)::regclass; end loop;
    foreach x in array k.detach loop execute format('select %I, id from public.%I limit 0', split_part(x, '.', 2), split_part(x, '.', 1)); end loop;
    if k.permission not in ('social', 'interview') and not exists (select 1 from public.permissions where code = k.permission) then raise exception 'permission %', k.permission; end if;
    n := n + 1;
  end loop;
  return n;
end $$;
select tests.row_count('RB40 [+] every kind of the bin points to real tables, columns and rights', $q$ select 1 where pg_temp.every_kind() = 35 $q$, 1);
insert into public.events (id, organization_id, slug, title, starts_at) values ('00000000-0000-4000-b000-000000000004', tests.org('org1'), 'essai-corbeille', '{"fr": "Fête", "en": "Feast"}', now());
insert into public.role_permissions (role_id, organization_id, permission_code) select tests.role('organization_administrator'), null, 'events.manage' on conflict do nothing;
select tests.login('org1_admin');
select tests.row_count('RB41 [+] a title kept in two languages is named in French', $q$ select 1 where tests.bin_try('event', '00000000-0000-4000-b000-000000000004') ->> 'label' = 'Fête' $q$, 1);
select tests.row_count('RB42 [+] … deleted and brought back', $q$ select 1 where public.recycle_restore(public.recycle_delete(tests.org('org1'), 'event', '00000000-0000-4000-b000-000000000004', null)) is not null $q$, 1);
rollback;
