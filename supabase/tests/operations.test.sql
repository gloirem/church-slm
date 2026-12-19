-- CHURCH OS · Division 02 · increments B and C: children's check-in, facilities, tasks.
-- b1_admin: Branch Administrator of B1 (children.*, facilities.*, tasks.manage). overseer: none of these.
-- In these tests Member1 plays the child (no birth date), Alpha an authorised adult.

create function tests.checkin(p_child text) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.child_checkins c join public.persons p on p.id = c.child_person_id where p.last_name = p_child $$;
create function tests.guardian(p_child text, p_name text) returns uuid
language sql stable security definer set search_path = '' as $$
  select r.id from public.person_relationships r join public.persons c on c.id = r.person_id
  left join public.persons g on g.id = r.related_person_id
  where c.last_name = p_child and coalesce(g.last_name, r.related_name) = p_name $$;
create function tests.resource(p_name text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.resources where name = p_name $$;
create function tests.children_setup() returns void language plpgsql as $fn$
begin
  perform tests.membership_setup();
  insert into public.attendance_sessions (organization_id, branch_id, title) values (tests.org('org1'), tests.branch('B1'), 'Culte enfants');
  insert into public.person_relationships (organization_id, branch_id, person_id, related_person_id, kind, is_authorized_guardian) values
    (tests.org('org1'), tests.branch('B1'), tests.person('Member1'), tests.person('Alpha'), 'parent', true);
  insert into public.person_relationships (organization_id, branch_id, person_id, related_name, kind, is_authorized_guardian) values
    (tests.org('org1'), tests.branch('B1'), tests.person('Member1'), 'Oncle Test', 'relative', false),
    (tests.org('org1'), tests.branch('B1'), tests.person('Alpha'), 'Tante Test', 'relative', true);
end $fn$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == CA. Children: check-in and release (guardian authorization)
begin;
select tests.children_setup();
select tests.login('overseer');
select tests.rejects('CA01 [-] staff without the children permission cannot check a child in',
  $q$ select 1 from public.check_in_child(tests.session('Culte enfants'), tests.person('Member1')) $q$);
select tests.login('b2_admin');
select tests.rejects('CA02 [-] another branch cannot check a child in to our session',
  $q$ select 1 from public.check_in_child(tests.session('Culte enfants'), tests.person('Member1')) $q$);
select tests.login('b1_admin');
create temp table t_code on commit drop as select * from public.check_in_child(tests.session('Culte enfants'), tests.person('Member1'), 'Maman Test');
grant select on t_code to authenticated, anon;
select tests.row_count('CA03 [+] the B1 administrator checks the child in and receives a 6-digit code',
  $q$ select 1 from t_code where pickup_code ~ '^[0-9]{6}$' $q$, 1);
select tests.row_count('CA04 [+] … the code is not readable afterwards: only its hash is kept',
  $q$ select 1 from public.child_checkins c, t_code t where c.id = t.checkin_id and c.code_hash <> t.pickup_code and c.code_hash ~ '^[0-9a-f]{64}$' $q$, 1);
select tests.row_count('CA05 [+] … and the child is marked present at the session',
  $q$ select 1 from public.attendance_records where session_id = tests.session('Culte enfants') and person_id = tests.person('Member1') $q$, 1);
select tests.rejects('CA06 [-] the same child cannot be checked in twice',
  $q$ select 1 from public.check_in_child(tests.session('Culte enfants'), tests.person('Member1')) $q$, '23505');
select tests.rejects('CA07 [-] a check-in cannot be written or altered directly',
  $q$ update public.child_checkins set status = 'released', released_at = now() $q$);
select tests.row_count('CA08 [+] the desk lists the child with the ONE contact who may collect them',
  $q$ select 1 from public.children_desk(tests.session('Culte enfants')) where last_name = 'Member1' and status = 'checked_in' and jsonb_array_length(contacts) = 1 $q$, 1);
select tests.row_count('CA09 [-] a relative who is NOT marked as authorised is refused, even with the right code',
  $q$ select 1 from t_code t where public.release_child(t.checkin_id, tests.guardian('Member1', 'Oncle Test'), t.pickup_code) = 'refused_not_authorized' $q$, 1);
select tests.row_count('CA10 [-] somebody authorised for ANOTHER child is refused',
  $q$ select 1 from t_code t where public.release_child(t.checkin_id, tests.guardian('Alpha', 'Tante Test'), t.pickup_code) = 'refused_not_authorized' $q$, 1);
select tests.row_count('CA11 [-] an override with a reason does not replace the authorisation',
  $q$ select 1 from t_code t where public.release_child(t.checkin_id, tests.guardian('Member1', 'Oncle Test'), null, 'lost the ticket, known to us') = 'refused_not_authorized' $q$, 1);
select tests.row_count('CA12 [-] the authorised guardian with a wrong code is refused',
  $q$ select 1 from t_code t where public.release_child(t.checkin_id, tests.guardian('Member1', 'Alpha'), '000000x') = 'refused_wrong_code' $q$, 1);
select tests.row_count('CA13 [+] the child is still checked in after four refusals, each of them in the trail',
  $q$ select 1 from public.child_checkins c where c.status = 'checked_in'
      and (select count(*) from public.child_pickup_attempts a where a.checkin_id = c.id and a.outcome like 'refused%' and a.actor_profile_id = tests.uid('b1_admin')) = 4 $q$, 1);
select tests.rejects('CA14 [-] the trail cannot be edited', $q$ update public.child_pickup_attempts set outcome = 'released' $q$);
select tests.rejects('CA15 [-] … nor erased', $q$ delete from public.child_pickup_attempts $q$);
select tests.row_count('CA16 [+] the authorised guardian with the right code collects the child',
  $q$ select 1 from t_code t where public.release_child(t.checkin_id, tests.guardian('Member1', 'Alpha'), t.pickup_code) = 'released' $q$, 1);
select tests.row_count('CA17 [+] … the check-in says released, to whom, by whom, with the code',
  $q$ select 1 from public.child_checkins where status = 'released' and released_to_name = 'Test Alpha' and release_method = 'code' and released_by = tests.uid('b1_admin') $q$, 1);
select tests.rejects('CA18 [-] a child already released cannot be released again',
  $q$ select public.release_child((select checkin_id from t_code), tests.guardian('Member1', 'Alpha'), '1') $q$, '23514');
select tests.login('overseer');
select tests.row_count('CA19 [-] staff without the permission see no check-in, no attempt and an empty desk',
  $q$ select 1 from public.child_checkins union all select 1 from public.child_pickup_attempts union all select 1 from public.children_desk(tests.session('Culte enfants')) $q$, 0);
select tests.login('member1');
select tests.rejects('CA20 [-] a member cannot release a child',
  $q$ select public.release_child((select checkin_id from t_code), tests.guardian('Member1', 'Alpha'), '1') $q$);
select tests.anon();
select tests.rejects('CA21 [-] a visitor who is not signed in cannot release a child',
  $q$ select public.release_child(gen_random_uuid(), gen_random_uuid(), '1') $q$);
select tests.sees_nothing('CA22 [-] anon: child_checkins', $q$ select 1 from public.child_checkins $q$);
select tests.sees_nothing('CA23 [-] anon: child_pickup_attempts', $q$ select 1 from public.child_pickup_attempts $q$);
select tests.sees_nothing('CA24 [-] anon: child_care_notes', $q$ select 1 from public.child_care_notes $q$);
select tests.sees_nothing('CA25 [-] anon: child_incidents', $q$ select 1 from public.child_incidents $q$);
rollback;

\echo
\echo == CB. Children: lost code, lock, care notes, incidents
begin;
select tests.children_setup();
select tests.owner();
update public.persons set date_of_birth = date '1980-01-01' where last_name = 'Alpha';
select tests.login('b1_admin');
select tests.rejects('CB01 [-] an adult cannot be checked in as a child',
  $q$ select 1 from public.check_in_child(tests.session('Culte enfants'), tests.person('Alpha')) $q$, '23514');
create temp table t_code on commit drop as select * from public.check_in_child(tests.session('Culte enfants'), tests.person('Member1'));
grant select on t_code to authenticated, anon;
select tests.row_count('CB02 [-] five wrong codes …',
  $q$ select 1 from t_code t, generate_series(1, 5) n where public.release_child(t.checkin_id, tests.guardian('Member1', 'Alpha'), 'bad' || n) = 'refused_wrong_code' $q$, 5);
select tests.row_count('CB03 [-] … lock the check-in: even the right code is now refused',
  $q$ select 1 from t_code t where public.release_child(t.checkin_id, tests.guardian('Member1', 'Alpha'), t.pickup_code) = 'refused_locked' $q$, 1);
select tests.row_count('CB04 [+] the authorised guardian is released by override, with a written reason',
  $q$ select 1 from t_code t where public.release_child(t.checkin_id, tests.guardian('Member1', 'Alpha'), null, 'ticket lost, identity checked') = 'released_override' $q$, 1);
select tests.row_count('CB05 [+] … recorded as an override with its reason',
  $q$ select 1 from public.child_pickup_attempts where outcome = 'released_override' and reason = 'ticket lost, identity checked'
      and exists (select 1 from public.child_checkins where release_method = 'override') $q$, 1);
select tests.affects('CB06 [+] the B1 administrator records an allergy',
  $q$ insert into public.child_care_notes (organization_id, person_id, allergies) values (tests.org('org1'), tests.person('Member1'), 'arachides') $q$, 1);
select tests.affects('CB07 [+] … and an incident',
  $q$ insert into public.child_incidents (organization_id, child_person_id, description) values (tests.org('org1'), tests.person('Member1'), 'chute dans la cour, genou écorché') $q$, 1);
select tests.rejects('CB08 [-] an incident cannot be rewritten',
  $q$ update public.child_incidents set description = 'rien' $q$);
select tests.owner();
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by)
values (tests.org('org1'), tests.uid('outsider'), tests.role('headquarters_administrator'), 'branch', tests.branch('B1'), tests.uid('org1_admin'));
select tests.login('outsider');   -- holds children.checkin but NOT children.care
select tests.row_count('CB09 [-] staff who check children in but lack the care permission read no allergy and no incident',
  $q$ select 1 from public.child_care_notes union all select 1 from public.child_incidents $q$, 0);
select tests.row_count('CB10 [+] … but do see the check-ins',
  $q$ select 1 from public.child_checkins $q$, 1);
select tests.login('b2_admin');
select tests.row_count('CB11 [-] another branch reads no care note, incident or check-in',
  $q$ select 1 from public.child_care_notes union all select 1 from public.child_incidents union all select 1 from public.child_checkins $q$, 0);
select tests.login('member1');
select tests.row_count('CB12 [-] a member reads none of it either',
  $q$ select 1 from public.child_care_notes union all select 1 from public.child_incidents union all select 1 from public.child_checkins $q$, 0);
rollback;

\echo
\echo == CC. Facilities: bookings without double booking (resource booking, conflict detection)
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.affects('CC01 [+] the B1 administrator registers a hall and a projector',
  $q$ insert into public.resources (organization_id, branch_id, kind, name) values
      (tests.org('org1'), tests.branch('B1'), 'hall', 'Grande salle'), (tests.org('org1'), tests.branch('B1'), 'projector', 'Projecteur 1') $q$, 2);
select tests.rejects('CC02 [-] … but not a resource in B2',
  $q$ insert into public.resources (organization_id, branch_id, kind, name) values (tests.org('org1'), tests.branch('B2'), 'room', 'Salle B2') $q$);
select tests.owner();
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by)
values (tests.org('org1'), tests.uid('outsider'), tests.role('branch_pastor'), 'branch', tests.branch('B1'), tests.uid('org1_admin'));
select tests.login('outsider');   -- Branch Pastor of B1: may request, not approve
select tests.affects('CC03 [+] the branch pastor requests the hall on Saturday 14:00-16:00',
  $q$ insert into public.resource_bookings (organization_id, resource_id, starts_at, ends_at, purpose, status)
      values (tests.org('org1'), tests.resource('Grande salle'), date_trunc('day', now()) + interval '7 days 14 hours', date_trunc('day', now()) + interval '7 days 16 hours', 'Répétition', 'approved') $q$, 1);
select tests.row_count('CC04 [+] … it is a request, whatever was asked, signed by the requester',
  $q$ select 1 from public.resource_bookings where purpose = 'Répétition' and status = 'requested' and requested_by = tests.uid('outsider') and branch_id = tests.branch('B1') $q$, 1);
select tests.rejects('CC05 [-] the requester cannot approve their own request',
  $q$ update public.resource_bookings set status = 'approved' where purpose = 'Répétition' $q$);
select tests.rejects('CC06 [-] a booking that ends before it starts is refused',
  $q$ insert into public.resource_bookings (organization_id, resource_id, starts_at, ends_at, purpose)
      values (tests.org('org1'), tests.resource('Grande salle'), now() + interval '2 days', now() + interval '1 day', 'x') $q$, '23514');
select tests.affects('CC07 [+] (setup) a second request overlapping the first: 15:00-17:00',
  $q$ insert into public.resource_bookings (organization_id, resource_id, starts_at, ends_at, purpose)
      values (tests.org('org1'), tests.resource('Grande salle'), date_trunc('day', now()) + interval '7 days 15 hours', date_trunc('day', now()) + interval '7 days 17 hours', 'Réunion') $q$, 1);
select tests.login('b1_admin');
select tests.affects('CC08 [+] the administrator approves the first request',
  $q$ update public.resource_bookings set status = 'approved' where purpose = 'Répétition' $q$, 1);
select tests.rejects('CC09 [-] approving the overlapping one is refused: no double booking',
  $q$ update public.resource_bookings set status = 'approved' where purpose = 'Réunion' $q$, '23P01');
select tests.affects('CC10 [+] … rejecting it is fine, and is signed',
  $q$ update public.resource_bookings set status = 'rejected', decision_note = 'salle prise' where purpose = 'Réunion' $q$, 1);
select tests.affects('CC11 [+] the same slot on another resource is free',
  $q$ insert into public.resource_bookings (organization_id, resource_id, starts_at, ends_at, purpose)
      values (tests.org('org1'), tests.resource('Projecteur 1'), date_trunc('day', now()) + interval '7 days 14 hours', date_trunc('day', now()) + interval '7 days 16 hours', 'Projection');
      update public.resource_bookings set status = 'approved' where purpose = 'Projection' $q$, 1);
select tests.affects('CC12 [+] a booking that starts exactly when another ends is accepted',
  $q$ insert into public.resource_bookings (organization_id, resource_id, starts_at, ends_at, purpose)
      values (tests.org('org1'), tests.resource('Grande salle'), date_trunc('day', now()) + interval '7 days 16 hours', date_trunc('day', now()) + interval '7 days 18 hours', 'Suite');
      update public.resource_bookings set status = 'approved' where purpose = 'Suite' $q$, 1);
select tests.affects('CC13 [+] maintenance finished "out of service" updates the projector''s condition',
  $q$ insert into public.maintenance_records (organization_id, resource_id, description, done_on, condition_after)
      values (tests.org('org1'), tests.resource('Projecteur 1'), 'lampe grillée', current_date, 'out_of_service') $q$, 1);
select tests.rejects('CC14 [-] a resource out of service cannot be booked',
  $q$ insert into public.resource_bookings (organization_id, resource_id, starts_at, ends_at, purpose)
      values (tests.org('org1'), tests.resource('Projecteur 1'), now() + interval '20 days', now() + interval '20 days 1 hour', 'x') $q$, '23514');
select tests.login('outsider');
select tests.affects('CC15 [+] the requester cancels their own approved booking',
  $q$ update public.resource_bookings set status = 'cancelled' where purpose = 'Répétition' $q$, 1);
select tests.affects('CC16 [-] … but cannot change somebody else''s booking',
  $q$ update public.resource_bookings set status = 'cancelled' where purpose = 'Suite' $q$, 0);
select tests.rejects('CC17 [-] … nor record maintenance',
  $q$ insert into public.maintenance_records (organization_id, resource_id, description) values (tests.org('org1'), tests.resource('Grande salle'), 'x') $q$);
select tests.login('overseer');
select tests.row_count('CC18 [-] staff without facilities rights see no resource, booking or maintenance',
  $q$ select 1 from public.resources union all select 1 from public.resource_bookings union all select 1 from public.maintenance_records $q$, 0);
select tests.login('b2_admin');
select tests.row_count('CC19 [-] another branch sees none of B1''s resources or bookings',
  $q$ select 1 from public.resources union all select 1 from public.resource_bookings $q$, 0);
select tests.rejects('CC20 [-] … and cannot book them',
  $q$ insert into public.resource_bookings (organization_id, resource_id, starts_at, ends_at, purpose)
      values (tests.org('org1'), tests.resource('Grande salle'), now() + interval '30 days', now() + interval '30 days 1 hour', 'x') $q$);
select tests.login('org2_admin');
select tests.row_count('CC21 [-] another church sees nothing', $q$ select 1 from public.resources union all select 1 from public.resource_bookings union all select 1 from public.operational_tasks $q$, 0);
select tests.anon();
select tests.sees_nothing('CC22 [-] anon: resources', $q$ select 1 from public.resources $q$);
select tests.sees_nothing('CC23 [-] anon: resource_bookings', $q$ select 1 from public.resource_bookings $q$);
select tests.sees_nothing('CC24 [-] anon: maintenance_records', $q$ select 1 from public.maintenance_records $q$);
select tests.sees_nothing('CC25 [-] anon: operational_tasks', $q$ select 1 from public.operational_tasks $q$);
rollback;

\echo
\echo == CD. Operational tasks
begin;
select tests.membership_setup();
select tests.login('b1_admin');
select tests.affects('CD01 [+] the B1 administrator assigns a cleaning task to Member1 and a security task to Alpha',
  $q$ insert into public.operational_tasks (organization_id, branch_id, category, title, assigned_person_id, due_on) values
      (tests.org('org1'), tests.branch('B1'), 'cleaning', 'Nettoyer la salle', tests.person('Member1'), current_date + 2),
      (tests.org('org1'), tests.branch('B1'), 'security', 'Ouvrir le portail', tests.person('Alpha'), current_date + 2) $q$, 2);
select tests.rejects('CD02 [-] … but not a task in B2',
  $q$ insert into public.operational_tasks (organization_id, branch_id, title) values (tests.org('org1'), tests.branch('B2'), 'x') $q$);
select tests.login('member1');
select tests.row_count('CD03 [+] the assignee sees their own task only',
  $q$ select 1 from public.operational_tasks where title = 'Nettoyer la salle' and (select count(*) from public.operational_tasks) = 1 $q$, 1);
select tests.rejects('CD04 [-] cannot change its deadline',
  $q$ update public.operational_tasks set due_on = current_date + 30 $q$);
select tests.rejects('CD05 [-] cannot cancel it',
  $q$ update public.operational_tasks set status = 'cancelled' $q$);
select tests.rejects('CD06 [-] cannot create a task',
  $q$ insert into public.operational_tasks (organization_id, branch_id, title) values (tests.org('org1'), tests.branch('B1'), 'x') $q$);
select tests.affects('CD07 [+] marks it done',
  $q$ update public.operational_tasks set status = 'done' where title = 'Nettoyer la salle' $q$, 1);
select tests.rejects('CD08 [-] cannot reopen it afterwards',
  $q$ update public.operational_tasks set status = 'done', title = 'Autre' where title = 'Nettoyer la salle' $q$);
select tests.login('b1_admin');
select tests.row_count('CD09 [+] the administrator sees it done, stamped with who and when',
  $q$ select 1 from public.operational_tasks where title = 'Nettoyer la salle' and status = 'done' and completed_by = tests.uid('member1') and completed_at is not null $q$, 1);
select tests.affects('CD10 [+] … reopens it', $q$ update public.operational_tasks set status = 'open' where title = 'Nettoyer la salle' $q$, 1);
select tests.login('overseer');
select tests.row_count('CD11 [-] staff without tasks.manage see no task', $q$ select 1 from public.operational_tasks $q$, 0);
select tests.login('b2_admin');
select tests.row_count('CD12 [-] another branch sees no task of B1', $q$ select 1 from public.operational_tasks $q$, 0);
rollback;
