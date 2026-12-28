-- Several criteria at once on the register, and the export with chosen columns. Fixtures as in membership.test.sql.
\echo
\echo == MF. Combined filters, chosen columns
begin;
select tests.membership_setup();
insert into public.person_field_definitions (organization_id, key, label, field_type)
  select tests.org('org1'), k, jsonb_build_object('fr', k, 'en', k), 'text' from unnest(array['qualification', 'etat_civil', 'quartier']) k;
update public.persons set custom_fields = '{"profession": "Ingénieur civil", "qualification": "Licence", "etat_civil": "Marié", "quartier": "Joli Site"}' where id = tests.person('Alpha');
update public.persons set custom_fields = '{"profession": "Ingénieur", "qualification": "Graduat", "etat_civil": "Non marié", "quartier": "Latin"}' where id = tests.person('Member1');
select tests.login('b1_admin');
select tests.row_count('MF01 [+] one criterion finds both engineers, without the accent', $q$ select 1 from public.member_directory(tests.org('org1'), p_fields => '{"profession": "ingenieur"}') $q$, 2);
select tests.row_count('MF02 [+] profession and qualification together find Alpha only', $q$ select 1 from public.member_directory(tests.org('org1'), p_fields => '{"profession": "ingenieur", "qualification": "licence"}') where last_name = 'Alpha' and total_count = 1 $q$, 1);
select tests.row_count('MF03 [+] nobody meets both when they do not go together', $q$ select 1 from public.member_directory(tests.org('org1'), p_fields => '{"qualification": "licence", "quartier": "latin"}') $q$, 0);
select tests.row_count('MF04 [+] a comma means or', $q$ select 1 from public.member_directory(tests.org('org1'), p_fields => '{"qualification": "licence, graduat"}') $q$, 2);
select tests.row_count('MF05 [+] a picked answer is exact: "Marié" is not "Non marié"', $q$ select 1 from public.member_directory(tests.org('org1'), p_fields => '{"etat_civil": "=Marié"}') where last_name = 'Alpha' $q$, 1);
select tests.row_count('MF06 [+] … and gives one person', $q$ select 1 from public.member_directory(tests.org('org1'), p_fields => '{"etat_civil": "=Marié"}') $q$, 1);
select tests.row_count('MF07 [+] empty criteria are ignored', $q$ select 1 from public.member_directory(tests.org('org1'), p_fields => '{"etat_civil": "=", "quartier": " , "}') $q$, 2);
select tests.row_count('MF08 [+] extra fields combine with the other filters', $q$ select 1 from public.member_directory(tests.org('org1'), 'Alpha', p_fields => '{"profession": "ingenieur"}') $q$, 1);
select tests.row_count('MF09 [-] an unknown field finds nobody and breaks nothing', $q$ select 1 from public.member_directory(tests.org('org1'), p_fields => '{"x'';drop": "a"}') $q$, 0);
select tests.row_count('MF10 [+] the answers already given are offered', $q$ select 1 from public.member_field_values(tests.org('org1'), '{qualification,etat_civil}') $q$, 4);
select tests.row_count('MF11 [+] the export gives the chosen columns and no other', $q$ select 1 from jsonb_array_elements(public.export_people(tests.org('org1'), '{last_name,f_quartier}')) r where (select array_agg(k order by k) from jsonb_object_keys(r) k) = '{f_quartier,last_name}' $q$, 2);
select tests.row_count('MF12 [+] the export follows the same criteria as the list', $q$ select 1 from jsonb_array_elements(public.export_people(tests.org('org1'), '{last_name}', p_fields => '{"profession": "ingenieur", "qualification": "licence"}')) $q$, 1);
select tests.row_count('MF13 [-] a column that is not offered is left out', $q$ select 1 from jsonb_array_elements(public.export_people(tests.org('org1'), '{last_name,photo_path,f_unknown,profile_id}')) r where (select count(*) from jsonb_object_keys(r)) = 1 $q$, 2);
select tests.rejects('MF14 [-] no column, no file', $q$ select public.export_people(tests.org('org1'), '{photo_path}') $q$, '22023');
select tests.login('member1');
select tests.sees_nothing('MF15 [-] a member sees no list of answers beyond their own record', $q$ select 1 from public.member_field_values(tests.org('org1'), '{qualification}') where answer = 'Licence' $q$);
select tests.rejects('MF16 [-] a member cannot export', $q$ select public.export_people(tests.org('org1'), '{last_name}') $q$);
select tests.login('org2_admin');
select tests.sees_nothing('MF17 [-] another church sees no answers of ours', $q$ select 1 from public.member_field_values(tests.org('org1'), '{qualification}') $q$);
select tests.rejects('MF18 [-] another church cannot export ours', $q$ select public.export_people(tests.org('org1'), '{last_name}') $q$);
select tests.owner();
select tests.row_count('MF19 [+] the access log says which columns were taken', $q$ select 1 from public.access_logs where event = 'export' and profile_id = tests.uid('b1_admin') and detail -> 'columns' @> '["f_quartier"]' and (detail ->> 'rows')::int = 2 $q$, 1);
select tests.row_count('MF20 [+] the senior pastor role registers and edits members, and does not archive them', $q$ select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id where r.code = 'senior_pastor' and r.organization_id is null and rp.permission_code in ('persons.create', 'persons.edit', 'persons.archive') $q$, 2);
rollback;
