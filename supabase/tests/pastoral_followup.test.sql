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
