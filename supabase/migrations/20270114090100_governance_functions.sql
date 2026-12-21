-- Division 12 · Church Intelligence & Governance · 02 · functions.
--   * gov_dashboard: one figure per division for a period and a local church.
--     Each block is limited to the churches where the caller already holds that
--     division's view permission; without it the block is null ("no access").
--     Numbers only. For pastoral care, social and HR, a count from 1 to 4 is
--     returned as "<5" (and an amount beside it is withheld) so nobody can be
--     recognised from a small number.
--   * gov_access_register, gov_grantable_roles: who holds which role, where.
--   * gov_audit, gov_access_events: the audit trail, values withheld for HR,
--     social, pastoral and evangelism contacts.
--   * data-protection requests: record, follow, check identity, answer, export.

-- ---------------------------------------------------------------------------
-- Helpers

create function app.gov_scope(p_permission text, p_org uuid, p_branch uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(b.id), '{}')
  from public.branches b
  where b.organization_id = p_org and b.archived_at is null
    and b.id = any (app.branch_ids(p_permission))
    and (p_branch is null or b.id = p_branch)
$$;
revoke all on function app.gov_scope(text, uuid, uuid) from public;

create function app.gov_n(p_n bigint, p_sensitive boolean) returns jsonb
language sql immutable set search_path = '' as $$
  select case when p_sensitive and p_n between 1 and 4 then to_jsonb('<5'::text) else to_jsonb(coalesce(p_n, 0)) end
$$;
revoke all on function app.gov_n(bigint, boolean) from public;

-- Area of the platform a table belongs to, for the audit trail.
create function app.gov_area(p_table text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_table like 'fin\_%' then 'finance'
    when p_table like 'hr\_%' then 'hr'
    when p_table like 'social\_%' then 'social'
    when p_table like 'academy\_%' then 'academy'
    when p_table like 'ev\_%' or p_table = 'events' then 'events'
    when p_table like 'comm\_%' or p_table = 'announcements' then 'communications'
    when p_table like 'ministry\_%' or p_table = 'ministries' then 'ministries'
    when p_table like 'evangelism\_%' or p_table like 'outreach\_%' or p_table like 'mission\_%' or p_table like 'campaign\_%'
         or p_table in ('gospel_responses', 'prayer_campaigns', 'discipleship_referrals') then 'evangelism'
    when p_table like 'pastoral\_%' or p_table like 'counseling\_%' or p_table like 'prayer\_%' or p_table like 'care\_%'
         or p_table like 'discipleship\_%' or p_table like 'small\_group%' or p_table like 'pathway\_%' then 'care'
    when p_table like 'reading\_%' or p_table in ('devotionals', 'formation_programmes') then 'reading'
    when p_table like 'attendance\_%' or p_table like 'service\_%' or p_table like 'child\_%' or p_table like 'resource%'
         or p_table like 'volunteer\_%' or p_table = 'operational_tasks' then 'operations'
    when p_table like 'pastor\_%' or p_table like 'preaching\_%' or p_table like 'sermon\_draft%' or p_table like 'year\_plan%' then 'planning'
    when p_table like 'website\_%' or p_table in ('sermons', 'sermon_series', 'media_assets', 'contact_inquiries', 'organization_public_profiles') then 'website'
    when p_table like 'gov\_%' then 'privacy'
    when p_table in ('persons', 'members', 'households', 'followups', 'follow_up_interactions', 'baptisms', 'membership_applications',
                     'person_relationships', 'person_field_definitions', 'consent_records') then 'people'
    when p_table in ('organizations', 'branches', 'regions', 'settings', 'plans', 'plan_modules', 'organization_subscriptions',
                     'roles', 'role_permissions', 'role_assignments', 'invitations', 'profiles') then 'settings'
    else 'other'
  end
$$;
revoke all on function app.gov_area(text) from public;
grant execute on function app.gov_area(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Leadership dashboard

create function public.gov_dashboard(p_organization_id uuid, p_branch_id uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  o uuid := p_organization_id;
  v_people uuid[]; v_att uuid[]; v_read uuid[]; v_care uuid[]; v_acad uuid[]; v_min uuid[]; v_ev uuid[]; v_comm uuid[];
  v_hr uuid[]; v_fin uuid[]; v_evg uuid[];
  v_social boolean; v_privacy boolean; v_comm_org boolean;
  v_months date[];
  v_result jsonb := '{}'::jsonb;
  v_attention jsonb := '[]'::jsonb;
  n bigint; v_amount numeric;
begin
  if not (app.is_active() and o = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then raise exception 'invalid period' using errcode = '22023'; end if;
  if p_branch_id is not null and not exists (select 1 from public.branches b where b.id = p_branch_id and b.organization_id = o) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  v_people := app.gov_scope('persons.view', o, p_branch_id);
  v_att    := app.gov_scope('attendance.view', o, p_branch_id);
  v_read   := app.gov_scope('reading.view', o, p_branch_id);
  v_care   := app.gov_scope('care.dashboard', o, p_branch_id);
  v_acad   := app.gov_scope('academy.view', o, p_branch_id);
  v_min    := app.gov_scope('ministries.view', o, p_branch_id);
  v_ev     := app.gov_scope('events.view', o, p_branch_id);
  v_comm   := app.gov_scope('comms.view', o, p_branch_id);
  v_hr     := app.gov_scope('hr.view', o, p_branch_id);
  v_fin    := app.gov_scope('finance.view', o, p_branch_id);
  v_evg    := app.gov_scope('evangelism.view', o, p_branch_id);
  v_social := o = any (app.permission_org_ids('social.view'));
  v_privacy := o = any (app.permission_org_ids('privacy.manage'));
  v_comm_org := p_branch_id is null and o = any (app.permission_org_ids('comms.view'));

  select array_agg(m order by m) into v_months
  from (select generate_series(date_trunc('month', greatest(p_from, (p_to - interval '23 months')::date)), date_trunc('month', p_to), interval '1 month')::date as m) s;

  v_result := jsonb_build_object('period', jsonb_build_object('from', p_from, 'to', p_to), 'branch_id', p_branch_id,
    'branches', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.is_headquarters desc, lower(b.name)), '[]'::jsonb)
                 from public.branches b where b.organization_id = o and b.archived_at is null
                   and b.id = any (v_people || v_att || v_read || v_care || v_acad || v_min || v_ev || v_comm || v_hr || v_fin || v_evg)));

  -- People
  if cardinality(v_people) > 0 then
    v_result := v_result || jsonb_build_object('people', jsonb_build_object(
      'members', (select count(*) from public.members m where m.organization_id = o and m.status = 'active' and m.archived_at is null and m.branch_id = any (v_people)),
      'members_new', (select count(*) from public.members m where m.organization_id = o and m.archived_at is null and m.joined_on between p_from and p_to and m.branch_id = any (v_people)),
      'visitors', (select count(*) from public.followups f where f.organization_id = o and f.first_visit_on between p_from and p_to and f.branch_id = any (v_people)),
      'followups_open', (select count(*) from public.followups f where f.organization_id = o and f.status = 'open' and f.branch_id = any (v_people)),
      'followups_late', (select count(*) from public.followups f where f.organization_id = o and f.status = 'open' and f.due_on < current_date and f.branch_id = any (v_people)),
      'baptisms', (select count(*) from public.baptisms x where x.organization_id = o and x.archived_at is null and x.baptized_on between p_from and p_to and x.branch_id = any (v_people))));
    select count(*) into n from public.followups f where f.organization_id = o and f.status = 'open' and f.due_on < current_date and f.branch_id = any (v_people);
    if n > 0 then v_attention := v_attention || jsonb_build_object('key', 'followups_late', 'count', n, 'href', '/app/visitors'); end if;
  end if;

  -- Attendance
  if cardinality(v_att) > 0 then
    v_result := v_result || jsonb_build_object('attendance', (
      with s as (select s.held_on, s.count_men + s.count_women + s.count_children as total, s.count_children, s.count_first_time
                 from public.attendance_sessions s
                 where s.organization_id = o and s.kind = 'service' and s.status = 'closed' and s.branch_id = any (v_att)
                   and s.held_on between p_from and p_to)
      select jsonb_build_object(
        'services', (select count(*) from s),
        'average', (select round(avg(total)) from s),
        'first_time', (select coalesce(sum(count_first_time), 0) from s),
        'months', (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'),
                      'average', (select round(avg(total)) from s where date_trunc('month', s.held_on) = m),
                      'children', (select round(avg(count_children)) from s where date_trunc('month', s.held_on) = m),
                      'first_time', (select coalesce(sum(count_first_time), 0) from s where date_trunc('month', s.held_on) = m)) order by m), '[]'::jsonb)
                   from unnest(v_months) m))));
  end if;

  -- Bible reading
  if cardinality(v_read) > 0 then
    v_result := v_result || jsonb_build_object('reading', jsonb_build_object(
      'enrolled', (select count(*) from public.reading_enrollments e where e.organization_id = o and e.left_at is null and e.branch_id = any (v_read)),
      'active_30d', (select count(*) from public.reading_enrollments e where e.organization_id = o and e.left_at is null and e.branch_id = any (v_read)
                       and exists (select 1 from public.reading_completions c where c.enrollment_id = e.id and c.completed_at >= now() - interval '30 days')),
      'days_completed', (select count(*) from public.reading_completions c join public.reading_enrollments e on e.id = c.enrollment_id
                         where e.organization_id = o and e.branch_id = any (v_read) and c.completed_at::date between p_from and p_to)));
  end if;

  -- Pastoral care and discipleship (small numbers withheld)
  if cardinality(v_care) > 0 then
    v_result := v_result || jsonb_build_object('care', jsonb_build_object(
      'prayer_received', app.gov_n((select count(*) from public.prayer_requests r where r.organization_id = o and r.branch_id = any (v_care) and r.created_at::date between p_from and p_to), true),
      'prayer_open', app.gov_n((select count(*) from public.prayer_requests r where r.organization_id = o and r.branch_id = any (v_care) and r.status not in ('resolved', 'closed')), true),
      'cases_open', app.gov_n((select count(*) from public.pastoral_cases c where c.organization_id = o and c.branch_id = any (v_care) and c.status in ('open', 'in_progress', 'follow_up')), true),
      'appointments', app.gov_n((select count(*) from public.counseling_appointments a where a.organization_id = o and a.branch_id = any (v_care)
                                  and a.status in ('confirmed', 'completed') and a.starts_at::date between p_from and p_to), true),
      'groups', (select count(*) from public.small_groups g where g.organization_id = o and g.archived_at is null and g.branch_id = any (v_care)),
      'group_members', (select count(distinct gm.person_id) from public.small_group_members gm join public.small_groups g on g.id = gm.group_id
                        where g.organization_id = o and g.archived_at is null and g.branch_id = any (v_care) and gm.left_on is null)));
    select count(*) into n from public.prayer_requests r where r.organization_id = o and r.branch_id = any (v_care) and r.status = 'submitted';
    if n > 0 then v_attention := v_attention || jsonb_build_object('key', 'prayer_waiting', 'count', app.gov_n(n, true), 'href', '/app/care'); end if;
  end if;

  -- Academy
  if cardinality(v_acad) > 0 then
    v_result := v_result || jsonb_build_object('academy', jsonb_build_object(
      'students', (select count(*) from public.academy_students s where s.organization_id = o and s.status = 'active' and s.branch_id = any (v_acad)),
      'enrolments', (select count(*) from public.academy_enrolments e join public.academy_students s on s.id = e.student_id
                     where e.organization_id = o and s.branch_id = any (v_acad) and e.status = 'enrolled'),
      'completed', (select count(*) from public.academy_enrolments e join public.academy_students s on s.id = e.student_id
                    where e.organization_id = o and s.branch_id = any (v_acad) and e.status = 'completed' and e.completed_on between p_from and p_to),
      'certificates', (select count(*) from public.academy_certificates c join public.academy_students s on s.id = c.student_id
                       where c.organization_id = o and s.branch_id = any (v_acad) and c.status = 'valid' and c.issued_on between p_from and p_to)));
  end if;

  -- Ministries
  if cardinality(v_min) > 0 then
    v_result := v_result || jsonb_build_object('ministries', jsonb_build_object(
      'active', (select count(*) from public.ministries m where m.organization_id = o and m.status = 'active' and m.branch_id = any (v_min)),
      'serving', (select count(distinct mm.person_id) from public.ministry_members mm join public.ministries m on m.id = mm.ministry_id
                  where m.organization_id = o and m.status = 'active' and m.branch_id = any (v_min) and mm.left_on is null),
      'reports', (select count(*) from public.ministry_reports r join public.ministries m on m.id = r.ministry_id
                  where m.organization_id = o and m.branch_id = any (v_min) and r.submitted_at::date between p_from and p_to),
      'reports_waiting', (select count(*) from public.ministry_reports r join public.ministries m on m.id = r.ministry_id
                          where m.organization_id = o and m.branch_id = any (v_min) and r.status = 'submitted')));
    select count(*) into n from public.ministry_reports r join public.ministries m on m.id = r.ministry_id
      where m.organization_id = o and m.branch_id = any (v_min) and r.status = 'submitted';
    if n > 0 then v_attention := v_attention || jsonb_build_object('key', 'ministry_reports', 'count', n, 'href', '/app/ministries'); end if;
  end if;

  -- Social (church-wide; small numbers withheld)
  if v_social then
    select count(*), coalesce(sum(app.fin_usd(a.organization_id, a.amount, a.currency, a.paid_on)), 0) into n, v_amount
    from public.social_aids a where a.organization_id = o and a.status in ('paid', 'countersigned') and a.paid_on between p_from and p_to;
    v_result := v_result || jsonb_build_object('social', jsonb_build_object(
      'church_wide', true,
      'cases_open', app.gov_n((select count(*) from public.social_cases c where c.organization_id = o and c.status not in ('closed', 'refused', 'referred')), true),
      'cases_new', app.gov_n((select count(*) from public.social_cases c where c.organization_id = o and c.opened_on between p_from and p_to), true),
      'aids_paid', app.gov_n(n, true),
      'aids_usd', case when n between 1 and 4 then null else round(v_amount) end));
    if o = any (app.permission_org_ids('social.approve')) then
      select count(*) into n from public.social_aids a where a.organization_id = o and a.status = 'awaiting_pastor';
      if n > 0 then v_attention := v_attention || jsonb_build_object('key', 'social_aids', 'count', app.gov_n(n, true), 'href', '/app/social'); end if;
    end if;
  end if;

  -- Evangelism (self-reported counts)
  if cardinality(v_evg) > 0 then
    v_result := v_result || jsonb_build_object('evangelism', jsonb_build_object(
      'campaigns', (select count(*) from public.evangelism_campaigns c where c.organization_id = o and c.branch_id = any (v_evg)
                    and c.status in ('approved', 'completed') and c.starts_on <= p_to and coalesce(c.ends_on, c.starts_on) >= p_from),
      'people_reached', (select coalesce(sum(a.people_reached), 0) from public.outreach_activities a join public.evangelism_campaigns c on c.id = a.campaign_id
                         where c.organization_id = o and c.branch_id = any (v_evg) and a.activity_on between p_from and p_to),
      'responses', (select count(*) from public.gospel_responses g where g.organization_id = o and g.branch_id = any (v_evg) and g.responded_on between p_from and p_to),
      'follow_up_consent', (select count(*) from public.gospel_responses g where g.organization_id = o and g.branch_id = any (v_evg) and g.responded_on between p_from and p_to
                            and g.consent_follow_up and g.consent_withdrawn_at is null)));
    if cardinality(app.gov_scope('evangelism.approve', o, p_branch_id)) > 0 then
      select count(*) into n from public.evangelism_campaigns c where c.organization_id = o and c.status = 'submitted'
        and c.branch_id = any (app.gov_scope('evangelism.approve', o, p_branch_id));
      if n > 0 then v_attention := v_attention || jsonb_build_object('key', 'campaigns', 'count', n, 'href', '/app/evangelism'); end if;
    end if;
  end if;

  -- Events
  if cardinality(v_ev) > 0 then
    v_result := v_result || jsonb_build_object('events', jsonb_build_object(
      'held', (select count(*) from public.ev_plans p join public.events e on e.id = p.event_id
               where p.organization_id = o and p.branch_id = any (v_ev) and p.status in ('approved', 'closed') and e.starts_at::date between p_from and p_to),
      'upcoming', (select count(*) from public.ev_plans p join public.events e on e.id = p.event_id
                   where p.organization_id = o and p.branch_id = any (v_ev) and p.status = 'approved' and e.starts_at >= now()),
      'registrations', (select count(*) from public.ev_registrations r where r.organization_id = o and r.branch_id = any (v_ev)
                        and r.status <> 'cancelled' and r.created_at::date between p_from and p_to),
      'checked_in', (select count(*) from public.ev_registrations r where r.organization_id = o and r.branch_id = any (v_ev)
                     and r.checked_in_at::date between p_from and p_to)));
    if cardinality(app.gov_scope('events.approve', o, p_branch_id)) > 0 then
      select count(*) into n from public.ev_plans p where p.organization_id = o and p.status = 'submitted'
        and p.branch_id = any (app.gov_scope('events.approve', o, p_branch_id));
      if n > 0 then v_attention := v_attention || jsonb_build_object('key', 'event_plans', 'count', n, 'href', '/app/events'); end if;
    end if;
  end if;

  -- Communications
  if cardinality(v_comm) > 0 or v_comm_org then
    v_result := v_result || jsonb_build_object('communications', jsonb_build_object(
      'messages', (select count(*) from public.comm_messages m where m.organization_id = o and m.status = 'sent' and m.sent_at::date between p_from and p_to
                   and (m.branch_id = any (v_comm) or (m.branch_id is null and v_comm_org))),
      'delivered', (select count(*) from public.comm_deliveries d join public.comm_messages m on m.id = d.message_id
                    where m.organization_id = o and d.status = 'sent' and d.sent_at::date between p_from and p_to
                      and (m.branch_id = any (v_comm) or (m.branch_id is null and v_comm_org))),
      'failed', (select count(*) from public.comm_deliveries d join public.comm_messages m on m.id = d.message_id
                 where m.organization_id = o and d.status = 'failed' and d.created_at::date between p_from and p_to
                   and (m.branch_id = any (v_comm) or (m.branch_id is null and v_comm_org)))));
    if o = any (app.permission_org_ids('comms.approve')) or cardinality(app.gov_scope('comms.approve', o, p_branch_id)) > 0 then
      select count(*) into n from public.comm_messages m where m.organization_id = o and m.status = 'submitted'
        and (m.branch_id = any (app.gov_scope('comms.approve', o, p_branch_id))
             or (m.branch_id is null and p_branch_id is null and o = any (app.permission_org_ids('comms.approve'))));
      if n > 0 then v_attention := v_attention || jsonb_build_object('key', 'messages', 'count', n, 'href', '/app/communications'); end if;
    end if;
  end if;

  -- HR (small numbers withheld; no salary figure)
  if cardinality(v_hr) > 0 then
    v_result := v_result || jsonb_build_object('hr', jsonb_build_object(
      'employees', app.gov_n((select count(*) from public.hr_employees e where e.organization_id = o and e.branch_id = any (v_hr) and e.status in ('active', 'probation')), true),
      'joined', app.gov_n((select count(*) from public.hr_employees e where e.organization_id = o and e.branch_id = any (v_hr) and e.start_date between p_from and p_to), true),
      'leave_pending', app.gov_n((select count(*) from public.hr_leave_requests l join public.hr_employees e on e.id = l.employee_id
                                  where l.organization_id = o and e.branch_id = any (v_hr) and l.status in ('requested', 'supervisor_approved')), true)));
    select count(*) into n from public.hr_leave_requests l join public.hr_employees e on e.id = l.employee_id
      where l.organization_id = o and e.branch_id = any (v_hr) and l.status in ('requested', 'supervisor_approved');
    if n > 0 then v_attention := v_attention || jsonb_build_object('key', 'leave', 'count', app.gov_n(n, true), 'href', '/app/hr'); end if;
  end if;

  -- Finance (USD at the day's rate; transfers and exchanges left out)
  if cardinality(v_fin) > 0 then
    v_result := v_result || jsonb_build_object('finance', (
      with x as (select date_trunc('month', e.entry_date)::date as m, e.direction, app.fin_usd(e.organization_id, e.amount, e.currency, e.entry_date) as usd
                 from public.fin_entries e
                 where e.organization_id = o and e.status = 'validated' and e.transfer_group is null and e.branch_id = any (v_fin)
                   and e.entry_date between p_from and p_to
                   and e.category not in ('Solde d''ouverture', 'Change entrant', 'Transfert entrant', 'Change sortant', 'Transfert sortant'))
      select jsonb_build_object(
        'income', (select coalesce(round(sum(usd)), 0) from x where direction = 'in'),
        'expense', (select coalesce(round(sum(usd)), 0) from x where direction = 'out'),
        'pending', (select count(*) from public.fin_entries e where e.organization_id = o and e.status = 'pending' and e.branch_id = any (v_fin)),
        'months', (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'),
                      'income', (select coalesce(round(sum(usd)), 0) from x where x.m = mm.m and direction = 'in'),
                      'expense', (select coalesce(round(sum(usd)), 0) from x where x.m = mm.m and direction = 'out')) order by mm.m), '[]'::jsonb)
                   from unnest(v_months) as mm(m)))));
    select count(*) into n from public.fin_entries e where e.organization_id = o and e.status = 'pending' and e.branch_id = any (v_fin);
    if n > 0 then v_attention := v_attention || jsonb_build_object('key', 'entries', 'count', n, 'href', '/app/finance'); end if;
    select count(*) into n from public.fin_requests r where r.organization_id = o and r.status = 'in_progress' and r.branch_id = any (v_fin);
    if n > 0 then v_attention := v_attention || jsonb_build_object('key', 'requests', 'count', n, 'href', '/app/finance/requests'); end if;
  end if;

  -- Data-protection requests
  if v_privacy then
    select count(*) into n from public.gov_dp_requests r where r.organization_id = o and r.status in ('received', 'in_review', 'waiting_requester');
    if n > 0 then v_attention := v_attention || jsonb_build_object('key', 'privacy', 'count', n, 'href', '/app/governance?tab=privacy',
      'overdue', (select count(*) from public.gov_dp_requests r where r.organization_id = o and r.status in ('received', 'in_review') and r.due_on < current_date)); end if;
  end if;

  return v_result || jsonb_build_object('attention', v_attention);
end $$;
revoke all on function public.gov_dashboard(uuid, uuid, date, date) from public, anon;
grant execute on function public.gov_dashboard(uuid, uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Roles and access

create function app.gov_sees_assignment(p_org uuid, p_scope text, p_region uuid, p_branch uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active() and (
    (p_scope in ('organization', 'ministry') and p_org = any (app.permission_org_ids('access.view')))
    or p_region = any (app.region_ids('access.view'))
    or p_branch = any (app.branch_ids('access.view')))
$$;
revoke all on function app.gov_sees_assignment(uuid, text, uuid, uuid) from public;

create function public.gov_access_register(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o uuid := p_organization_id;
begin
  if not (app.is_active() and o = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not (o = any (app.permission_org_ids('access.view')) or cardinality(app.region_ids('access.view')) > 0
          or exists (select 1 from public.branches b where b.organization_id = o and b.id = any (app.branch_ids('access.view')))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'assignments', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', ra.id, 'profile_id', ra.profile_id,
        'name', coalesce((select p.first_name || ' ' || p.last_name from public.persons p where p.profile_id = ra.profile_id and p.organization_id = o and p.archived_at is null limit 1),
                         nullif(btrim(pr.display_name), ''), u.email),
        'email', u.email, 'last_seen_at', pr.last_seen_at,
        'role_id', r.id, 'role_code', r.code, 'role_name', r.name, 'scope_type', ra.scope_type,
        'branch_id', ra.branch_id, 'branch_name', b.name, 'valid_from', ra.valid_from, 'valid_to', ra.valid_to,
        'granted_by', (select g.display_name from public.profiles g where g.id = ra.granted_by),
        'is_me', ra.profile_id = (select auth.uid()),
        'can_revoke', ra.profile_id <> (select auth.uid()) and app.can_grant(ra.role_id, ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id))
        order by lower(coalesce(pr.display_name, u.email)), r.code), '[]'::jsonb)
      from public.role_assignments ra
      join public.roles r on r.id = ra.role_id
      join public.profiles pr on pr.id = ra.profile_id
      left join auth.users u on u.id = ra.profile_id
      left join public.branches b on b.id = ra.branch_id
      where ra.organization_id = o and ra.revoked_at is null and (ra.valid_to is null or ra.valid_to > now()) and r.code <> 'member'
        and app.gov_sees_assignment(ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id)),
    'members_with_access', (select count(*) from public.role_assignments ra join public.roles r on r.id = ra.role_id
      where ra.organization_id = o and ra.revoked_at is null and (ra.valid_to is null or ra.valid_to > now()) and r.code = 'member'
        and app.gov_sees_assignment(ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id)),
    'invitations', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'email', i.email, 'role_name', r.name, 'role_code', r.code, 'scope_type', i.scope_type, 'branch_name', b.name,
        'expires_at', i.expires_at, 'invited_by', (select g.display_name from public.profiles g where g.id = i.invited_by)) order by i.created_at desc), '[]'::jsonb)
      from public.invitations i join public.roles r on r.id = i.role_id left join public.branches b on b.id = i.branch_id
      where i.organization_id = o and i.status = 'pending' and i.expires_at > now() and r.code <> 'member'
        and app.gov_sees_assignment(i.organization_id, i.scope_type, i.region_id, i.branch_id)),
    'ended', (select coalesce(jsonb_agg(x.j order by x.at desc), '[]'::jsonb) from (
      select jsonb_build_object('id', ra.id, 'name', coalesce(nullif(btrim(pr.display_name), ''), u.email), 'role_name', r.name, 'scope_type', ra.scope_type,
               'branch_name', b.name, 'ended_at', coalesce(ra.revoked_at, ra.valid_to),
               'ended_by', (select g.display_name from public.profiles g where g.id = ra.revoked_by)) as j, coalesce(ra.revoked_at, ra.valid_to) as at
      from public.role_assignments ra join public.roles r on r.id = ra.role_id join public.profiles pr on pr.id = ra.profile_id
      left join auth.users u on u.id = ra.profile_id left join public.branches b on b.id = ra.branch_id
      where ra.organization_id = o and r.code <> 'member' and coalesce(ra.revoked_at, ra.valid_to) between now() - interval '90 days' and now()
        and app.gov_sees_assignment(ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id)
      order by 2 desc limit 50) x)
  );
end $$;
revoke all on function public.gov_access_register(uuid) from public, anon;
grant execute on function public.gov_access_register(uuid) to authenticated;

-- Roles the caller may hand out, church-wide or per local church.
create function public.gov_grantable_roles(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.code), '[]'::jsonb) from (
    select r.code, jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name, 'max_scope', r.max_scope,
             'organization', app.can_grant(r.id, p_organization_id, 'organization', null, null),
             'branches', (select coalesce(jsonb_agg(b.id), '[]'::jsonb) from public.branches b
                          where b.organization_id = p_organization_id and b.archived_at is null
                            and app.can_grant(r.id, p_organization_id, 'branch', null, b.id))) as j
    from public.roles r
    where app.is_active() and p_organization_id = any (app.org_ids())
      and r.archived_at is null and r.max_scope <> 'platform' and r.code not in ('member', 'super_administrator')
      and (r.organization_id is null or r.organization_id = p_organization_id)
  ) x
  where (x.j ->> 'organization')::boolean or jsonb_array_length(x.j -> 'branches') > 0
$$;
revoke all on function public.gov_grantable_roles(uuid) from public, anon;
grant execute on function public.gov_grantable_roles(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Audit trail

create function public.gov_audit(p_organization_id uuid, p_area text, p_actor uuid, p_from date, p_to date, p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o uuid := p_organization_id; v_page integer := greatest(coalesce(p_page, 1), 1); v_total bigint; v_rows jsonb;
begin
  if not (app.is_active() and o = any (app.permission_org_ids('audit.view'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'invalid period' using errcode = '22023'; end if;

  select count(*) into v_total from public.audit_logs a
  where a.organization_id = o and a.occurred_at >= p_from and a.occurred_at < p_to + 1
    and (p_area is null or app.gov_area(a.table_name) = p_area) and (p_actor is null or a.actor_profile_id = p_actor);

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'occurred_at', a.occurred_at, 'action', a.action, 'table_name', a.table_name, 'area', app.gov_area(a.table_name),
      'row_id', a.row_id, 'changed_columns', a.changed_columns,
      'hidden', app.gov_area(a.table_name) in ('hr', 'social', 'care', 'evangelism', 'privacy'),
      'old_values', case when app.gov_area(a.table_name) in ('hr', 'social', 'care', 'evangelism', 'privacy') then null else a.old_values end,
      'new_values', case when app.gov_area(a.table_name) in ('hr', 'social', 'care', 'evangelism', 'privacy') then null else a.new_values end,
      'actor_name', (select pr.display_name from public.profiles pr where pr.id = a.actor_profile_id)) order by a.occurred_at desc), '[]'::jsonb)
  into v_rows
  from (select * from public.audit_logs a
        where a.organization_id = o and a.occurred_at >= p_from and a.occurred_at < p_to + 1
          and (p_area is null or app.gov_area(a.table_name) = p_area) and (p_actor is null or a.actor_profile_id = p_actor)
        order by a.occurred_at desc offset (v_page - 1) * 50 limit 50) a;

  return jsonb_build_object('total', v_total, 'page', v_page, 'rows', v_rows,
    'actors', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.display_name) order by lower(x.display_name)), '[]'::jsonb)
               from (select distinct pr.id, pr.display_name from public.audit_logs a join public.profiles pr on pr.id = a.actor_profile_id
                     where a.organization_id = o and a.occurred_at >= now() - interval '366 days') x));
end $$;
revoke all on function public.gov_audit(uuid, text, uuid, date, date, integer) from public, anon;
grant execute on function public.gov_audit(uuid, text, uuid, date, date, integer) to authenticated;

create function public.gov_access_events(p_organization_id uuid, p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o uuid := p_organization_id; v_page integer := greatest(coalesce(p_page, 1), 1);
begin
  if not (app.is_active() and o = any (app.permission_org_ids('audit.view'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object('page', v_page,
    'total', (select count(*) from public.access_logs l where l.organization_id = o),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'event', l.event, 'occurred_at', l.occurred_at, 'detail', l.detail,
               'name', (select pr.display_name from public.profiles pr where pr.id = l.profile_id)) order by l.occurred_at desc), '[]'::jsonb)
             from (select * from public.access_logs l where l.organization_id = o order by l.occurred_at desc offset (v_page - 1) * 50 limit 50) l));
end $$;
revoke all on function public.gov_access_events(uuid, integer) from public, anon;
grant execute on function public.gov_access_events(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Data-protection requests

create function app.gov_dp_log(r public.gov_dp_requests, p_action text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.gov_flow(true);
  insert into public.gov_dp_events (organization_id, request_id, action, note, by_name, by_profile_id)
  values (r.organization_id, r.id, p_action, nullif(btrim(coalesce(p_note, '')), ''), app.my_name(), (select auth.uid()));
end $$;
revoke all on function app.gov_dp_log(public.gov_dp_requests, text, text) from public;

-- Tells the requester (in the app only) that their request moved.
create function app.gov_dp_tell(r public.gov_dp_requests) returns void
language plpgsql security definer set search_path = '' as $$
declare v_fr text; v_en text;
begin
  if r.person_id is null and r.profile_id is null then return; end if;
  v_fr := case r.status when 'in_review' then 'est en cours d’examen' when 'waiting_requester' then 'attend une information de votre part'
                        when 'completed' then 'a reçu une réponse' when 'refused' then 'n’a pas pu être satisfaite' when 'withdrawn' then 'a été retirée' else 'a été reçue' end;
  v_en := case r.status when 'in_review' then 'is being reviewed' when 'waiting_requester' then 'is waiting for information from you'
                        when 'completed' then 'has been answered' when 'refused' then 'could not be granted' when 'withdrawn' then 'was withdrawn' else 'was received' end;
  perform app.comm_notice(r.organization_id, r.person_id, null, r.profile_id, 'service', 'privacy',
    'Votre demande ' || r.number || ' ' || v_fr, 'Your request ' || r.number || ' ' || v_en,
    'Consultez « Mes données » pour le détail.', 'See “My data” for the details.', '/me/data', false);
end $$;
revoke all on function app.gov_dp_tell(public.gov_dp_requests) from public;

create function app.gov_dp_new(p_org uuid, p_person uuid, p_profile uuid, p_name text, p_contact text, p_kind text, p_details text,
  p_channel text, p_received date) returns public.gov_dp_requests
language plpgsql security definer set search_path = '' as $$
declare r public.gov_dp_requests; v_year text := to_char(coalesce(p_received, current_date), 'YYYY'); v_seq integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('gov_dp:' || p_org::text, 0));
  select coalesce(max(substr(x.number, 10)::integer), 0) + 1 into v_seq
  from public.gov_dp_requests x where x.organization_id = p_org and x.number like 'DPR-' || v_year || '-%';
  perform app.gov_flow(true);
  insert into public.gov_dp_requests (organization_id, number, person_id, profile_id, requester_name, contact, kind, details, channel,
    received_on, due_on, recorded_by_name)
  values (p_org, 'DPR-' || v_year || '-' || lpad(v_seq::text, 5, '0'), p_person, p_profile, btrim(p_name), nullif(btrim(coalesce(p_contact, '')), ''),
    p_kind, nullif(btrim(coalesce(p_details, '')), ''), p_channel, coalesce(p_received, current_date), coalesce(p_received, current_date) + 30, app.my_name())
  returning * into r;
  perform app.gov_dp_log(r, 'received', null);
  return r;
end $$;
revoke all on function app.gov_dp_new(uuid, uuid, uuid, text, text, text, text, text, date) from public;

-- A signed-in person asks about their own data.
create function public.gov_dp_submit(p_organization_id uuid, p_kind text, p_details text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_person public.persons; v_email text; r public.gov_dp_requests;
begin
  if not app.is_active() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into v_person from public.persons p where p.organization_id = p_organization_id and p.id = any (app.my_person_ids()) limit 1;
  if v_person.id is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_kind not in ('access', 'correction', 'deletion', 'objection', 'consent_withdrawal', 'other') then raise exception 'invalid kind' using errcode = '22023'; end if;
  if p_kind in ('correction', 'objection', 'other') and char_length(btrim(coalesce(p_details, ''))) < 5 then raise exception 'details required' using errcode = '22023'; end if;
  if char_length(coalesce(p_details, '')) > 4000 then raise exception 'too long' using errcode = '22023'; end if;
  if (select count(*) from public.gov_dp_requests x where x.person_id = v_person.id and x.status in ('received', 'in_review', 'waiting_requester')) >= 5 then
    raise exception 'too many open requests' using errcode = 'P0001';
  end if;
  select u.email into v_email from auth.users u where u.id = (select auth.uid());
  r := app.gov_dp_new(p_organization_id, v_person.id, (select auth.uid()), v_person.first_name || ' ' || v_person.last_name,
                      coalesce(v_email, v_person.email, v_person.phone), p_kind, p_details, 'self_service', current_date);
  return r.id;
end $$;
revoke all on function public.gov_dp_submit(uuid, text, text) from public, anon;
grant execute on function public.gov_dp_submit(uuid, text, text) to authenticated;

-- The officer records a request received on paper, by e-mail, by phone or in person.
create function public.gov_dp_record(p_organization_id uuid, p_person uuid, p_requester_name text, p_contact text, p_kind text,
  p_details text, p_channel text, p_received_on date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.gov_dp_requests; v_profile uuid;
begin
  if not (app.is_active() and p_organization_id = any (app.permission_org_ids('privacy.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_channel not in ('in_person', 'email', 'letter', 'phone') then raise exception 'invalid channel' using errcode = '22023'; end if;
  if p_kind not in ('access', 'correction', 'deletion', 'objection', 'consent_withdrawal', 'other') then raise exception 'invalid kind' using errcode = '22023'; end if;
  if p_received_on is null or p_received_on > current_date or p_received_on < current_date - 365 then raise exception 'invalid date' using errcode = '22023'; end if;
  if p_person is not null then
    select p.profile_id into v_profile from public.persons p where p.id = p_person and p.organization_id = p_organization_id and p.archived_at is null;
    if not found then raise exception 'unknown person' using errcode = '22023'; end if;
  end if;
  r := app.gov_dp_new(p_organization_id, p_person, v_profile, p_requester_name, p_contact, p_kind, p_details, p_channel, p_received_on);
  return r.id;
end $$;
revoke all on function public.gov_dp_record(uuid, uuid, text, text, text, text, text, date) from public, anon;
grant execute on function public.gov_dp_record(uuid, uuid, text, text, text, text, text, date) to authenticated;

-- Moves a request on. Actions: review, identity (method required), wait (note
-- required), resume, note, complete (answer required; identity checked first),
-- refuse (reason required), withdraw.
create function public.gov_dp_act(p_request uuid, p_action text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.gov_dp_requests; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_old text;
begin
  select * into r from public.gov_dp_requests where id = p_request for update;
  if not found or not (app.is_active() and r.organization_id = any (app.permission_org_ids('privacy.manage'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if char_length(coalesce(v_note, '')) > 4000 then raise exception 'too long' using errcode = '22023'; end if;
  if r.status in ('completed', 'refused', 'withdrawn') and p_action <> 'note' then raise exception 'request is closed' using errcode = 'P0001'; end if;
  v_old := r.status;
  perform app.gov_flow(true);
  case p_action
    when 'review' then
      if r.status <> 'received' then raise exception 'wrong status' using errcode = 'P0001'; end if;
      update public.gov_dp_requests set status = 'in_review' where id = r.id returning * into r;
    when 'identity' then
      if v_note is null or char_length(v_note) < 3 or char_length(v_note) > 200 then raise exception 'method required' using errcode = '22023'; end if;
      if r.identity_checked_at is not null then raise exception 'already checked' using errcode = 'P0001'; end if;
      update public.gov_dp_requests set identity_checked_at = now(), identity_checked_by_name = app.my_name(), identity_method = v_note,
        status = case when status = 'received' then 'in_review' else status end where id = r.id returning * into r;
    when 'wait' then
      if v_note is null then raise exception 'note required' using errcode = '22023'; end if;
      if r.status not in ('received', 'in_review') then raise exception 'wrong status' using errcode = 'P0001'; end if;
      update public.gov_dp_requests set status = 'waiting_requester' where id = r.id returning * into r;
    when 'resume' then
      if r.status <> 'waiting_requester' then raise exception 'wrong status' using errcode = 'P0001'; end if;
      update public.gov_dp_requests set status = 'in_review' where id = r.id returning * into r;
    when 'note' then
      if v_note is null then raise exception 'note required' using errcode = '22023'; end if;
    when 'complete' then
      if v_note is null then raise exception 'answer required' using errcode = '22023'; end if;
      if r.identity_checked_at is null and r.kind in ('access', 'correction', 'deletion') then raise exception 'identity not checked' using errcode = 'P0001'; end if;
      update public.gov_dp_requests set status = 'completed', outcome = v_note, decided_at = now(), decided_by_name = app.my_name() where id = r.id returning * into r;
    when 'refuse' then
      if v_note is null or char_length(v_note) > 1000 then raise exception 'reason required' using errcode = '22023'; end if;
      update public.gov_dp_requests set status = 'refused', refusal_reason = v_note, decided_at = now(), decided_by_name = app.my_name() where id = r.id returning * into r;
    when 'withdraw' then
      update public.gov_dp_requests set status = 'withdrawn', decided_at = now(), decided_by_name = app.my_name() where id = r.id returning * into r;
    else raise exception 'invalid action' using errcode = '22023';
  end case;
  perform app.gov_dp_log(r, p_action, case when p_action in ('complete', 'refuse') then null else v_note end);
  if r.status <> v_old then perform app.gov_dp_tell(r); end if;
end $$;
revoke all on function public.gov_dp_act(uuid, text, text) from public, anon;
grant execute on function public.gov_dp_act(uuid, text, text) to authenticated;

-- The requester withdraws their own open request.
create function public.gov_dp_withdraw(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.gov_dp_requests;
begin
  select * into r from public.gov_dp_requests where id = p_request for update;
  if not found or not coalesce(app.is_active() and (r.profile_id = (select auth.uid()) or r.person_id = any (app.my_person_ids())), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if r.status not in ('received', 'in_review', 'waiting_requester') then raise exception 'request is closed' using errcode = 'P0001'; end if;
  perform app.gov_flow(true);
  update public.gov_dp_requests set status = 'withdrawn', decided_at = now(), decided_by_name = app.my_name() where id = r.id returning * into r;
  perform app.gov_dp_log(r, 'withdraw', null);
end $$;
revoke all on function public.gov_dp_withdraw(uuid) from public, anon;
grant execute on function public.gov_dp_withdraw(uuid) to authenticated;

-- The requester's own requests: status and answer, never the officer's notes.
create function public.gov_my_dp_requests(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'number', r.number, 'kind', r.kind, 'details', r.details, 'status', r.status,
           'received_on', r.received_on, 'due_on', r.due_on, 'outcome', r.outcome, 'refusal_reason', r.refusal_reason, 'decided_at', r.decided_at)
         order by r.received_on desc, r.number desc), '[]'::jsonb)
  from public.gov_dp_requests r
  where app.is_active() and r.organization_id = p_organization_id
    and (r.profile_id = (select auth.uid()) or r.person_id = any (app.my_person_ids()))
$$;
revoke all on function public.gov_my_dp_requests(uuid) from public, anon;
grant execute on function public.gov_my_dp_requests(uuid) to authenticated;

-- What the church holds about the requester, for an access request whose
-- identity has been checked. Logged as an export. Pastoral care, social and HR
-- records are not included: their keepers answer for them separately.
create function public.gov_dp_export(p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.gov_dp_requests; v jsonb; p uuid; v_sys text[] := array['organization_id', 'created_by', 'updated_by'];
begin
  select * into r from public.gov_dp_requests where id = p_request for update;
  if not found or not (app.is_active() and r.organization_id = any (app.permission_org_ids('privacy.manage'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if r.kind <> 'access' or r.person_id is null then raise exception 'not an access request about a known person' using errcode = 'P0001'; end if;
  if r.identity_checked_at is null then raise exception 'identity not checked' using errcode = 'P0001'; end if;
  if r.status in ('refused', 'withdrawn') then raise exception 'request is closed' using errcode = 'P0001'; end if;
  p := r.person_id;
  v := jsonb_build_object(
    'request', r.number, 'produced_at', now(), 'produced_by', app.my_name(),
    'not_included', jsonb_build_array('pastoral_care', 'social', 'hr'),
    'person', (select to_jsonb(x) - v_sys - array['custom_fields'] || jsonb_build_object('custom_fields', x.custom_fields) from public.persons x where x.id = p),
    'membership', (select coalesce(jsonb_agg(to_jsonb(x) - v_sys - array['assigned_pastor_profile_id', 'archived_by']), '[]'::jsonb) from public.members x where x.person_id = p),
    'baptisms', (select coalesce(jsonb_agg(to_jsonb(x) - v_sys - array['archived_by']), '[]'::jsonb) from public.baptisms x where x.person_id = p),
    'relationships', (select coalesce(jsonb_agg(to_jsonb(x) - v_sys), '[]'::jsonb) from public.person_relationships x where x.person_id = p or x.related_person_id = p),
    'consents', (select coalesce(jsonb_agg(to_jsonb(x) - v_sys - array['recorded_by'] order by x.recorded_at), '[]'::jsonb) from public.consent_records x where x.person_id = p),
    'message_preferences', (select coalesce(jsonb_agg(to_jsonb(x) - v_sys), '[]'::jsonb) from public.comm_consents x where x.person_id = p),
    'visits_and_follow_up', (select coalesce(jsonb_agg(jsonb_build_object('first_visit_on', x.first_visit_on, 'source', x.source, 'status', x.status, 'closed_at', x.closed_at)), '[]'::jsonb) from public.followups x where x.person_id = p),
    'attendance', (select coalesce(jsonb_agg(jsonb_build_object('date', s.held_on, 'service', s.title, 'method', x.method) order by s.held_on), '[]'::jsonb)
                   from public.attendance_records x join public.attendance_sessions s on s.id = x.session_id where x.person_id = p),
    'bible_reading', (select coalesce(jsonb_agg(jsonb_build_object('plan', pl.title, 'enrolled_on', x.enrolled_on, 'left_at', x.left_at, 'share_progress', x.share_progress,
                        'days_completed', (select count(*) from public.reading_completions c where c.enrollment_id = x.id))), '[]'::jsonb)
                      from public.reading_enrollments x join public.reading_plans pl on pl.id = x.plan_id where x.person_id = p),
    'ministries', (select coalesce(jsonb_agg(jsonb_build_object('ministry', m.name, 'role', x.role, 'joined_on', x.joined_on, 'left_on', x.left_on)), '[]'::jsonb)
                   from public.ministry_members x join public.ministries m on m.id = x.ministry_id where x.person_id = p),
    'small_groups', (select coalesce(jsonb_agg(jsonb_build_object('group', g.name, 'joined_on', x.joined_on, 'left_on', x.left_on)), '[]'::jsonb)
                     from public.small_group_members x join public.small_groups g on g.id = x.group_id where x.person_id = p),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('event', e.title, 'date', e.starts_at, 'status', x.status, 'guests', x.guests, 'checked_in_at', x.checked_in_at,
                 'registered_at', x.created_at)), '[]'::jsonb)
               from public.ev_registrations x join public.ev_plans pl on pl.id = x.plan_id join public.events e on e.id = pl.event_id where x.person_id = p),
    'academy', (select coalesce(jsonb_agg(to_jsonb(x) - v_sys - array['invite_token_hash', 'invite_email', 'invite_expires_at']), '[]'::jsonb) from public.academy_students x where x.person_id = p),
    'giving', (select coalesce(jsonb_agg(jsonb_build_object('date', x.entry_date, 'amount', x.amount, 'currency', x.currency, 'category', x.category,
                 'receipt', x.receipt_number, 'status', x.status) order by x.entry_date), '[]'::jsonb)
               from public.fin_entries x where x.person_id = p and x.direction = 'in' and x.status <> 'rejected'),
    'evangelism_responses', (select coalesce(jsonb_agg(jsonb_build_object('reference', x.reference, 'responded_on', x.responded_on, 'consent_follow_up', x.consent_follow_up,
                 'consent_withdrawn_at', x.consent_withdrawn_at)), '[]'::jsonb) from public.gospel_responses x where x.person_id = p),
    'data_requests', (select coalesce(jsonb_agg(jsonb_build_object('number', x.number, 'kind', x.kind, 'status', x.status, 'received_on', x.received_on)), '[]'::jsonb)
                      from public.gov_dp_requests x where x.person_id = p)
  );
  perform app.gov_flow(true);
  update public.gov_dp_requests set export_count = export_count + 1, last_export_at = now() where id = r.id returning * into r;
  perform app.gov_dp_log(r, 'export', null);
  insert into public.access_logs (organization_id, profile_id, event, detail)
  values (r.organization_id, (select auth.uid()), 'export', jsonb_build_object('kind', 'data_protection_access', 'request', r.number));
  return v;
end $$;
revoke all on function public.gov_dp_export(uuid) from public, anon;
grant execute on function public.gov_dp_export(uuid) to authenticated;
