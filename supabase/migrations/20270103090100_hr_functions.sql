-- EYANO Church OS · Division 10, HR functions: set-up, posts and appointments, departures,
-- contracts, leave decisions, attendance check-in, reviews, payroll, dashboard.

-- ---------------------------------------------------------------------------
-- Set-up and settings
-- ---------------------------------------------------------------------------
-- Creates the settings and the usual leave types, with no day counts: the church enters its own.
create function public.hr_setup(p_organization_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (p_organization_id = any (app.hr_manage_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.hr_settings (organization_id) values (p_organization_id) on conflict (organization_id) do nothing;
  insert into public.hr_leave_types (organization_id, code, name, paid, requires_document) values
    (p_organization_id, 'annual', 'Congé annuel', true, false),
    (p_organization_id, 'sick', 'Congé de maladie', true, true),
    (p_organization_id, 'maternity', 'Congé de maternité', true, true),
    (p_organization_id, 'paternity', 'Congé de paternité', true, false),
    (p_organization_id, 'compassionate', 'Congé de circonstance', true, false),
    (p_organization_id, 'special', 'Congé spécial', true, false),
    (p_organization_id, 'unpaid', 'Congé sans solde', false, false)
  on conflict (organization_id, code) do nothing;
end $$;

create function public.hr_save_settings(p_organization_id uuid, p_contract_alert_days integer, p_work_saturday boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (p_organization_id = any (app.hr_manage_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.hr_settings (organization_id, contract_alert_days, work_saturday) values (p_organization_id, p_contract_alert_days, p_work_saturday)
  on conflict (organization_id) do update set contract_alert_days = excluded.contract_alert_days, work_saturday = excluded.work_saturday;
end $$;

-- Payroll is switched on only with a record of who checked the church's rates against current rules, and when.
create function public.hr_set_payroll(p_organization_id uuid, p_enabled boolean, p_checked_by text, p_checked_on date, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (p_organization_id = any (app.permission_org_ids('hr.payroll'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_enabled and (nullif(btrim(coalesce(p_checked_by, '')), '') is null or p_checked_on is null or nullif(btrim(coalesce(p_note, '')), '') is null) then
    raise exception 'say who checked the rates, when, and against what' using errcode = '23514';
  end if;
  if p_enabled and p_checked_on > current_date then raise exception 'the check cannot be in the future' using errcode = '23514'; end if;
  insert into public.hr_settings (organization_id) values (p_organization_id) on conflict (organization_id) do nothing;
  update public.hr_settings set payroll_enabled = p_enabled,
    payroll_checked_by = case when p_enabled then btrim(p_checked_by) else payroll_checked_by end,
    payroll_checked_on = case when p_enabled then p_checked_on else payroll_checked_on end,
    payroll_check_note = case when p_enabled then left(btrim(p_note), 2000) else payroll_check_note end
  where organization_id = p_organization_id;
end $$;

-- ---------------------------------------------------------------------------
-- Posts, appointments, departures
-- ---------------------------------------------------------------------------
create function app.hr_apply_post(p_employee uuid, p_position uuid, p_department uuid, p_branch uuid, p_supervisor uuid, p_from date, p_reason text,
                                  p_appointment uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.hr_employees; v_department uuid := p_department;
begin
  select * into e from public.hr_employees where id = p_employee for update;
  if p_position is not null and v_department is null then select department_id into v_department from public.hr_positions where id = p_position; end if;
  if p_from < e.start_date then raise exception 'before the person started' using errcode = '23514'; end if;
  perform set_config('app.hr_flow', 'on', true);
  update public.hr_employees set position_id = p_position, department_id = v_department, branch_id = p_branch, supervisor_employee_id = p_supervisor where id = e.id;
  perform set_config('app.hr_flow', 'off', true);
  -- The history is append-only: close the current line by writing the new one; the screen reads "from" dates.
  insert into public.hr_position_history (organization_id, employee_id, position_id, department_id, branch_id, supervisor_employee_id, from_date, reason, appointment_id, note, by_name)
  values (e.organization_id, e.id, p_position, v_department, p_branch, p_supervisor, p_from, p_reason, p_appointment, nullif(left(btrim(coalesce(p_note, '')), 500), ''), app.my_name());
end $$;
revoke all on function app.hr_apply_post(uuid, uuid, uuid, uuid, uuid, date, text, uuid, text) from public;

-- HR records a transfer, an acting post or a correction. Promotions and leadership posts go through an approved appointment.
create function public.hr_change_post(p_employee uuid, p_position uuid, p_branch uuid, p_supervisor uuid, p_from date, p_reason text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.hr_employees;
begin
  select * into e from public.hr_employees where id = p_employee;
  if not found or not (e.branch_id = any (app.branch_ids('hr.manage'))) or not (p_branch = any (app.branch_ids('hr.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if e.status = 'left' then raise exception 'this person has left' using errcode = '23514'; end if;
  if p_reason not in ('transfer', 'acting', 'correction') then raise exception 'promotions and leadership posts need an approved appointment' using errcode = '23514'; end if;
  if p_position is not null and exists (select 1 from public.hr_positions p where p.id = p_position and p.is_leadership) and p_reason <> 'correction' then
    raise exception 'a leadership post needs an approved appointment' using errcode = '23514';
  end if;
  perform app.hr_apply_post(e.id, p_position, null, p_branch, p_supervisor, p_from, p_reason, null, p_note);
end $$;

create function public.hr_decide_appointment(p_appointment uuid, p_decision text, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.hr_appointments; c public.hr_candidates; v_employee uuid; v_first text; v_last text; v_filled integer; v_openings integer; v_vacancy uuid;
begin
  select * into a from public.hr_appointments where id = p_appointment for update;
  if not found or not (a.organization_id = any (app.permission_org_ids('hr.approve'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.status <> 'submitted' then raise exception 'this proposal is not waiting for a decision' using errcode = '23514'; end if;
  if a.proposed_by = (select auth.uid()) then raise exception 'the person who proposed does not approve' using errcode = '42501'; end if;
  if p_decision not in ('approved', 'returned') then raise exception 'unknown decision' using errcode = '23514'; end if;
  if p_decision = 'returned' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
  if p_decision = 'approved' then
    if a.kind = 'hire' then
      select * into c from public.hr_candidates where id = a.candidate_id;
      v_last := regexp_replace(btrim(c.full_name), '^.*\s', '');
      v_first := coalesce(nullif(btrim(regexp_replace(btrim(c.full_name), '\s*\S+$', '')), ''), v_last);
      perform set_config('app.hr_flow', 'on', true);
      perform set_config('app.hr_appointment', a.id::text, true);
      insert into public.hr_employees (organization_id, person_id, first_name, last_name, phone, email, branch_id, department_id, position_id, supervisor_employee_id, category, start_date, status)
      select a.organization_id, c.person_id, v_first, v_last, c.phone, c.email, a.branch_id, p.department_id, a.position_id, a.supervisor_employee_id, a.category, a.starts_on, 'probation'
      from public.hr_positions p where p.id = a.position_id
      returning id into v_employee;
      perform set_config('app.hr_appointment', '', true);
      update public.hr_candidates set status = 'appointed' where id = c.id;
      perform set_config('app.hr_flow', 'off', true);
      v_vacancy := c.vacancy_id;
      select openings into v_openings from public.hr_vacancies where id = v_vacancy;
      select count(*) into v_filled from public.hr_candidates where vacancy_id = v_vacancy and status = 'appointed';
      if v_filled >= v_openings then update public.hr_vacancies set status = 'filled' where id = v_vacancy; end if;
    else
      v_employee := a.employee_id;
      perform app.hr_apply_post(a.employee_id, a.position_id, null, a.branch_id, a.supervisor_employee_id, a.starts_on, a.kind, a.id, a.justification);
    end if;
  end if;
  perform set_config('app.hr_flow', 'on', true);
  update public.hr_appointments set status = p_decision, decided_by = (select auth.uid()), decided_by_name = app.my_name(), decided_at = now(),
    decision_note = nullif(left(btrim(coalesce(p_note, '')), 1000), ''), result_employee_id = v_employee where id = a.id;
  perform set_config('app.hr_flow', 'off', true);
  return v_employee;
end $$;

create function public.hr_cancel_appointment(p_appointment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.hr_appointments;
begin
  select * into a from public.hr_appointments where id = p_appointment for update;
  if not found or not (a.branch_id = any (app.branch_ids('hr.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.status not in ('submitted', 'returned') then raise exception 'not possible from this state' using errcode = '23514'; end if;
  perform set_config('app.hr_flow', 'on', true);
  update public.hr_appointments set status = 'cancelled' where id = a.id;
  perform set_config('app.hr_flow', 'off', true);
end $$;

-- A departure closes the file, the active contract and the post; nothing is deleted.
create function public.hr_record_departure(p_employee uuid, p_end_date date, p_reason text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.hr_employees;
begin
  select * into e from public.hr_employees where id = p_employee for update;
  if not found or not (e.branch_id = any (app.branch_ids('hr.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if e.status = 'left' then raise exception 'already recorded' using errcode = '23514'; end if;
  if p_reason not in ('resigned', 'contract_ended', 'dismissed', 'retired', 'deceased', 'other') then raise exception 'unknown reason' using errcode = '23514'; end if;
  if p_end_date < e.start_date then raise exception 'before the person started' using errcode = '23514'; end if;
  perform set_config('app.hr_flow', 'on', true);
  update public.hr_employees set status = 'left', end_date = p_end_date, end_reason = p_reason where id = e.id;
  update public.hr_contracts set status = case when p_reason = 'dismissed' then 'terminated' else 'ended' end, ends_on = greatest(starts_on, coalesce(least(ends_on, p_end_date), p_end_date))
  where employee_id = e.id and status = 'active';
  update public.hr_leave_requests set status = 'cancelled', decision_note = 'Départ' where employee_id = e.id and status in ('requested', 'supervisor_approved') ;
  perform set_config('app.hr_flow', 'off', true);
  insert into public.hr_position_history (organization_id, employee_id, position_id, department_id, branch_id, from_date, reason, note, by_name)
  values (e.organization_id, e.id, null, null, e.branch_id, p_end_date, 'departure', nullif(left(btrim(coalesce(p_note, '')), 500), ''), app.my_name());
end $$;

-- ---------------------------------------------------------------------------
-- Contracts
-- ---------------------------------------------------------------------------
create function public.hr_renew_contract(p_contract uuid, p_reference text, p_ends_on date, p_notes text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare k public.hr_contracts; v_id uuid;
begin
  select * into k from public.hr_contracts where id = p_contract for update;
  if not found or not (k.employee_id = any (app.hr_managed_employee_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if k.status <> 'active' then raise exception 'only an active contract is renewed' using errcode = '23514'; end if;
  if k.ends_on is null then raise exception 'this contract has no end date' using errcode = '23514'; end if;
  if p_ends_on is not null and p_ends_on <= k.ends_on then raise exception 'the new end must come after the current one' using errcode = '23514'; end if;
  perform set_config('app.hr_flow', 'on', true);
  update public.hr_contracts set status = 'renewed' where id = k.id;
  insert into public.hr_contracts (organization_id, employee_id, reference, kind, starts_on, ends_on, hours_per_week, notice_days, status, renewed_from_id, notes)
  values (k.organization_id, k.employee_id, btrim(p_reference), case when p_ends_on is null and k.kind = 'fixed_term' then 'permanent' else k.kind end,
          k.ends_on + 1, p_ends_on, k.hours_per_week, k.notice_days, 'active', k.id, nullif(left(btrim(coalesce(p_notes, '')), 2000), ''))
  returning id into v_id;
  perform set_config('app.hr_flow', 'off', true);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Leave
-- ---------------------------------------------------------------------------
-- Days left for a type and year: entitlement + carried + adjustment − approved − waiting. Null when the type has no entitlement.
create function public.hr_leave_available(p_employee uuid, p_type uuid, p_year integer) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when not (p_employee = any (app.hr_managed_employee_ids()) or p_employee = any (app.my_employee_ids()) or p_employee = any (app.hr_team_ids())) then null
              when b.id is null and t.annual_days is null then null
              else coalesce(b.entitled_days, t.annual_days, 0) + coalesce(b.carried_days, 0) + coalesce(b.adjustment_days, 0)
                   - coalesce((select sum(r.days) from public.hr_leave_requests r where r.employee_id = p_employee and r.leave_type_id = p_type
                               and extract(year from r.starts_on) = p_year and r.status in ('requested', 'supervisor_approved', 'approved')), 0) end
  from public.hr_leave_types t
  left join public.hr_leave_balances b on b.leave_type_id = t.id and b.employee_id = p_employee and b.year = p_year
  where t.id = p_type
$$;

-- Supervisor first (any level above), then HR; HR may decide at either step. Nobody decides on their own leave.
create function public.hr_decide_leave(p_request uuid, p_decision text, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.hr_leave_requests; v_hr boolean; v_sup boolean; v_has_sup boolean; v_status text; v_left numeric;
begin
  select * into r from public.hr_leave_requests where id = p_request for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  v_hr := r.employee_id = any (app.hr_managed_employee_ids());
  v_sup := r.employee_id = any (app.hr_team_ids());
  if r.employee_id = any (app.my_employee_ids()) then raise exception 'nobody decides on their own leave' using errcode = '42501'; end if;
  if not (v_hr or v_sup) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_decision not in ('approve', 'reject') then raise exception 'unknown decision' using errcode = '23514'; end if;
  if p_decision = 'reject' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
  if r.status not in ('requested', 'supervisor_approved') then raise exception 'this request is not waiting for a decision' using errcode = '23514'; end if;
  select supervisor_employee_id is not null into v_has_sup from public.hr_employees where id = r.employee_id;
  if p_decision = 'reject' then
    v_status := 'rejected';
  elsif v_hr then
    v_status := 'approved';
  elsif r.status = 'requested' then
    v_status := 'supervisor_approved';
  else
    raise exception 'HR gives the final approval' using errcode = '42501';
  end if;
  if v_status = 'approved' then
    v_left := public.hr_leave_available(r.employee_id, r.leave_type_id, extract(year from r.starts_on)::int);
    -- The request itself is already counted as waiting.
    if v_left is not null and v_left < 0 then raise exception 'not enough days left' using errcode = '23514'; end if;
  end if;
  perform set_config('app.hr_flow', 'on', true);
  update public.hr_leave_requests set status = v_status,
    supervisor_name = case when not v_hr or (v_status = 'supervisor_approved') then app.my_name() else supervisor_name end,
    supervisor_at = case when not v_hr then now() else supervisor_at end,
    hr_name = case when v_hr then app.my_name() else hr_name end,
    hr_at = case when v_hr then now() else hr_at end,
    decision_note = nullif(left(btrim(coalesce(p_note, '')), 500), '')
  where id = r.id;
  perform set_config('app.hr_flow', 'off', true);
  return v_status;
end $$;

-- The person cancels a request that has not started; HR may cancel any open or approved request.
create function public.hr_cancel_leave(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.hr_leave_requests;
begin
  select * into r from public.hr_leave_requests where id = p_request for update;
  if not found or not (r.employee_id = any (app.my_employee_ids()) or r.employee_id = any (app.hr_managed_employee_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if r.status not in ('requested', 'supervisor_approved', 'approved') then raise exception 'not possible from this state' using errcode = '23514'; end if;
  if not (r.employee_id = any (app.hr_managed_employee_ids())) and r.starts_on <= current_date then raise exception 'ask HR: this leave has started' using errcode = '23514'; end if;
  perform set_config('app.hr_flow', 'on', true);
  update public.hr_leave_requests set status = 'cancelled' where id = r.id;
  perform set_config('app.hr_flow', 'off', true);
end $$;

-- ---------------------------------------------------------------------------
-- Attendance: the person checks in and out today (the church's local day)
-- ---------------------------------------------------------------------------
create function public.hr_check_in(p_remote boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.hr_employees; v_tz text; v_now timestamp;
begin
  select * into e from public.hr_employees where id = any (app.my_employee_ids()) limit 1;
  if not found then raise exception 'no staff file' using errcode = '42501'; end if;
  select coalesce(o.timezone, 'UTC') into v_tz from public.organizations o where o.id = e.organization_id;
  v_now := now() at time zone v_tz;
  insert into public.hr_attendance (organization_id, employee_id, work_date, status, check_in)
  values (e.organization_id, e.id, v_now::date, case when p_remote then 'remote' else 'present' end, v_now::time(0))
  on conflict (employee_id, work_date) do nothing;
end $$;
create function public.hr_check_out() returns void
language plpgsql security definer set search_path = '' as $$
declare e public.hr_employees; v_tz text; v_now timestamp;
begin
  select * into e from public.hr_employees where id = any (app.my_employee_ids()) limit 1;
  if not found then raise exception 'no staff file' using errcode = '42501'; end if;
  select coalesce(o.timezone, 'UTC') into v_tz from public.organizations o where o.id = e.organization_id;
  v_now := now() at time zone v_tz;
  update public.hr_attendance set check_out = v_now::time(0) where employee_id = e.id and work_date = v_now::date and check_in is not null and check_out is null;
  if not found then raise exception 'no check-in today' using errcode = '23514'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- Reviews
-- ---------------------------------------------------------------------------
-- Opening a cycle gives every person on staff a review, with their supervisor as reviewer.
create function public.hr_open_cycle(p_cycle uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare c public.hr_review_cycles; n integer;
begin
  select * into c from public.hr_review_cycles where id = p_cycle for update;
  if not found or not (c.organization_id = any (app.hr_manage_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if c.status = 'closed' then raise exception 'this cycle is closed' using errcode = '23514'; end if;
  update public.hr_review_cycles set status = 'open' where id = c.id;
  perform set_config('app.hr_flow', 'on', true);
  insert into public.hr_reviews (organization_id, employee_id, cycle_id, reviewer_employee_id)
  select e.organization_id, e.id, c.id, e.supervisor_employee_id from public.hr_employees e
  where e.organization_id = c.organization_id and e.status <> 'left' and e.start_date <= c.ends_on and e.id = any (app.hr_managed_employee_ids())
  on conflict (employee_id, cycle_id) do nothing;
  get diagnostics n = row_count;
  perform set_config('app.hr_flow', 'off', true);
  return n;
end $$;
create function public.hr_close_cycle(p_cycle uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.hr_review_cycles;
begin
  select * into c from public.hr_review_cycles where id = p_cycle;
  if not found or not (c.organization_id = any (app.hr_manage_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.hr_review_cycles set status = 'closed' where id = c.id;
end $$;

create function public.hr_review_self(p_review uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.hr_reviews;
begin
  select * into v from public.hr_reviews where id = p_review for update;
  if not found or not (v.employee_id = any (app.my_employee_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v.status not in ('open', 'self_done') then raise exception 'your manager has already reviewed' using errcode = '23514'; end if;
  if char_length(btrim(coalesce(p_text, ''))) < 10 then raise exception 'write a few sentences' using errcode = '23514'; end if;
  perform set_config('app.hr_flow', 'on', true);
  update public.hr_reviews set self_assessment = left(btrim(p_text), 4000), status = 'self_done' where id = v.id;
  perform set_config('app.hr_flow', 'off', true);
end $$;

-- The manager review is given in one step, so the person never sees a half-written review.
create function public.hr_review_manager(p_review uuid, p_assessment text, p_rating integer, p_strengths text, p_improvements text, p_plan text, p_promotion boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.hr_reviews; c public.hr_review_cycles;
begin
  select * into v from public.hr_reviews where id = p_review for update;
  if not found or v.employee_id = any (app.my_employee_ids()) or not (v.employee_id = any (app.hr_team_ids()) or v.employee_id = any (app.hr_managed_employee_ids())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into c from public.hr_review_cycles where id = v.cycle_id;
  if c.status <> 'open' then raise exception 'this cycle is not open' using errcode = '23514'; end if;
  if v.status not in ('open', 'self_done') then raise exception 'already reviewed' using errcode = '23514'; end if;
  if char_length(btrim(coalesce(p_assessment, ''))) < 10 or p_rating not between 1 and 5 then raise exception 'write the assessment and give a rating' using errcode = '23514'; end if;
  perform set_config('app.hr_flow', 'on', true);
  update public.hr_reviews set manager_assessment = left(btrim(p_assessment), 4000), rating = p_rating,
    strengths = nullif(left(btrim(coalesce(p_strengths, '')), 2000), ''), improvements = nullif(left(btrim(coalesce(p_improvements, '')), 2000), ''),
    development_plan = nullif(left(btrim(coalesce(p_plan, '')), 3000), ''), promotion_recommended = coalesce(p_promotion, false),
    status = 'reviewed', reviewed_by_name = app.my_name(), reviewed_at = now()
  where id = v.id;
  perform set_config('app.hr_flow', 'off', true);
end $$;

create function public.hr_review_acknowledge(p_review uuid, p_comment text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.hr_reviews;
begin
  select * into v from public.hr_reviews where id = p_review for update;
  if not found or not (v.employee_id = any (app.my_employee_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v.status <> 'reviewed' then raise exception 'nothing to acknowledge yet' using errcode = '23514'; end if;
  perform set_config('app.hr_flow', 'on', true);
  update public.hr_reviews set employee_comment = nullif(left(btrim(coalesce(p_comment, '')), 2000), ''), status = 'acknowledged', acknowledged_at = now() where id = v.id;
  perform set_config('app.hr_flow', 'off', true);
end $$;

-- ---------------------------------------------------------------------------
-- Payroll
-- ---------------------------------------------------------------------------
-- Computes the payslips of a period from the church's own salaries and components. No rate is built in.
create function public.hr_prepare_run(p_organization_id uuid, p_period text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_run public.hr_payroll_runs; v_end date; v_start date; e record; comp record; v_base numeric; v_cur text;
  v_allow numeric; v_ded numeric; v_emp numeric; v_amount numeric; v_lines jsonb; v_gross numeric;
begin
  if not (p_organization_id = any (app.permission_org_ids('hr.payroll'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not coalesce((select payroll_enabled from public.hr_settings where organization_id = p_organization_id), false) then
    raise exception 'payroll is off until the rates are checked' using errcode = '23514';
  end if;
  if p_period !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'period as YYYY-MM' using errcode = '22023'; end if;
  v_start := (p_period || '-01')::date; v_end := (v_start + interval '1 month' - interval '1 day')::date;
  perform set_config('app.hr_flow', 'on', true);
  select * into v_run from public.hr_payroll_runs where organization_id = p_organization_id and period = p_period and status <> 'cancelled' for update;
  if found and v_run.status <> 'draft' then raise exception 'this period is already submitted' using errcode = '23514'; end if;
  if not found then
    insert into public.hr_payroll_runs (organization_id, period, prepared_by, prepared_by_name) values (p_organization_id, p_period, (select auth.uid()), app.my_name()) returning * into v_run;
  else
    delete from public.hr_payslips where run_id = v_run.id;
    update public.hr_payroll_runs set prepared_by = (select auth.uid()), prepared_by_name = app.my_name() where id = v_run.id;
  end if;
  for e in select x.* from public.hr_employees x where x.organization_id = p_organization_id and x.start_date <= v_end and (x.end_date is null or x.end_date >= v_start) loop
    select s.base_amount, s.currency into v_base, v_cur from public.hr_salaries s where s.employee_id = e.id and s.effective_from <= v_end order by s.effective_from desc limit 1;
    continue when v_base is null;
    v_lines := '[]'::jsonb; v_allow := 0; v_ded := 0; v_emp := 0;
    -- allowances first (they make the gross), then deductions and employer contributions.
    for comp in
      select c.*, coalesce(ec.value, case when c.applies_to_all then c.default_value end) as v
      from public.hr_pay_components c
      left join lateral (select x.value from public.hr_employee_components x where x.component_id = c.id and x.employee_id = e.id and x.from_date <= v_end
                         and (x.to_date is null or x.to_date >= v_start) order by x.from_date desc limit 1) ec on true
      where c.organization_id = p_organization_id and c.active and coalesce(ec.value, case when c.applies_to_all then c.default_value end) is not null
      order by case c.kind when 'allowance' then 1 when 'deduction' then 2 else 3 end, c.code
    loop
      if comp.kind = 'allowance' then
        v_amount := round(case comp.calculation when 'fixed' then comp.v else v_base * comp.v / 100 end, 2);
        v_allow := v_allow + v_amount;
      else
        v_gross := v_base + v_allow;
        v_amount := round(case comp.calculation when 'fixed' then comp.v when 'percent_of_base' then v_base * comp.v / 100 else v_gross * comp.v / 100 end, 2);
        if comp.kind = 'deduction' then v_ded := v_ded + v_amount; else v_emp := v_emp + v_amount; end if;
      end if;
      v_lines := v_lines || jsonb_build_object('code', comp.code, 'name', comp.name, 'kind', comp.kind, 'calculation', comp.calculation, 'value', comp.v, 'amount', v_amount);
    end loop;
    if v_base + v_allow - v_ded < 0 then raise exception 'deductions exceed pay for %', e.employee_number using errcode = '23514'; end if;
    insert into public.hr_payslips (organization_id, run_id, employee_id, period, currency, base_amount, allowances, gross, deductions, net, employer_cost, lines)
    values (p_organization_id, v_run.id, e.id, p_period, v_cur, v_base, v_allow, v_base + v_allow, v_ded, v_base + v_allow - v_ded, v_emp, v_lines);
    v_base := null;
  end loop;
  update public.hr_payroll_runs set totals = coalesce((
    select jsonb_object_agg(currency, jsonb_build_object('count', n, 'gross', g, 'deductions', d, 'net', t, 'employer', em))
    from (select currency, count(*) n, sum(gross) g, sum(deductions) d, sum(net) t, sum(employer_cost) em from public.hr_payslips where run_id = v_run.id group by currency) x), '{}'::jsonb)
  where id = v_run.id;
  perform set_config('app.hr_flow', 'off', true);
  return v_run.id;
end $$;

-- submit (payroll) → approve or return (approver, not the preparer) → send to finance (payroll) ; cancel while not approved.
create function public.hr_run_action(p_run uuid, p_action text, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.hr_payroll_runs; v_status text; a public.fin_accounts; cur record; v_req uuid;
begin
  select * into r from public.hr_payroll_runs where id = p_run for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_action in ('submit', 'send', 'cancel') and not (r.organization_id = any (app.permission_org_ids('hr.payroll'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_action in ('approve', 'return') then
    if not (r.organization_id = any (app.permission_org_ids('hr.approve'))) then raise exception 'not allowed' using errcode = '42501'; end if;
    if r.prepared_by = (select auth.uid()) then raise exception 'the person who prepared the payroll does not approve it' using errcode = '42501'; end if;
    if r.status <> 'submitted' then raise exception 'not waiting for approval' using errcode = '23514'; end if;
    if p_action = 'return' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
  end if;
  if p_action = 'submit' then
    if r.status <> 'draft' then raise exception 'only a draft is submitted' using errcode = '23514'; end if;
    if not exists (select 1 from public.hr_payslips s where s.run_id = r.id) then raise exception 'no payslip in this run' using errcode = '23514'; end if;
    v_status := 'submitted';
  elsif p_action = 'approve' then v_status := 'approved';
  elsif p_action = 'return' then v_status := 'draft';
  elsif p_action = 'cancel' then
    if r.status not in ('draft', 'submitted') then raise exception 'an approved payroll is not cancelled' using errcode = '23514'; end if;
    v_status := 'cancelled';
  elsif p_action = 'send' then
    if r.status <> 'approved' then raise exception 'only an approved payroll is sent to finance' using errcode = '23514'; end if;
    select x.* into a from public.fin_accounts x join public.branches b on b.id = x.branch_id
    where x.organization_id = r.organization_id and x.archived_at is null and x.kind <> 'project'
    order by b.is_headquarters desc, (x.kind = 'cash') desc, x.created_at limit 1;
    if not found then raise exception 'finance has no account' using errcode = '23514'; end if;
    for cur in select currency, sum(net) total, count(*) n from public.hr_payslips where run_id = r.id group by currency loop
      v_req := app.fin_open_request(a, 'ponctuelle', 'fixes', 'Salaires ' || r.period || ' (' || cur.n || ' bulletins)', null, cur.currency, cur.total,
                                    null, 'Paie ' || r.period || ' approuvée par ' || coalesce(r.approved_by_name, '') || '.', null, false);
      update public.fin_requests set payroll_run_id = r.id where id = v_req;
    end loop;
    v_status := 'sent';
  else
    raise exception 'unknown action' using errcode = '23514';
  end if;
  perform set_config('app.hr_flow', 'on', true);
  update public.hr_payroll_runs set status = v_status,
    approved_by = case when p_action = 'approve' then (select auth.uid()) else approved_by end,
    approved_by_name = case when p_action = 'approve' then app.my_name() else approved_by_name end,
    approved_at = case when p_action = 'approve' then now() else approved_at end,
    note = coalesce(nullif(left(btrim(coalesce(p_note, '')), 1000), ''), note)
  where id = r.id;
  perform set_config('app.hr_flow', 'off', true);
  return v_status;
end $$;

-- ---------------------------------------------------------------------------
-- Look-ups and dashboard
-- ---------------------------------------------------------------------------
-- Members of the church to link to a staff file (HR only); never contact details.
create function public.hr_find_people(p_organization_id uuid, p_query text)
returns table (id uuid, name text, branch_id uuid, has_login boolean, profile_id uuid)
language sql stable security definer set search_path = '' as $$
  select p.id, concat_ws(' ', p.first_name, p.other_names, p.last_name), p.primary_branch_id, p.profile_id is not null, p.profile_id
  from public.persons p
  where p.organization_id = p_organization_id and p.archived_at is null and p_organization_id = any (app.hr_manage_org_ids())
    and char_length(btrim(coalesce(p_query, ''))) >= 2 and concat_ws(' ', p.first_name, p.other_names, p.last_name) ilike '%' || btrim(p_query) || '%'
  order by p.last_name, p.first_name limit 20
$$;

-- Counts for HR and management; names only in the contract list, for HR.
create function public.hr_dashboard(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with b as (select x.id from public.branches x where x.organization_id = p_organization_id
             and (x.id = any (app.branch_ids('hr.view')) or x.id = any (app.branch_ids('hr.manage')))),
       e as (select x.* from public.hr_employees x where x.organization_id = p_organization_id and x.branch_id in (select id from b) and x.status <> 'left'),
       s as (select coalesce((select contract_alert_days from public.hr_settings where organization_id = p_organization_id), 60) days),
       today as (select (now() at time zone coalesce((select timezone from public.organizations where id = p_organization_id), 'UTC'))::date d),
       req as (select r.* from public.hr_training_requirements r where r.organization_id = p_organization_id and r.active),
       need as (select e.id employee_id, req.id requirement_id from e cross join req
                left join public.hr_positions p on p.id = e.position_id
                where req.applies_to = 'all' or (req.applies_to = 'leadership' and p.is_leadership) or (req.applies_to = 'category' and req.category = e.category)
                   or (req.applies_to = 'position' and req.position_id = e.position_id)),
       cyc as (select c.* from public.hr_review_cycles c where c.organization_id = p_organization_id and c.status = 'open' order by c.starts_on desc limit 1)
  select case when not exists (select 1 from b) then null else jsonb_build_object(
    'total', (select count(*) from e),
    'probation', (select count(*) from e where status = 'probation'),
    'suspended', (select count(*) from e where status = 'suspended'),
    'by_category', (select coalesce(jsonb_object_agg(category, n), '{}'::jsonb) from (select category, count(*) n from e group by 1) x),
    'by_branch', (select coalesce(jsonb_agg(jsonb_build_object('branch_id', branch_id, 'count', n)), '[]'::jsonb) from (select branch_id, count(*) n from e group by 1) x),
    'by_department', (select coalesce(jsonb_agg(jsonb_build_object('department_id', department_id, 'count', n) order by n desc), '[]'::jsonb) from (select department_id, count(*) n from e group by 1) x),
    'on_leave_today', (select count(distinct r.employee_id) from public.hr_leave_requests r join e on e.id = r.employee_id, today where r.status = 'approved' and today.d between r.starts_on and r.ends_on),
    'leave_waiting', (select count(*) from public.hr_leave_requests r join e on e.id = r.employee_id where r.status in ('requested', 'supervisor_approved')),
    'annual_left', (select coalesce(sum(greatest(public.hr_leave_available(e.id, t.id, extract(year from today.d)::int), 0)), 0)
                    from e cross join today join public.hr_leave_types t on t.organization_id = p_organization_id and t.code = 'annual'),
    'contracts_ending', (select coalesce(jsonb_agg(jsonb_build_object('contract_id', k.id, 'employee_id', k.employee_id,
                            'name', case when k.employee_id = any (app.hr_managed_employee_ids()) then e.first_name || ' ' || e.last_name end, 'ends_on', k.ends_on) order by k.ends_on), '[]'::jsonb)
                         from public.hr_contracts k join e on e.id = k.employee_id, s, today
                         where k.status = 'active' and k.ends_on is not null and k.ends_on <= today.d + s.days),
    'no_contract', (select count(*) from e where not exists (select 1 from public.hr_contracts k where k.employee_id = e.id and k.status = 'active')),
    'training_required', (select count(*) from need),
    'training_done', (select count(*) from need where exists (select 1 from public.hr_training t, today where t.employee_id = need.employee_id and t.requirement_id = need.requirement_id
                                                             and t.status = 'completed' and (t.expires_on is null or t.expires_on >= today.d))),
    'reviews', (select jsonb_build_object('cycle', (select name from cyc), 'by_status', coalesce((select jsonb_object_agg(status, n) from (select v.status, count(*) n from public.hr_reviews v join e on e.id = v.employee_id where v.cycle_id = (select id from cyc) group by 1) x), '{}'::jsonb))),
    'vacancies_open', (select count(*) from public.hr_vacancies v where v.organization_id = p_organization_id and v.branch_id in (select id from b) and v.status = 'open'),
    'appointments_waiting', (select count(*) from public.hr_appointments a where a.organization_id = p_organization_id and a.branch_id in (select id from b) and a.status = 'submitted')
  ) end
$$;

revoke all on function public.hr_setup(uuid), public.hr_save_settings(uuid, integer, boolean), public.hr_set_payroll(uuid, boolean, text, date, text),
  public.hr_change_post(uuid, uuid, uuid, uuid, date, text, text), public.hr_decide_appointment(uuid, text, text), public.hr_cancel_appointment(uuid),
  public.hr_record_departure(uuid, date, text, text), public.hr_renew_contract(uuid, text, date, text), public.hr_leave_available(uuid, uuid, integer),
  public.hr_decide_leave(uuid, text, text), public.hr_cancel_leave(uuid), public.hr_check_in(boolean), public.hr_check_out(), public.hr_open_cycle(uuid),
  public.hr_close_cycle(uuid), public.hr_review_self(uuid, text), public.hr_review_manager(uuid, text, integer, text, text, text, boolean),
  public.hr_review_acknowledge(uuid, text), public.hr_prepare_run(uuid, text), public.hr_run_action(uuid, text, text), public.hr_find_people(uuid, text),
  public.hr_dashboard(uuid) from public, anon;
grant execute on function public.hr_setup(uuid), public.hr_save_settings(uuid, integer, boolean), public.hr_set_payroll(uuid, boolean, text, date, text),
  public.hr_change_post(uuid, uuid, uuid, uuid, date, text, text), public.hr_decide_appointment(uuid, text, text), public.hr_cancel_appointment(uuid),
  public.hr_record_departure(uuid, date, text, text), public.hr_renew_contract(uuid, text, date, text), public.hr_leave_available(uuid, uuid, integer),
  public.hr_decide_leave(uuid, text, text), public.hr_cancel_leave(uuid), public.hr_check_in(boolean), public.hr_check_out(), public.hr_open_cycle(uuid),
  public.hr_close_cycle(uuid), public.hr_review_self(uuid, text), public.hr_review_manager(uuid, text, integer, text, text, text, boolean),
  public.hr_review_acknowledge(uuid, text), public.hr_prepare_run(uuid, text), public.hr_run_action(uuid, text, text), public.hr_find_people(uuid, text),
  public.hr_dashboard(uuid) to authenticated;
