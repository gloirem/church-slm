-- CHURCH OS · Division 13 · calendar, year plan, preaching schedule, invitations, sermon drafts.
-- b2_admin: also Senior Pastor of org1. delegate: also Branch Pastor of B1. b1_admin: the pastor's secretary (Branch Administrator).
create function tests.entry(p_title text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.pastor_calendar_entries where title = p_title $$;
create function tests.invitation(p_counterpart text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.preaching_invitations where counterpart = p_counterpart $$;
create function tests.draft(p_title text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.sermon_drafts where title = p_title $$;
create function tests.planning_setup() returns void language plpgsql as $fn$
begin
  perform tests.membership_setup();
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type) values
    (tests.org('org1'), tests.uid('b2_admin'), tests.role('senior_pastor'), 'organization');
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id) values
    (tests.org('org1'), tests.uid('delegate'), tests.role('branch_pastor'), 'branch', tests.branch('B1'));
end $fn$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == QA. Pastor's calendar and delegates
begin;
select tests.planning_setup();
select tests.login('b1_admin');
select tests.rejects('QA01 [-] a branch administrator keeps no pastoral calendar',
  $q$ insert into public.pastor_calendar_entries (organization_id, owner_profile_id, title, starts_at, ends_at) values (tests.org('org1'), tests.uid('b1_admin'), 'x', now(), now() + interval '1 hour') $q$);
select tests.login('delegate');
select tests.affects('QA02 [+] a pastor writes two entries, one private',
  $q$ insert into public.pastor_calendar_entries (organization_id, owner_profile_id, kind, title, starts_at, ends_at, place, visibility) values
      (tests.org('org1'), tests.uid('delegate'), 'meeting', 'Conseil des anciens', date_trunc('day', now()) + interval '2 days 9 hours', date_trunc('day', now()) + interval '2 days 11 hours', 'Bureau', 'delegates'),
      (tests.org('org1'), tests.uid('delegate'), 'personal', 'Rendez-vous médical', date_trunc('day', now()) + interval '2 days 10 hours', date_trunc('day', now()) + interval '2 days 12 hours', 'Clinique', 'private') $q$, 2);
select tests.rejects('QA03 [-] not in a colleague''s calendar',
  $q$ insert into public.pastor_calendar_entries (organization_id, owner_profile_id, title, starts_at, ends_at) values (tests.org('org1'), tests.uid('b2_admin'), 'x', now(), now() + interval '1 hour') $q$);
select tests.row_count('QA04 [+] the pastor reads the agenda in full, and the double booking is flagged',
  $q$ select 1 from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') where title is not null and conflict $q$, 2);
select tests.login('b1_admin');
select tests.sees_nothing('QA05 [-] the secretary, not yet a delegate, reads nothing',
  $q$ select 1 from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') $q$);
select tests.sees_nothing('QA06 [-] … and nothing from the table', $q$ select 1 from public.pastor_calendar_entries $q$);
select tests.rejects('QA07 [-] nobody names themself a delegate',
  $q$ insert into public.pastor_calendar_delegates (organization_id, owner_profile_id, delegate_profile_id) values (tests.org('org1'), tests.uid('delegate'), tests.uid('b1_admin')) $q$);
select tests.login('delegate');
select tests.rejects('QA08 [-] a delegate must belong to the church',
  $q$ insert into public.pastor_calendar_delegates (organization_id, owner_profile_id, delegate_profile_id) values (tests.org('org1'), tests.uid('delegate'), tests.uid('org2_admin')) $q$);
select tests.affects('QA09 [+] the pastor names the secretary as delegate',
  $q$ insert into public.pastor_calendar_delegates (organization_id, owner_profile_id, delegate_profile_id) values (tests.org('org1'), tests.uid('delegate'), tests.uid('b1_admin')) $q$, 1);
select tests.affects('QA10 [+] a member asks for counselling and the pastor confirms it',
  $q$ insert into public.counseling_appointments (organization_id, branch_id, person_id, topic, status, starts_at, ends_at)
      values (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), 'Sujet intime', 'confirmed', date_trunc('day', now()) + interval '3 days 9 hours', date_trunc('day', now()) + interval '3 days 10 hours') $q$, 1);
select tests.login('b1_admin');
select tests.row_count('QA11 [+] the delegate now sees three blocks',
  $q$ select 1 from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') $q$, 3);
select tests.row_count('QA12 [+] … the ordinary entry with its title',
  $q$ select 1 from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') where title = 'Conseil des anciens' and place = 'Bureau' $q$, 1);
select tests.row_count('QA13 [-] … the private entry and the counselling appointment as busy blocks without a word',
  $q$ select 1 from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') where is_private and title is null and place is null $q$, 2);
select tests.row_count('QA14 [-] … no text of either anywhere in what the delegate receives',
  $q$ select 1 where (select string_agg(a::text, ' ') from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') a) !~* 'médical|clinique|intime' $q$, 1);
select tests.affects('QA15 [+] the delegate books a visit in the pastor''s calendar',
  $q$ select public.delegate_book(tests.org('org1'), tests.uid('delegate'), 'visit', 'Visite famille Kabeya', now() + interval '5 days', now() + interval '5 days 1 hour', 'Quartier Latin') $q$, 1);
select tests.rejects('QA16 [-] … not in another pastor''s',
  $q$ select public.delegate_book(tests.org('org1'), tests.uid('b2_admin'), 'visit', 'x', now() + interval '5 days', now() + interval '5 days 1 hour') $q$);
select tests.row_count('QA17 [+] … and finds the calendar in the list of those open to them',
  $q$ select 1 from public.my_calendars(tests.org('org1')) where not mine and can_book $q$, 1);
select tests.login('b2_admin');
select tests.sees_nothing('QA18 [-] the senior pastor does not read a colleague''s calendar',
  $q$ select 1 from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') union all select 1 from public.pastor_calendar_entries $q$);
select tests.login('delegate');
select tests.row_count('QA19 [+] the pastor sees the visit booked for them, and the counselling slot as a busy block too',
  $q$ select 1 from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') where title = 'Visite famille Kabeya' or (source = 'counselling' and title is null) $q$, 2);
select tests.affects('QA20 [+] the pastor withdraws the delegation', $q$ update public.pastor_calendar_delegates set revoked_at = now() $q$, 1);
select tests.login('b1_admin');
select tests.sees_nothing('QA21 [-] the former delegate reads nothing any more',
  $q$ select 1 from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') $q$);
select tests.login('org2_admin');
select tests.sees_nothing('QA22 [-] another church reads nothing',
  $q$ select 1 from public.pastor_agenda(tests.org('org1'), tests.uid('delegate'), now(), now() + interval '7 days') union all select 1 from public.my_calendars(tests.org('org1')) union all select 1 from public.staff_directory(tests.org('org1')) $q$);
rollback;

\echo
\echo == QB. Year plan and preaching schedule
begin;
select tests.planning_setup();
select tests.login('delegate');
select tests.rejects('QB01 [-] a branch pastor does not write the church''s year plan',
  $q$ insert into public.ministry_year_plans (organization_id, year, theme) values (tests.org('org1'), 2027, 'x') $q$);
select tests.login('b2_admin');
select tests.affects('QB02 [+] the senior pastor writes the plan for 2027 …',
  $q$ insert into public.ministry_year_plans (organization_id, year, theme, status, approved_by) values (tests.org('org1'), 2027, 'Année de la moisson', 'approved', tests.uid('b2_admin')) $q$, 1);
select tests.row_count('QB03 [+] … which starts as a draft whatever was sent', $q$ select 1 from public.ministry_year_plans where status = 'draft' and approved_by is null $q$, 1);
select tests.rejects('QB04 [-] one plan per year', $q$ insert into public.ministry_year_plans (organization_id, year, theme) values (tests.org('org1'), 2027, 'Doublon') $q$, '23505');
select tests.affects('QB05 [+] … with a focus for January',
  $q$ insert into public.ministry_year_plan_items (organization_id, plan_id, month, series, focus) select organization_id, id, 1, 'Semer', 'Jeûne et prière' from public.ministry_year_plans $q$, 1);
select tests.affects('QB06 [+] … and approves it', $q$ update public.ministry_year_plans set status = 'approved' $q$, 1);
select tests.row_count('QB07 [+] … signed and dated', $q$ select 1 from public.ministry_year_plans where approved_by = tests.uid('b2_admin') and approved_at is not null $q$, 1);
select tests.login('b1_admin');
select tests.row_count('QB08 [+] a branch administrator reads the plan', $q$ select 1 from public.ministry_year_plan_items $q$, 1);
select tests.rejects('QB09 [-] … cannot change it', $q$ insert into public.ministry_year_plan_items (organization_id, plan_id, month) select organization_id, id, 2 from public.ministry_year_plans $q$);
select tests.rejects('QB10 [-] … nor write the preaching schedule',
  $q$ insert into public.preaching_schedule (organization_id, branch_id, service_date, preacher_person_id) values (tests.org('org1'), tests.branch('B1'), current_date + 7, tests.person('Member1')) $q$);
select tests.login('delegate');
select tests.affects('QB11 [+] the branch pastor schedules a preacher for his branch',
  $q$ insert into public.preaching_schedule (organization_id, branch_id, service_date, preacher_person_id, passage) values (tests.org('org1'), tests.branch('B1'), current_date + 7, tests.person('Member1'), 'Jean 15') $q$, 1);
select tests.rejects('QB12 [-] … not for another branch',
  $q$ insert into public.preaching_schedule (organization_id, branch_id, service_date) values (tests.org('org1'), tests.branch('B2'), current_date + 7) $q$);
select tests.rejects('QB13 [-] the same service cannot be scheduled twice',
  $q$ insert into public.preaching_schedule (organization_id, branch_id, service_date) values (tests.org('org1'), tests.branch('B1'), current_date + 7) $q$, '23505');
select tests.affects('QB14 [+] … adds a guest speaker to the directory',
  $q$ insert into public.guest_speakers (organization_id, name, church) values (tests.org('org1'), 'Pasteur Invité', 'Église sœur') $q$, 1);
select tests.rejects('QB15 [-] a slot has a preacher of the church or a guest, not both',
  $q$ insert into public.preaching_schedule (organization_id, branch_id, service_date, preacher_person_id, guest_speaker_id)
      select tests.org('org1'), tests.branch('B1'), current_date + 14, tests.person('Member1'), id from public.guest_speakers $q$, '23514');
select tests.login('b1_admin');
select tests.sees_nothing('QB16 [-] the guest directory is not open to those who only read the plan', $q$ select 1 from public.guest_speakers $q$);
select tests.login('member1');
select tests.sees_nothing('QB17 [-] a member reads neither plan nor schedule here', $q$ select 1 from public.ministry_year_plans union all select 1 from public.preaching_schedule $q$);
select tests.login('org2_admin');
select tests.sees_nothing('QB18 [-] another church reads nothing', $q$ select 1 from public.ministry_year_plans union all select 1 from public.preaching_schedule union all select 1 from public.guest_speakers $q$);
select tests.rejects('QB19 [-] a church whose plan has no planning module cannot write a year plan',
  $q$ insert into public.ministry_year_plans (organization_id, year, theme) values (tests.org('org2'), 2027, 'x') $q$);
rollback;

\echo
\echo == QC. Preaching invitations
begin;
select tests.planning_setup();
insert into public.persons (organization_id, primary_branch_id, profile_id, person_type, first_name, last_name) values (tests.org('org1'), tests.branch('B1'), tests.uid('delegate'), 'member', 'Test', 'Pasteur');
select tests.login('delegate');
select tests.affects('QC00 [+] the branch pastor is on the preaching schedule in ten days',
  $q$ insert into public.preaching_schedule (organization_id, branch_id, service_date, preacher_person_id) values (tests.org('org1'), tests.branch('B1'), current_date + 10, tests.person('Pasteur')) $q$, 1);
select tests.rejects('QC01 [-] a branch pastor does not record invitations for the church',
  $q$ insert into public.preaching_invitations (organization_id, direction, counterpart, event_date) values (tests.org('org1'), 'incoming', 'x', current_date + 10) $q$);
select tests.login('b2_admin');
select tests.affects('QC02 [+] the senior pastor records an invitation addressed to the branch pastor',
  $q$ insert into public.preaching_invitations (organization_id, direction, counterpart, pastor_profile_id, event_date, end_date, place, theme, status)
      values (tests.org('org1'), 'incoming', 'Église de Likasi', tests.uid('delegate'), current_date + 10, current_date + 11, 'Likasi', 'Conférence', 'confirmed') $q$, 1);
select tests.row_count('QC03 [+] … it starts as received, whatever was sent', $q$ select 1 from public.preaching_invitations where status = 'received' $q$, 1);
select tests.row_count('QC04 [+] … and warns that he already preaches at home that day', $q$ select 1 from public.invitation_clashes(tests.invitation('Église de Likasi')) $q$, 1);
select tests.rejects('QC05 [-] an incoming invitation cannot take an outgoing status', $q$ update public.preaching_invitations set status = 'sent' $q$, '23514');
select tests.login('delegate');
select tests.row_count('QC06 [+] the invited pastor sees his invitation', $q$ select 1 from public.preaching_invitations $q$, 1);
select tests.sees_nothing('QC07 [+] … his calendar is still free', $q$ select 1 from public.pastor_calendar_entries $q$);
select tests.affects('QC08 [+] … and accepts it', $q$ update public.preaching_invitations set status = 'accepted' $q$, 1);
select tests.row_count('QC09 [+] … which blocks the two days in his calendar, in the church''s own clock',
  $q$ select 1 from public.pastor_calendar_entries where kind = 'preaching' and title = 'Église de Likasi'
      and starts_at = ((current_date + 10)::timestamp at time zone (select timezone from public.organizations where id = tests.org('org1')))
      and ends_at = ((current_date + 12)::timestamp at time zone (select timezone from public.organizations where id = tests.org('org1'))) $q$, 1);
select tests.login('b2_admin');
select tests.affects('QC10 [+] the visit is cancelled', $q$ update public.preaching_invitations set status = 'cancelled' $q$, 1);
select tests.row_count('QC11 [+] the history holds every state with its author',
  $q$ select 1 from public.preaching_invitation_events where actor_profile_id is not null and to_status in ('received', 'accepted', 'cancelled') $q$, 3);
select tests.rejects('QC12 [-] the history cannot be rewritten', $q$ delete from public.preaching_invitation_events $q$);
select tests.login('delegate');
select tests.sees_nothing('QC13 [+] the cancelled visit left the pastor''s calendar', $q$ select 1 from public.pastor_calendar_entries $q$);
select tests.login('b2_admin');
select tests.affects('QC14 [+] an outgoing invitation starts as a draft',
  $q$ insert into public.preaching_invitations (organization_id, direction, counterpart, event_date, status) values (tests.org('org1'), 'outgoing', 'Pasteur Invité', current_date + 30, 'sent') $q$, 1);
select tests.row_count('QC15 [+] …', $q$ select 1 from public.preaching_invitations where direction = 'outgoing' and status = 'draft' $q$, 1);
select tests.rejects('QC16 [-] an invitation keeps its direction', $q$ update public.preaching_invitations set direction = 'incoming' where direction = 'outgoing' $q$);
select tests.login('b1_admin');
select tests.sees_nothing('QC17 [-] a branch administrator sees no invitation', $q$ select 1 from public.preaching_invitations union all select 1 from public.preaching_invitation_events $q$);
select tests.login('org2_admin');
select tests.sees_nothing('QC18 [-] another church sees none', $q$ select 1 from public.preaching_invitations $q$);
rollback;

\echo
\echo == QD. Sermon drafts
begin;
select tests.planning_setup();
select tests.login('b1_admin');
select tests.rejects('QD01 [-] a branch administrator writes no sermon draft',
  $q$ insert into public.sermon_drafts (organization_id, title) values (tests.org('org1'), 'x') $q$);
select tests.login('delegate');
select tests.affects('QD02 [+] a pastor starts a draft', $q$ insert into public.sermon_drafts (organization_id, title, passage, body) values (tests.org('org1'), 'Le cep et les sarments', 'Jean 15.1-8', 'Premier jet') $q$, 1);
select tests.rejects('QD03 [-] not in a colleague''s name',
  $q$ insert into public.sermon_drafts (organization_id, owner_profile_id, title) values (tests.org('org1'), tests.uid('b2_admin'), 'x') $q$);
select tests.affects('QD04 [+] saving a new text …', $q$ update public.sermon_drafts set body = 'Deuxième jet' $q$, 1);
select tests.affects('QD05 [+] … twice …', $q$ update public.sermon_drafts set body = 'Troisième jet', status = 'final' $q$, 1);
select tests.row_count('QD06 [+] … keeps the two earlier texts', $q$ select 1 from public.sermon_draft_versions where body in ('Premier jet', 'Deuxième jet') $q$, 2);
select tests.affects('QD07 [+] saving without changing the text keeps no extra version', $q$ update public.sermon_drafts set theme = 'Demeurer' $q$, 1);
select tests.row_count('QD08 [+] …', $q$ select 1 from public.sermon_draft_versions $q$, 2);
select tests.rejects('QD09 [-] a draft cannot be handed to someone else', $q$ update public.sermon_drafts set owner_profile_id = tests.uid('b2_admin') $q$);
select tests.rejects('QD10 [-] versions are not written by hand',
  $q$ insert into public.sermon_draft_versions (organization_id, draft_id, title, body) values (tests.org('org1'), tests.draft('Le cep et les sarments'), 'x', 'x') $q$);
select tests.login('b2_admin');
select tests.sees_nothing('QD11 [-] the senior pastor does not read a colleague''s draft or its versions', $q$ select 1 from public.sermon_drafts union all select 1 from public.sermon_draft_versions $q$);
select tests.login('org1_admin');
select tests.sees_nothing('QD12 [-] nor the organisation administrator', $q$ select 1 from public.sermon_drafts union all select 1 from public.sermon_draft_versions $q$);
select tests.row_count('QD13 [-] … and the general audit log holds no sermon text', $q$ select 1 where not exists (select 1 from public.audit_logs where table_name like 'sermon_draft%' or table_name = 'pastor_calendar_entries') $q$, 1);
select tests.login('org2_admin');
select tests.sees_nothing('QD14 [-] another church sees nothing', $q$ select 1 from public.sermon_drafts $q$);
rollback;

\echo
\echo == QE. People to call back
begin;
select tests.planning_setup();
select tests.login('b1_admin');
select tests.rejects('QE01 [-] a branch administrator keeps no such list', $q$ insert into public.pastor_call_reminders (organization_id, name, call_on) values (tests.org('org1'), 'x', current_date) $q$);
select tests.login('delegate');
select tests.affects('QE02 [+] a pastor notes two people, one of them a member', $q$ insert into public.pastor_call_reminders (organization_id, person_id, name, phone, reason, call_on, call_at) values
  (tests.org('org1'), tests.person('Alpha'), 'Alpha Test', '0990000000', 'Prière', current_date, '15:00'), (tests.org('org1'), null, 'Maman Test', null, null, current_date + 1, null) $q$, 2);
select tests.rejects('QE03 [-] not in a colleague''s list', $q$ insert into public.pastor_call_reminders (organization_id, owner_profile_id, name, call_on) values (tests.org('org1'), tests.uid('b2_admin'), 'x', current_date) $q$);
select tests.rejects('QE04 [-] … nor handed over to one', $q$ update public.pastor_call_reminders set owner_profile_id = tests.uid('b2_admin') $q$);
select tests.affects('QE05 [+] called', $q$ update public.pastor_call_reminders set done_at = now() where name = 'Alpha Test' $q$, 1);
select tests.login('b2_admin');
select tests.sees_nothing('QE06 [-] the senior pastor does not read a colleague''s list', $q$ select 1 from public.pastor_call_reminders $q$);
select tests.affects('QE07 [-] … and removes nothing from it', $q$ delete from public.pastor_call_reminders $q$, 0);
select tests.login('org1_admin');
select tests.sees_nothing('QE08 [-] nor the organisation administrator', $q$ select 1 from public.pastor_call_reminders $q$);
select tests.row_count('QE09 [-] … and the audit log says nothing of it', $q$ select 1 where not exists (select 1 from public.audit_logs where table_name = 'pastor_call_reminders') $q$, 1);
select tests.login('org2_admin');
select tests.sees_nothing('QE10 [-] another church sees nothing', $q$ select 1 from public.pastor_call_reminders $q$);
select tests.login('delegate');
select tests.affects('QE11 [+] the pastor removes a line', $q$ delete from public.pastor_call_reminders where name = 'Maman Test' $q$, 1);
rollback;

\echo
\echo == QF. The phone rings
begin;
select tests.planning_setup();
create schema if not exists vault;
create table if not exists vault.decrypted_secrets (name text, decrypted_secret text);
grant usage on schema vault to public; grant select on vault.decrypted_secrets to public;
insert into vault.decrypted_secrets values ('push_hook_token', 'hook'), ('push_private_key', 'private');
update app.push_config set public_key = 'public', url = null;
-- Nine in the morning in this church, whatever the hour of the test.
update public.organizations o set timezone = (select z.name from pg_timezone_names z where z.name ~ '^Etc/GMT[+-][0-9]+$' and extract(hour from now() at time zone z.name) = 9 limit 1) where o.id = tests.org('org1');
create function tests.phone(p_id text) returns jsonb language sql immutable as $$ select jsonb_build_object('endpoint', 'https://fcm.googleapis.com/fcm/send/' || p_id, 'p256dh', repeat('A', 87), 'auth', repeat('B', 22), 'locale', 'fr') $$;
create function tests.work() returns jsonb language sql volatile security definer set search_path = '' as $$ select public.push_work('hook') -> 'items' $$;
create function tests.call_text(p_name text, p_minutes integer) returns void language sql volatile as $$
  insert into public.pastor_call_reminders (organization_id, name, reason, call_on, call_at)
  select o.id, p_name, 'Raison secrète', x::date, x::time from public.organizations o cross join lateral (select (now() at time zone o.timezone) + make_interval(mins => p_minutes) as x) y where o.id = tests.org('org1') $$;
grant usage on schema tests to service_role; grant execute on all functions in schema tests to authenticated;
select tests.login('delegate');
select tests.rejects('QF01 [-] an address that is not a phone service', $q$ select public.push_subscribe(tests.org('org1'), tests.phone('a') || '{"endpoint": "https://example.test/x"}') $q$, '23514');
select tests.affects('QF02 [+] the pastor turns his phone on', $q$ select public.push_subscribe(tests.org('org1'), tests.phone('a')) $q$, 1);
select tests.rejects('QF03 [-] not for another church', $q$ select public.push_subscribe(tests.org('org2'), tests.phone('b')) $q$);
select tests.row_count('QF04 [+] nothing to say yet', $q$ select 1 where jsonb_array_length(tests.work()) = 0 $q$, 1);
select tests.call_text('Maman Test', -5);
select tests.call_text('Papa Plus Tard', 30);
create temp table w as select tests.work() as v;
select tests.row_count('QF05 [+] the call of five minutes ago rings, with the name and without the reason', $q$ select 1 from w where jsonb_array_length(v) = 1 and v -> 0 -> 'message' ->> 'title' = 'Appeler Maman Test' and v::text !~ 'secrète' $q$, 1);
select tests.row_count('QF06 [+] … once', $q$ select 1 where jsonb_array_length(tests.work()) = 0 $q$, 1);
select tests.affects('QF07 [+] put back to another time', $q$ update public.pastor_call_reminders set call_at = call_at + interval '1 minute' where name = 'Maman Test' $q$, 1);
select tests.row_count('QF08 [+] … it rings again', $q$ select 1 where jsonb_array_length(tests.work()) = 1 $q$, 1);
select tests.affects('QF09 [+] yesterday''s call without an hour', $q$ insert into public.pastor_call_reminders (organization_id, name, call_on) select id, 'Oubliée', (now() at time zone timezone)::date - 1 from public.organizations where id = tests.org('org1') $q$, 1);
reset role;
alter table public.pastor_call_reminders disable trigger zz_stamp;
update public.pastor_call_reminders set created_at = now() - interval '1 day' where name = 'Oubliée';
alter table public.pastor_call_reminders enable trigger zz_stamp;
select tests.login('delegate');
drop table w; create temp table w as select tests.work() as v;
select tests.row_count('QF10 [+] the morning summary counts, without a name', $q$ select 1 from w where jsonb_array_length(v) = 1 and v -> 0 -> 'message' ->> 'title' = '1 personne à rappeler' and v::text !~ 'Oubliée' $q$, 1);
select tests.row_count('QF11 [+] … once a morning', $q$ select 1 where jsonb_array_length(tests.work()) = 0 $q$, 1);
select tests.row_count('QF12 [+] a test asked for', $q$ select 1 where public.push_test('https://fcm.googleapis.com/fcm/send/a') $q$, 1);
select tests.row_count('QF13 [+] … leaves', $q$ select 1 where jsonb_array_length(tests.work()) = 1 $q$, 1);
select tests.rejects('QF14 [-] the pastor cannot act as the sending function', $q$ select public.push_work('hook') $q$);
select tests.rejects('QF15 [-] nor read the keys of a phone', $q$ select p256dh from public.push_devices $q$);
select tests.login('b2_admin');
select tests.sees_nothing('QF16 [-] nobody sees a colleague''s phone', $q$ select 1 from public.push_devices $q$);
select tests.row_count('QF17 [-] … nor tests it', $q$ select 1 where not public.push_test('https://fcm.googleapis.com/fcm/send/a') $q$, 1);
select tests.affects('QF18 [+] the same phone, now used by somebody else, stops ringing for the first', $q$ select public.push_subscribe(tests.org('org1'), tests.phone('a')) $q$, 1);
select tests.login('delegate');
select tests.sees_nothing('QF19 [+] …', $q$ select 1 from public.push_devices $q$);
reset role;
select tests.rejects('QF20 [-] a wrong password between the database and the function', $q$ select public.push_work('other') $q$);
rollback;
