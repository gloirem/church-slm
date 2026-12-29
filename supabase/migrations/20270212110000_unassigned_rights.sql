-- CHURCH OS · Rights on records given to nobody yet. A comparison with an empty "assigned to" is neither true
-- nor false, so the refusal did not apply: someone knowing the hidden reference of such a record could act on it.

create or replace function public.evangelism_set_followup(p_response uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.gospel_responses;
begin
  select * into r from public.gospel_responses where id = p_response for update;
  if not found or not (r.branch_id = any (app.branch_ids('evangelism.manage')) or coalesce(r.worker_person_id = any (app.my_person_ids()), false)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_status not in ('contacted', 'scheduled', 'discipleship_invited', 'discipleship_started', 'paused', 'closed') then raise exception 'not a status set by hand' using errcode = '23514'; end if;
  if r.follow_up_status is null or r.follow_up_status in ('declined', 'closed') then raise exception 'no follow-up on this response' using errcode = '23514'; end if;
  if r.follow_up_status = 'awaiting_assignment' and p_status <> 'closed' then raise exception 'assign a worker first' using errcode = '23514'; end if;
  perform set_config('app.evangelism_flow', 'on', true);
  update public.gospel_responses set follow_up_status = p_status, due_on = case when p_status in ('paused', 'closed') then null else due_on end where id = r.id;
  perform set_config('app.evangelism_flow', 'off', true);
end $$;
create or replace function public.evangelism_withdraw(p_response uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.gospel_responses;
begin
  select * into r from public.gospel_responses where id = p_response for update;
  if not found or not (r.branch_id = any (app.branch_ids('evangelism.manage')) or coalesce(r.worker_person_id = any (app.my_person_ids()), false) or coalesce(r.recorded_by = (select auth.uid()), false)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform set_config('app.evangelism_flow', 'on', true);
  update public.gospel_responses set consent_follow_up = false, consent_at = null, consent_withdrawn_at = now(), follow_up_status = 'declined',
    phone = null, email = null, channel = null, due_on = null where id = r.id;
  update public.discipleship_referrals set status = 'declined' where response_id = r.id and status = 'invited';
  perform set_config('app.evangelism_flow', 'off', true);
end $$;
create or replace function public.evangelism_connect(p_response uuid, p_branch uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.gospel_responses; v_first text; v_last text; v_person uuid;
begin
  select * into r from public.gospel_responses where id = p_response for update;
  if not found or not (r.branch_id = any (app.branch_ids('evangelism.manage')) or coalesce(r.worker_person_id = any (app.my_person_ids()), false)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not r.consent_follow_up or r.consent_withdrawn_at is not null then raise exception 'no follow-up without consent' using errcode = '23514'; end if;
  if r.full_name is null then raise exception 'the person''s name is needed' using errcode = '23514'; end if;
  if r.age_band = 'minor' and not r.guardian_consent then raise exception 'a guardian''s consent is needed' using errcode = '23514'; end if;
  if r.person_id is not null then return r.person_id; end if;
  if not exists (select 1 from public.branches b where b.id = p_branch and b.organization_id = r.organization_id and b.status = 'active') then
    raise exception 'unknown branch' using errcode = '23503';
  end if;
  v_last := regexp_replace(btrim(r.full_name), '^.*\s', '');
  v_first := nullif(btrim(regexp_replace(btrim(r.full_name), '\s*\S+$', '')), '');
  insert into public.persons (organization_id, primary_branch_id, person_type, first_name, last_name, phone, email, preferred_locale)
  values (r.organization_id, p_branch, 'visitor', coalesce(v_first, v_last), v_last, r.phone, r.email, case when r.language in ('fr', 'en') then r.language end)
  returning id into v_person;
  perform set_config('app.evangelism_flow', 'on', true);
  update public.gospel_responses set person_id = v_person, connected_branch_id = p_branch, follow_up_status = 'connected', due_on = null where id = r.id;
  perform set_config('app.evangelism_flow', 'off', true);
  return v_person;
end $$;
create or replace function public.ministry_update_my_task(p_task uuid, p_progress integer, p_ask_approval boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.ministry_tasks;
begin
  select * into t from public.ministry_tasks where id = p_task for update;
  if not found or not (coalesce(t.assignee_person_id = any (app.my_person_ids()), false) or coalesce(t.ministry_id = any (app.ministry_staff_ids()), false)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if t.status in ('done', 'cancelled') then raise exception 'this task is closed' using errcode = '23514'; end if;
  update public.ministry_tasks
     set progress = least(100, greatest(0, coalesce(p_progress, t.progress))),
         status = case when p_ask_approval then 'awaiting_approval' when p_progress > 0 then 'in_progress' else t.status end
   where id = t.id;
end $$;
