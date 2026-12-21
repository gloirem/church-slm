-- CHURCH OS · Import from SLM App v7.5. Invented 7.5 data: two churches, two
-- departments, one family (a married couple sharing a child), a visitor with
-- a spouse outside the church, a deceased member of an unknown church with a
-- broken e-mail, and a record without a name.

\echo
\echo == VI. Import from SLM App v7.5
begin;
create function pg_temp.sample(p_collection text) returns jsonb language sql immutable as $$
  select case p_collection
    when 'branches' then '[{"id":"b1","nom":"Sel & Lumière - Siège","statut":"Siège","code":"SLM-C","adresse":"Kolwezi"},
                           {"id":"b2","nom":"Sel & Lumière - Manika","statut":"Extension"}]'
    when 'ministeres' then '[{"id":"d1","nom":"Chorale","description":"Louange"},{"id":"d2","nom":"Accueil"}]'
    when 'familles' then '[{"id":"f1","nom":"Famille Kalala","chef":"m1","dateMariage":"2010-05-01","adresse":"Av. Lumière 3"}]'
    when 'membres' then '[
      {"id":"m1","nom":"Kalala","prenom":"Josué","sexe":"Homme","dateNaissance":"1980-03-02","statut":"Actif",
       "branche":"Sel & Lumière - Siège","famille":"f1","etatCivil":"Marié(e)","telephone":"0812345678",
       "email":"josue@example.org","profession":"Enseignant","dateBapteme":"2001-04-08","bapteme":"Immersion",
       "departements":[{"nom":"Chorale","fonction":"Responsable"}],
       "enfants":[{"nom":"Kalala","prenom":"Daniel","sexe":"Garçon","dateNaissance":"2015-06-01"}]},
      {"id":"m2","nom":"Kalala","prenom":"Ruth","sexe":"Femme","statut":"Actif","branche":"Sel & Lumière - Siège",
       "famille":"f1","etatCivil":"Marié(e)","departements":[{"nom":"Accueil","fonction":""}],
       "enfants":[{"nom":"Kalala","prenom":"Daniel","sexe":"Garçon","dateNaissance":"2015-06-01"}]},
      {"id":"m3","nom":"Mbuyi","prenom":"Grâce","sexe":"Femme","statut":"Visiteur","branche":"Sel & Lumière - Manika",
       "conjointNom":"Mbuyi","conjointPrenom":"Paul","telConjoint":"0990000000"},
      {"id":"m4","nom":"Tshibangu","prenom":"Paul","statut":"Décédé","branche":"Autre église","email":"pas-un-email"},
      {"id":"m5","nom":"","prenom":""}]'
    when 'presences' then '[{"id":"p1","date":"2026-12-13","hommes":40,"femmes":55}]'
  end::jsonb $$;

select tests.login('org1_admin');
select tests.row_count('VI01 [+] the church administrator keeps 2 churches',
  $q$ select 1 where public.v75_stage(tests.org('org1'), 'branches', pg_temp.sample('branches'), date '2026-12-21') = 2 $q$, 1);
select tests.row_count('VI02 [+] … 2 departments, 1 family, 5 members and 1 service',
  $q$ select 1 where public.v75_stage(tests.org('org1'), 'ministeres', pg_temp.sample('ministeres')) = 2
                 and public.v75_stage(tests.org('org1'), 'familles', pg_temp.sample('familles')) = 1
                 and public.v75_stage(tests.org('org1'), 'membres', pg_temp.sample('membres')) = 5
                 and public.v75_stage(tests.org('org1'), 'presences', pg_temp.sample('presences')) = 1 $q$, 1);
select tests.row_count('VI03 [+] keeping the same records again replaces them, no duplicate',
  $q$ select 1 where public.v75_stage(tests.org('org1'), 'branches', pg_temp.sample('branches')) = 2
                 and (select count(*) from public.v75_records where collection = 'branches') = 2 $q$, 1);
select tests.row_count('VI04 [+] the summary lists the 5 kinds kept, nothing applied yet',
  $q$ select 1 from public.v75_summary(tests.org('org1')) where applied = 0 $q$, 5);

-- Others may not.
select tests.login('b1_admin');
select tests.rejects('VI05 [-] a branch administrator cannot import',
  $q$ select public.v75_stage(tests.org('org1'), 'branches', pg_temp.sample('branches')) $q$);
select tests.rejects('VI06 [-] … nor apply', $q$ select * from public.v75_apply(tests.org('org1')) $q$);
select tests.sees_nothing('VI07 [-] … nor read the kept records', $q$ select 1 from public.v75_records $q$);
select tests.login('member1');
select tests.rejects('VI08 [-] a member cannot import', $q$ select * from public.v75_summary(tests.org('org1')) $q$);
select tests.login('org2_admin');
select tests.rejects('VI09 [-] another church''s administrator cannot import into ours',
  $q$ select public.v75_stage(tests.org('org1'), 'membres', pg_temp.sample('membres')) $q$);
select tests.sees_nothing('VI10 [-] … nor read our kept records', $q$ select 1 from public.v75_records $q$);
select tests.anon();
select tests.rejects('VI11 [-] not signed in: refused', $q$ select * from public.v75_apply(tests.org('org1')) $q$);
select tests.rejects('VI12 [-] nobody writes kept records directly',
  $q$ insert into public.v75_records (organization_id, collection, source_id, data) values (tests.org('org1'), 'x', 'y', '{}') $q$);

-- Apply.
select tests.login('org1_admin');
select tests.row_count('VI13 [+] apply: 2 churches, 2 departments, 1 family, 4 members (1 without a name skipped), 1 couple',
  $q$ select 1 from public.v75_apply(tests.org('org1'))
      where (step, created, updated, skipped) in (('branches', 2, 0, 0), ('ministeres', 2, 0, 0), ('familles', 1, 0, 0),
                                                  ('membres', 4, 0, 1), ('couples', 1, 0, 0)) $q$, 5);
select tests.owner();
select tests.row_count('VI14 [+] Josué: active member of the new Siège church, head of the family, married 2010-05-01 (from the family), extra field kept',
  $q$ select 1 from public.persons p join public.members m on m.person_id = p.id join public.branches b on b.id = m.branch_id
      join public.households h on h.id = p.household_id
      where p.first_name = 'Josué' and p.last_name = 'Kalala' and m.status = 'active' and b.name = 'Sel & Lumière - Siège'
        and b.code = 'SLM-C' and p.household_role = 'head' and h.name = 'Famille Kalala' and p.married_on = date '2010-05-01'
        and p.gender = 'male' and p.custom_fields ->> 'profession' = 'Enseignant' and p.custom_fields ->> 'etat_civil' = 'Marié(e)' $q$, 1);
select tests.row_count('VI15 [+] Ruth is the spouse in the family, with the family''s wedding date',
  $q$ select 1 from public.persons where first_name = 'Ruth' and household_role = 'spouse' and married_on = date '2010-05-01' $q$, 1);
select tests.row_count('VI16 [+] Josué and Ruth are linked as spouses once',
  $q$ select 1 from public.person_relationships where kind = 'spouse' and archived_at is null and related_person_id is not null $q$, 1);
select tests.row_count('VI17 [+] Daniel is one person, child of the family, linked to both parents',
  $q$ select 1 from public.persons c where c.first_name = 'Daniel' and c.household_role = 'child' and c.gender = 'male'
        and (select count(*) from public.person_relationships r where r.person_id = c.id and r.kind = 'parent') = 2 $q$, 1);
select tests.row_count('VI18 [+] Josué''s baptism and his role of leader in the choir; Ruth in Accueil',
  $q$ select 1 where exists (select 1 from public.baptisms b join public.persons p on p.id = b.person_id
                             where p.first_name = 'Josué' and b.baptized_on = date '2001-04-08' and b.note = 'Immersion')
                 and exists (select 1 from public.ministry_members mm join public.ministries mi on mi.id = mm.ministry_id
                             join public.persons p on p.id = mm.person_id
                             where p.first_name = 'Josué' and mi.name = 'Chorale' and mi.kind = 'department' and mm.role = 'leader')
                 and exists (select 1 from public.ministry_members mm join public.ministries mi on mi.id = mm.ministry_id
                             join public.persons p on p.id = mm.person_id
                             where p.first_name = 'Ruth' and mi.name = 'Accueil' and mm.role = 'member') $q$, 1);
select tests.row_count('VI19 [+] Grâce is a visitor of Manika (no member record), her husband kept by name',
  $q$ select 1 from public.persons p join public.branches b on b.id = p.primary_branch_id
      where p.first_name = 'Grâce' and p.person_type = 'visitor' and b.name = 'Sel & Lumière - Manika'
        and not exists (select 1 from public.members m where m.person_id = p.id)
        and exists (select 1 from public.person_relationships r where r.person_id = p.id and r.kind = 'spouse'
                    and r.related_name = 'Paul Mbuyi' and r.note = 'Tél. 0990000000') $q$, 1);
select tests.row_count('VI20 [+] Paul Tshibangu: deceased, in the headquarters (unknown church), broken e-mail left out',
  $q$ select 1 from public.persons p join public.members m on m.person_id = p.id
      where p.last_name = 'Tshibangu' and m.status = 'deceased' and m.branch_id = tests.branch('B1') and p.email is null $q$, 1);
select tests.row_count('VI21 [+] every kept record that was used points to what it became',
  $q$ select 1 from public.v75_records where collection in ('branches', 'ministeres', 'familles', 'membres') and target_id is not null $q$, 9);
select tests.row_count('VI22 [+] the service is kept for later, untouched',
  $q$ select 1 from public.v75_records where collection = 'presences' and target_id is null and data ->> 'hommes' = '40' $q$, 1);
select tests.row_count('VI23 [+] the import is in the access log',
  $q$ select 1 from public.access_logs where event = 'import' and profile_id = tests.uid('org1_admin') $q$, 1);

-- Again: updates, never duplicates.
select tests.login('org1_admin');
select tests.row_count('VI24 [+] applying again updates the 4 members and creates nothing',
  $q$ select 1 from public.v75_apply(tests.org('org1'))
      where (step, created, updated) in (('branches', 0, 2), ('ministeres', 0, 2), ('membres', 0, 4), ('couples', 0, 0)) $q$, 4);
select tests.owner();
select tests.row_count('VI25 [+] … still one Daniel, two department places, one baptism, one couple link',
  $q$ select 1 where (select count(*) from public.persons where first_name = 'Daniel') = 1
                 and (select count(*) from public.ministry_members mm join public.persons p on p.id = mm.person_id where p.last_name = 'Kalala') = 2
                 and (select count(*) from public.baptisms) = 1
                 and (select count(*) from public.person_relationships where kind = 'spouse' and archived_at is null and related_person_id is not null) = 1 $q$, 1);
select tests.row_count('VI26 [+] both spouses carry the wedding date',
  $q$ select 1 from public.persons p where p.married_on is not null $q$, 2);
rollback;
