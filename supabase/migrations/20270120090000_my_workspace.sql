-- CHURCH OS · Personal space after sign-in (as SLM App 7.5's accounts): who
-- the signed-in person is in this church, the roles they hold and the
-- departments they serve in. Used for the greeting and to show only the menu
-- entries their roles open. Reads the caller's own rows only.

create or replace function public.my_workspace(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); o uuid := p_organization_id;
begin
  if me is null or not app.is_active() or not (o = any (app.org_ids())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'person', (select jsonb_build_object('id', p.id, 'first_name', p.first_name, 'last_name', p.last_name, 'branch_name', b.name)
               from public.persons p left join public.branches b on b.id = p.primary_branch_id
               where p.profile_id = me and p.organization_id = o and p.archived_at is null limit 1),
    'display_name', (select nullif(btrim(pr.display_name), '') from public.profiles pr where pr.id = me),
    'roles', (select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name, 'scope_type', ra.scope_type, 'branch_name', b.name)
                                         order by r.code), '[]'::jsonb)
              from public.role_assignments ra join public.roles r on r.id = ra.role_id and r.archived_at is null
              left join public.branches b on b.id = ra.branch_id
              where ra.profile_id = me and ra.organization_id = o and ra.revoked_at is null
                and ra.valid_from <= now() and (ra.valid_to is null or ra.valid_to > now()) and r.code <> 'member'),
    'ministries', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'role', mm.role) order by m.name), '[]'::jsonb)
                   from public.ministry_members mm join public.ministries m on m.id = mm.ministry_id and m.status = 'active'
                   where mm.left_on is null and mm.organization_id = o and mm.person_id = any (app.my_person_ids()))
  );
end $$;
revoke all on function public.my_workspace(uuid) from public, anon;
grant execute on function public.my_workspace(uuid) to authenticated;

-- "À faire aujourd'hui" and "Premiers pas" on the home page: what is waiting
-- for the signed-in person (only what their roles let them act on), and which
-- first steps the church has already taken (yes/no only, no figures).
create or replace function public.my_todo(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); o uuid := p_organization_id; mine uuid[];
begin
  if me is null or not app.is_active() or not (o = any (app.org_ids())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  mine := app.my_person_ids();
  return jsonb_build_object(
    'interviews_due', (select count(*) from public.pastoral_interviews i
                       where i.organization_id = o and i.archived_at is null
                         and i.next_followup_on between current_date - 30 and current_date + 7
                         and app.can_see_interview(i.branch_id, i.counselor_profile_id, i.created_by)),
    'my_tasks', (select count(*) from public.operational_tasks t
                 where t.organization_id = o and t.status = 'open' and t.assigned_person_id = any (mine)
                   and (t.due_on is null or t.due_on <= current_date + 7))
              + (select count(*) from public.ministry_tasks t
                 where t.organization_id = o and t.status in ('todo', 'in_progress') and t.assignee_person_id = any (mine)
                   and (t.due_on is null or t.due_on <= current_date + 7)),
    'applications', (select count(*) from public.membership_applications a
                     where a.organization_id = o and a.status = 'pending' and a.branch_id = any (app.branch_ids('persons.create'))),
    'facts', jsonb_build_object(
      'branch_details', not exists (select 1 from public.branches b where b.organization_id = o and b.archived_at is null and b.pastor_name is null),
      'other_accounts', exists (select 1 from public.role_assignments ra join public.roles r on r.id = ra.role_id
                                where ra.organization_id = o and ra.profile_id <> me and ra.revoked_at is null and r.code <> 'member'),
      'pastors', exists (select 1 from public.church_pastors c where c.organization_id = o and c.archived_at is null)
                 or exists (select 1 from public.branches b where b.organization_id = o and b.pastor_name is not null),
      'finance', exists (select 1 from public.fin_entries e where e.organization_id = o),
      'budget', exists (select 1 from public.fin_budget_lines l where l.organization_id = o),
      'income_sheet', exists (select 1 from public.fin_collections c where c.organization_id = o),
      'service', exists (select 1 from public.attendance_sessions s where s.organization_id = o),
      'interview', exists (select 1 from public.pastoral_interviews i where i.organization_id = o),
      'preaching', exists (select 1 from public.preaching_schedule p where p.organization_id = o),
      'reading_plan', exists (select 1 from public.reading_plans p where p.organization_id = o),
      'visitor', exists (select 1 from public.persons p where p.organization_id = o and p.person_type = 'visitor'),
      'member_phone', exists (select 1 from public.persons p where p.organization_id = o and p.phone is not null),
      'ministry_attendance', exists (select 1 from public.ministry_attendance a where a.organization_id = o),
      'ministry_report', exists (select 1 from public.ministry_reports r where r.organization_id = o)
    )
  );
end $$;
revoke all on function public.my_todo(uuid) from public, anon;
grant execute on function public.my_todo(uuid) to authenticated;
