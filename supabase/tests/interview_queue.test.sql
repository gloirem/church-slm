-- CHURCH OS · Appointments and the day's waiting list. Uses tests.care_setup():
-- delegate and overseer are counsellors of B1, b2_admin is Senior Pastor.
create function tests.booking(p_name text) returns uuid
language sql stable security definer set search_path = '' as $$
  select b.id from public.interview_bookings b left join public.persons p on p.id = b.person_id
   where b.external_name = p_name or p.last_name = p_name order by b.created_at desc limit 1 $$;
create function tests.today() returns date language sql stable security definer set search_path = '' as $$ select app.org_today(tests.org('org1')) $$;
create function tests.queue_setup() returns void language plpgsql as $fn$
begin
  perform tests.care_setup();
  update public.branches set is_headquarters = (id = tests.branch('B1')) where organization_id = tests.org('org1');
  update public.persons set phone = '+243 991 000 111' where id = tests.person('Alpha');
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id)
  values (tests.org('org1'), tests.uid('outsider'), tests.role('interview_reception'), 'branch', tests.branch('B1'));
end $fn$;
grant execute on all functions in schema tests to anon, authenticated;

\echo
\echo == IQ. Appointments and waiting list
begin;
select tests.queue_setup();
select tests.anon();
select tests.affects('IQ01 [+] a visitor books on the website',
  $q$ select public.book_interview_public('org1', jsonb_build_object('name','Jean Kalonji','phone','+243 974 280 960','on',tests.today()+7,'time','17:20','with','Pasteur Jacques','topic','Prière','occupation','Mécanicien')) $q$, 1);
select tests.rejects('IQ02 [-] the same time with the same pastor is refused',
  $q$ select public.book_interview_public('org1', jsonb_build_object('name','Marie Ngoy','phone','+243 974 280 961','on',tests.today()+7,'time','17:20','with','pasteur jacques')) $q$, '23505');
select tests.affects('IQ03 [+] … but another pastor is free at that time',
  $q$ select public.book_interview_public('org1', jsonb_build_object('name','Marie Ngoy','phone','+243 974 280 961','on',tests.today()+7,'time','17:20','with','Pasteure Flore')) $q$, 1);
select tests.row_count('IQ04 [+] the website reads the times taken, without a name',
  $q$ select 1 from (select public.interview_times_taken('org1') j) s where jsonb_array_length(j) = 2 and j::text not like '%Kalonji%' and j::text not like '%974%' $q$, 1);
select tests.rejects('IQ05 [-] a day already past is refused',
  $q$ select public.book_interview_public('org1', jsonb_build_object('name','Jean Kalonji','phone','+243 974 280 960','on',tests.today()-1,'time','17:20')) $q$, '22023');
select tests.rejects('IQ06 [-] a telephone is required', $q$ select public.book_interview_public('org1', jsonb_build_object('name','Jean Kalonji','on',tests.today()+7,'time','18:00')) $q$, '22023');
select tests.sees_nothing('IQ07 [-] a visitor reads no booking', $q$ select 1 from public.interview_bookings $q$);
select tests.affects('IQ08 [+] Alpha books with the telephone the church knows',
  $q$ select public.book_interview_public('org1', jsonb_build_object('name', (select 'Alpha Test'), 'phone','0991000111','on',tests.today()+7,'time','18:00','with','Pasteur Jacques')) $q$, 1);
select tests.affects('IQ09 [+] someone else books with Alpha''s telephone',
  $q$ select public.book_interview_public('org1', jsonb_build_object('name','Bertrand Ilunga','phone','0991000111','on',tests.today()+7,'time','18:20','with','Pasteur Jacques')) $q$, 1);
select tests.rejects('IQ10 [-] a third waiting appointment on one telephone is refused',
  $q$ select public.book_interview_public('org1', jsonb_build_object('name','Bertrand Ilunga','phone','0991000111','on',tests.today()+7,'time','18:40')) $q$, '54000');
select tests.owner();
select tests.row_count('IQ11 [+] Alpha is recognised by telephone and name; Bertrand is not taken for Alpha',
  $q$ select 1 from public.interview_bookings where (external_name = 'Alpha Test' and person_id = tests.person('Alpha')) or (external_name = 'Bertrand Ilunga' and person_id is null) $q$, 2);

select tests.login('member1');
select tests.affects('IQ12 [+] a member books from their space', $q$ select public.book_my_interview(tests.org('org1'), tests.today(), null, 'Pasteur Jacques', 'confidentiel') $q$, 1);
select tests.row_count('IQ13 [+] … and sees their own appointment only', $q$ select 1 from public.my_interview_bookings(tests.org('org1')) where status = 'booked' and is_today $q$, 1);
select tests.sees_nothing('IQ14 [-] a member does not read the table', $q$ select 1 from public.interview_bookings $q$);
select tests.rejects('IQ15 [-] … nor the day''s list', $q$ select public.interview_queue(tests.org('org1')) $q$);
select tests.rejects('IQ16 [-] … nor act on someone else''s', $q$ select public.act_my_interview_booking(tests.booking('Jean Kalonji'), 'cancel') $q$);

select tests.login('outsider');
select tests.affects('IQ17 [+] the desk books someone for today', $q$ select public.book_interview(tests.org('org1'), tests.branch('B1'), jsonb_build_object('name','Tardif','on',tests.today(),'time','08:00','topic','secret du guichet')) $q$, 1);
select tests.affects('IQ18 [+] … and someone who is already there', $q$ select public.book_interview(tests.org('org1'), tests.branch('B1'), '{"name":"Present","arrived":"true"}') $q$, 1);
select tests.owner();
update public.interview_bookings set arrived_at = now() - interval '30 minutes' where id = tests.booking('Present');
select tests.login('member1');
select tests.affects('IQ19 [+] the member says "I have arrived"', $q$ select public.act_my_interview_booking(tests.booking('Member1'), 'arrive') $q$, 1);
select tests.login('outsider');
select tests.row_count('IQ20 [+] the list orders itself: by arrival, then those expected',
  $q$ select 1 from (select public.interview_queue(tests.org('org1')) j) s where j -> 0 ->> 'name' = 'Present' and j -> 1 ->> 'person_id' = tests.person('Member1')::text and j -> 2 ->> 'name' = 'Tardif' $q$, 1);
select tests.row_count('IQ21 [-] the desk never receives the reason', $q$ select 1 from (select public.interview_queue(tests.org('org1')) j) s where j::text not like '%confidentiel%' and j::text not like '%"topic"%' $q$, 1);
select tests.sees_nothing('IQ22 [-] … nor reads the table', $q$ select 1 from public.interview_bookings $q$);
select tests.rejects('IQ23 [-] … nor opens a sheet', $q$ select public.act_interview_booking(tests.booking('Present'), 'start') $q$);
select tests.rejects('IQ24 [-] an arrival is stamped on the day only', $q$ select public.act_interview_booking(tests.booking('Jean Kalonji'), 'arrive') $q$, '23514');
select tests.affects('IQ25 [+] an appointment is moved', $q$ select public.act_interview_booking(tests.booking('Jean Kalonji'), 'move', tests.today() + 14, '17:40') $q$, 1);

select tests.login('org1_admin');
select tests.rejects('IQ26 [-] the church administrator does not see the list', $q$ select public.interview_queue(tests.org('org1')) $q$);
select tests.sees_nothing('IQ27 [-] … nor the table', $q$ select 1 from public.interview_bookings $q$);
select tests.login('org2_admin');
select tests.rejects('IQ28 [-] another church neither', $q$ select public.interview_queue(tests.org('org1')) $q$);

select tests.login('delegate');
select tests.row_count('IQ29 [+] the pastor sees the list with the reason', $q$ select 1 from (select public.interview_queue(tests.org('org1')) j) s where j::text like '%confidentiel%' $q$, 1);
select tests.rejects('IQ30 [-] nobody writes the table directly', $q$ update public.interview_bookings set status = 'done' $q$);
select tests.affects('IQ31 [+] "Commencer" opens the sheet', $q$ select public.act_interview_booking(tests.booking('Present'), 'start') $q$, 1);
select tests.row_count('IQ32 [+] … an interview held by this pastor, in the register',
  $q$ select 1 from public.pastoral_interviews i join public.interview_bookings b on b.interview_id = i.id where b.id = tests.booking('Present') and b.status = 'in_progress' and i.counselor_profile_id = tests.uid('delegate') $q$, 1);
select tests.row_count('IQ33 [+] starting again gives the same sheet',
  $q$ select 1 from public.interview_bookings b where b.id = tests.booking('Present') and public.act_interview_booking(b.id, 'start') = b.interview_id $q$, 1);
select tests.affects('IQ34 [+] receiving the next person', $q$ select public.act_interview_booking(tests.booking('Member1'), 'start') $q$, 1);
select tests.row_count('IQ35 [+] … finishes the one before', $q$ select 1 from public.interview_bookings where id = tests.booking('Present') and status = 'done' and finished_at is not null $q$, 1);
rollback;
