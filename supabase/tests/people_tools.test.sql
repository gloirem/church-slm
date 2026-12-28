-- Incomplete records, extractions, families, documents, cards and wishes. Alpha and Member1 are members of B1, Beta a visitor of B2.
\echo
\echo == PT. People tools
begin;
select tests.membership_setup();
insert into public.person_field_definitions (organization_id, key, label, field_type)
  select tests.org('org1'), k, jsonb_build_object('fr', k, 'en', k), case when k = 'nb_enfants' then 'number' else 'text' end from unnest(array['etat_civil', 'nb_enfants', 'quartier', 'tel_conjoint']) k;
update public.persons set phone = '+243 97 000 00 01', gender = 'male', date_of_birth = current_date - 14000, custom_fields = '{"etat_civil": "Marié(e)", "quartier": "Joli Site", "tel_conjoint": "+243 97 000 00 09"}' where id = tests.person('Alpha');
update public.persons set phone = null, gender = 'female', date_of_birth = current_date - 12000, custom_fields = '{"etat_civil": "Marié(e)", "nb_enfants": "0"}' where id = tests.person('Member1');
delete from public.ministry_members where person_id in (tests.person('Alpha'), tests.person('Member1'));
insert into public.ministries (organization_id, code, name) values (tests.org('org1'), 'choir_pt', 'Chorale PT');
insert into public.ministry_members (organization_id, ministry_id, person_id, skills) select tests.org('org1'), id, tests.person('Alpha'), 'Chantre' from public.ministries where code = 'choir_pt';

select tests.login('b1_admin');
select tests.row_count('PT01 [+] Alpha misses the spouse and the number of children', $q$ select 1 from public.member_directory(tests.org('org1')) where last_name = 'Alpha' and missing = '{spouse,children}' $q$, 1);
select tests.row_count('PT02 [+] Member1 misses the telephone and the spouse; zero children is an answer', $q$ select 1 from public.member_directory(tests.org('org1')) where last_name = 'Member1' and missing = '{phone,spouse}' $q$, 1);
select tests.affects('PT03 [+] the couple is linked', $q$ insert into public.person_relationships (organization_id, person_id, related_person_id, kind) values (tests.org('org1'), tests.person('Alpha'), tests.person('Member1'), 'spouse') returning 1 $q$, 1);
select tests.row_count('PT04 [+] … and neither misses a spouse any more', $q$ select 1 from public.member_directory(tests.org('org1')) where not 'spouse' = any (missing) $q$, 2);
select tests.affects('PT05 [+] Alpha''s record is completed', $q$ update public.persons set custom_fields = custom_fields || '{"nb_enfants": "2"}' where id = tests.person('Alpha') returning 1 $q$, 1);
select tests.row_count('PT06 [+] the list of incomplete records', $q$ select 1 from public.member_directory(tests.org('org1'), p_incomplete => true) where last_name = 'Member1' and total_count = 1 $q$, 1);
select tests.row_count('PT07 [+] the list of complete records', $q$ select 1 from public.member_directory(tests.org('org1'), p_complete => true) where last_name = 'Alpha' and total_count = 1 $q$, 1);
select tests.row_count('PT08 [+] the members of a department', $q$ select 1 from public.member_directory(tests.org('org1'), p_department => (select id::text from public.ministries where code = 'choir_pt')) where last_name = 'Alpha' and total_count = 1 $q$, 1);
select tests.row_count('PT09 [+] the members of no department', $q$ select 1 from public.member_directory(tests.org('org1'), p_department => 'none') where last_name = 'Member1' and total_count = 1 $q$, 1);
select tests.row_count('PT10 [-] a department that is not one finds nobody', $q$ select 1 from public.member_directory(tests.org('org1'), p_department => 'x'' or 1=1') $q$, 0);
select tests.row_count('PT11 [+] the search looks in the neighbourhood too', $q$ select 1 from public.member_directory(tests.org('org1'), 'joli site') where last_name = 'Alpha' $q$, 1);
select tests.row_count('PT12 [+] the export follows the same filters', $q$ select 1 from jsonb_array_elements(public.export_people(tests.org('org1'), '{last_name}', p_incomplete => true)) $q$, 1);

select tests.row_count('PT13 [+] the sheet of B1 holds its two members, with department, duty and spouse', $q$ select 1 from jsonb_array_elements(public.people_sheet(tests.org('org1'))) r
  where r ->> 'last' = 'Alpha' and r #>> '{departments,0,duty}' = 'Chantre' and r ->> 'spouse' like 'Member1%' and jsonb_array_length(public.people_sheet(tests.org('org1'))) = 2 $q$, 1);
select tests.login('overseer');
select tests.row_count('PT14 [+] the senior pastor also sees the visitor of B2', $q$ select 1 from jsonb_array_elements(public.people_sheet(tests.org('org1'))) r where r ->> 'last' = 'Beta' and r ->> 'state' = 'visitor' $q$, 1);
select tests.login('member1');
select tests.rejects('PT15 [-] a member does not read the sheet', $q$ select public.people_sheet(tests.org('org1')) $q$);
select tests.login('org2_admin');
select tests.rejects('PT16 [-] another church does not read ours', $q$ select public.people_sheet(tests.org('org1')) $q$);
select tests.rejects('PT17 [-] … nor takes a list out', $q$ select public.log_people_extract(tests.org('org1'), 'extraction', 3, '{}') $q$);

-- Saved filters
select tests.login('b1_admin');
select tests.affects('PT18 [+] a filter is saved', $q$ insert into public.people_filters (organization_id, name, query) values (tests.org('org1'), 'Chantres', '{"base": []}') returning 1 $q$, 1);
select tests.rejects('PT19 [-] two filters cannot have the same name', $q$ insert into public.people_filters (organization_id, name, query) values (tests.org('org1'), ' chantres ', '{"base": []}') $q$, '23505');
select tests.rejects('PT20 [-] no filter in another church', $q$ insert into public.people_filters (organization_id, name, query) values (tests.org('org2'), 'X', '{}') $q$);
select tests.login('member1');
select tests.sees_nothing('PT21 [-] a member sees no filter', $q$ select 1 from public.people_filters $q$);
select tests.rejects('PT22 [-] … nor saves one', $q$ insert into public.people_filters (organization_id, name, query) values (tests.org('org1'), 'Y', '{}') $q$);
select tests.login('org2_admin');
select tests.sees_nothing('PT23 [-] another church sees none of ours', $q$ select 1 from public.people_filters where name = 'Chantres' $q$);

-- Families
select tests.login('b1_admin');
select tests.row_count('PT24 [+] the missing family is created and Member1 placed in it', $q$ select 1 where public.create_families(tests.org('org1'), jsonb_build_array(jsonb_build_object('name', 'Famille MEMBER1 Test', 'branch', tests.branch('B1'), 'people', jsonb_build_array(jsonb_build_object('id', tests.person('Member1'), 'role', 'head'))))) = 1 $q$, 1);
select tests.row_count('PT25 [+] … and its name is marked as automatic', $q$ select 1 from public.persons p join public.households h on h.id = p.household_id where p.id = tests.person('Member1') and h.name = 'Famille MEMBER1 Test' and not h.named_by_hand $q$, 1);
select tests.rejects('PT26 [-] a person who has a family is not moved', $q$ select public.create_families(tests.org('org1'), jsonb_build_array(jsonb_build_object('name', 'Autre famille', 'branch', tests.branch('B1'), 'people', jsonb_build_array(jsonb_build_object('id', tests.person('Alpha'), 'role', 'head'))))) $q$);
select tests.row_count('PT27 [+] … and no empty family is left behind', $q$ select 1 from public.households where name = 'Autre famille' $q$, 0);
select tests.affects('PT28 [+] a renamed family is no longer automatic', $q$ update public.households set name = 'Famille Unie' where name = 'Famille MEMBER1 Test' returning 1 $q$, 1);
select tests.row_count('PT29 [+] …', $q$ select 1 from public.households where name = 'Famille Unie' and named_by_hand $q$, 1);
select tests.login('member1');
select tests.rejects('PT30 [-] a member creates no family', $q$ select public.create_families(tests.org('org1'), jsonb_build_array(jsonb_build_object('name', 'Z', 'branch', tests.branch('B1'), 'people', '[]'::jsonb))) $q$);

-- Documents
select tests.login('b1_admin');
select tests.affects('PT31 [+] a document is attached to Alpha', $q$ select public.add_person_file(tests.person('Alpha'), 'Acte de baptême', 'data:application/pdf;base64,JVBERi0=') $q$, 1);
select tests.rejects('PT32 [-] only pictures and PDF', $q$ select public.add_person_file(tests.person('Alpha'), 'x', 'data:text/html;base64,PGI+') $q$, '23514');
select tests.rejects('PT33 [-] nobody writes the table directly', $q$ insert into public.person_files (organization_id, person_id, name, data) values (tests.org('org1'), tests.person('Alpha'), 'x', 'data:image/jpeg;base64,AAAA') $q$);
select tests.row_count('PT34 [+] the office reads it', $q$ select 1 from public.person_files where name = 'Acte de baptême' $q$, 1);
select tests.login('b2_admin');
select tests.sees_nothing('PT35 [-] another local church does not', $q$ select 1 from public.person_files $q$);
select tests.rejects('PT36 [-] … nor adds one', $q$ select public.add_person_file(tests.person('Alpha'), 'x', 'data:image/jpeg;base64,AAAA') $q$);
select tests.login('member1');
select tests.sees_nothing('PT37 [-] a member does not', $q$ select 1 from public.person_files $q$);
select tests.login('org2_admin');
select tests.sees_nothing('PT38 [-] another church does not', $q$ select 1 from public.person_files $q$);
select tests.login('b1_admin');
select tests.affects('PT39 [+] the office removes it', $q$ select public.remove_person_file((select id from public.person_files limit 1)) $q$, 1);
select tests.owner();
select tests.row_count('PT40 [+] both are in the access log, without the document itself', $q$ select 1 from public.access_logs where event = 'person_file' and detail ->> 'name' = 'Acte de baptême' and detail::text not like '%JVBER%' $q$, 2);

-- Cards and wishes
select tests.login('b1_admin');
select tests.row_count('PT41 [+] a card is renewed to the end of next year', $q$ select 1 where public.renew_member_card(tests.member('Alpha')) = make_date(extract(year from current_date)::int + 1, 12, 31) $q$, 1);
select tests.affects('PT42 [+] a wish is marked as sent', $q$ select public.mark_celebration(tests.person('Alpha'), 'birthday', current_date + 3, true) $q$, 1);
select tests.affects('PT43 [+] … twice changes nothing', $q$ select public.mark_celebration(tests.person('Alpha'), 'birthday', current_date + 3, true) $q$, 1);
select tests.row_count('PT44 [+] … one mark', $q$ select 1 from public.celebration_sends $q$, 1);
select tests.affects('PT45 [+] … and it can be taken back', $q$ select public.mark_celebration(tests.person('Alpha'), 'birthday', current_date + 3, false) $q$, 1);
select tests.row_count('PT46 [+] … no mark', $q$ select 1 from public.celebration_sends $q$, 0);
select tests.login('member1');
select tests.rejects('PT47 [-] a member renews no card', $q$ select public.renew_member_card(tests.member('Alpha')) $q$);
select tests.rejects('PT48 [-] … and marks no wish', $q$ select public.mark_celebration(tests.person('Alpha'), 'birthday', current_date + 3, true) $q$);
select tests.owner();
update public.persons set married_on = current_date + 5 - interval '10 years' where id = tests.person('Alpha');
select tests.login('b1_admin');
select tests.row_count('PT49 [+] the wedding gives the spouse''s number, from the record when the spouse has none', $q$ select 1 from public.upcoming_celebrations(tests.org('org1'), 30) where kind = 'wedding' and partner_phone = '+243 97 000 00 09' $q$, 1);

-- Requests
select tests.owner();
insert into public.membership_requests (organization_id, branch_id, first_name, last_name, phone) values (tests.org('org1'), tests.branch('B1'), 'Paul', 'REFUS', '+243970000077');
select tests.login('b2_admin');
select tests.rejects('PT50 [-] another local church does not acknowledge it', $q$ select public.acknowledge_membership_request((select id from public.membership_requests where last_name = 'REFUS')) $q$);
select tests.login('b1_admin');
select tests.affects('PT51 [+] the office acknowledges it', $q$ select public.acknowledge_membership_request((select id from public.membership_requests where last_name = 'REFUS')) $q$, 1);
select tests.row_count('PT52 [+] … and it shows', $q$ select 1 from jsonb_array_elements(public.membership_requests_waiting(tests.org('org1'))) r where r ->> 'last_name' = 'REFUS' and r ->> 'acknowledged_at' is not null $q$, 1);
select tests.affects('PT53 [+] it is refused with a reason', $q$ select public.refuse_membership_request((select id from public.membership_requests where last_name = 'REFUS'), 'Fiche en double') $q$, 1);
select tests.row_count('PT54 [+] … kept', $q$ select 1 from public.membership_requests where last_name = 'REFUS' and status = 'rejected' and refusal_reason = 'Fiche en double' $q$, 1);
select tests.anon();
select tests.rejects('PT55 [-] a visitor reads no sheet', $q$ select public.people_sheet(tests.org('org1')) $q$);
rollback;
