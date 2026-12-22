-- CHURCH OS · Member list as in SLM App 7.5 (first letters, age, gender,
-- extra fields, family) and private member photos.

\echo
\echo == MD. Member list and photos
begin;
select tests.membership_setup();
select tests.login('org1_admin');
select tests.row_count('MD01 [+] two first letters find the names that start with them',
  $q$ select 1 from public.member_directory(tests.org('org1'), 'Al') where last_name = 'Alpha' $q$, 1);
select tests.row_count('MD02 [-] … not names that only contain them',
  $q$ select 1 from public.member_directory(tests.org('org1'), 'lp') $q$, 0);
select tests.row_count('MD03 [+] a longer search still finds a name anywhere',
  $q$ select 1 from public.member_directory(tests.org('org1'), 'lpha') where last_name = 'Alpha' $q$, 1);
select tests.row_count('MD04 [+] the family comes back with the member',
  $q$ select 1 from public.member_directory(tests.org('org1')) where last_name = 'Alpha' and household_name = 'Famille Alpha' $q$, 1);
update public.persons set gender = 'female', date_of_birth = current_date - interval '30 years', custom_fields = '{}'
 where id = tests.person('Alpha');
select tests.row_count('MD05 [+] filter by gender and age',
  $q$ select 1 from public.member_directory(tests.org('org1'), p_gender => 'female', p_age_min => 25, p_age_max => 35) $q$, 1);
select tests.row_count('MD06 [-] … nobody outside the age range',
  $q$ select 1 from public.member_directory(tests.org('org1'), p_gender => 'female', p_age_min => 31) $q$, 0);
select tests.row_count('MD07 [-] a field filter with an odd key finds nothing rather than failing',
  $q$ select 1 from public.member_directory(tests.org('org1'), p_field_key => 'x;drop', p_field_value => 'a') $q$, 0);
select tests.login('org2_admin');
select tests.sees_nothing('MD08 [-] another church sees none of these members', $q$ select 1 from public.member_directory(tests.org('org1')) $q$);

select tests.login('org1_admin');
select tests.affects('MD09 [+] the church office stores a member photo at the member''s path',
  $q$ insert into storage.objects (bucket_id, name) values ('member-photos', tests.org('org1') || '/' || tests.person('Alpha') || '/photo.jpg') $q$, 1);
select tests.affects('MD10 [+] … and puts it on the record',
  $q$ update public.persons set photo_path = tests.org('org1') || '/' || tests.person('Alpha') || '/photo.jpg' where id = tests.person('Alpha') $q$, 1);
select tests.rejects('MD11 [-] no photo under another church''s path',
  $q$ insert into storage.objects (bucket_id, name) values ('member-photos', tests.org('org2') || '/' || tests.person('Gamma') || '/photo.jpg') $q$);
select tests.rejects('MD12 [-] no photo at a path that is not a person''s',
  $q$ insert into storage.objects (bucket_id, name) values ('member-photos', 'anything/photo.jpg') $q$);
select tests.row_count('MD13 [+] the church office sees the photo',
  $q$ select 1 from storage.objects where bucket_id = 'member-photos' $q$, 1);
select tests.login('member1');
select tests.rejects('MD14 [-] a member cannot change a photo, even their own',
  $q$ update public.persons set photo_path = 'x' where profile_id = tests.uid('member1') $q$);
select tests.sees_nothing('MD15 [-] a member does not see another member''s photo',
  $q$ select 1 from storage.objects where bucket_id = 'member-photos' $q$);
select tests.rejects('MD16 [-] a member cannot upload a photo',
  $q$ insert into storage.objects (bucket_id, name) values ('member-photos', tests.org('org1') || '/' || tests.person('Member1') || '/me.jpg') $q$);
rollback;

\echo == MH. Families with their people
begin;
select tests.membership_setup();
select tests.login('org1_admin');
select tests.row_count('MH01 [+] a family comes with the names of its people',
  $q$ select 1 from public.household_directory(tests.org('org1')) d, jsonb_array_elements(d.people) p where d.name = 'Famille Alpha' and p ->> 'last_name' = 'Alpha' $q$, 1);
select tests.row_count('MH02 [+] a family is found by the name of someone in it',
  $q$ select 1 from public.household_directory(tests.org('org1'), 'Test Alpha') where name = 'Famille Alpha' $q$, 1);
select tests.login('org2_admin');
select tests.sees_nothing('MH03 [-] another church sees none of these families', $q$ select 1 from public.household_directory(tests.org('org1')) $q$);
rollback;

\echo == MW. Work: situation, trade, activity or business
begin;
select tests.membership_setup();
select tests.owner();
update public.persons set custom_fields = '{"profession": "Libérale"}' where id = tests.person('Alpha');
update public.persons set custom_fields = '{"profession": "Entrepreneur dans le secteur d’assainissement."}' where id = tests.person('Member1');
select tests.row_count('MW01 [+] a 7.5 profession that is only a situation word becomes the situation',
  $q$ select 1 where app.work_sort(tests.org('org1')) = 2 $q$, 1);
select tests.row_count('MW02 [+] … and leaves the trade field',
  $q$ select 1 from public.persons where id = tests.person('Alpha') and custom_fields = '{"situation_pro": "liberale"}' $q$, 1);
select tests.row_count('MW03 [+] an entrepreneur''s longer text becomes the activity',
  $q$ select 1 from public.persons where id = tests.person('Member1') and custom_fields ->> 'situation_pro' = 'entrepreneur'
        and custom_fields ->> 'activite' like 'Entrepreneur dans%' and not custom_fields ? 'profession' $q$, 1);
select tests.row_count('MW04 [-] a trade is not a situation and stays as it is',
  $q$ select 1 where app.work_situation_of('Ingénieur De Mines') is null and app.work_situation_of('Chômeuse') = 'sans_emploi' $q$, 1);
select tests.row_count('MW05 [-] sorting again changes nothing',
  $q$ select 1 where app.work_sort(tests.org('org1')) = 0 $q$, 1);
select tests.login('org1_admin');
select tests.row_count('MW06 [+] the list filters on the situation and returns it with the activity',
  $q$ select 1 from public.member_directory(tests.org('org1'), p_field_key => 'situation_pro', p_field_value => 'entrepreneur')
        where extra ->> 'activite' like 'Entrepreneur dans%' $q$, 1);
select tests.affects('MW07 [+] the church office saves work answers without defining extra fields',
  $q$ update public.persons set custom_fields = '{"situation_pro": "sans_emploi", "profession": "Maçon", "activite": "Petit commerce"}' where id = tests.person('Alpha') $q$, 1);
select tests.rejects('MW08 [-] a situation outside the list is refused',
  $q$ update public.persons set custom_fields = '{"situation_pro": "astronaute"}' where id = tests.person('Alpha') $q$, '23514');
select tests.rejects('MW09 [-] the sorting is not open to logins',
  $q$ select app.work_sort(tests.org('org1')) $q$);
rollback;
