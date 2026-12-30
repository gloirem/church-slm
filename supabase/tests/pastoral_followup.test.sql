-- CHURCH OS · Around an interview: notes, needs (groups), entrusted follow-ups,
-- the shared agenda. Uses tests.care_setup(): delegate and overseer are
-- counsellors of B1, b2_admin is Senior Pastor of org1; member1 only has a
-- member's account; b1_admin and org1_admin hold no care permission.
create function tests.need(p_name text) returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.pastoral_needs where organization_id = tests.org('org1') and name_key = app.fold(p_name) $$;
create function tests.entrusted(p_name text) returns uuid language sql stable security definer set search_path = '' as $$
  select a.id from public.pastoral_assignments a left join public.persons p on p.id = a.person_id where coalesce(p.last_name, a.external_name) = p_name order by a.created_at desc limit 1 $$;
create function tests.note(p_person text, p_label text, p_body text) returns void language sql as $$
  insert into public.pastoral_comments (organization_id, branch_id, person_id, external_name, label, body)
  values (tests.org('org1'), tests.branch('B1'), tests.person(p_person), case when tests.person(p_person) is null then p_person end, p_label, p_body) $$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == PF. Notes, needs and entrusted follow-ups
begin;
select tests.care_setup();
select tests.login('delegate');
select tests.note('Alpha', 'Emploi', 'secret de Alpha');
select tests.note('Member1', ' emploi ', 'secret de Member1');
select tests.note('Visiteur Kasongo', 'Mariage', 'secret du visiteur');
select tests.row_count('PF01 [+] a note files its person under its need, one spelling per need',
  $q$ select 1 from public.pastoral_need_people where need_id = tests.need('EMPLOI') and status = 'open' $q$, 2);
select tests.row_count('PF02 [+] … two needs in all', $q$ select 1 from public.pastoral_needs $q$, 2);
select tests.affects('PF03 [+] a pastor puts several people under a need at once, one of them a visitor',
  $q$ select public.group_people_under_need(tests.org('org1'), 'Santé', array['m:' || tests.person('Alpha'), 'x:Visiteur Kasongo', 'x:visiteur  kasongo'], tests.branch('B1')) $q$, 1);
select tests.row_count('PF04 [+] … each person once', $q$ select 1 from public.pastoral_need_people where need_id = tests.need('Santé') $q$, 2);
select tests.affects('PF05 [+] someone is better', $q$ update public.pastoral_need_people set status = 'resolved' where need_id = tests.need('Emploi') and person_id = tests.person('Alpha') $q$, 1);
select tests.row_count('PF06 [+] … the day is kept', $q$ select 1 from public.pastoral_need_people where resolved_on is not null $q$, 1);
select tests.rejects('PF07 [-] the person of a line is fixed', $q$ update public.pastoral_need_people set person_id = tests.person('Member1') where need_id = tests.need('Santé') $q$);
select tests.rejects('PF08 [-] a group that is not empty is not removed', $q$ select public.remove_need(tests.need('Santé')) $q$, '23514');

select tests.login('b1_admin');
select tests.sees_nothing('PF09 [-] an administrator of the branch sees no need', $q$ select 1 from public.pastoral_needs $q$);
select tests.sees_nothing('PF10 [-] … nor who has one', $q$ select 1 from public.pastoral_need_people $q$);
select tests.rejects('PF11 [-] … and groups nobody', $q$ select public.group_people_under_need(tests.org('org1'), 'Emploi', array['m:' || tests.person('Alpha')]) $q$);
select tests.rejects('PF12 [-] … and entrusts nobody', $q$ select public.entrust_followup(tests.org('org1'), jsonb_build_object('assignee', tests.uid('member1'), 'instruction', 'Appeler', 'people', jsonb_build_array('m:' || tests.person('Alpha')))) $q$);
select tests.sees_nothing('PF13 [-] … and reads no list of accounts', $q$ select 1 from public.church_accounts(tests.org('org1')) $q$);
select tests.login('org1_admin');
select tests.sees_nothing('PF14 [-] the administrator of the church neither', $q$ select 1 from public.pastoral_need_people $q$);

select tests.login('delegate');
select tests.rejects('PF15 [-] nobody outside the church can be chosen', $q$ select public.entrust_followup(tests.org('org1'), jsonb_build_object('assignee', tests.uid('org2_admin'), 'instruction', 'Appeler', 'people', jsonb_build_array('m:' || tests.person('Alpha')))) $q$, '23514');
select tests.rejects('PF16 [-] nor a person of another church', $q$ select public.entrust_followup(tests.org('org1'), jsonb_build_object('assignee', tests.uid('member1'), 'instruction', 'Appeler', 'people', jsonb_build_array('m:' || tests.person('Beta')))) $q$);
select tests.row_count('PF17 [+] a whole need is entrusted: only those still followed',
  $q$ select 1 where public.entrust_followup(tests.org('org1'), jsonb_build_object('assignee', tests.uid('b1_admin'), 'need_id', tests.need('Emploi'), 'instruction', 'Appeler cette semaine', 'due_on', current_date + 7)) = 1 $q$, 1);
select tests.rejects('PF18 [-] … not twice to the same person', $q$ select public.entrust_followup(tests.org('org1'), jsonb_build_object('assignee', tests.uid('b1_admin'), 'need_id', tests.need('Emploi'), 'instruction', 'Encore')) $q$, '23505');
select tests.affects('PF19 [+] a visitor is entrusted to a member, with the need shown',
  $q$ select public.entrust_followup(tests.org('org1'), jsonb_build_object('assignee', tests.uid('member1'), 'need_id', tests.need('Mariage'), 'show_need', true, 'instruction', 'Rendre visite', 'people', jsonb_build_array('x:Visiteur Kasongo'))) $q$, 1);
select tests.rejects('PF20 [-] a follow-up is not written straight in the table', $q$ update public.pastoral_assignments set status = 'done', closed_at = now() $q$);

select tests.login('b1_admin');
select tests.row_count('PF21 [+] the one chosen reads the person and the instruction', $q$ select 1 from jsonb_array_elements(public.my_entrusted(tests.org('org1'))) j where j ->> 'instruction' = 'Appeler cette semaine' and j ->> 'name' like '%Member1%' $q$, 1);
select tests.row_count('PF22 [-] … not the notes, nor the need, which the pastor did not tick', $q$ select 1 where public.my_entrusted(tests.org('org1'))::text !~* 'secret|emploi' $q$, 1);
select tests.sees_nothing('PF23 [-] … and still nothing of the notes', $q$ select 1 from public.pastoral_comments $q$);
select tests.sees_nothing('PF24 [-] … nor of the follow-ups of others', $q$ select 1 from public.pastoral_assignments $q$);
select tests.row_count('PF25 [+] the notification names nobody', $q$ select 1 from public.notifications where source_kind = 'pastoral' and link = '/me/entrusted' and title || body !~* 'member1|emploi|appeler' $q$, 1);
select tests.affects('PF26 [+] they give news', $q$ select public.write_followup_news(tests.entrusted('Member1'), 'Je l’ai appelé, il va mieux.') $q$, 1);
select tests.rejects('PF27 [-] handing back needs a word', $q$ select public.write_followup_news(tests.entrusted('Member1'), '', 'returned') $q$, '23514');
select tests.affects('PF28 [+] they finish', $q$ select public.write_followup_news(tests.entrusted('Member1'), '', 'done') $q$, 1);
select tests.rejects('PF29 [-] … then write no more', $q$ select public.write_followup_news(tests.entrusted('Member1'), 'Encore') $q$, '23514');
select tests.rejects('PF30 [-] nor anything on the follow-up of someone else', $q$ select public.write_followup_news(tests.entrusted('Visiteur Kasongo'), 'Curieux') $q$, '42501');

select tests.login('member1');
select tests.row_count('PF31 [+] a member reads what was entrusted to them, with the need', $q$ select 1 from jsonb_array_elements(public.my_entrusted(tests.org('org1'))) j where j ->> 'need' = 'Mariage' and j ->> 'name' = 'Visiteur Kasongo' $q$, 1);
select tests.affects('PF32 [+] … and hands it back with a word', $q$ select public.write_followup_news(tests.entrusted('Visiteur Kasongo'), 'Numéro injoignable', 'returned') $q$, 1);

select tests.login('delegate');
select tests.row_count('PF33 [+] the pastor reads the news', $q$ select 1 from public.pastoral_assignment_news $q$, 2);
select tests.row_count('PF34 [+] … and was told, three times, without a name', $q$ select 1 from public.notifications where source_kind = 'pastoral' and title || body !~* 'kasongo|member1' $q$, 3);
select tests.affects('PF35 [+] the pastor opens it again with a word', $q$ select public.write_followup_news(tests.entrusted('Visiteur Kasongo'), 'Voici son nouveau numéro', 'open') $q$, 1);
select tests.affects('PF36 [+] … then takes it back', $q$ select public.withdraw_followup(tests.entrusted('Visiteur Kasongo')) $q$, 1);
select tests.login('member1');
select tests.row_count('PF37 [-] … and the member no longer sees it', $q$ select 1 where public.my_entrusted(tests.org('org1')) = '[]' $q$, 1);
select tests.rejects('PF38 [-] a member cannot take a follow-up back', $q$ select public.withdraw_followup(tests.entrusted('Member1')) $q$);
select tests.anon();
select tests.rejects('PF39 [-] a visitor of the site reads nothing', $q$ select public.my_entrusted(tests.org('org1')) $q$);

select tests.owner();
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id) values (tests.org('org1'), tests.uid('outsider'), tests.role('pastoral_counselor'), 'branch', tests.branch('B1'));
select tests.login('outsider');
select tests.rejects('PF40 [-] another counsellor does not rename a need someone else created', $q$ select public.rename_need(tests.need('Emploi'), 'Travail') $q$);
select tests.login('b2_admin');
select tests.affects('PF41 [+] the senior pastor does: joining two needs into one', $q$ select public.rename_need(tests.need('Emploi'), 'santé') $q$, 1);
select tests.row_count('PF42 [+] … everyone is in the group, once', $q$ select 1 from public.pastoral_need_people where need_id = tests.need('Santé') $q$, 3);
select tests.row_count('PF43 [+] … and the notes carry the new name', $q$ select 1 from public.pastoral_comments where label = 'santé' $q$, 2);
rollback;

\echo
\echo == PG. The agenda shared
begin;
select tests.care_setup();
select tests.login('delegate');
insert into public.pastor_calendar_entries (organization_id, owner_profile_id, kind, title, starts_at, ends_at, place, visibility) values
  (tests.org('org1'), tests.uid('delegate'), 'visit', 'Visite des malades', now() + interval '1 day', now() + interval '1 day 2 hours', 'Hôpital', 'delegates'),
  (tests.org('org1'), tests.uid('delegate'), 'personal', 'Anniversaire', now() + interval '2 days', now() + interval '2 days 2 hours', 'Maison', 'private');
select tests.affects('PG01 [+] a pastor shares the busy hours with a member', $q$ select public.share_my_agenda(tests.org('org1'), tests.uid('member1'), 'busy', true, null) $q$, 1);
select tests.rejects('PG02 [-] not with someone of another church', $q$ select public.share_my_agenda(tests.org('org1'), tests.uid('org2_admin'), 'full', false, null) $q$, '23514');
select tests.rejects('PG03 [-] nor until a day gone by', $q$ select public.share_my_agenda(tests.org('org1'), tests.uid('b1_admin'), 'full', false, current_date - 3) $q$, '23514');
select tests.login('member1');
select tests.row_count('PG04 [+] the member sees two busy blocks, without a word on either',
  $q$ select 1 from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') where title is null and place is null and kind = 'other' and is_private $q$, 2);
select tests.rejects('PG05 [-] … and adds nothing', $q$ select public.delegate_book(tests.org('org1'), tests.uid('delegate'), 'visit', 'x', now(), now() + interval '1 hour') $q$);
select tests.row_count('PG06 [+] … and was told', $q$ select 1 from public.notifications where link = '/me/agenda' $q$, 1);
select tests.rejects('PG07 [-] a member shares no pastoral agenda', $q$ select public.share_my_agenda(tests.org('org1'), tests.uid('delegate'), 'full', false, null) $q$);
select tests.login('delegate');
select tests.affects('PG08 [+] the pastor opens more, on the same line', $q$ select public.share_my_agenda(tests.org('org1'), tests.uid('member1'), 'full', true, current_date + 30) $q$, 1);
select tests.row_count('PG09 [+] … one line', $q$ select 1 from public.pastor_calendar_delegates $q$, 1);
select tests.login('member1');
select tests.row_count('PG10 [+] now the title is read, the private one stays hidden', $q$ select 1 from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') where title = 'Visite des malades' $q$, 1);
select tests.row_count('PG11 [-] … not a word of the private one', $q$ select 1 where (select string_agg(a::text, ' ') from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') a) !~* 'anniversaire|maison|personal' $q$, 1);
select tests.affects('PG12 [+] … and the member adds a visit', $q$ select public.delegate_book(tests.org('org1'), tests.uid('delegate'), 'visit', 'Visite', now() + interval '3 days', now() + interval '3 days 1 hour') $q$, 1);
select tests.owner();
update public.pastor_calendar_delegates set until_on = current_date - 3;
select tests.login('member1');
select tests.sees_nothing('PG13 [-] once the day has passed, nothing', $q$ select 1 from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') $q$);
select tests.sees_nothing('PG14 [-] … not even the name', $q$ select 1 from public.my_calendars(tests.org('org1')) $q$);
rollback;

\echo
\echo == PV. Corrected notes keep their old text
begin;
select tests.care_setup();
select tests.login('delegate');
select tests.note('Alpha', 'Emploi', 'premier texte');
select tests.affects('PV01 [+] the pastor corrects a note', $q$ update public.pastoral_comments set body = 'texte corrigé', label = 'Santé' where body = 'premier texte' $q$, 1);
select tests.row_count('PV02 [+] … the old text stays', $q$ select 1 from public.pastoral_comment_versions v join public.pastoral_comments c on c.id = v.comment_id where v.body = 'premier texte' and v.label = 'Emploi' and c.body = 'texte corrigé' $q$, 1);
select tests.affects('PV03 [+] a change of date alone keeps nothing', $q$ update public.pastoral_comments set comment_on = comment_on - 1 where body = 'texte corrigé' $q$, 1);
select tests.row_count('PV04 [+] …', $q$ select 1 from public.pastoral_comment_versions $q$, 1);
select tests.rejects('PV05 [-] an old text cannot be rewritten', $q$ update public.pastoral_comment_versions set body = 'x' $q$);
select tests.rejects('PV06 [-] … nor invented', $q$ insert into public.pastoral_comment_versions (organization_id, comment_id, comment_on, label, body) select organization_id, id, comment_on, label, body from public.pastoral_comments $q$);
select tests.login('b1_admin');
select tests.sees_nothing('PV07 [-] an administrator reads no old text', $q$ select 1 from public.pastoral_comment_versions $q$);
select tests.login('member1');
select tests.sees_nothing('PV08 [-] … nor a member', $q$ select 1 from public.pastoral_comment_versions $q$);
select tests.login('delegate');
select tests.affects('PV09 [+] the note is deleted', $q$ delete from public.pastoral_comments where body = 'texte corrigé' $q$, 1);
select tests.owner();
select tests.row_count('PV10 [+] … with its old text, and no copy in the general audit log', $q$ select 1 where not exists (select 1 from public.pastoral_comment_versions) and not exists (select 1 from public.audit_logs where table_name = 'pastoral_comment_versions') $q$, 1);
rollback;

\echo
\echo == PW. One need settled, another begins
begin;
select tests.care_setup();
create function tests.state(p_person text, p_need text) returns text language sql stable security definer set search_path = '' as $$
  select n.status from public.pastoral_need_people n where n.need_id = tests.need(p_need) and n.person_id = tests.person(p_person) $$;
create function tests.place(p_person text, p_need text) returns uuid language sql stable security definer set search_path = '' as $$
  select n.id from public.pastoral_need_people n where n.need_id = tests.need(p_need) and n.person_id = tests.person(p_person) $$;
create function tests.words(p_person text, p_label text, p_body text) returns jsonb language sql stable as $$
  select jsonb_build_object('organization_id', tests.org('org1'), 'branch_id', tests.branch('B1'), 'person_id', tests.person(p_person), 'comment_on', current_date, 'label', p_label, 'body', p_body) $$;
grant execute on all functions in schema tests to authenticated;
select tests.login('delegate');
select tests.note('Alpha', 'Emploi', 'cherche un travail');
select tests.note('Member1', 'Emploi', 'aussi');
select tests.affects('PW01 [+] a new note, the first need being settled', $q$ select public.save_pastoral_note(null, tests.words('Alpha', 'Santé', 'a trouvé ; soucis de santé'), array[tests.place('Alpha', 'Emploi'), tests.place('Member1', 'Emploi')]) $q$, 1);
select tests.row_count('PW02 [+] … she left the first group for the second, and nobody else moved',
  $q$ select 1 where tests.state('Alpha', 'Emploi') = 'resolved' and tests.state('Alpha', 'Santé') = 'open' and tests.state('Member1', 'Emploi') = 'open' $q$, 1);
select tests.affects('PW03 [+] a last note on the need that is settled', $q$ select public.save_pastoral_note(null, tests.words('Alpha', 'Santé', 'guérie'), array[tests.place('Alpha', 'Santé')]) $q$, 1);
select tests.row_count('PW04 [+] … closes it', $q$ select 1 where tests.state('Alpha', 'Santé') = 'resolved' $q$, 1);
select tests.affects('PW05 [+] correcting a note can move the person too', $q$ select public.save_pastoral_note((select id from public.pastoral_comments where body = 'aussi'), tests.words('Member1', 'Mariage', 'aussi'), array[tests.place('Member1', 'Emploi')]) $q$, 1);
select tests.row_count('PW06 [+] …', $q$ select 1 where tests.state('Member1', 'Emploi') = 'resolved' and tests.state('Member1', 'Mariage') = 'open' $q$, 1);
select tests.login('b1_admin');
select tests.rejects('PW07 [-] an administrator writes no note', $q$ select public.save_pastoral_note(null, tests.words('Alpha', 'Santé', 'x')) $q$);
select tests.rejects('PW08 [-] … and corrects none', $q$ select public.save_pastoral_note(gen_random_uuid(), tests.words('Alpha', 'Santé', 'x')) $q$);
select tests.login('delegate');
select tests.affects('PW09 [+] one note, three groups at once', $q$ select public.save_pastoral_note(null, tests.words('Member1', 'Emploi', 'trois') || '{"also": ["Santé", " mariage ", "Logement"]}') $q$, 1);
select tests.row_count('PW10 [+] … she is followed in all four', $q$ select 1 where tests.state('Member1', 'Emploi') = 'open' and tests.state('Member1', 'Santé') = 'open' and tests.state('Member1', 'Mariage') = 'open' and tests.state('Member1', 'Logement') = 'open' $q$, 1);
select tests.affects('PW11 [+] one need settled', $q$ select public.save_pastoral_note(null, tests.words('Member1', 'Santé', 'suite'), array[tests.place('Member1', 'Emploi')]) $q$, 1);
select tests.row_count('PW12 [+] … she stays in the others', $q$ select 1 where tests.state('Member1', 'Emploi') = 'resolved' and tests.state('Member1', 'Santé') = 'open' and tests.state('Member1', 'Logement') = 'open' $q$, 1);
select tests.affects('PW13 [+] someone put in two groups without a note', $q$ select public.group_people_under_needs(tests.org('org1'), array['Deuil', 'Logement'], array['m:' || tests.person('Alpha')]) $q$, 1);
select tests.row_count('PW14 [+] …', $q$ select 1 where tests.state('Alpha', 'Deuil') = 'open' and tests.state('Alpha', 'Logement') = 'open' $q$, 1);
select tests.rejects('PW15 [-] no group chosen', $q$ select public.group_people_under_needs(tests.org('org1'), '{}', array['m:' || tests.person('Alpha')]) $q$, '23514');
select tests.rejects('PW16 [-] one name too long refuses the whole', $q$ select public.group_people_under_needs(tests.org('org1'), array['Voyage', repeat('x', 41)], array['m:' || tests.person('Alpha')]) $q$, '23514');
select tests.row_count('PW17 [+] … nothing half done', $q$ select 1 where tests.state('Alpha', 'Voyage') is null $q$, 1);
select tests.login('b1_admin');
select tests.rejects('PW18 [-] an administrator groups nobody', $q$ select public.group_people_under_needs(tests.org('org1'), array['Deuil'], array['m:' || tests.person('Alpha')]) $q$);
rollback;
